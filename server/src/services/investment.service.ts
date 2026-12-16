import { and, asc, eq, inArray } from 'drizzle-orm';
import { db, withTransaction } from '../db/index.js';
import {
  accounts,
  investmentMovements,
  investments,
  transactions,
} from '../db/schema.js';
import { DomainValidationError } from './transaction.service.js';

export type InvestmentStatus = 'active' | 'closed';
export type InvestmentMovementType = 'contribution' | 'redemption' | 'balance_update';

export interface InvestmentMovementItem {
  id: number;
  investmentId: number;
  type: InvestmentMovementType;
  amountCents: number;
  date: string;
  yearMonth: string;
  accountId: number | null;
  accountName: string | null;
  notes: string | null;
}

export interface EnrichedInvestment {
  id: number;
  name: string;
  accountId: number;
  accountName: string;
  accountColor: string;
  initialContributedCents: number;
  initialBalanceCents: number;
  startDate: string;
  maturityDate: string | null;
  status: InvestmentStatus;
  notes: string | null;
  totalContributedCents: number;
  totalRedeemedCents: number;
  currentBalanceCents: number;
  totalProfitCents: number;
  profitPercent: number;
  monthlyYieldCents: number;
  movements: InvestmentMovementItem[];
}

export interface InvestmentPortfolioResponse {
  targetYearMonth: string;
  summary: {
    activeCurrentBalanceCents: number;
    activeTotalContributedCents: number;
    activeTotalProfitCents: number;
    activeProfitPercent: number;
    allTimeTotalContributedCents: number;
    allTimeTotalProfitCents: number;
    allTimeProfitPercent: number;
    monthlyYieldCents: number;
  };
  investments: EnrichedInvestment[];
}

export interface CreateInvestmentInput {
  name: string;
  accountId: number;
  initialContributedCents?: number | undefined;
  initialBalanceCents?: number | undefined;
  startDate: string;
  maturityDate?: string | null | undefined;
  notes?: string | null | undefined;
}

export interface UpdateInvestmentInput {
  name?: string | undefined;
  accountId?: number | undefined;
  initialContributedCents?: number | undefined;
  initialBalanceCents?: number | undefined;
  startDate?: string | undefined;
  maturityDate?: string | null | undefined;
  status?: InvestmentStatus | undefined;
  notes?: string | null | undefined;
}

export interface RecordMovementInput {
  type: InvestmentMovementType;
  amountCents: number;
  date: string;
  yearMonth?: string | undefined;
  accountId?: number | null | undefined;
  closeAsset?: boolean | undefined;
  notes?: string | null | undefined;
}

function getCurrentYearMonth(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

function computeProfitPercent(profitCents: number, contributedCents: number): number {
  if (contributedCents <= 0) return 0;
  return Number(((profitCents / contributedCents) * 100).toFixed(2));
}

/**
 * Replays chronological movements (sorted by date ASC, id ASC) to compute
 * the exact asset balance after applying all events up to a predicate.
 */
export function replayAssetBalance(
  initialBalanceCents: number,
  chronologicalMovements: Array<{
    type: InvestmentMovementType;
    amountCents: number;
    yearMonth: string;
  }>,
  predicate?: (yearMonth: string) => boolean,
): number {
  let balance = initialBalanceCents;

  for (const mov of chronologicalMovements) {
    if (predicate && !predicate(mov.yearMonth)) {
      continue;
    }

    if (mov.type === 'balance_update') {
      balance = mov.amountCents;
    } else if (mov.type === 'contribution') {
      balance += mov.amountCents;
    } else if (mov.type === 'redemption') {
      balance -= mov.amountCents;
    }
  }

  return balance;
}

function buildEnrichedInvestment(
  asset: typeof investments.$inferSelect,
  accountMap: Map<number, { name: string; color: string }>,
  chronologicalMovements: Array<typeof investmentMovements.$inferSelect>,
  targetYearMonth: string,
): EnrichedInvestment {
  let totalContributedCents = asset.initialContributedCents;
  let totalRedeemedCents = 0;
  let monthContributionsCents = 0;
  let monthRedemptionsCents = 0;

  for (const mov of chronologicalMovements) {
    if (mov.type === 'contribution') {
      totalContributedCents += mov.amountCents;
      if (mov.yearMonth === targetYearMonth) {
        monthContributionsCents += mov.amountCents;
      }
    } else if (mov.type === 'redemption') {
      totalRedeemedCents += mov.amountCents;
      if (mov.yearMonth === targetYearMonth) {
        monthRedemptionsCents += mov.amountCents;
      }
    }
  }

  const currentBalanceCents = replayAssetBalance(
    asset.initialBalanceCents,
    chronologicalMovements,
  );

  const totalProfitCents =
    currentBalanceCents + totalRedeemedCents - totalContributedCents;
  const profitPercent = computeProfitPercent(totalProfitCents, totalContributedCents);

  // Determine effective start month so pre-existence months report 0 yield
  let effectiveStartMonth = asset.startDate.slice(0, 7);
  const firstMovement = chronologicalMovements[0];
  if (firstMovement && firstMovement.yearMonth < effectiveStartMonth) {
    effectiveStartMonth = firstMovement.yearMonth;
  }

  let monthlyYieldCents = 0;
  if (targetYearMonth >= effectiveStartMonth) {
    const monthOpeningBalanceCents =
      targetYearMonth === effectiveStartMonth
        ? asset.initialBalanceCents
        : replayAssetBalance(
          asset.initialBalanceCents,
          chronologicalMovements,
          (ym) => ym < targetYearMonth,
        );

    const monthClosingBalanceCents = replayAssetBalance(
      asset.initialBalanceCents,
      chronologicalMovements,
      (ym) => ym <= targetYearMonth,
    );

    monthlyYieldCents =
      monthClosingBalanceCents -
      monthOpeningBalanceCents -
      monthContributionsCents +
      monthRedemptionsCents;
  }

  const linkedAccount = accountMap.get(asset.accountId);
  const descendingMovements: InvestmentMovementItem[] = [...chronologicalMovements]
    .reverse()
    .map((mov) => ({
      id: mov.id,
      investmentId: mov.investmentId,
      type: mov.type,
      amountCents: mov.amountCents,
      date: mov.date,
      yearMonth: mov.yearMonth,
      accountId: mov.accountId,
      accountName: mov.accountId !== null ? (accountMap.get(mov.accountId)?.name ?? null) : null,
      notes: mov.notes,
    }));

  return {
    id: asset.id,
    name: asset.name,
    accountId: asset.accountId,
    accountName: linkedAccount?.name ?? 'Conta removida',
    accountColor: linkedAccount?.color ?? '#6366f1',
    initialContributedCents: asset.initialContributedCents,
    initialBalanceCents: asset.initialBalanceCents,
    startDate: asset.startDate,
    maturityDate: asset.maturityDate,
    status: asset.status,
    notes: asset.notes,
    totalContributedCents,
    totalRedeemedCents,
    currentBalanceCents,
    totalProfitCents,
    profitPercent,
    monthlyYieldCents,
    movements: descendingMovements,
  };
}

export function listInvestments(targetYearMonth?: string): InvestmentPortfolioResponse {
  const resolvedYearMonth = targetYearMonth ?? getCurrentYearMonth();

  const allAccounts = db
    .select({
      id: accounts.id,
      name: accounts.name,
      color: accounts.color,
    })
    .from(accounts)
    .all();

  const accountMap = new Map<number, { name: string; color: string }>();
  for (const acc of allAccounts) {
    accountMap.set(acc.id, { name: acc.name, color: acc.color });
  }

  const allAssets = db
    .select()
    .from(investments)
    .orderBy(asc(investments.status), asc(investments.name), asc(investments.id))
    .all();

  const allMovements = db
    .select()
    .from(investmentMovements)
    .orderBy(asc(investmentMovements.date), asc(investmentMovements.id))
    .all();

  const movementsByAsset = new Map<number, Array<typeof investmentMovements.$inferSelect>>();
  for (const mov of allMovements) {
    const list = movementsByAsset.get(mov.investmentId) ?? [];
    list.push(mov);
    movementsByAsset.set(mov.investmentId, list);
  }

  const enrichedList = allAssets.map((asset) =>
    buildEnrichedInvestment(
      asset,
      accountMap,
      movementsByAsset.get(asset.id) ?? [],
      resolvedYearMonth,
    ),
  );

  let activeCurrentBalanceCents = 0;
  let activeTotalContributedCents = 0;
  let activeTotalProfitCents = 0;
  let allTimeTotalContributedCents = 0;
  let allTimeTotalProfitCents = 0;
  let monthlyYieldCents = 0;

  for (const item of enrichedList) {
    allTimeTotalContributedCents += item.totalContributedCents;
    allTimeTotalProfitCents += item.totalProfitCents;
    monthlyYieldCents += item.monthlyYieldCents;

    if (item.status === 'active') {
      activeCurrentBalanceCents += item.currentBalanceCents;
      activeTotalContributedCents += item.totalContributedCents;
      activeTotalProfitCents += item.totalProfitCents;
    }
  }

  return {
    targetYearMonth: resolvedYearMonth,
    summary: {
      activeCurrentBalanceCents,
      activeTotalContributedCents,
      activeTotalProfitCents,
      activeProfitPercent: computeProfitPercent(
        activeTotalProfitCents,
        activeTotalContributedCents,
      ),
      allTimeTotalContributedCents,
      allTimeTotalProfitCents,
      allTimeProfitPercent: computeProfitPercent(
        allTimeTotalProfitCents,
        allTimeTotalContributedCents,
      ),
      monthlyYieldCents,
    },
    investments: enrichedList,
  };
}

export function getInvestmentById(
  id: number,
  targetYearMonth?: string,
): EnrichedInvestment {
  const asset = db.select().from(investments).where(eq(investments.id, id)).get();
  if (!asset) {
    throw new DomainValidationError('Investimento não encontrado.', 404);
  }

  const resolvedYearMonth = targetYearMonth ?? getCurrentYearMonth();
  const allAccounts = db
    .select({ id: accounts.id, name: accounts.name, color: accounts.color })
    .from(accounts)
    .all();

  const accountMap = new Map<number, { name: string; color: string }>();
  for (const acc of allAccounts) {
    accountMap.set(acc.id, { name: acc.name, color: acc.color });
  }

  const movements = db
    .select()
    .from(investmentMovements)
    .where(eq(investmentMovements.investmentId, id))
    .orderBy(asc(investmentMovements.date), asc(investmentMovements.id))
    .all();

  return buildEnrichedInvestment(asset, accountMap, movements, resolvedYearMonth);
}

export function createInvestment(input: CreateInvestmentInput): EnrichedInvestment {
  const trimmedName = input.name.trim();
  if (!trimmedName) {
    throw new DomainValidationError('Informe o nome do investimento.', 400);
  }

  const linkedAccount = db
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.id, input.accountId))
    .get();

  if (!linkedAccount) {
    throw new DomainValidationError('Conta bancária vinculada não encontrada.', 404);
  }

  const initialContributedCents = input.initialContributedCents ?? 0;
  const initialBalanceCents = input.initialBalanceCents ?? initialContributedCents;
  const normalizedMaturity = input.maturityDate?.trim() ? input.maturityDate.trim() : null;
  const normalizedNotes = input.notes?.trim() ? input.notes.trim() : null;

  const inserted = db
    .insert(investments)
    .values({
      name: trimmedName,
      accountId: input.accountId,
      initialContributedCents,
      initialBalanceCents,
      startDate: input.startDate,
      maturityDate: normalizedMaturity,
      status: 'active',
      notes: normalizedNotes,
    })
    .returning({ id: investments.id })
    .get();

  return getInvestmentById(inserted.id);
}

export function updateInvestment(
  id: number,
  input: UpdateInvestmentInput,
): EnrichedInvestment {
  const existing = db.select().from(investments).where(eq(investments.id, id)).get();
  if (!existing) {
    throw new DomainValidationError('Investimento não encontrado.', 404);
  }

  if (input.accountId !== undefined) {
    const linkedAccount = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.id, input.accountId))
      .get();

    if (!linkedAccount) {
      throw new DomainValidationError('Conta bancária vinculada não encontrada.', 404);
    }
  }

  const nextName = input.name !== undefined ? input.name.trim() : existing.name;
  if (!nextName) {
    throw new DomainValidationError('O nome do investimento não pode ficar vazio.', 400);
  }

  withTransaction(() => {
    db.update(investments)
      .set({
        name: nextName,
        ...(input.accountId !== undefined ? { accountId: input.accountId } : {}),
        ...(input.initialContributedCents !== undefined
          ? { initialContributedCents: input.initialContributedCents }
          : {}),
        ...(input.initialBalanceCents !== undefined
          ? { initialBalanceCents: input.initialBalanceCents }
          : {}),
        ...(input.startDate !== undefined ? { startDate: input.startDate } : {}),
        ...(input.maturityDate !== undefined
          ? { maturityDate: input.maturityDate?.trim() ? input.maturityDate.trim() : null }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.notes !== undefined
          ? { notes: input.notes?.trim() ? input.notes.trim() : null }
          : {}),
      })
      .where(eq(investments.id, id))
      .run();

    // Propagate asset rename to linked ledger transactions
    if (nextName !== existing.name) {
      const assetMovements = db
        .select({ id: investmentMovements.id })
        .from(investmentMovements)
        .where(eq(investmentMovements.investmentId, id))
        .all();

      const movementIds = assetMovements.map((m) => m.id);
      if (movementIds.length > 0) {
        db.update(transactions)
          .set({ counterparty: nextName })
          .where(inArray(transactions.investmentMovementId, movementIds))
          .run();
      }
    }
  });

  return getInvestmentById(id);
}

export function recordInvestmentMovement(
  investmentId: number,
  input: RecordMovementInput,
): EnrichedInvestment {
  const asset = db
    .select()
    .from(investments)
    .where(eq(investments.id, investmentId))
    .get();

  if (!asset) {
    throw new DomainValidationError('Investimento não encontrado.', 404);
  }

  if (input.type === 'balance_update') {
    if (input.amountCents < 0) {
      throw new DomainValidationError(
        'O saldo atualizado do ativo não pode ser negativo.',
        400,
      );
    }
  } else if (input.amountCents <= 0) {
    throw new DomainValidationError(
      'O valor da movimentação deve ser maior que R$ 0,00.',
      400,
    );
  }

  if (
    asset.status === 'closed' &&
    (input.type === 'contribution' || input.type === 'redemption')
  ) {
    throw new DomainValidationError(
      'Não é possível registrar aportes ou resgates em um ativo encerrado. Reative-o primeiro.',
      400,
    );
  }

  // Resolve linked bank account for cash movements (contribution/redemption)
  let resolvedAccountId: number | null = null;
  if (input.type === 'contribution' || input.type === 'redemption') {
    resolvedAccountId = input.accountId ?? asset.accountId;

    const targetAccount = db
      .select({ id: accounts.id })
      .from(accounts)
      .where(eq(accounts.id, resolvedAccountId))
      .get();

    if (!targetAccount) {
      throw new DomainValidationError('Conta bancária vinculada não encontrada.', 404);
    }
  }

  if (input.type === 'redemption') {
    const currentEnriched = getInvestmentById(investmentId);
    if (input.amountCents > currentEnriched.currentBalanceCents) {
      throw new DomainValidationError(
        'O valor do resgate não pode ser maior que o saldo atual do investimento.',
        400,
      );
    }
  }

  const resolvedYearMonth = input.yearMonth ?? input.date.slice(0, 7);
  const normalizedNotes = input.notes?.trim() ? input.notes.trim() : null;
  const nowIso = new Date().toISOString();

  withTransaction(() => {
    // Keep only the most recent balance snapshot per asset and month
    if (input.type === 'balance_update') {
      db.delete(investmentMovements)
        .where(
          and(
            eq(investmentMovements.investmentId, investmentId),
            eq(investmentMovements.type, 'balance_update'),
            eq(investmentMovements.yearMonth, resolvedYearMonth),
          ),
        )
        .run();

      db.insert(investmentMovements)
        .values({
          investmentId,
          type: 'balance_update',
          amountCents: input.amountCents,
          date: input.date,
          yearMonth: resolvedYearMonth,
          accountId: null,
          notes: normalizedNotes,
        })
        .run();
      return;
    }

    const insertedMovement = db
      .insert(investmentMovements)
      .values({
        investmentId,
        type: input.type,
        amountCents: input.amountCents,
        date: input.date,
        yearMonth: resolvedYearMonth,
        accountId: resolvedAccountId,
        notes: normalizedNotes,
      })
      .returning({ id: investmentMovements.id })
      .get();

    db.insert(transactions)
      .values({
        kind: 'investment',
        amountCents: input.amountCents,
        purchaseDate: input.date,
        billingMonth: resolvedYearMonth,
        accountId: resolvedAccountId!,
        destinationAccountId: null,
        categoryId: null,
        paymentMethodId: null,
        counterparty: asset.name,
        notes: normalizedNotes,
        installmentGroupId: null,
        installmentNumber: null,
        investmentMovementId: insertedMovement.id,
        createdAt: nowIso,
      })
      .run();

    if (input.type === 'redemption' && input.closeAsset) {
      db.update(investments)
        .set({ status: 'closed' })
        .where(eq(investments.id, investmentId))
        .run();
    }
  });

  return getInvestmentById(investmentId, resolvedYearMonth);
}

export function deleteInvestmentMovement(
  investmentId: number,
  movementId: number,
): EnrichedInvestment {
  const movement = db
    .select()
    .from(investmentMovements)
    .where(eq(investmentMovements.id, movementId))
    .get();

  if (!movement || movement.investmentId !== investmentId) {
    throw new DomainValidationError('Movimentação de investimento não encontrada.', 404);
  }

  withTransaction(() => {
    db.delete(transactions)
      .where(eq(transactions.investmentMovementId, movementId))
      .run();

    db.delete(investmentMovements)
      .where(eq(investmentMovements.id, movementId))
      .run();
  });

  return getInvestmentById(investmentId);
}