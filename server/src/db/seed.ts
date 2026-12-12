import { db } from './index.js';
import { trackedYears, accounts, categories, paymentMethods } from './schema.js';

const DEFAULT_YEAR = 2026;

const DEFAULT_ACCOUNTS: Array<{
  name: string;
  type: 'checking' | 'cash' | 'savings';
  initialBalanceCents: number;
  initialYear: number;
  color: string;
}> = [
  { name: 'BB', type: 'checking', initialBalanceCents: 0, initialYear: 2026, color: '#f59e0b' },
  { name: 'NUBANK', type: 'checking', initialBalanceCents: 0, initialYear: 2026, color: '#8b5cf6' },
  { name: 'INTER', type: 'checking', initialBalanceCents: 0, initialYear: 2026, color: '#f97316' },
  { name: 'FISICO', type: 'cash', initialBalanceCents: 0, initialYear: 2026, color: '#64748b' },
];

const DEFAULT_CATEGORIES: Array<{
  name: string;
  type: 'expense' | 'income' | 'both';
  color: string;
}> = [
  { name: 'Salário', type: 'income', color: '#10b981' },
  { name: 'Reembolso', type: 'both', color: '#06b6d4' },
  { name: 'Alimentos', type: 'expense', color: '#f59e0b' },
  { name: 'Refeição', type: 'expense', color: '#fb923c' },
  { name: 'Lanche', type: 'expense', color: '#eab308' },
  { name: 'Faculdade', type: 'expense', color: '#6366f1' },
  { name: 'Saúde', type: 'expense', color: '#f43f5e' },
  { name: 'Transporte', type: 'expense', color: '#0ea5e9' },
  { name: 'Lazer', type: 'expense', color: '#a855f7' },
  { name: 'Jogos', type: 'expense', color: '#8b5cf6' },
  { name: 'Internet', type: 'expense', color: '#3b82f6' },
  { name: 'Pessoal', type: 'expense', color: '#ec4899' },
  { name: 'Presente', type: 'expense', color: '#d946ef' },
  { name: 'Bebida', type: 'expense', color: '#14b8a6' },
  { name: 'Doação', type: 'expense', color: '#22c55e' },
  { name: 'Dívida', type: 'expense', color: '#ef4444' },
  { name: 'Empréstimo', type: 'expense', color: '#dc2626' },
  { name: 'Esporte', type: 'expense', color: '#84cc16' },
  { name: 'Doce', type: 'expense', color: '#f472b6' },
  { name: 'Cabelo', type: 'expense', color: '#78716c' },
];

const DEFAULT_PAYMENT_METHODS: Array<{
  name: string;
  isCredit: number;
}> = [
  { name: 'Pix', isCredit: 0 },
  { name: 'Débito', isCredit: 0 },
  { name: 'Crédito', isCredit: 1 },
  { name: 'Dinheiro', isCredit: 0 },
  { name: 'Boleto', isCredit: 0 },
  { name: 'Fatura', isCredit: 0 },
];

/**
 * Seeds default tracked year, accounts, categories, and payment methods.
 * Uses ON CONFLICT DO NOTHING so existing user edits are never overwritten.
 */
export function seedDatabase(): void {
  const now = new Date().toISOString();

  db.insert(trackedYears)
    .values({ year: DEFAULT_YEAR, createdAt: now })
    .onConflictDoNothing()
    .run();

  for (const account of DEFAULT_ACCOUNTS) {
    db.insert(accounts)
      .values({
        ...account,
        creditClosingDay: null,
        isActive: 1,
        createdAt: now,
      })
      .onConflictDoNothing()
      .run();
  }

  for (const category of DEFAULT_CATEGORIES) {
    db.insert(categories)
      .values({
        ...category,
        isActive: 1,
      })
      .onConflictDoNothing()
      .run();
  }

  for (const method of DEFAULT_PAYMENT_METHODS) {
    db.insert(paymentMethods)
      .values({
        ...method,
        isActive: 1,
      })
      .onConflictDoNothing()
      .run();
  }
}