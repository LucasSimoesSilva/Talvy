import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { getDashboardSummary } from '../services/dashboard.service.js';

const dashboardQuerySchema = z.object({
  year: z.coerce
    .number()
    .int('O ano deve ser um número inteiro.')
    .min(2000, 'O ano mínimo permitido é 2000.')
    .max(2100, 'O ano máximo permitido é 2100.')
    .default(() => new Date().getFullYear()),
  month: z.coerce
    .number()
    .int('O mês deve ser um número inteiro.')
    .min(1, 'O mês deve estar entre 1 e 12.')
    .max(12, 'O mês deve estar entre 1 e 12.')
    .default(() => new Date().getMonth() + 1),
  basis: z.enum(['billingMonth', 'purchaseDate']).default('billingMonth'),
});

export async function dashboardRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async (request) => {
    const { year, month, basis } = dashboardQuerySchema.parse(request.query);
    return getDashboardSummary(year, month, basis);
  });
}