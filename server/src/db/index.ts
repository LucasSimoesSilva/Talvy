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
 * Ensures all 9 SQLite tables exist on server startup.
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
}