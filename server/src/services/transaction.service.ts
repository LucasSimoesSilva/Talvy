import { and, asc, desc, eq, isNotNull, ne, or, sql, type SQL } from 'drizzle-orm';
import { db } from '../db/index.js';
import { accounts, categories, paymentMethods, transactions } from '../db/schema.js';

export type TransactionKind = 'income' | 'expense' | 'transfer';
export type TransactionSortField = 'purchaseDate' | 'billingMonth' | 'counterparty' | 'amountCents';
export type SortDirection = 'asc' | 'desc';
export type CategoryFilterValue = number | 'transfer';

export interface TransactionFilters {
    year?: number | undefined;
    month?: number | undefined;
    accountId?: number | undefined;
    categoryId?: number | 'transfer' | undefined;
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

/**
 * Validates foreign keys and normalizes payload fields according to transaction kind
 * and credit card closing rules.
 */
function normalizeTransactionPayload(input: TransactionInput) {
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
        kind: input.kind,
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
export function listTransactions(filters: TransactionFilters) {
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

    const query = db
        .select()
        .from(transactions)
        .where(conditions.length > 0 ? and(...conditions) : undefined)
        .orderBy(...orderByClauses);

    return query.all();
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
 * Creates a single transaction (income, expense, or single-entry transfer).
 */
export function createTransaction(input: TransactionInput) {
    const normalized = normalizeTransactionPayload(input);
    const now = new Date().toISOString();

    const [created] = db
        .insert(transactions)
        .values({
            ...normalized,
            installmentGroupId: null,
            installmentNumber: null,
            createdAt: now,
        })
        .returning()
        .all();

    return created;
}

/**
 * Updates an existing transaction by ID.
 */
export function updateTransaction(id: number, input: TransactionInput) {
    const [existing] = db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .all();

    if (!existing) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    const normalized = normalizeTransactionPayload(input);

    const [updated] = db
        .update(transactions)
        .set(normalized)
        .where(eq(transactions.id, id))
        .returning()
        .all();

    return updated;
}

/**
 * Deletes a single transaction by ID.
 */
export function deleteTransaction(id: number) {
    const [deleted] = db
        .delete(transactions)
        .where(eq(transactions.id, id))
        .returning()
        .all();

    if (!deleted) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    return deleted;
}

/**
 * Duplicates an existing transaction to the next calendar/billing month as a standalone entry.
 */
export function duplicateTransactionToNextMonth(id: number) {
    const [existing] = db
        .select()
        .from(transactions)
        .where(eq(transactions.id, id))
        .all();

    if (!existing) {
        throw new DomainValidationError('Lançamento não encontrado.', 404);
    }

    const nextPurchaseDate = addMonthsToDate(existing.purchaseDate, 1);
    const nextBillingMonth = addMonthsToYearMonth(existing.billingMonth, 1);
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
            createdAt: now,
        })
        .returning()
        .all();

    return duplicated;
}