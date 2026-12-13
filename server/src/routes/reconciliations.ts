import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import {
  getYearlyReconciliation,
  upsertMonthlyReconciliation,
} from '../services/reconciliation.service.js';

const getReconciliationsQuerySchema = z.object({
  year: z.coerce
    .number({ error: 'O ano informado deve ser numérico.' })
    .int('O ano deve ser um número inteiro.')
    .min(2000, 'O ano mínimo permitido é 2000.')
    .max(2100, 'O ano máximo permitido é 2100.')
    .default(() => new Date().getFullYear()),
});

const putReconciliationBodySchema = z.object({
  accountId: z
    .number({ error: 'Conta inválida.' })
    .int('Identificador da conta inválido.')
    .positive('Identificador da conta inválido.'),
  yearMonth: z
    .string({ error: 'O mês de referência é obrigatório.' })
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês de referência inválido. Use o formato AAAA-MM.'),
  expectedBalanceCents: z
    .number({ error: 'O saldo esperado deve ser um valor numérico em centavos.' })
    .int('O saldo esperado deve ser um número inteiro em centavos.')
    .nullable(),
  notes: z
    .string({ error: 'As observações devem ser um texto.' })
    .max(500, 'As observações devem ter no máximo 500 caracteres.')
    .nullable()
    .optional(),
});

export async function reconciliationRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (request) => {
    const query = getReconciliationsQuerySchema.parse(request.query);
    return getYearlyReconciliation(query.year);
  });

  app.put('/', async (request) => {
    const body = putReconciliationBodySchema.parse(request.body);
    return upsertMonthlyReconciliation({
      accountId: body.accountId,
      yearMonth: body.yearMonth,
      expectedBalanceCents: body.expectedBalanceCents,
      ...(body.notes !== undefined ? { notes: body.notes } : {}),
    });
  });
}