import type { FastifyInstance } from 'fastify';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { paymentMethods } from '../db/schema.js';

const createPaymentMethodSchema = z.object({
  name: z.string().trim().min(1, 'O nome da forma de pagamento é obrigatório.').max(60),
  isCredit: z.number().int().min(0).max(1).default(0),
});

const updatePaymentMethodSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, 'O nome da forma de pagamento é obrigatório.')
    .max(60)
    .optional(),
  isCredit: z.number().int().min(0).max(1).optional(),
  isActive: z.number().int().min(0).max(1).optional(),
});

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('ID de forma de pagamento inválido.'),
});

export async function paymentMethodRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async () => {
    const rows = db
      .select()
      .from(paymentMethods)
      .orderBy(desc(paymentMethods.isActive), asc(paymentMethods.id))
      .all();

    return rows;
  });

  app.post('/', async (request, reply) => {
    const payload = createPaymentMethodSchema.parse(request.body);

    const created = db
      .insert(paymentMethods)
      .values({
        name: payload.name,
        isCredit: payload.isCredit,
        isActive: 1,
      })
      .returning()
      .get();

    return reply.status(201).send(created);
  });

  app.put('/:id', async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const payload = updatePaymentMethodSchema.parse(request.body);

    const existing = db
      .select()
      .from(paymentMethods)
      .where(eq(paymentMethods.id, id))
      .get();

    if (!existing) {
      return reply.status(404).send({ message: 'Forma de pagamento não encontrada.' });
    }

    const updated = db
      .update(paymentMethods)
      .set(payload)
      .where(eq(paymentMethods.id, id))
      .returning()
      .get();

    return updated;
  });
}