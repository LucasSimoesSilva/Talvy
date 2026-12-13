import { and, asc, eq, lte } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
  accounts,
  investmentMovements,
  monthlyReconciliations,
  transactions,
} from '../db/schema.js';
import { DomainValidationError } from './transaction.service.js';

export type ReconciliationStatus = 'CERTO' | 'ERRADO' | 'PENDENTE';

export interface MonthlyReconciliationRow {
  month: number;
  yearMonth: string;
  openingCents: number;
  netChangeCents: number;
  expenseCents: number;
  closingCents: number;
  expectedBalanceCents: number | null;
  differenceCents: number | null;
  status: ReconciliationStatus;
  notes: string | null;
}

export interface AccountReconciliationSummary {
  accountId: number;
  accountName: string;
  accountType: 'checking' | 'cash' | 'savings';
  accountColor: string;
  initialYear: number;
  initialBalanceCents: number;
  annualNetChangeCents: number;
  annualExpenseCents: number;
  months: MonthlyReconciliationRow[];
}

export interface YearlyReconciliationResponse {
  year: number;
  unified: {
    months: MonthlyReconciliationRow[];
    annualNetChangeCents: number;
    annualExpenseCents: number;
  };
  accounts: AccountReconciliationSummary[];
}

export interface UpsertReconciliationInput {
  accountId: number;
  yearMonth: string;
  expectedBalanceCents: number | null;
  notes?: string | null | undefined;
}

interface MonthlyFlowBucket {
  deltaCents: number;
  expenseCents: number;
}

function formatYearMonth(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, '0')}`;
}

function buildBucketKey(accountId: number, yearMonth: string): string {
  return `${accountId}:${yearMonth}`;
}

function resolveMonthStatus(
  closingCents: number,
  expectedBalanceCents: number | null,
): { status: ReconciliationStatus; differenceCents: number | null } {
  if (expectedBalanceCents === null) {
    return {
      status: 'PENDENTE',
      differenceCents: null,
    };
  }

  const differenceCents = closingCents - expectedBalanceCents;
  return {
    status: differenceCents === 0 ? 'CERTO' : 'ERRADO',
    differenceCents,
  };
}

export function getYearlyReconciliation(year: number): YearlyReconciliationResponse {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new DomainValidationError('Ano inválido para consulta de checagem bancária.', 400);
  }

  const activeAccounts = db
    .select()
    .from(accounts)
    .where(eq(accounts.isActive, 1))
    .orderBy(asc(accounts.id))
    .all();

  const maxYearMonth = formatYearMonth(year, 12);

  // Load all transactions and investment movements up to December of the requested year
  const allTransactions = db
    .select({
      kind: transactions.kind,
      amountCents: transactions.amountCents,
      billingMonth: transactions.billingMonth,
      accountId: transactions.accountId,
      destinationAccountId: transactions.destinationAccountId,
    })
    .from(transactions)
    .where(lte(transactions.billingMonth, maxYearMonth))
    .all();

  const allMovements = db
    .select({
      type: investmentMovements.type,
      amountCents: investmentMovements.amountCents,
      yearMonth: investmentMovements.yearMonth,
      accountId: investmentMovements.accountId,
    })
    .from(investmentMovements)
    .where(lte(investmentMovements.yearMonth, maxYearMonth))
    .all();

  const savedChecks = db.select().from(monthlyReconciliations).all();

  // Index monthly deltas and personal expenses by accountId:YYYY-MM
  const flowMap = new Map<string, MonthlyFlowBucket>();

  const getOrCreateBucket = (accountId: number, yearMonth: string): MonthlyFlowBucket => {
    const key = buildBucketKey(accountId, yearMonth);
    let bucket = flowMap.get(key);
    if (!bucket) {
      bucket = { deltaCents: 0, expenseCents: 0 };
      flowMap.set(key, bucket);
    }
    return bucket;
  };

  for (const tx of allTransactions) {
    if (tx.kind === 'income') {
      const bucket = getOrCreateBucket(tx.accountId, tx.billingMonth);
      bucket.deltaCents += tx.amountCents;
    } else if (tx.kind === 'expense') {
      const bucket = getOrCreateBucket(tx.accountId, tx.billingMonth);
      bucket.deltaCents -= tx.amountCents;
      bucket.expenseCents += tx.amountCents;
    } else if (tx.kind === 'transfer') {
      const sourceBucket = getOrCreateBucket(tx.accountId, tx.billingMonth);
      sourceBucket.deltaCents -= tx.amountCents;

      if (tx.destinationAccountId !== null) {
        const destBucket = getOrCreateBucket(tx.destinationAccountId, tx.billingMonth);
        destBucket.deltaCents += tx.amountCents;
      }
    }
  }

  for (const mov of allMovements) {
    if (mov.accountId === null) continue;

    if (mov.type === 'redemption') {
      const bucket = getOrCreateBucket(mov.accountId, mov.yearMonth);
      bucket.deltaCents += mov.amountCents;
    } else if (mov.type === 'contribution') {
      const bucket = getOrCreateBucket(mov.accountId, mov.yearMonth);
      bucket.deltaCents -= mov.amountCents;
    }
  }

  // Index user-entered expected balances by accountId:YYYY-MM
  const expectedMap = new Map<
    string,
    { expectedBalanceCents: number | null; notes: string | null }
  >();
  for (const check of savedChecks) {
    expectedMap.set(buildBucketKey(check.accountId, check.yearMonth), {
      expectedBalanceCents: check.expectedBalanceCents ?? null,
      notes: check.notes ?? null,
    });
  }

  // Compute continuous chained balances from each account's initialYear through target year
  const accountSummaries: AccountReconciliationSummary[] = activeAccounts.map((account) => {
    const targetYearRows: MonthlyReconciliationRow[] = [];
    let runningBalanceCents = account.initialBalanceCents;
    let annualNetChangeCents = 0;
    let annualExpenseCents = 0;

    for (let currentYear = account.initialYear; currentYear <= year; currentYear++) {
      for (let month = 1; month <= 12; month++) {
        const yearMonth = formatYearMonth(currentYear, month);
        const openingCents =
          currentYear === account.initialYear && month === 1
            ? account.initialBalanceCents
            : runningBalanceCents;

        const bucket = flowMap.get(buildBucketKey(account.id, yearMonth));
        const deltaCents = bucket?.deltaCents ?? 0;
        const expenseCents = bucket?.expenseCents ?? 0;
        const closingCents = openingCents + deltaCents;
        const netChangeCents = closingCents - openingCents;

        runningBalanceCents = closingCents;

        if (currentYear === year) {
          const saved = expectedMap.get(buildBucketKey(account.id, yearMonth));
          const expectedBalanceCents = saved?.expectedBalanceCents ?? null;
          const { status, differenceCents } = resolveMonthStatus(
            closingCents,
            expectedBalanceCents,
          );

          annualNetChangeCents += netChangeCents;
          annualExpenseCents += expenseCents;

          targetYearRows.push({
            month,
            yearMonth,
            openingCents,
            netChangeCents,
            expenseCents,
            closingCents,
            expectedBalanceCents,
            differenceCents,
            status,
            notes: saved?.notes ?? null,
          });
        }
      }
    }

    // If requested year precedes the account's initialYear, return zeroed 12-month rows
    if (year < account.initialYear) {
      for (let month = 1; month <= 12; month++) {
        const yearMonth = formatYearMonth(year, month);
        const saved = expectedMap.get(buildBucketKey(account.id, yearMonth));
        const expectedBalanceCents = saved?.expectedBalanceCents ?? null;
        const { status, differenceCents } = resolveMonthStatus(0, expectedBalanceCents);

        targetYearRows.push({
          month,
          yearMonth,
          openingCents: 0,
          netChangeCents: 0,
          expenseCents: 0,
          closingCents: 0,
          expectedBalanceCents,
          differenceCents,
          status,
          notes: saved?.notes ?? null,
        });
      }
    }

    return {
      accountId: account.id,
      accountName: account.name,
      accountType: account.type,
      accountColor: account.color,
      initialYear: account.initialYear,
      initialBalanceCents: account.initialBalanceCents,
      annualNetChangeCents,
      annualExpenseCents,
      months: targetYearRows,
    };
  });

  // Build consolidated 12-month Unified summary across all active accounts
  const unifiedMonths: MonthlyReconciliationRow[] = [];
  let unifiedAnnualNetChangeCents = 0;
  let unifiedAnnualExpenseCents = 0;

  for (let monthIdx = 0; monthIdx < 12; monthIdx++) {
    const month = monthIdx + 1;
    const yearMonth = formatYearMonth(year, month);

    let openingCents = 0;
    let netChangeCents = 0;
    let expenseCents = 0;
    let closingCents = 0;
    let expectedSumCents = 0;
    let allAccountsHaveExpected = accountSummaries.length > 0;
    let hasAnyMismatch = false;

    for (const accSummary of accountSummaries) {
      const row = accSummary.months[monthIdx];
      if (!row) continue;

      openingCents += row.openingCents;
      netChangeCents += row.netChangeCents;
      expenseCents += row.expenseCents;
      closingCents += row.closingCents;

      if (row.expectedBalanceCents === null) {
        allAccountsHaveExpected = false;
      } else {
        expectedSumCents += row.expectedBalanceCents;
      }

      if (row.status === 'ERRADO') {
        hasAnyMismatch = true;
      }
    }

    const expectedBalanceCents = allAccountsHaveExpected ? expectedSumCents : null;
    const differenceCents =
      expectedBalanceCents !== null ? closingCents - expectedBalanceCents : null;

    let status: ReconciliationStatus = 'PENDENTE';
    if (hasAnyMismatch) {
      status = 'ERRADO';
    } else if (allAccountsHaveExpected) {
      status = closingCents === expectedBalanceCents ? 'CERTO' : 'ERRADO';
    }

    unifiedAnnualNetChangeCents += netChangeCents;
    unifiedAnnualExpenseCents += expenseCents;

    unifiedMonths.push({
      month,
      yearMonth,
      openingCents,
      netChangeCents,
      expenseCents,
      closingCents,
      expectedBalanceCents,
      differenceCents,
      status,
      notes: null,
    });
  }

  return {
    year,
    unified: {
      months: unifiedMonths,
      annualNetChangeCents: unifiedAnnualNetChangeCents,
      annualExpenseCents: unifiedAnnualExpenseCents,
    },
    accounts: accountSummaries,
  };
}

export function upsertMonthlyReconciliation(input: UpsertReconciliationInput): {
  accountId: number;
  yearMonth: string;
  expectedBalanceCents: number | null;
  notes: string | null;
} {
  const existingAccount = db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.id, input.accountId))
    .get();

  if (!existingAccount) {
    throw new DomainValidationError('Conta bancária não encontrada.', 404);
  }

  const normalizedNotes = input.notes?.trim() ? input.notes.trim() : null;

  db.insert(monthlyReconciliations)
    .values({
      accountId: input.accountId,
      yearMonth: input.yearMonth,
      expectedBalanceCents: input.expectedBalanceCents,
      notes: normalizedNotes,
    })
    .onConflictDoUpdate({
      target: [monthlyReconciliations.accountId, monthlyReconciliations.yearMonth],
      set: {
        expectedBalanceCents: input.expectedBalanceCents,
        ...(input.notes !== undefined ? { notes: normalizedNotes } : {}),
      },
    })
    .run();

  const saved = db
    .select()
    .from(monthlyReconciliations)
    .where(
      and(
        eq(monthlyReconciliations.accountId, input.accountId),
        eq(monthlyReconciliations.yearMonth, input.yearMonth),
      ),
    )
    .get();

  return {
    accountId: input.accountId,
    yearMonth: input.yearMonth,
    expectedBalanceCents: saved?.expectedBalanceCents ?? null,
    notes: saved?.notes ?? null,
  };
}