import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
    createTransaction,
    deleteTransaction,
    duplicateTransactionToNextMonth,
    listCounterparties,
    listTransactions,
    updateTransaction,
} from '../services/transaction.service.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const yearMonthRegex = /^\d{4}-\d{2}$/;

const idParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

const listQuerySchema = z.object({
    year: z.coerce.number().int().min(1900).max(2200).optional(),
    month: z.coerce.number().int().min(1).max(12).optional(),
    accountId: z.coerce.number().int().positive().optional(),
    categoryId: z
        .union([z.literal('transfer'), z.literal('investment'), z.coerce.number().int().positive()])
        .optional(),
    paymentMethodId: z.coerce.number().int().positive().optional(),
    kind: z.enum(['income', 'expense', 'transfer', 'investment']).optional(),
    billingMonth: z.string().regex(yearMonthRegex).optional(),
    purchaseDate: z.string().regex(isoDateRegex).optional(),
    counterparty: z.string().optional(),
    notes: z.string().optional(),
    sortBy: z.enum(['purchaseDate', 'billingMonth', 'counterparty', 'amountCents']).optional(),
    sortDir: z.enum(['asc', 'desc']).optional(),
});

const counterpartiesQuerySchema = z.object({
    search: z.string().optional(),
});

const transactionBodySchema = z
    .object({
        kind: z.enum(['income', 'expense', 'transfer', 'investment']),
        amountCents: z.number().int().positive(),
        purchaseDate: z.string().regex(isoDateRegex),
        billingMonth: z.string().regex(yearMonthRegex).optional(),
        accountId: z.number().int().positive(),
        destinationAccountId: z.number().int().positive().nullable().optional(),
        categoryId: z.number().int().positive().nullable().optional(),
        paymentMethodId: z.number().int().positive().nullable().optional(),
        counterparty: z.string().max(160).nullable().optional(),
        notes: z.string().max(500).nullable().optional(),
        investmentId: z.number().int().positive().nullable().optional(),
        investmentMovementType: z.enum(['contribution', 'redemption']).nullable().optional(),
        closeAsset: z.boolean().optional(),
    })
    .superRefine((data, ctx) => {
        if (data.kind === 'transfer') {
            if (!data.destinationAccountId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['destinationAccountId'],
                    message: 'Conta de destino obrigatória para transferências.',
                });
            } else if (data.destinationAccountId === data.accountId) {
                ctx.addIssue({
                    code: 'custom',
                    path: ['destinationAccountId'],
                    message: 'A conta de destino deve ser diferente da conta de origem.',
                });
            }
        }
    });

export async function transactionRoutes(app: FastifyInstance) {
    app.get('/', async (request) => {
        const filters = listQuerySchema.parse(request.query);
        return listTransactions(filters);
    });

    app.get('/counterparties', async (request) => {
        const { search } = counterpartiesQuerySchema.parse(request.query);
        return listCounterparties(search);
    });

    app.post('/', async (request, reply) => {
        const payload = transactionBodySchema.parse(request.body);
        const created = createTransaction(payload);
        return reply.code(201).send(created);
    });

    app.put('/:id', async (request) => {
        const { id } = idParamSchema.parse(request.params);
        const payload = transactionBodySchema.parse(request.body);
        return updateTransaction(id, payload);
    });

    app.delete('/:id', async (request) => {
        const { id } = idParamSchema.parse(request.params);
        return deleteTransaction(id);
    });

    app.post('/:id/duplicate-next-month', async (request, reply) => {
        const { id } = idParamSchema.parse(request.params);
        const duplicated = duplicateTransactionToNextMonth(id);
        return reply.code(201).send(duplicated);
    });
}