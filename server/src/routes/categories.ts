import type { FastifyInstance } from 'fastify';
import { asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../db/index.js';
import { categories } from '../db/schema.js';

const hexColorRegex = /^#[0-9a-fA-F]{6}$/;

const createCategorySchema = z.object({
  name: z.string().trim().min(1, 'O nome da categoria é obrigatório.').max(60),
  type: z.enum(['expense', 'income', 'both'], {
    message: 'Tipo de categoria inválido.',
  }),
  color: z
    .string()
    .regex(hexColorRegex, 'Cor hexadecimal inválida.')
    .default('#64748b'),
});

const updateCategorySchema = z.object({
  name: z.string().trim().min(1, 'O nome da categoria é obrigatório.').max(60).optional(),
  type: z
    .enum(['expense', 'income', 'both'], {
      message: 'Tipo de categoria inválido.',
    })
    .optional(),
  color: z.string().regex(hexColorRegex, 'Cor hexadecimal inválida.').optional(),
  isActive: z.number().int().min(0).max(1).optional(),
});

const idParamSchema = z.object({
  id: z.coerce.number().int().positive('ID de categoria inválido.'),
});

export async function categoryRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async () => {
    const rows = db
      .select()
      .from(categories)
      .orderBy(desc(categories.isActive), asc(categories.name))
      .all();

    return rows;
  });

  app.post('/', async (request, reply) => {
    const payload = createCategorySchema.parse(request.body);

    const created = db
      .insert(categories)
      .values({
        name: payload.name,
        type: payload.type,
        color: payload.color,
        isActive: 1,
      })
      .returning()
      .get();

    return reply.status(201).send(created);
  });

  app.put('/:id', async (request, reply) => {
    const { id } = idParamSchema.parse(request.params);
    const payload = updateCategorySchema.parse(request.body);

    const existing = db.select().from(categories).where(eq(categories.id, id)).get();
    if (!existing) {
      return reply.status(404).send({ message: 'Categoria não encontrada.' });
    }

    const updated = db
      .update(categories)
      .set(payload)
      .where(eq(categories.id, id))
      .returning()
      .get();

    return updated;
  });
}