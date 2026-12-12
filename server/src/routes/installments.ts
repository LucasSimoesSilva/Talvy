import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
    createInstallmentGroup,
    deleteInstallmentGroup,
    getInstallmentGroupById,
    listInstallmentGroups,
    updateInstallmentGroup,
} from '../services/installment.service.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const yearMonthRegex = /^\d{4}-\d{2}$/;

const idParamSchema = z.object({
    id: z.coerce.number().int().positive(),
});

const createInstallmentBodySchema = z.object({
    description: z.string().trim().min(1).max(160),
    totalAmountCents: z.number().int().positive(),
    totalInstallments: z.number().int().min(2).max(120),
    purchaseDate: z.string().regex(isoDateRegex),
    startBillingMonth: z.string().regex(yearMonthRegex).optional(),
    accountId: z.number().int().positive(),
    categoryId: z.number().int().positive(),
    paymentMethodId: z.number().int().positive(),
    counterparty: z.string().max(160).nullable().optional(),
    notes: z.string().max(500).nullable().optional(),
});

const updateInstallmentBodySchema = z.object({
    description: z.string().trim().min(1).max(160).optional(),
    counterparty: z.string().max(160).nullable().optional(),
    accountId: z.number().int().positive().optional(),
    categoryId: z.number().int().positive().optional(),
    paymentMethodId: z.number().int().positive().optional(),
});

export async function installmentRoutes(app: FastifyInstance) {
    app.get('/', async () => {
        return listInstallmentGroups();
    });

    app.get('/:id', async (request) => {
        const { id } = idParamSchema.parse(request.params);
        return getInstallmentGroupById(id);
    });

    app.post('/', async (request, reply) => {
        const payload = createInstallmentBodySchema.parse(request.body);
        const created = createInstallmentGroup(payload);
        return reply.code(201).send(created);
    });

    app.patch('/:id', async (request) => {
        const { id } = idParamSchema.parse(request.params);
        const payload = updateInstallmentBodySchema.parse(request.body);
        return updateInstallmentGroup(id, payload);
    });

    app.delete('/:id', async (request) => {
        const { id } = idParamSchema.parse(request.params);
        return deleteInstallmentGroup(id);
    });
}