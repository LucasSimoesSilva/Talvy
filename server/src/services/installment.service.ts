import { asc, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../db/index.js';
import {
    accounts,
    categories,
    installmentGroups,
    paymentMethods,
    transactions,
} from '../db/schema.js';
import {
    addMonthsToDate,
    addMonthsToYearMonth,
    calculateCreditBillingMonth,
    DomainValidationError,
} from './transaction.service.js';

export interface CreateInstallmentGroupInput {
    description: string;
    totalAmountCents: number;
    totalInstallments: number;
    purchaseDate: string;
    startBillingMonth?: string | undefined;
    accountId: number;
    categoryId: number;
    paymentMethodId: number;
    counterparty?: string | null | undefined;
    notes?: string | null | undefined;
}

export interface UpdateInstallmentGroupInput {
    description?: string | undefined;
    counterparty?: string | null | undefined;
    accountId?: number | undefined;
    categoryId?: number | undefined;
    paymentMethodId?: number | undefined;
}

export interface InstallmentGroupWithProgress {
    id: number;
    description: string;
    totalAmountCents: number;
    totalInstallments: number;
    purchaseDate: string;
    accountId: number;
    categoryId: number;
    paymentMethodId: number;
    counterparty: string | null;
    createdAt: string;
    paidCount: number;
    remainingCount: number;
    paidAmountCents: number;
    remainingAmountCents: number;
    nextInstallmentAmountCents: number | null;
    nextBillingMonth: string | null;
    isCompleted: boolean;
    installments: Array<typeof transactions.$inferSelect>;
}

/**
 * Returns the current local year-month in YYYY-MM format.
 */
function getCurrentYearMonth(): string {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    return `${year}-${month}`;
}

/**
 * Splits totalAmountCents across N installments, placing any integer remainder
 * on the first installment (#1) so the sum matches totalAmountCents to the exact cent.
 */
export function splitInstallmentAmounts(totalAmountCents: number, totalInstallments: number): number[] {
    if (totalInstallments < 2) {
        throw new DomainValidationError('O parcelamento deve ter pelo menos 2 parcelas.', 400);
    }

    if (totalAmountCents < totalInstallments) {
        throw new DomainValidationError(
            'O valor total deve ser maior ou igual ao número de parcelas (mínimo R$ 0,01 por parcela).',
            400,
        );
    }

    const baseAmountCents = Math.floor(totalAmountCents / totalInstallments);
    const remainderCents = totalAmountCents % totalInstallments;

    return Array.from({ length: totalInstallments }, (_, index) =>
        index === 0 ? baseAmountCents + remainderCents : baseAmountCents,
    );
}

/**
 * Enriches an installment group row with its ordered child transactions
 * and paid/remaining progress counters based on the current billing month.
 */
function buildGroupProgress(
    group: typeof installmentGroups.$inferSelect,
    groupTransactions: Array<typeof transactions.$inferSelect>,
    currentYearMonth: string,
): InstallmentGroupWithProgress {
    const orderedInstallments = [...groupTransactions].sort(
        (a, b) => (a.installmentNumber ?? 0) - (b.installmentNumber ?? 0) || a.id - b.id,
    );

    let paidCount = 0;
    let paidAmountCents = 0;
    let remainingCount = 0;
    let remainingAmountCents = 0;
    let nextInstallment: typeof transactions.$inferSelect | null = null;

    for (const item of orderedInstallments) {
        if (item.billingMonth <= currentYearMonth) {
            paidCount += 1;
            paidAmountCents += item.amountCents;
        } else {
            remainingCount += 1;
            remainingAmountCents += item.amountCents;
            if (!nextInstallment) {
                nextInstallment = item;
            }
        }
    }

    return {
        ...group,
        paidCount,
        remainingCount,
        paidAmountCents,
        remainingAmountCents,
        nextInstallmentAmountCents: nextInstallment?.amountCents ?? null,
        nextBillingMonth: nextInstallment?.billingMonth ?? null,
        isCompleted: remainingCount === 0,
        installments: orderedInstallments,
    };
}

/**
 * Lists all installment groups with their linked transactions and progress metrics.
 */
export function listInstallmentGroups(): InstallmentGroupWithProgress[] {
    const groups = db
        .select()
        .from(installmentGroups)
        .orderBy(desc(installmentGroups.purchaseDate), desc(installmentGroups.id))
        .all();

    if (groups.length === 0) {
        return [];
    }

    const groupIds = groups.map((group) => group.id);
    const childTransactions = db
        .select()
        .from(transactions)
        .where(inArray(transactions.installmentGroupId, groupIds))
        .orderBy(asc(transactions.installmentNumber), asc(transactions.id))
        .all();

    const transactionsByGroup = new Map<number, Array<typeof transactions.$inferSelect>>();
    for (const tx of childTransactions) {
        if (tx.installmentGroupId == null) continue;
        const list = transactionsByGroup.get(tx.installmentGroupId) ?? [];
        list.push(tx);
        transactionsByGroup.set(tx.installmentGroupId, list);
    }

    const currentYearMonth = getCurrentYearMonth();

    return groups.map((group) =>
        buildGroupProgress(group, transactionsByGroup.get(group.id) ?? [], currentYearMonth),
    );
}

/**
 * Retrieves a single installment group with progress details by ID.
 */
export function getInstallmentGroupById(id: number): InstallmentGroupWithProgress {
    const [group] = db
        .select()
        .from(installmentGroups)
        .where(eq(installmentGroups.id, id))
        .all();

    if (!group) {
        throw new DomainValidationError('Parcelamento não encontrado.', 404);
    }

    const childTransactions = db
        .select()
        .from(transactions)
        .where(eq(transactions.installmentGroupId, id))
        .orderBy(asc(transactions.installmentNumber), asc(transactions.id))
        .all();

    return buildGroupProgress(group, childTransactions, getCurrentYearMonth());
}

/**
 * Creates an installment_group parent record and N linked expense transactions
 * across consecutive billing months with exact cent remainder handling on #1.
 */
export function createInstallmentGroup(input: CreateInstallmentGroupInput): InstallmentGroupWithProgress {
    const trimmedDescription = input.description.trim();
    if (!trimmedDescription) {
        throw new DomainValidationError('Informe a descrição do parcelamento.', 400);
    }

    const [account] = db
        .select()
        .from(accounts)
        .where(eq(accounts.id, input.accountId))
        .all();

    if (!account) {
        throw new DomainValidationError('Conta selecionada não encontrada.', 404);
    }

    const [category] = db
        .select()
        .from(categories)
        .where(eq(categories.id, input.categoryId))
        .all();

    if (!category) {
        throw new DomainValidationError('Categoria selecionada não encontrada.', 404);
    }

    const [method] = db
        .select()
        .from(paymentMethods)
        .where(eq(paymentMethods.id, input.paymentMethodId))
        .all();

    if (!method) {
        throw new DomainValidationError('Forma de pagamento selecionada não encontrada.', 404);
    }

    const installmentAmounts = splitInstallmentAmounts(input.totalAmountCents, input.totalInstallments);
    const firstBillingMonth =
        input.startBillingMonth ??
        (method.isCredit === 1
            ? calculateCreditBillingMonth(input.purchaseDate, account.creditClosingDay)
            : input.purchaseDate.slice(0, 7));

    const normalizedCounterparty = input.counterparty?.trim() || null;
    const normalizedNotes = input.notes?.trim() || null;
    const now = new Date().toISOString();

    const [createdGroup] = db
        .insert(installmentGroups)
        .values({
            description: trimmedDescription,
            totalAmountCents: input.totalAmountCents,
            totalInstallments: input.totalInstallments,
            purchaseDate: input.purchaseDate,
            accountId: input.accountId,
            categoryId: input.categoryId,
            paymentMethodId: input.paymentMethodId,
            counterparty: normalizedCounterparty,
            createdAt: now,
        })
        .returning()
        .all();

    if (!createdGroup) {
        throw new Error('Failed to create installment group.');
    }

    const createdInstallments: Array<typeof transactions.$inferSelect> = [];

    for (let index = 0; index < input.totalInstallments; index += 1) {
        const installmentNumber = index + 1;
        const installmentLabel = `${trimmedDescription} (${installmentNumber}/${input.totalInstallments})`;
        const composedNotes = normalizedNotes
            ? `${installmentLabel} • ${normalizedNotes}`
            : installmentLabel;

        const [createdTx] = db
            .insert(transactions)
            .values({
                kind: 'expense',
                amountCents: installmentAmounts[index]!,
                purchaseDate: addMonthsToDate(input.purchaseDate, index),
                billingMonth: addMonthsToYearMonth(firstBillingMonth, index),
                accountId: input.accountId,
                destinationAccountId: null,
                categoryId: input.categoryId,
                paymentMethodId: input.paymentMethodId,
                counterparty: normalizedCounterparty,
                notes: composedNotes,
                installmentGroupId: createdGroup.id,
                installmentNumber,
                createdAt: now,
            })
            .returning()
            .all();

        if (createdTx) {
            createdInstallments.push(createdTx);
        }
    }

    return buildGroupProgress(createdGroup, createdInstallments, getCurrentYearMonth());
}

/**
 * Updates metadata on an installment group and propagates shared changes
 * (account, category, payment method, counterparty) to its child transactions.
 */
export function updateInstallmentGroup(
    id: number,
    input: UpdateInstallmentGroupInput,
): InstallmentGroupWithProgress {
    const [existing] = db
        .select()
        .from(installmentGroups)
        .where(eq(installmentGroups.id, id))
        .all();

    if (!existing) {
        throw new DomainValidationError('Parcelamento não encontrado.', 404);
    }

    if (input.accountId != null) {
        const [account] = db
            .select()
            .from(accounts)
            .where(eq(accounts.id, input.accountId))
            .all();

        if (!account) {
            throw new DomainValidationError('Conta selecionada não encontrada.', 404);
        }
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

    if (input.paymentMethodId != null) {
        const [method] = db
            .select()
            .from(paymentMethods)
            .where(eq(paymentMethods.id, input.paymentMethodId))
            .all();

        if (!method) {
            throw new DomainValidationError('Forma de pagamento selecionada não encontrada.', 404);
        }
    }

    const nextDescription =
        input.description !== undefined ? input.description.trim() : existing.description;

    if (!nextDescription) {
        throw new DomainValidationError('Informe a descrição do parcelamento.', 400);
    }

    const nextCounterparty =
        input.counterparty !== undefined
            ? input.counterparty?.trim() || null
            : existing.counterparty;

    const nextAccountId = input.accountId ?? existing.accountId;
    const nextCategoryId = input.categoryId ?? existing.categoryId;
    const nextPaymentMethodId = input.paymentMethodId ?? existing.paymentMethodId;

    db.update(installmentGroups)
        .set({
            description: nextDescription,
            counterparty: nextCounterparty,
            accountId: nextAccountId,
            categoryId: nextCategoryId,
            paymentMethodId: nextPaymentMethodId,
        })
        .where(eq(installmentGroups.id, id))
        .run();

    db.update(transactions)
        .set({
            counterparty: nextCounterparty,
            accountId: nextAccountId,
            categoryId: nextCategoryId,
            paymentMethodId: nextPaymentMethodId,
        })
        .where(eq(transactions.installmentGroupId, id))
        .run();

    return getInstallmentGroupById(id);
}

/**
 * Deletes an installment group and cascades deletion to all linked transactions.
 */
export function deleteInstallmentGroup(id: number) {
    const [deleted] = db
        .delete(installmentGroups)
        .where(eq(installmentGroups.id, id))
        .returning()
        .all();

    if (!deleted) {
        throw new DomainValidationError('Parcelamento não encontrado.', 404);
    }

    return deleted;
}