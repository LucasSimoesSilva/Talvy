import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  createInvestment,
  deleteInvestmentMovement,
  listInvestments,
  recordInvestmentMovement,
  updateInvestment,
} from '../services/investment.service.js';

const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;
const yearMonthRegex = /^\d{4}-(0[1-9]|1[0-2])$/;

const listInvestmentsQuerySchema = z.object({
  year: z.coerce.number().int().min(2000).max(2100).optional(),
  month: z.coerce.number().int().min(1).max(12).optional(),
  yearMonth: z
    .string()
    .regex(yearMonthRegex, 'O mês de referência deve estar no formato AAAA-MM.')
    .optional(),
});

const idParamsSchema = z.object({
  id: z.coerce.number().int().positive('ID de investimento inválido.'),
});

const movementParamsSchema = z.object({
  id: z.coerce.number().int().positive('ID de investimento inválido.'),
  movementId: z.coerce.number().int().positive('ID de movimentação inválido.'),
});

const createInvestmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'Informe o nome do investimento.')
    .max(120, 'O nome do investimento deve ter no máximo 120 caracteres.'),
  accountId: z.number().int().positive('Selecione uma conta bancária válida.'),
  initialContributedCents: z
    .number()
    .int('O valor aportado inicial deve ser em centavos inteiros.')
    .min(0, 'O valor aportado inicial não pode ser negativo.')
    .optional(),
  initialBalanceCents: z
    .number()
    .int('O saldo inicial deve ser em centavos inteiros.')
    .min(0, 'O saldo inicial não pode ser negativo.')
    .optional(),
  startDate: z
    .string()
    .regex(isoDateRegex, 'A data de início deve estar no formato AAAA-MM-DD.'),
  maturityDate: z.string().max(60).nullable().optional(),
  notes: z.string().max(500).nullable().optional(),
});

const updateInvestmentSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'O nome do investimento não pode ficar vazio.')
    .max(120, 'O nome do investimento deve ter no máximo 120 caracteres.')
    .optional(),
  accountId: z.number().int().positive('Selecione uma conta bancária válida.').optional(),
  initialContributedCents: z
    .number()
    .int('O valor aportado inicial deve ser em centavos inteiros.')
    .min(0, 'O valor aportado inicial não pode ser negativo.')
    .optional(),
  initialBalanceCents: z
    .number()
    .int('O saldo inicial deve ser em centavos inteiros.')
    .min(0, 'O saldo inicial não pode ser negativo.')
    .optional(),
  startDate: z
    .string()
    .regex(isoDateRegex, 'A data de início deve estar no formato AAAA-MM-DD.')
    .optional(),
  maturityDate: z.string().max(60).nullable().optional(),
  status: z.enum(['active', 'closed']).optional(),
  notes: z.string().max(500).nullable().optional(),
});

const recordMovementSchema = z.object({
  type: z.enum(['contribution', 'redemption', 'balance_update']),
  amountCents: z
    .number()
    .int('O valor deve ser informado em centavos inteiros.')
    .min(0, 'O valor não pode ser negativo.'),
  date: z
    .string()
    .regex(isoDateRegex, 'A data da movimentação deve estar no formato AAAA-MM-DD.'),
  yearMonth: z
    .string()
    .regex(yearMonthRegex, 'O mês de referência deve estar no formato AAAA-MM.')
    .optional(),
  accountId: z.number().int().positive().nullable().optional(),
  closeAsset: z.boolean().optional(),
  notes: z.string().max(500).nullable().optional(),
});

export async function investmentRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (request) => {
    const query = listInvestmentsQuerySchema.parse(request.query);

    let targetYearMonth = query.yearMonth;
    if (!targetYearMonth && query.year !== undefined && query.month !== undefined) {
      targetYearMonth = `${query.year}-${String(query.month).padStart(2, '0')}`;
    }

    return listInvestments(targetYearMonth);
  });

  app.post('/', async (request, reply) => {
    const body = createInvestmentSchema.parse(request.body);
    const created = createInvestment(body);
    return reply.status(201).send(created);
  });

  app.put('/:id', async (request) => {
    const { id } = idParamsSchema.parse(request.params);
    const body = updateInvestmentSchema.parse(request.body);
    return updateInvestment(id, body);
  });

  app.post('/:id/movements', async (request, reply) => {
    const { id } = idParamsSchema.parse(request.params);
    const body = recordMovementSchema.parse(request.body);
    const updated = recordInvestmentMovement(id, body);
    return reply.status(201).send(updated);
  });

  app.delete('/:id/movements/:movementId', async (request) => {
    const { id, movementId } = movementParamsSchema.parse(request.params);
    return deleteInvestmentMovement(id, movementId);
  });
}