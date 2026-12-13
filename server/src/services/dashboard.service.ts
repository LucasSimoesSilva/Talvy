import { asc, like } from 'drizzle-orm';
import { db } from '../db/index.js';
import { categories, transactions } from '../db/schema.js';
import { listInvestments } from './investment.service.js';
import {
  getYearlyReconciliation,
  type ReconciliationStatus,
} from './reconciliation.service.js';
import { DomainValidationError } from './transaction.service.js';

export type DateBasis = 'billingMonth' | 'purchaseDate';

export interface DashboardKpis {
  accountsBalanceCents: number;
  investedBalanceCents: number;
  investedProfitCents: number;
  investedProfitPercent: number;
  monthlyIncomeCents: number;
  monthlyExpenseCents: number;
  monthlyNetCents: number;
  savingsRatePercent: number;
}

export interface CategoryMonthlyPoint {
  month: number;
  yearMonth: string;
  amountCents: number;
  sharePercent: number;
}

export interface DashboardCategorySeries {
  categoryId: number;
  categoryName: string;
  categoryColor: string;
  kind: 'expense' | 'income';
  annualTotalCents: number;
  annualSharePercent: number;
  months: CategoryMonthlyPoint[];
}

export interface DashboardAccountCard {
  accountId: number;
  accountName: string;
  accountType: 'checking' | 'cash' | 'savings';
  accountColor: string;
  openingCents: number;
  netChangeCents: number;
  expenseCents: number;
  closingCents: number;
  expectedBalanceCents: number | null;
  differenceCents: number | null;
  status: ReconciliationStatus;
}

export interface DashboardResponse {
  year: number;
  month: number;
  yearMonth: string;
  basis: DateBasis;
  kpis: DashboardKpis;
  monthlyTotals: {
    expenseCents: number[];
    incomeCents: number[];
  };
  expenseCategories: DashboardCategorySeries[];
  incomeCategories: DashboardCategorySeries[];
  accountCards: DashboardAccountCard[];
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function computePercent(partCents: number, totalCents: number): number {
  if (totalCents <= 0 || partCents <= 0) return 0;
  return Number(((partCents / totalCents) * 100).toFixed(2));
}

function computeSignedPercent(partCents: number, baseCents: number): number {
  if (baseCents <= 0) return 0;
  return Number(((partCents / baseCents) * 100).toFixed(2));
}

export function getDashboardSummary(
  year: number,
  month: number,
  basis: DateBasis = 'billingMonth',
): DashboardResponse {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new DomainValidationError('Ano inválido para consulta do dashboard.', 400);
  }
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new DomainValidationError('Mês inválido para consulta do dashboard.', 400);
  }

  const targetYearMonth = formatYearMonth(year, month);
  const yearPrefix = `${year}-%`;

  // 1. Account balances & reconciliation statuses for the selected year/month
  const reconciliation = getYearlyReconciliation(year);
  const unifiedMonthRow = reconciliation.unified.months[month - 1];
  const accountsBalanceCents = unifiedMonthRow?.closingCents ?? 0;

  const accountCards: DashboardAccountCard[] = reconciliation.accounts.map((acc) => {
    const mRow = acc.months[month - 1];
    return {
      accountId: acc.accountId,
      accountName: acc.accountName,
      accountType: acc.accountType,
      accountColor: acc.accountColor,
      openingCents: mRow?.openingCents ?? 0,
      netChangeCents: mRow?.netChangeCents ?? 0,
      expenseCents: mRow?.expenseCents ?? 0,
      closingCents: mRow?.closingCents ?? 0,
      expectedBalanceCents: mRow?.expectedBalanceCents ?? null,
      differenceCents: mRow?.differenceCents ?? null,
      status: mRow?.status ?? 'PENDENTE',
    };
  });

  // 2. Investment portfolio totals & all-time profit
  const portfolio = listInvestments(targetYearMonth);
  const investedBalanceCents = portfolio.summary.activeCurrentBalanceCents;
  const investedProfitCents = portfolio.summary.activeTotalProfitCents;
  const investedProfitPercent = portfolio.summary.activeProfitPercent;

  // 3. Load categories & transactions for the selected year
  const allCategories = db
    .select()
    .from(categories)
    .orderBy(asc(categories.name))
    .all();

  const categoryMetaMap = new Map<
    number,
    { name: string; color: string; type: 'expense' | 'income' | 'both'; isActive: number }
  >();
  for (const cat of allCategories) {
    categoryMetaMap.set(cat.id, {
      name: cat.name,
      color: cat.color,
      type: cat.type,
      isActive: cat.isActive,
    });
  }

  const yearTransactions = db
    .select({
      kind: transactions.kind,
      amountCents: transactions.amountCents,
      purchaseDate: transactions.purchaseDate,
      billingMonth: transactions.billingMonth,
      categoryId: transactions.categoryId,
    })
    .from(transactions)
    .where(
      basis === 'purchaseDate'
        ? like(transactions.purchaseDate, yearPrefix)
        : like(transactions.billingMonth, yearPrefix),
    )
    .all();

  // Ensure top monthly KPIs always reflect cashflow (billingMonth) for the selected month
  const kpiMonthTransactions =
    basis === 'billingMonth'
      ? yearTransactions.filter((tx) => tx.billingMonth === targetYearMonth)
      : db
          .select({
            kind: transactions.kind,
            amountCents: transactions.amountCents,
            billingMonth: transactions.billingMonth,
          })
          .from(transactions)
          .where(like(transactions.billingMonth, targetYearMonth))
          .all();

  let monthlyIncomeCents = 0;
  let monthlyExpenseCents = 0;
  for (const tx of kpiMonthTransactions) {
    if (tx.kind === 'income') {
      monthlyIncomeCents += tx.amountCents;
    } else if (tx.kind === 'expense') {
      monthlyExpenseCents += tx.amountCents;
    }
  }

  const monthlyNetCents = monthlyIncomeCents - monthlyExpenseCents;
  const savingsRatePercent = computeSignedPercent(monthlyNetCents, monthlyIncomeCents);

  // 4. Aggregate 12-month category matrices for expenses and incomes under chosen date basis
  const monthlyExpenseTotals = Array<number>(12).fill(0);
  const monthlyIncomeTotals = Array<number>(12).fill(0);

  // Map key: `${kind}:${categoryId ?? 0}` -> 12-element array of cents
  const seriesBuckets = new Map<string, number[]>();

  const getOrCreateSeriesBucket = (
    kind: 'expense' | 'income',
    categoryId: number,
  ): number[] => {
    const key = `${kind}:${categoryId}`;
    let arr = seriesBuckets.get(key);
    if (!arr) {
      arr = Array<number>(12).fill(0);
      seriesBuckets.set(key, arr);
    }
    return arr;
  };

  // Pre-seed active categories so categories with R$ 0,00 still appear in selectors & matrix
  for (const cat of allCategories) {
    if (cat.isActive !== 1) continue;
    if (cat.type === 'expense' || cat.type === 'both') {
      getOrCreateSeriesBucket('expense', cat.id);
    }
    if (cat.type === 'income' || cat.type === 'both') {
      getOrCreateSeriesBucket('income', cat.id);
    }
  }

  for (const tx of yearTransactions) {
    if (tx.kind !== 'expense' && tx.kind !== 'income') continue;

    const effectiveYearMonth =
      basis === 'purchaseDate' ? tx.purchaseDate.slice(0, 7) : tx.billingMonth;
    const txYear = Number(effectiveYearMonth.slice(0, 4));
    const txMonth = Number(effectiveYearMonth.slice(5, 7));

    if (txYear !== year || txMonth < 1 || txMonth > 12) continue;

    const monthIdx = txMonth - 1;
    const normalizedCatId = tx.categoryId ?? 0;
    const bucket = getOrCreateSeriesBucket(tx.kind, normalizedCatId);
    bucket[monthIdx] = (bucket[monthIdx] ?? 0) + tx.amountCents;

    if (tx.kind === 'expense') {
      monthlyExpenseTotals[monthIdx] =
        (monthlyExpenseTotals[monthIdx] ?? 0) + tx.amountCents;
    } else {
      monthlyIncomeTotals[monthIdx] =
        (monthlyIncomeTotals[monthIdx] ?? 0) + tx.amountCents;
    }
  }

  const totalAnnualExpenseCents = monthlyExpenseTotals.reduce((acc, v) => acc + v, 0);
  const totalAnnualIncomeCents = monthlyIncomeTotals.reduce((acc, v) => acc + v, 0);

  const buildSeriesList = (kind: 'expense' | 'income'): DashboardCategorySeries[] => {
    const monthlyTotals =
      kind === 'expense' ? monthlyExpenseTotals : monthlyIncomeTotals;
    const annualGrandTotal =
      kind === 'expense' ? totalAnnualExpenseCents : totalAnnualIncomeCents;

    const result: DashboardCategorySeries[] = [];

    for (const [key, values] of seriesBuckets.entries()) {
      if (!key.startsWith(`${kind}:`)) continue;
      const categoryId = Number(key.split(':')[1]);
      const meta = categoryMetaMap.get(categoryId);

      const categoryName =
        categoryId === 0 ? 'Sem categoria' : (meta?.name ?? 'Categoria removida');
      const categoryColor = categoryId === 0 ? '#64748b' : (meta?.color ?? '#64748b');

      const annualTotalCents = values.reduce((acc, v) => acc + v, 0);

      // Skip uncategorized row if there are zero uncategorized transactions in the year
      if (categoryId === 0 && annualTotalCents === 0) continue;

      const months: CategoryMonthlyPoint[] = values.map((amountCents, idx) => ({
        month: idx + 1,
        yearMonth: formatYearMonth(year, idx + 1),
        amountCents,
        sharePercent: computePercent(amountCents, monthlyTotals[idx] ?? 0),
      }));

      result.push({
        categoryId,
        categoryName,
        categoryColor,
        kind,
        annualTotalCents,
        annualSharePercent: computePercent(annualTotalCents, annualGrandTotal),
        months,
      });
    }

    // Sort by annual total descending, then alphabetically by category name
    result.sort((a, b) => {
      if (b.annualTotalCents !== a.annualTotalCents) {
        return b.annualTotalCents - a.annualTotalCents;
      }
      return a.categoryName.localeCompare(b.categoryName, 'pt-BR');
    });

    return result;
  };

  return {
    year,
    month,
    yearMonth: targetYearMonth,
    basis,
    kpis: {
      accountsBalanceCents,
      investedBalanceCents,
      investedProfitCents,
      investedProfitPercent,
      monthlyIncomeCents,
      monthlyExpenseCents,
      monthlyNetCents,
      savingsRatePercent,
    },
    monthlyTotals: {
      expenseCents: monthlyExpenseTotals,
      incomeCents: monthlyIncomeTotals,
    },
    expenseCategories: buildSeriesList('expense'),
    incomeCategories: buildSeriesList('income'),
    accountCards,
  };
}