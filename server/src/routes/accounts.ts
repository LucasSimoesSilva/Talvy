import type { FastifyInstance } from 'fastify';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { accounts } from '../db/schema.js';

const hexColorRegex = /^#[0-9a-fA-F]{6}$/;

const createAccountSchema = z.object({
  name: z.string().trim().min(1, 'O nome da conta é obrigatório.').max(60),
  type: z.enum(['checking', 'cash', 'savings'], {
    message: 'Tipo de conta inválido.',
  }),
  initialBalanceCents: z
    .number()
    .int('O saldo inicial deve ser um número inteiro em centavos.')
    .default(0),
  initialYear: z
    .number()
    .int('O ano inicial deve ser um número inteiro.')
    .min(2000, 'Ano inicial inválido.')
    .max(2100, 'Ano inicial inválido.'),
  creditClosingDay: z
    .number()
    .int()
    .min(1, 'O dia de fechamento deve ser entre 1 e 31.')
    .max(31, 'O dia de fechamento deve ser entre 1 e 31.')
    .nullable()
    .optional()
    .default(null),
  color: z
    .string()
    .regex(hexColorRegex, 'Cor hexadecimal inválida.')
    .default('#6366f1'),
});

const updateAccountSchema = z.object({
  name: z.string().trim().min(1, 'O nome da conta é obrigatório.').max(60).optional(),
  type: z
    .enum(['checking', 'cash', 'savings'], {
      message: 'Tipo de conta inválido.',
    })
    .optional(),
  initialBalanceCents: z
    .number()
    .int('O saldo inicial deve ser um número inteiro em centavos.')
    .optional(),
  initialYear: z
    .number()
    .int('O ano inicial deve ser um número inteiro.')
    .min(2000)
    .max(2100)
    .optional(),
  creditClosingDay: z
    .number()
    .int()
    .min(1, 'O dia de fechamento deve ser entre 1 e 31.')
    .max(31, 'O dia de fechamento deve ser entre 1 e 31.')
    .nullable()
    .optional(),
  color: z.string().regex(hexColorRegex, 'Cor hexadecimal inválida.').optional(),
  isActive: z.number().int().min(0).max(1).optional(),
});

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('ID de conta inválido.'),
});

export async function accountRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async () => {
    const rows = db
      .select()
      .from(accounts)
      .orderBy(desc(accounts.isActive), asc(accounts.id))
      .all();

    return rows;
  });

  app.post('/', async (request, reply) => {
    const payload = createAccountSchema.parse(request.body);
    const now = new Date().toISOString();

    const created = db
      .insert(accounts)
      .values({
        name: payload.name,
        type: payload.type,
        initialBalanceCents: payload.initialBalanceCents,
        initialYear: payload.initialYear,
        creditClosingDay: payload.creditClosingDay ?? null,
        color: payload.color,
        isActive: 1,
        createdAt: now,
      })
      .returning()
      .get();

    return reply.status(201).send(created);
  });

  app.put('/:id', async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const payload = updateAccountSchema.parse(request.body);

    const existing = db.select().from(accounts).where(eq(accounts.id, id)).get();
    if (!existing) {
      return reply.status(404).send({ message: 'Conta não encontrada.' });
    }

    const updated = db
      .update(accounts)
      .set(payload)
      .where(eq(accounts.id, id))
      .returning()
      .get();

    return updated;
  });
}