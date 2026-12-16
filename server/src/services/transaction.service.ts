import { and, asc, desc, eq, isNotNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db, withTransaction } from '../db/index.js';
import {
    accounts,
    categories,
    investmentMovements,
    investments,
    paymentMethods,
    transactions,
} from '../db/schema.js';
import { recordInvestmentMovement, replayAssetBalance } from './investment.service.js';

export type TransactionKind = 'income' | 'expense' | 'transfer' | 'investment';
export type TransactionSortField = 'purchaseDate' | 'billingMonth' | 'counterparty' | 'amountCents';
export type SortDirection = 'asc' | 'desc';
export type CategoryFilterValue = number | 'transfer' | 'investment';

export interface EnrichedTransaction {
    id: number;
    kind: TransactionKind;
    amountCents: number;
    purchaseDate: string;
    billingMonth: string;
    accountId: number;
    destinationAccountId: number | null;
    categoryId: number | null;
    paymentMethodId: number | null;
    counterparty: string | null;
    notes: string | null;
    installmentGroupId: number | null;
    installmentNumber: number | null;
    investmentMovementId: number | null;
    investmentId: number | null;
    investmentName: string | null;
    investmentMovementType: 'contribution' | 'redemption' | null;
    createdAt: string;
}

export interface TransactionFilters {
    year?: number | undefined;
    month?: number | undefined;
    accountId?: number | undefined;
    categoryId?: CategoryFilterValue | undefined;
    paymentMethodId?: number | undefined;
    kind?: TransactionKind | undefined;
    billingMonth?: string | undefined;
    purchaseDate?: string | undefined;
    counterparty?: string | undefined;
    notes?: string | undefined;
    sortBy?: TransactionSortField | undefined;
    sortDir?: SortDirection | undefined;
}

export interface TransactionInput {
    kind: TransactionKind;
    amountCents: number;
    purchaseDate: string;
    billingMonth?: string | undefined;
    accountId: number;
    destinationAccountId?: number | null | undefined;
    categoryId?: number | null | undefined;
    paymentMethodId?: number | null | undefined;
    counterparty?: string | null | undefined;
    notes?: string | null | undefined;
    investmentId?: number | null | undefined;
    investmentMovementType?: 'contribution' | 'redemption' | null | undefined;
    closeAsset?: boolean | undefined;
}

export class DomainValidationError extends Error {
    statusCode: number;

    constructor(message: string, statusCode = 400) {
        super(message);
        this.name = 'DomainValidationError';
        this.statusCode = statusCode;
    }
}

/**
 * Adds a signed number of months to a YYYY-MM string.
 */
export function addMonthsToYearMonth(yearMonth: string, monthsToAdd: number): string {
    const [yearStr, monthStr] = yearMonth.split('-');
    const year = Number(yearStr);
    const monthIndex = Number(monthStr) - 1; // 0-based month

    const totalMonths = year * 12 + monthIndex + monthsToAdd;
    const targetYear = Math.floor(totalMonths / 12);
    const targetMonth = (totalMonths % 12) + 1;

    return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
}

/**
 * Adds a signed number of months to a YYYY-MM-DD date string,
 * clamping the day to the last valid day of the target month.
 */
export function addMonthsToDate(dateStr: string, monthsToAdd: number): string {
    const [yearStr, monthStr, dayStr] = dateStr.split('-');
    const day = Number(dayStr);
    const targetYearMonth = addMonthsToYearMonth(`${yearStr}-${monthStr}`, monthsToAdd);
    const [targetYearStr, targetMonthStr] = targetYearMonth.split('-');
    const targetYear = Number(targetYearStr);
    const targetMonth = Number(targetMonthStr);

    // Day 0 of the following month yields the last day of targetMonth
    const maxDaysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth, 0)).getUTCDate();
    const clampedDay = Math.min(day, maxDaysInTargetMonth);

    return `${targetYearMonth}-${String(clampedDay).padStart(2, '0')}`;
}

/**
 * Computes the credit card billing month (YYYY-MM) from purchaseDate and closing day.
 * - If closingDay is set and purchase day > closingDay -> purchaseDate + 2 months
 * - Otherwise -> purchaseDate + 1 month
 */
export function calculateCreditBillingMonth(
    purchaseDate: string,
    creditClosingDay: number | null | undefined,
): string {
    const baseYearMonth = purchaseDate.slice(0, 7);
    const purchaseDay = Number(purchaseDate.slice(8, 10));

    if (creditClosingDay != null && purchaseDay > creditClosingDay) {
        return addMonthsToYearMonth(baseYearMonth, 2);
    }

    return addMonthsToYearMonth(baseYearMonth, 1);
}

function selectEnrichedTransactionRows(whereClause?: SQL, orderByClauses?: SQL[]): EnrichedTransaction[] {
    const rows = db
        .select({
            id: transactions.id,
            kind: transactions.kind,
            amountCents: transactions.amountCents,
            purchaseDate: transactions.purchaseDate,
            billingMonth: transactions.billingMonth,
            accountId: transactions.accountId,
            destinationAccountId: transactions.destinationAccountId,
            categoryId: transactions.categoryId,
            paymentMethodId: transactions.paymentMethodId,
            counterparty: transactions.counterparty,
            notes: transactions.notes,
            installmentGroupId: transactions.installmentGroupId,
            installmentNumber: transactions.installmentNumber,
            investmentMovementId: transactions.investmentMovementId,
            investmentId: investmentMovements.investmentId,
            investmentName: investments.name,
            movementType: investmentMovements.type,
            createdAt: transactions.createdAt,
        })
        .from(transactions)
        .leftJoin(
            investmentMovements,
            eq(transactions.investmentMovementId, investmentMovements.id),
        )
        .leftJoin(investments, eq(investmentMovements.investmentId, investments.id))
        .where(whereClause)
        .orderBy(...(orderByClauses ?? [desc(transactions.id)]))
        .all();

    return rows.map((row) => ({
        id: row.id,
        kind: row.kind,
        amountCents: row.amountCents,
        purchaseDate: row.purchaseDate,
        billingMonth: row.billingMonth,
        accountId: row.accountId,
        destinationAccountId: row.destinationAccountId,
        categoryId: row.categoryId,
        paymentMethodId: row.paymentMethodId,
        counterparty: row.counterparty,
        notes: row.notes,
        installmentGroupId: row.installmentGroupId,
        installmentNumber: row.installmentNumber,
        investmentMovementId: row.investmentMovementId,
        investmentId: row.investmentId ?? null,
        investmentName: row.investmentName ?? null,
        investmentMovementType:
            row.movementType === 'contribution' || row.movementType === 'redemption'
                ? row.movementType
                : null,
        createdAt: row.createdAt,
    }));
}

function getEnrichedTransactionById(id: number): EnrichedTransaction | undefined {
    return selectEnrichedTransactionRows(eq(transactions.id, id))[0];
}

function getEnrichedTransactionByMovementId(movementId: number): EnrichedTransaction | undefined {
    return selectEnrichedTransactionRows(eq(transactions.investmentMovementId, movementId))[0];
}

/**
 * Validates that an investment asset's balance never drops below zero after a movement edit.
 */
function assertAssetBalanceNonNegative(
    assetId: number,
    overrideMovement?: {
        id: number;
        type: 'contribution' | 'redemption';
        amountCents: number;
        date: string;
        yearMonth: string;
    },
    excludeMovementId?: number,
): void {
    const asset = db.select().from(investments).where(eq(investments.id, assetId)).get();
    if (!asset) {
        throw new DomainValidationError('Ativo de investimento não encontrado.', 404);
    }

    const rawMovements = db
        .select()
        .from(investmentMovements)
        .where(eq(investmentMovements.investmentId, assetId))
        .all();

    const simulated = rawMovements
        .filter((m) => m.id !== excludeMovementId)
        .map((m) =>
            overrideMovement && m.id === overrideMovement.id
                ? {
                    id: m.id,
                    type: overrideMovement.type,
                    amountCents: overrideMovement.amountCents,
                    date: overrideMovement.date,
                    yearMonth: overrideMovement.yearMonth,
                }
                : {
                    id: m.id,
                    type: m.type,
                    amountCents: m.amountCents,
                    date: m.date,
                    yearMonth: m.yearMonth,
                },
        );

    simulated.sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        return a.id - b.id;
    });

    const resultingBalance = replayAssetBalance(asset.initialBalanceCents, simulated);
    if (resultingBalance < 0) {
        throw new DomainValidationError(
            'O saldo do investimento não pode ficar negativo após esta alteração.',
            400,
        );
    }
}

/**
 * Validates foreign keys and normalizes payload fields according to transaction kind
 * and credit card closing rules.
 */
function normalizeStandardTransactionPayload(input: TransactionInput) {
    const [sourceAccount] = db
        .select()
        .from(accounts)
        .where(eq(accounts.id, input.accountId))
        .all();

    if (!sourceAccount) {
        throw new DomainValidationError('Conta selecionada não encontrada.', 404);
    }

    const normalizedCounterparty = input.counterparty?.trim() || null;
    const normalizedNotes = input.notes?.trim() || null;

    if (input.kind === 'transfer') {
        if (!input.destinationAccountId) {
            throw new DomainValidationError('Selecione a conta de destino para a transferência.', 400);
        }

        if (input.destinationAccountId === input.accountId) {
            throw new DomainValidationError('A conta de destino deve ser diferente da conta de origem.', 400);
        }

        const [destinationAccount] = db
            .select()
            .from(accounts)
            .where(eq(accounts.id, input.destinationAccountId))
            .all();

        if (!destinationAccount) {
            throw new DomainValidationError('Conta de destino não encontrada.', 404);
        }

        return {
            kind: 'transfer' as const,
            amountCents: input.amountCents,
            purchaseDate: input.purchaseDate,
            billingMonth: input.billingMonth ?? input.purchaseDate.slice(0, 7),
            accountId: input.accountId,
            destinationAccountId: input.destinationAccountId,
            categoryId: null,
            paymentMethodId: null,
            counterparty: normalizedCounterparty,
            notes: normalizedNotes,
        };
    }

    if (input.categoryId != null) {
        const [category] = db
            .select()
            .from(categories)
            .where(eq(categories.id, input.categoryId))
            .all();

        if (!category) {
            throw new DomainValidationError('Categoria selecionada não encontrada.', 404);
        }
    }

    let isCreditPayment = false;
    if (input.paymentMethodId != null) {
        const [method] = db
            .select()
            .from(paymentMethods)
            .where(eq(paymentMethods.id, input.paymentMethodId))
            .all();

        if (!method) {
            throw new DomainValidationError('Forma de pagamento selecionada não encontrada.', 404);
        }

        isCreditPayment = method.isCredit === 1;
    }

    const resolvedBillingMonth =
        input.billingMonth ??
        (isCreditPayment
            ? calculateCreditBillingMonth(input.purchaseDate, sourceAccount.creditClosingDay)
            : input.purchaseDate.slice(0, 7));

    return {
        kind: input.kind === 'income' ? ('income' as const) : ('expense' as const),
        amountCents: input.amountCents,
        purchaseDate: input.purchaseDate,
        billingMonth: resolvedBillingMonth,
        accountId: input.accountId,
        destinationAccountId: null,
        categoryId: input.categoryId ?? null,
        paymentMethodId: input.paymentMethodId ?? null,
        counterparty: normalizedCounterparty,
        notes: normalizedNotes,
    };
}

/**
 * Lists transactions matching all combinable filter criteria and sort parameters.
 */
export function listTransactions(filters: TransactionFilters): EnrichedTransaction[] {
    const conditions: SQL[] = [];

    if (filters.year != null) {
        const yearPrefix = `${String(filters.year).padStart(4, '0')}-%`;
        conditions.push(sql`${transactions.billingMonth} LIKE ${yearPrefix}`);
    }

    if (filters.month != null) {
        const monthSuffix = `%-${String(filters.month).padStart(2, '0')}`;
        conditions.push(sql`${transactions.billingMonth} LIKE ${monthSuffix}`);
    }

    if (filters.accountId != null) {
        const accountCondition = or(
            eq(transactions.accountId, filters.accountId),
            eq(transactions.destinationAccountId, filters.accountId),
        );
        if (accountCondition) {
            conditions.push(accountCondition);
        }
    }

    if (filters.categoryId === 'transfer') {
        conditions.push(eq(transactions.kind, 'transfer'));
    } else if (filters.categoryId === 'investment') {
        conditions.push(eq(transactions.kind, 'investment'));
    } else if (filters.categoryId != null) {
        conditions.push(eq(transactions.categoryId, filters.categoryId));
    }

    if (filters.paymentMethodId != null) {
        conditions.push(eq(transactions.paymentMethodId, filters.paymentMethodId));
    }

    if (filters.kind != null) {
        conditions.push(eq(transactions.kind, filters.kind));
    }

    if (filters.billingMonth) {
        conditions.push(eq(transactions.billingMonth, filters.billingMonth));
    }

    if (filters.purchaseDate) {
        conditions.push(eq(transactions.purchaseDate, filters.purchaseDate));
    }

    if (filters.counterparty?.trim()) {
        const pattern = `%${filters.counterparty.trim().toLowerCase()}%`;
        conditions.push(sql`LOWER(COALESCE(${transactions.counterparty}, '')) LIKE ${pattern}`);
    }

    if (filters.notes?.trim()) {
        const pattern = `%${filters.notes.trim().toLowerCase()}%`;
        conditions.push(sql`LOWER(COALESCE(${transactions.notes}, '')) LIKE ${pattern}`);
    }

    const sortDirection = filters.sortDir === 'asc' ? asc : desc;
    const sortField = filters.sortBy ?? 'purchaseDate';

    const orderByClauses = (() => {
        switch (sortField) {
            case 'billingMonth':
                return [sortDirection(transactions.billingMonth), desc(transactions.purchaseDate), desc(transactions.id)];
            case 'counterparty':
                return [
                    sortDirection(sql`LOWER(COALESCE(${transactions.counterparty}, ''))`),
                    desc(transactions.purchaseDate),
                    desc(transactions.id),
                ];
            case 'amountCents':
                return [sortDirection(transactions.amountCents), desc(transactions.purchaseDate), desc(transactions.id)];
            case 'purchaseDate':
            default:
                return [sortDirection(transactions.purchaseDate), desc(transactions.id)];
        }
    })();

    return selectEnrichedTransactionRows(
        conditions.length > 0 ? and(...conditions) : undefined,
        orderByClauses,
    );
}

/**
 * Returns distinct non-empty counterparty names for autocomplete suggestions.
 */
export function listCounterparties(search?: string): string[] {
    const conditions: SQL[] = [
        isNotNull(transactions.counterparty),
        ne(sql`TRIM(${transactions.counterparty})`, ''),
    ];

    if (search?.trim()) {
        const pattern = `%${search.trim().toLowerCase()}%`;
        conditions.push(sql`LOWER(${transactions.counterparty}) LIKE ${pattern}`);
    }

    const rows = db
        .selectDistinct({ counterparty: transactions.counterparty })
        .from(transactions)
        .where(and(...conditions))
        .orderBy(asc(sql`LOWER(${transactions.counterparty})`))
        .limit(50)
        .all();

    return rows
        .map((row) => row.counterparty)
        .filter((value): value is string => value !== null && value.trim().length > 0);
}

/**
 * Creates a single transaction (income, expense, single-entry transfer, or linked investment movement).
 */
export function createTransaction(input: TransactionInput): EnrichedTransaction {
    if (input.kind === 'investment') {
        if (!input.investmentId) {
            throw new DomainValidationError('Selecione um ativo de investimento.', 400);
        }
        if (
            input.investmentMovementType !== 'contribution' &&
            input.investmentMovementType !== 'redemption'
        ) {
            throw new DomainValidationError(
                'Informe o tipo da movimentação de investimento (aporte ou resgate).',
                400,
            );
        }

        const updatedAsset = recordInvestmentMovement(input.investmentId, {
            type: input.investmentMovementType,
            amountCents: input.amountCents,
            date: input.purchaseDate,
            yearMonth: input.billingMonth ?? input.purchaseDate.slice(0, 7),
            accountId: input.accountId,
            closeAsset: input.closeAsset,
            notes: input.notes,
        });

        const latestMovement = updatedAsset.movements[0];
        const createdEnriched = latestMovement
            ? getEnrichedTransactionByMovementId(latestMovement.id)
            : undefined;

        if (!createdEnriched) {
            throw new DomainValidationError('Erro ao recuperar lançamento de investimento criado.', 500);
        }

        return createdEnriched;
    }

    const normalized = normalizeStandardTransactionPayload(input);
    const now = new Date().toISOString();

    const [created] = db
        .insert(transactions)
        .values({
            ...normalized,
            installmentGroupId: null,
            installmentNumber: null,
            investmentMovementId: null,
            createdAt: now,
        })
        .returning({ id: transactions.id })
        .all();

    if (!created) {
        throw new DomainValidationError('Erro ao criar lançamento.', 500);
    }

    const enriched = getEnrichedTransactionById(created.id);
    if (!enriched) {
        throw new DomainValidationError('Erro ao recuperar lançamento criado.', 500);
    }

    return enriched;
}

/**
 * Updates an existing transaction by ID, keeping linked investment_movements in sync.
 */
export function updateTransaction(id: number, input: TransactionInput): EnrichedTransaction {
    const existing = getEnrichedTransactionById(id);

    if (!existing) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    if (existing.kind === 'investment') {
        if (input.kind !== 'investment') {
            throw new DomainValidationError(
                'Não é possível alterar o tipo de um lançamento de investimento.',
                400,
            );
        }

        if (existing.investmentMovementId == null) {
            throw new DomainValidationError(
                'Movimentação de investimento vinculada não encontrada.',
                404,
            );
        }

        const existingMovement = db
            .select()
            .from(investmentMovements)
            .where(eq(investmentMovements.id, existing.investmentMovementId))
            .get();

        if (!existingMovement) {
            throw new DomainValidationError(
                'Movimentação de investimento vinculada não encontrada.',
                404,
            );
        }

        const targetAccount = db
            .select({ id: accounts.id })
            .from(accounts)
            .where(eq(accounts.id, input.accountId))
            .get();

        if (!targetAccount) {
            throw new DomainValidationError('Conta bancária selecionada não encontrada.', 404);
        }

        const targetAssetId = input.investmentId ?? existingMovement.investmentId;
        const targetAsset = db
            .select()
            .from(investments)
            .where(eq(investments.id, targetAssetId))
            .get();

        if (!targetAsset) {
            throw new DomainValidationError('Ativo de investimento não encontrado.', 404);
        }

        if (targetAssetId !== existingMovement.investmentId && targetAsset.status === 'closed') {
            throw new DomainValidationError(
                'Não é possível vincular movimentação a um ativo encerrado.',
                400,
            );
        }

        const nextMovementType =
            input.investmentMovementType ??
            (existingMovement.type === 'redemption' ? 'redemption' : 'contribution');

        const resolvedYearMonth = input.billingMonth ?? input.purchaseDate.slice(0, 7);
        const normalizedNotes = input.notes?.trim() || null;

        if (targetAssetId === existingMovement.investmentId) {
            assertAssetBalanceNonNegative(targetAssetId, {
                id: existingMovement.id,
                type: nextMovementType,
                amountCents: input.amountCents,
                date: input.purchaseDate,
                yearMonth: resolvedYearMonth,
            });
        } else {
            assertAssetBalanceNonNegative(
                existingMovement.investmentId,
                undefined,
                existingMovement.id,
            );
            const targetEnriched = db
                .select()
                .from(investmentMovements)
                .where(eq(investmentMovements.investmentId, targetAssetId))
                .all();
            const simulatedTarget = [
                ...targetEnriched.map((m) => ({
                    id: m.id,
                    type: m.type,
                    amountCents: m.amountCents,
                    date: m.date,
                    yearMonth: m.yearMonth,
                })),
                {
                    id: Number.MAX_SAFE_INTEGER,
                    type: nextMovementType,
                    amountCents: input.amountCents,
                    date: input.purchaseDate,
                    yearMonth: resolvedYearMonth,
                },
            ].sort((a, b) => (a.date !== b.date ? a.date.localeCompare(b.date) : a.id - b.id));

            if (replayAssetBalance(targetAsset.initialBalanceCents, simulatedTarget) < 0) {
                throw new DomainValidationError(
                    'O valor do resgate não pode ser maior que o saldo atual do investimento.',
                    400,
                );
            }
        }

        withTransaction(() => {
            db.update(investmentMovements)
                .set({
                    investmentId: targetAssetId,
                    type: nextMovementType,
                    amountCents: input.amountCents,
                    date: input.purchaseDate,
                    yearMonth: resolvedYearMonth,
                    accountId: input.accountId,
                    notes: normalizedNotes,
                })
                .where(eq(investmentMovements.id, existingMovement.id))
                .run();

            db.update(transactions)
                .set({
                    amountCents: input.amountCents,
                    purchaseDate: input.purchaseDate,
                    billingMonth: resolvedYearMonth,
                    accountId: input.accountId,
                    counterparty: targetAsset.name,
                    notes: normalizedNotes,
                })
                .where(eq(transactions.id, id))
                .run();

            if (nextMovementType === 'redemption' && input.closeAsset) {
                db.update(investments)
                    .set({ status: 'closed' })
                    .where(eq(investments.id, targetAssetId))
                    .run();
            }
        });

        return getEnrichedTransactionById(id)!;
    }

    if (input.kind === 'investment') {
        throw new DomainValidationError(
            'Não é possível converter um lançamento comum em movimentação de investimento.',
            400,
        );
    }

    const normalized = normalizeStandardTransactionPayload(input);

    db.update(transactions)
        .set(normalized)
        .where(eq(transactions.id, id))
        .run();

    return getEnrichedTransactionById(id)!;
}

/**
 * Deletes a single transaction by ID (and deletes its linked investment_movement if applicable).
 */
export function deleteTransaction(id: number): EnrichedTransaction {
    const existing = getEnrichedTransactionById(id);

    if (!existing) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    withTransaction(() => {
        if (existing.kind === 'investment' && existing.investmentMovementId != null) {
            db.delete(investmentMovements)
                .where(eq(investmentMovements.id, existing.investmentMovementId))
                .run();
        }

        db.delete(transactions)
            .where(eq(transactions.id, id))
            .run();
    });

    return existing;
}

/**
 * Duplicates an existing transaction to the next calendar/billing month as a standalone entry.
 */
export function duplicateTransactionToNextMonth(id: number): EnrichedTransaction {
    const existing = getEnrichedTransactionById(id);

    if (!existing) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    const nextPurchaseDate = addMonthsToDate(existing.purchaseDate, 1);
    const nextBillingMonth = addMonthsToYearMonth(existing.billingMonth, 1);

    if (existing.kind === 'investment') {
        if (!existing.investmentId || !existing.investmentMovementType) {
            throw new DomainValidationError(
                'Não foi possível duplicar o lançamento de investimento sem ativo vinculado.',
                400,
            );
        }

        const updatedAsset = recordInvestmentMovement(existing.investmentId, {
            type: existing.investmentMovementType,
            amountCents: existing.amountCents,
            date: nextPurchaseDate,
            yearMonth: nextBillingMonth,
            accountId: existing.accountId,
            notes: existing.notes,
        });

        const latestMovement = updatedAsset.movements[0];
        const duplicatedEnriched = latestMovement
            ? getEnrichedTransactionByMovementId(latestMovement.id)
            : undefined;

        if (!duplicatedEnriched) {
            throw new DomainValidationError('Erro ao recuperar lançamento duplicado.', 500);
        }

        return duplicatedEnriched;
    }

    const now = new Date().toISOString();

    const [duplicated] = db
        .insert(transactions)
        .values({
            kind: existing.kind,
            amountCents: existing.amountCents,
            purchaseDate: nextPurchaseDate,
            billingMonth: nextBillingMonth,
            accountId: existing.accountId,
            destinationAccountId: existing.destinationAccountId,
            categoryId: existing.categoryId,
            paymentMethodId: existing.paymentMethodId,
            counterparty: existing.counterparty,
            notes: existing.notes,
            installmentGroupId: null,
            installmentNumber: null,
            investmentMovementId: null,
            createdAt: now,
        })
        .returning({ id: transactions.id })
        .all();

    if (!duplicated) {
        throw new DomainValidationError('Erro ao duplicar lançamento.', 500);
    }

    const enriched = getEnrichedTransactionById(duplicated.id);
    if (!enriched) {
        throw new DomainValidationError('Erro ao recuperar lançamento duplicado.', 500);
    }

    return enriched;
}