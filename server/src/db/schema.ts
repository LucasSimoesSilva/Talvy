import { sqliteTable, integer, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

export const trackedYears = sqliteTable('tracked_years', {
    year: integer('year').primaryKey(),
    createdAt: text('created_at').notNull(),
});

export const accounts = sqliteTable('accounts', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    type: text('type', { enum: ['checking', 'cash', 'savings'] }).notNull(),
    initialBalanceCents: integer('initial_balance_cents').notNull().default(0),
    initialYear: integer('initial_year').notNull(),
    creditClosingDay: integer('credit_closing_day'),
    color: text('color').notNull().default('#6366f1'),
    isActive: integer('is_active').notNull().default(1),
    createdAt: text('created_at').notNull(),
});

export const categories = sqliteTable('categories', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    type: text('type', { enum: ['expense', 'income', 'both'] }).notNull(),
    color: text('color').notNull().default('#64748b'),
    isActive: integer('is_active').notNull().default(1),
});

export const paymentMethods = sqliteTable('payment_methods', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    isCredit: integer('is_credit').notNull().default(0),
    isActive: integer('is_active').notNull().default(1),
});

export const installmentGroups = sqliteTable('installment_groups', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    description: text('description').notNull(),
    totalAmountCents: integer('total_amount_cents').notNull(),
    totalInstallments: integer('total_installments').notNull(),
    purchaseDate: text('purchase_date').notNull(),
    accountId: integer('account_id')
        .notNull()
        .references(() => accounts.id),
    categoryId: integer('category_id')
        .notNull()
        .references(() => categories.id),
    paymentMethodId: integer('payment_method_id')
        .notNull()
        .references(() => paymentMethods.id),
    counterparty: text('counterparty'),
    createdAt: text('created_at').notNull(),
});

export const transactions = sqliteTable('transactions', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    kind: text('kind', { enum: ['income', 'expense', 'transfer', 'investment'] }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    purchaseDate: text('purchase_date').notNull(),
    billingMonth: text('billing_month').notNull(),
    accountId: integer('account_id')
        .notNull()
        .references(() => accounts.id),
    destinationAccountId: integer('destination_account_id').references(() => accounts.id),
    categoryId: integer('category_id').references(() => categories.id),
    paymentMethodId: integer('payment_method_id').references(() => paymentMethods.id),
    counterparty: text('counterparty'),
    notes: text('notes'),
    installmentGroupId: integer('installment_group_id').references(() => installmentGroups.id, {
        onDelete: 'cascade',
    }),
    installmentNumber: integer('installment_number'),
    investmentMovementId: integer('investment_movement_id').references(() => investmentMovements.id, {
        onDelete: 'cascade',
    }),
    createdAt: text('created_at').notNull(),
});

export const monthlyReconciliations = sqliteTable(
    'monthly_reconciliations',
    {
        id: integer('id').primaryKey({ autoIncrement: true }),
        accountId: integer('account_id')
            .notNull()
            .references(() => accounts.id),
        yearMonth: text('year_month').notNull(),
        expectedBalanceCents: integer('expected_balance_cents'),
        notes: text('notes'),
    },
    (table) => [uniqueIndex('monthly_reconciliations_account_month_idx').on(table.accountId, table.yearMonth)]
);

export const investments = sqliteTable('investments', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    accountId: integer('account_id')
        .notNull()
        .references(() => accounts.id),
    initialContributedCents: integer('initial_contributed_cents').notNull().default(0),
    initialBalanceCents: integer('initial_balance_cents').notNull().default(0),
    startDate: text('start_date').notNull(),
    maturityDate: text('maturity_date'),
    status: text('status', { enum: ['active', 'closed'] })
        .notNull()
        .default('active'),
    notes: text('notes'),
});

export const investmentMovements = sqliteTable('investment_movements', {
    id: integer('id').primaryKey({ autoIncrement: true }),
    investmentId: integer('investment_id')
        .notNull()
        .references(() => investments.id, { onDelete: 'cascade' }),
    type: text('type', { enum: ['contribution', 'redemption', 'balance_update'] }).notNull(),
    amountCents: integer('amount_cents').notNull(),
    date: text('date').notNull(),
    yearMonth: text('year_month').notNull(),
    accountId: integer('account_id').references(() => accounts.id),
    notes: text('notes'),
});