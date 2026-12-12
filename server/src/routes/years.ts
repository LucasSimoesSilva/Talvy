import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { db } from '../db/index.js';
import {
  accounts,
  investmentMovements,
  trackedYears,
  transactions,
} from '../db/schema.js';

const createYearSchema = z.object({
  year: z
    .number()
    .int('O ano deve ser um número inteiro.')
    .min(2000, 'O ano mínimo permitido é 2000.')
    .max(2100, 'O ano máximo permitido é 2100.'),
});

/**
 * Computes the sorted union of tracked years, account initial years,
 * transaction years, and investment movement years.
 */
function getAllDiscoveredYears(): number[] {
  const yearSet = new Set<number>();

  const persisted = db.select({ year: trackedYears.year }).from(trackedYears).all();
  for (const row of persisted) {
    yearSet.add(row.year);
  }

  const accountYears = db
    .select({ initialYear: accounts.initialYear })
    .from(accounts)
    .all();
  for (const row of accountYears) {
    yearSet.add(row.initialYear);
  }

  const txRows = db
    .select({
      billingMonth: transactions.billingMonth,
      purchaseDate: transactions.purchaseDate,
    })
    .from(transactions)
    .all();
  for (const row of txRows) {
    const billingYear = Number(row.billingMonth.slice(0, 4));
    const purchaseYear = Number(row.purchaseDate.slice(0, 4));
    if (!Number.isNaN(billingYear)) yearSet.add(billingYear);
    if (!Number.isNaN(purchaseYear)) yearSet.add(purchaseYear);
  }

  const movementRows = db
    .select({
      yearMonth: investmentMovements.yearMonth,
      date: investmentMovements.date,
    })
    .from(investmentMovements)
    .all();
  for (const row of movementRows) {
    const ymYear = Number(row.yearMonth.slice(0, 4));
    const dateYear = Number(row.date.slice(0, 4));
    if (!Number.isNaN(ymYear)) yearSet.add(ymYear);
    if (!Number.isNaN(dateYear)) yearSet.add(dateYear);
  }

  return Array.from(yearSet).sort((a, b) => a - b);
}

export async function yearRoutes(app: FastifyInstance): Promise<void> {
  app.get('/', async () => {
    return getAllDiscoveredYears();
  });

  app.post('/', async (request, reply) => {
    const { year } = createYearSchema.parse(request.body);
    const now = new Date().toISOString();

    db.insert(trackedYears)
      .values({ year, createdAt: now })
      .onConflictDoNothing()
      .run();

    const years = getAllDiscoveredYears();
    return reply.status(201).send({ year, years });
  });
}