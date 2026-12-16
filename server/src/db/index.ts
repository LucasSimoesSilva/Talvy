import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/node-sqlite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const dataDir = path.resolve(__dirname, '../../../data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'talvy.db');
const sqlite = new DatabaseSync(dbPath);

// Enable WAL mode and foreign key constraints for integrity and performance
sqlite.exec('PRAGMA journal_mode = WAL;');
sqlite.exec('PRAGMA foreign_keys = ON;');

export const db = drizzle({ client: sqlite });

/**
 * Executes a synchronous callback inside an atomic SQLite transaction.
 */
export function withTransaction<T>(fn: () => T): T {
  sqlite.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    sqlite.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      sqlite.exec('ROLLBACK');
    } catch {
      // Ignore rollback errors if transaction was already aborted
    }
    throw error;
  }
}

/**
 * Ensures all 9 SQLite tables and incremental schema columns exist on server startup.
 * Safe to execute idempotently across restarts.
 */
export function runStartupMigrations(): void {
  sqlite.exec(`
    CREATE TABLE IF NOT EXISTS tracked_years (
      year INTEGER PRIMARY KEY,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS accounts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      initial_balance_cents INTEGER NOT NULL DEFAULT 0,
      initial_year INTEGER NOT NULL,
      credit_closing_day INTEGER,
      color TEXT NOT NULL DEFAULT '#6366f1',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      type TEXT NOT NULL,
      color TEXT NOT NULL DEFAULT '#64748b',
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS payment_methods (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_credit INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1
    );

    CREATE TABLE IF NOT EXISTS installment_groups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      description TEXT NOT NULL,
      total_amount_cents INTEGER NOT NULL,
      total_installments INTEGER NOT NULL,
      purchase_date TEXT NOT NULL,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      category_id INTEGER NOT NULL REFERENCES categories(id),
      payment_method_id INTEGER NOT NULL REFERENCES payment_methods(id),
      counterparty TEXT,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      purchase_date TEXT NOT NULL,
      billing_month TEXT NOT NULL,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      destination_account_id INTEGER REFERENCES accounts(id),
      category_id INTEGER REFERENCES categories(id),
      payment_method_id INTEGER REFERENCES payment_methods(id),
      counterparty TEXT,
      notes TEXT,
      installment_group_id INTEGER REFERENCES installment_groups(id) ON DELETE CASCADE,
      installment_number INTEGER,
      investment_movement_id INTEGER REFERENCES investment_movements(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS monthly_reconciliations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      year_month TEXT NOT NULL,
      expected_balance_cents INTEGER,
      notes TEXT,
      UNIQUE(account_id, year_month)
    );

    CREATE TABLE IF NOT EXISTS investments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      account_id INTEGER NOT NULL REFERENCES accounts(id),
      initial_contributed_cents INTEGER NOT NULL DEFAULT 0,
      initial_balance_cents INTEGER NOT NULL DEFAULT 0,
      start_date TEXT NOT NULL,
      maturity_date TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      notes TEXT
    );

    CREATE TABLE IF NOT EXISTS investment_movements (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      investment_id INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      date TEXT NOT NULL,
      year_month TEXT NOT NULL,
      account_id INTEGER REFERENCES accounts(id),
      notes TEXT
    );
  `);

  // Idempotent column migration for existing talvy.db databases
  const transactionColumns = sqlite
    .prepare('PRAGMA table_info(transactions)')
    .all() as Array<{ name: string }>;

  const hasInvestmentMovementId = transactionColumns.some(
    (col) => col.name === 'investment_movement_id',
  );

  if (!hasInvestmentMovementId) {
    sqlite.exec(`
      ALTER TABLE transactions
      ADD COLUMN investment_movement_id INTEGER REFERENCES investment_movements(id) ON DELETE CASCADE;
    `);
  }

  sqlite.exec(`
    CREATE INDEX IF NOT EXISTS transactions_investment_movement_idx
    ON transactions(investment_movement_id);
  `);

  // Idempotent backfill for pre-existing contribution/redemption movements without linked transactions
  sqlite.exec(`
    INSERT INTO transactions (
      kind,
      amount_cents,
      purchase_date,
      billing_month,
      account_id,
      destination_account_id,
      category_id,
      payment_method_id,
      counterparty,
      notes,
      installment_group_id,
      installment_number,
      investment_movement_id,
      created_at
    )
    SELECT
      'investment',
      im.amount_cents,
      im.date,
      im.year_month,
      COALESCE(im.account_id, i.account_id),
      NULL,
      NULL,
      NULL,
      i.name,
      im.notes,
      NULL,
      NULL,
      im.id,
      datetime('now')
    FROM investment_movements im
    INNER JOIN investments i ON i.id = im.investment_id
    WHERE im.type IN ('contribution', 'redemption')
      AND NOT EXISTS (
        SELECT 1 FROM transactions t WHERE t.investment_movement_id = im.id
      );
  `);
}