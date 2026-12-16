# SPEC.md — Talvy ("Talvy — Seu cofre de checagem bancária")

## 1. Project Overview & Goals
**Talvy** (from *tally* + *vault*) is a lightweight, local-first personal finance and bank reconciliation web application designed to replace multi-sheet Excel workbooks.

### Core Objectives
1. **Multi-Account Cashflow & Reconciliation:** Track balances across multiple bank accounts and physical cash, replicating the monthly reconciliation workflow (`Opening + Net Flow = Calculated Closing` vs. optional `Expected Balance` -> `CERTO` / `ERRADO` / `PENDENTE`) across all 12 months of any selected year.
2. **Distortion-Free Transfers & Investments:** Internal bank transfers and investment contributions/redemptions move money between balances without inflating monthly expenses or income metrics, and can be recorded directly from the unified transaction modal or inline in the portfolio table.
3. **Smart Credit Card, Future Entries & Installment Tracking:** Separate purchase date from billing month, support future/estimated entries with 1-click editing and duplication, and auto-generate linked monthly installments.
4. **Unified Investment Portfolio:** Link assets directly to bank accounts, track historical cost basis (`initialContributedCents` + new contributions) vs. current balance, support mid-month/month-end balance updates, partial redemptions, and full maturity closure (`active` vs. `closed`).
5. **100% Configurable Lookups:** Every dropdown option in the app (accounts/banks, categories, payment methods, tracked years) is user-managed in **Configurações** or the top bar—zero hardcoded lists.
6. **Cross-Platform & Local-First:** Runs locally via `localhost` on Windows, Linux (Pop!_OS), and macOS with zero native C++ build dependencies, storing all data in a single portable SQLite file (`data/talvy.db`).

---

## 2. Engineering Standards & Language Rules (MANDATORY)

### 2.1 Language Separation
* **User Interface (UI):** 100% **Portuguese (PT-BR)**. Every visible label, button, navigation item, modal, toast notification, validation error, chart tooltip, currency format (`R$ 1.234,56`), date format (`DD/MM/YYYY`), and month name (`Janeiro`–`Dezembro`) must be in natural Brazilian Portuguese. Do NOT add `i18n` libraries.
* **Codebase & Documentation:** 100% **English**. All file names, directory names, database tables, column names, TypeScript types/interfaces, variables, functions, API endpoints, inline comments (`// ...`), and `.md` docs must be written in English.

### 2.2 Git & Conventional Commits
All commits must follow the **Conventional Commits** specification in English:
* Format: `<type>(<scope>): <short imperative summary>`
* Allowed types: `feat`, `fix`, `refactor`, `style`, `perf`, `test`, `docs`, `chore`.
* **Commit Body Rule:** Whenever a commit introduces significant business logic, schema changes, or touches multiple files, it **must** include a detailed commit body separated by a blank line explaining *what* changed and *why*.

---

## 3. Tech Stack & Repository Architecture

### 3.1 Stack & Runtime Rules
* **Frontend (`client/`):** React 18+, Vite, TypeScript, **Tailwind CSS v4** (`@tailwindcss/vite` with `@import "tailwindcss";` and `@custom-variant dark (&:where(.dark, .dark *));` in `src/index.css` — no legacy `tailwind.config.js`), `shadcn/ui` (Radix primitives), Lucide Icons, Recharts, Google Fonts (`Inter` and `JetBrains Mono`).
* **Backend (`server/`):** Node.js (Node 26+), Fastify, TypeScript, Zod (request/response validation), `tsx watch src/index.ts` for dev hot-reload.
* **Backend ESM Rules (`"type": "module"`):**
  * `server/package.json` runs strictly as ES Modules with `moduleResolution: "nodenext"`.
  * Every relative TypeScript import in `server/` **must** include the explicit `.js` extension (e.g., `import { db } from '../db/index.js';`).
  * Local file paths (such as `data/talvy.db`) must be resolved via `fileURLToPath(import.meta.url)` and `path.dirname(...)` (never `__dirname`).
* **Database:** Built-in SQLite (`DatabaseSync` from `node:sqlite` — zero native C++ `node-gyp` dependencies) + **Drizzle ORM v1.0 (`rc`)** via `drizzle-orm/node-sqlite`:
  * Initialize with `drizzle({ client: sqlite })` (do not pass `schema` to the constructor; import table definitions directly in queries/routes).
  * Execute `PRAGMA journal_mode = WAL;`, `PRAGMA foreign_keys = ON;`, and idempotent startup DDL (`runStartupMigrations`) directly on the `DatabaseSync` instance.
* **Orchestration:** Root `package.json` using `concurrently` so a single `npm run dev` runs both Fastify (`http://localhost:3001`) and Vite (`http://localhost:5173`), with Vite proxying `/api/*` to Fastify.

### 3.2 Directory Structure
```text
talvy/
├── client/                  # React + Vite + Tailwind v4 + shadcn/ui
│   ├── src/
│   │   ├── components/      # Reusable UI & domain modals/tables
│   │   ├── pages/           # Dashboard, Transactions, Installments, Reconciliation, Investments, Settings
│   │   ├── lib/             # API client (apiRequest), BRL/date formatters, billing month helper
│   │   └── types/           # Shared frontend TypeScript interfaces
├── server/                  # Fastify + Drizzle v1.0 + node:sqlite (ESM)
│   ├── src/
│   │   ├── db/              # schema.ts, index.ts, seed.ts
│   │   ├── routes/          # accounts, categories, paymentMethods, years, transactions, installments, reconciliations, investments, dashboard
│   │   └── services/        # reconciliation.service.ts, installment.service.ts, investment.service.ts, dashboard.service.ts
├── data/                    # Git-ignored folder holding talvy.db
├── start.bat                # Windows one-click launcher
├── start.sh                 # Linux / macOS one-click launcher
├── package.json             # Root scripts (dev, build)
├── SPEC.md
└── ROADMAP.md
```

---

## 4. Database Schema (SQLite + Drizzle ORM)

All monetary values are stored in **integer cents** (`INTEGER`, e.g., `R$ 150,25` = `15025`) with `*Cents` suffix in both database columns and TypeScript payloads to prevent floating-point rounding errors. Conversion between decimal `BRL` and integer cents happens at the UI input/display boundary.

### 4.1 `tracked_years`
Persists user-added years so `+ Novo Ano` survives page reloads even before transactions exist for that year.
* `year`: `INTEGER PRIMARY KEY` (e.g., `2026`)
* `createdAt`: `TEXT NOT NULL`

### 4.2 `accounts`
Bank accounts and physical cash wallets (`BB`, `NUBANK`, `INTER`, `FISICO`, plus user-created banks).
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `name`: `TEXT NOT NULL UNIQUE`
* `type`: `TEXT NOT NULL` (`'checking' | 'cash' | 'savings'`)
* `initialBalanceCents`: `INTEGER NOT NULL DEFAULT 0`
* `initialYear`: `INTEGER NOT NULL` (e.g., `2026`)
* `creditClosingDay`: `INTEGER` (Nullable, `1..31`; used to auto-calculate credit card `billingMonth`)
* `color`: `TEXT NOT NULL DEFAULT '#6366f1'`
* `isActive`: `INTEGER NOT NULL DEFAULT 1` (`0/1`)
* `createdAt`: `TEXT NOT NULL`

### 4.3 `categories`
User-managed expense and income categories.
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `name`: `TEXT NOT NULL UNIQUE`
* `type`: `TEXT NOT NULL` (`'expense' | 'income' | 'both'`)
* `color`: `TEXT NOT NULL DEFAULT '#64748b'`
* `isActive`: `INTEGER NOT NULL DEFAULT 1` (`0/1`)

### 4.4 `payment_methods`
User-managed payment instruments (`Pix`, `Débito`, `Crédito`, `Dinheiro`, `Boleto`, `Fatura`, etc.).
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `name`: `TEXT NOT NULL UNIQUE`
* `isCredit`: `INTEGER NOT NULL DEFAULT 0` (`1` triggers automatic credit `billingMonth` calculation)
* `isActive`: `INTEGER NOT NULL DEFAULT 1` (`0/1`)

### 4.5 `installment_groups`
Parent record linking all monthly installments of a single purchase.
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `description`: `TEXT NOT NULL`
* `totalAmountCents`: `INTEGER NOT NULL`
* `totalInstallments`: `INTEGER NOT NULL`
* `purchaseDate`: `TEXT NOT NULL` (`YYYY-MM-DD`)
* `accountId`: `INTEGER NOT NULL REFERENCES accounts(id)`
* `categoryId`: `INTEGER NOT NULL REFERENCES categories(id)`
* `paymentMethodId`: `INTEGER NOT NULL REFERENCES payment_methods(id)`
* `counterparty`: `TEXT`
* `createdAt`: `TEXT NOT NULL`

### 4.6 `transactions`
Core ledger for incomes, expenses, single-entry inter-account transfers, and investment cash movements (including scheduled/future entries).
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `kind`: `TEXT NOT NULL` (`'income' | 'expense' | 'transfer' | 'investment'`)
* `amountCents`: `INTEGER NOT NULL` (Always positive `> 0`; sign is derived from `kind` and linked `investment_movements.type`)
* `purchaseDate`: `TEXT NOT NULL` (`YYYY-MM-DD` — actual or expected date of event)
* `billingMonth`: `TEXT NOT NULL` (`YYYY-MM` — month when cash impacts the bank account)
* `accountId`: `INTEGER NOT NULL REFERENCES accounts(id)` (Source for expense/transfer/contribution; target for income/redemption)
* `destinationAccountId`: `INTEGER REFERENCES accounts(id)` (Populated only when `kind = 'transfer'`)
* `categoryId`: `INTEGER REFERENCES categories(id)` (Nullable when `kind = 'transfer'` or `kind = 'investment'`)
* `paymentMethodId`: `INTEGER REFERENCES payment_methods(id)` (Nullable when `kind = 'transfer'` or `kind = 'investment'`)
* `counterparty`: `TEXT` (Optional establishment/payer name, e.g., `"iFood"`, `"Inatel"`, or asset name when `kind = 'investment'`)
* `notes`: `TEXT` (Optional observation)
* `installmentGroupId`: `INTEGER REFERENCES installment_groups(id) ON DELETE CASCADE`
* `installmentNumber`: `INTEGER` (e.g., `1` of `6`)
* `investmentMovementId`: `INTEGER REFERENCES investment_movements(id) ON DELETE CASCADE` (Populated when `kind = 'investment'`)
* `createdAt`: `TEXT NOT NULL`

### 4.7 `monthly_reconciliations`
Stores the user's optional real-world bank statement balance check per account and month.
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `accountId`: `INTEGER NOT NULL REFERENCES accounts(id)`
* `yearMonth`: `TEXT NOT NULL` (`YYYY-MM`)
* `expectedBalanceCents`: `INTEGER` (Nullable; user-entered actual balance from bank app)
* `notes`: `TEXT`
* `UNIQUE(accountId, yearMonth)`

### 4.8 `investments`
Represents investment assets (`CDB`, `BB Prev`, `Caixinha`, etc.) linked directly to a bank account (`accountId`). Multiple assets can belong to the same bank.
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `name`: `TEXT NOT NULL`
* `accountId`: `INTEGER NOT NULL REFERENCES accounts(id)` (Bank/institution holding the investment)
* `initialContributedCents`: `INTEGER NOT NULL DEFAULT 0` (Historical money invested prior to Talvy)
* `initialBalanceCents`: `INTEGER NOT NULL DEFAULT 0` (Asset value when first registered in Talvy)
* `startDate`: `TEXT NOT NULL` (`YYYY-MM-DD`)
* `maturityDate`: `TEXT` (`YYYY-MM-DD` or liquidity label, optional)
* `status`: `TEXT NOT NULL DEFAULT 'active'` (`'active' | 'closed'`)
* `notes`: `TEXT`

### 4.9 `investment_movements`
Unified history of contributions, redemptions, and balance snapshots for an asset.
* `id`: `INTEGER PRIMARY KEY AUTOINCREMENT`
* `investmentId`: `INTEGER NOT NULL REFERENCES investments(id) ON DELETE CASCADE`
* `type`: `TEXT NOT NULL` (`'contribution' | 'redemption' | 'balance_update'`)
* `amountCents`: `INTEGER NOT NULL` (For `contribution`/`redemption`: movement amount; for `balance_update`: new total asset balance)
* `date`: `TEXT NOT NULL` (`YYYY-MM-DD`)
* `yearMonth`: `TEXT NOT NULL` (`YYYY-MM`)
* `accountId`: `INTEGER REFERENCES accounts(id)` (Linked bank account for `contribution` or `redemption` so bank balances update automatically)
* `notes`: `TEXT`

---

## 5. API Conventions, Error Handling & Core Business Logic

### 5.1 Error Handling & Lookup Contracts (MANDATORY)
* **Backend Centralized Error Handler (`Fastify setErrorHandler`):**
  * Returns `HTTP 400` for `ZodError` with Portuguese message `"Dados inválidos enviados na requisição."`.
  * Uses explicit domain status codes (`400` / `404`) for business validation errors with descriptive Portuguese `{ message }` payloads.
  * Returns `HTTP 409` for SQLite `UNIQUE constraint failed` conflicts with `"Já existe um registro cadastrado com este nome."`.
  * Preserves other `4xx` status codes without masking them as `500`.
  * Returns `HTTP 500` with `"Erro interno no servidor."` for unexpected internal errors.
* **Frontend API Client (`client/src/lib/api.ts` — `apiRequest`):**
  * Sets `Content-Type: application/json` **only** when a request body is present (never on bodyless `GET` or `DELETE` requests).
  * Parses the backend `{ message }` JSON payload and throws `new Error(message)` on any non-OK (`!res.ok`) response.
* **Lookup Endpoints (Implemented in Milestone 1):**
  * `GET /api/accounts`, `POST /api/accounts`, `PUT /api/accounts/:id` (supports editing and soft-archiving via `isActive: 0 | 1`).
  * `GET /api/categories`, `POST /api/categories`, `PUT /api/categories/:id`.
  * `GET /api/payment-methods`, `POST /api/payment-methods`, `PUT /api/payment-methods/:id`.
  * `GET /api/years` (sorted union of `tracked_years`, `accounts.initialYear`, `transactions`, and `investment_movements`) and `POST /api/years` (idempotent insert into `tracked_years`).

### 5.2 Credit Card Billing Month Calculation
When creating/editing a transaction with a credit payment method (`isCredit === 1`):
* Let `day = purchaseDate.day` and `closingDay = account.creditClosingDay`.
* If `closingDay` is set and `day > closingDay`: `billingMonth = purchaseDate + 2 months` (`YYYY-MM`).
* Otherwise: `billingMonth = purchaseDate + 1 month` (`YYYY-MM`).
* The UI auto-fills `billingMonth` using this rule while keeping the field editable.

### 5.3 Installment Generation
When creating an installment purchase (`totalAmountCents`, `totalInstallments = N`, `startBillingMonth`):
* `base = Math.floor(totalAmountCents / N)` and `remainder = totalAmountCents % N` (added to installment #1 so the sum equals `totalAmountCents` to the exact cent).
* Generates `N` linked `transactions` across consecutive `billingMonth`s (`0..N-1`), all referencing `installmentGroupId`.

### 5.4 Bank Balance & Reconciliation Engine (`Checagem Bancária`)
For a given `accountId` and `yearMonth` (`YYYY-MM`):
1. **Opening Balance (`Começo`):**
   * If `yearMonth` is `account.initialYear-01`, `opening = account.initialBalanceCents`.
   * Otherwise, `opening = previousMonth.calculatedClosingCents` (chained continuously across months and years).
2. **Monthly Account Delta:**
   * `+ SUM(transactions.amountCents)` where `kind = 'income'` AND `accountId = X` AND `billingMonth = M`
   * `- SUM(transactions.amountCents)` where `kind = 'expense'` AND `accountId = X` AND `billingMonth = M`
   * `+ SUM(transactions.amountCents)` where `kind = 'transfer'` AND `destinationAccountId = X` AND `billingMonth = M`
   * `- SUM(transactions.amountCents)` where `kind = 'transfer'` AND `accountId = X` AND `billingMonth = M`
   * `+ SUM(transactions.amountCents)` where `kind = 'investment'` (linked `redemption`) AND `accountId = X` AND `billingMonth = M`
   * `- SUM(transactions.amountCents)` where `kind = 'investment'` (linked `contribution`) AND `accountId = X` AND `billingMonth = M`
3. **Calculated Closing Balance (`Final`):** `closing = opening + delta`.
4. **Monthly Net Change (`Lucro`):** `netChange = closing - opening`.
5. **Monthly Personal Expenses (`Gasto`):** `SUM(transactions.amountCents)` where `kind = 'expense'` AND `accountId = X` AND `billingMonth = M` (excludes transfers and investment contributions).
6. **Reconciliation Status (`Status`):**
   * `expectedBalanceCents == null` -> `'PENDENTE'`
   * `closing === expectedBalanceCents` -> `'CERTO'`
   * `closing !== expectedBalanceCents` -> `'ERRADO'` (display exact `differenceCents = closing - expectedBalanceCents`).
7. **Unified Monthly Row (`Unificado`):** Sums `Começo`, `Final`, `Esperado` (when all active accounts have an expected balance entered), `Lucro`, and `Gasto` across all active accounts for all 12 months (`Jan`–`Dez`) of the selected year.

### 5.5 Investment Portfolio & Profit Engine
For each investment asset:
* **Bidirectional Ledger Sync:** Every `contribution` or `redemption` movement in `investment_movements` atomically creates, updates, and deletes a corresponding `transactions` row (`kind = 'investment'`, `investmentMovementId`), keeping portfolio history, ledger history, and bank account balances synchronized without inflating monthly revenues or expenses.
* **Total Contributed (`Total Aportado`):** `initialContributedCents + SUM(movements where type = 'contribution')`
* **Total Redeemed (`Total Resgatado`):** `SUM(movements where type = 'redemption')`
* **Current Balance (`Saldo Atual`):** Value of the latest `balance_update` (`date DESC, id DESC`, or `initialBalanceCents` if none), plus `contribution` movements after that update, minus `redemption` movements after that update. At most one `balance_update` snapshot is persisted per asset and `yearMonth` (recording a new balance update within the same month overwrites the previous snapshot for that month).
* **All-Time Profit (`Lucro Total Acumulado`):** `currentBalance + totalRedeemed - totalContributed`
* **Monthly Yield (`Rendimento do Mês`):** `monthClosingBalance - monthOpeningBalance - monthContributions + monthRedemptions`
* **Partial vs. Full Redemption:**
  * Partial redemption reduces `currentBalance`, credits `accountId`, and keeps `status = 'active'`.
  * Full redemption / maturity allows checking `"Encerrar ativo após resgate"`, setting `status = 'closed'` and moving the asset to the **Encerrados** tab without distorting monthly income.

---

## 6. Design System, Layout & Screen Blueprints

### 6.1 Visual Identity, Error Feedback & Anti-AI-Fluff Rule
* **Theme:** Dark Mode (default) and Light Mode toggled via sidebar button or `Alt+T`, persisted in `localStorage` under `talvy-theme` (`<html class="dark">`).
* **Color Palette:**
  * Dark mode background: `bg-slate-950`; cards & sidebar: `bg-slate-900` / `bg-slate-900/60`; borders: `border-slate-800`.
  * Light mode background: `bg-slate-50`; cards & sidebar: `bg-white`; borders: `border-slate-200`.
  * Primary accent: `indigo-600` (hover `indigo-500`).
  * Semantics: `emerald-500/600` (income, profit, `CERTO`), `rose-500/600` (expense, loss, `ERRADO`), `amber-500/600` (`PENDENTE`, scheduled/future entries).
* **Typography:** `Inter` for UI text; `JetBrains Mono` via utility class `.font-mono-num` (`font-variant-numeric: tabular-nums`) for all monetary values, dates, percentages, and counters.
* **Error Popup / Toast Standard (MANDATORY):**
  * **Page-Level Errors:** Screens render a floating bottom-right error toast (`fixed right-5 bottom-5 z-50`, `role="alert"`) with Lucide `AlertCircle`, manual dismiss (`X`), and automatic dismiss after `6000ms` (properly cleaned up on component unmount or error re-trigger).
  * **Modal-Level Errors:** Modals render an equivalent inline alert (`role="alert"`) with Lucide `AlertCircle`, manual dismiss (`X`), and `6000ms` auto-dismiss with timer cleanup.
* **Anti-AI-Fluff UI Rule (MANDATORY):** Do NOT place generic explanatory subtitles or helper descriptions below page titles, KPI cards, or chart titles. Keep headers terse and high-density (title + direct controls/numbers only).

### 6.2 Application Shell
* **Left Sidebar (`w-64`, sticky):**
  * Top brand header: Vault icon + **Talvy** (`Cofre de checagem bancária`).
  * Navigation links: **Dashboard**, **Lançamentos**, **Parcelamentos**, **Checagem Bancária**, **Investimentos**, **Configurações**.
  * Footer: `talvy.db local • SQLite` status pill + Dark/Light mode toggle button.
* **Top Header (`h-16`, sticky):**
  * Left: Current view title (`h2`).
  * Right: Global **Month Selector** (`Janeiro`–`Dezembro`, used by Dashboard KPIs/account cards), Global **Dynamic Year Selector** + `+ Novo Ano` button, and primary **`+ Novo Lançamento`** button.

### 6.3 Screen Specifications
1. **Dashboard (`/dashboard`):**
   * **Top Row (5 KPI Cards):** `Saldo em Contas`, `Patrimônio Investido` (with all-time profit badge), `Entradas` (selected month), `Gastos` (selected month), `Balanço do Mês` (with net savings `%`).
   * **Middle Section (Category Analytics):**
     * **Raio-X por Categoria (12-Month Bar/Line Chart):** Dropdown to pick any category + date basis toggle (`Mês Pagamento` default vs. `Data Compra`). Displays all 12 months (`Jan`–`Dez`) of the selected year showing exact `R$` value and `%` share of total monthly expenses (or total monthly income).
     * **Resumo Mensal por Categoria (Matrix Table with `%`):** Toggle between `Despesas` and `Receitas`, period filter (`Ano Completo (12m)`, `1º Semestre`, `2º Semestre`, `Mês Selecionado`), displaying `R$` and `%` per category. Clicking a category row selects it in the Raio-X chart above.
   * **Bottom Section:** Grid of account balance cards (`BB`, `NUBANK`, `INTER`, `FÍSICO`, etc.) showing current month closing balance and `CERTO` / `ERRADO` (exact diff) / `PENDENTE` badge.
2. **Lançamentos (`/transactions`):**
   * **Independent Filter & Sort Toolbar (Session-Persisted):** Filters for **Ano** (including `Todos os Anos`), **Mês** (including `Todos os Meses`), **Conta**, **Categoria** (including dedicated `Transferência` and `Investimento` options alongside user-defined categories), **Forma de Pagamento**, **Tipo** (`Despesa`, `Receita`, `Transferência`, `Investimento`), **Mês Fatura**, **Data Compra**, **Estabelecimento/Origem**, and **Observações** search. Active filter and sort selections persist in `sessionStorage` across tab navigation and page reloads until explicitly cleared.
   * **Sortable Table:** Clickable sort headers (`Data Compra`, `Mês Fatura`, `Estabelecimento`, `Valor`). Columns: `Data Compra`, `Mês Fatura`, `Estabelecimento / Origem`, `Observações`, `Categoria` (rendering `Investimento • Aporte` / `Investimento • Resgate` badges for investment entries), `Conta`, `Forma`, `Valor` (`-` for contributions, `+` for redemptions), and row action buttons (**Editar**, **Duplicar p/ próximo mês**, **Excluir**). Future entries (`purchaseDate > today`) display a subtle `Previsto` badge.
   * **4-Tab Transaction Modal (`Novo` / `Editar Lançamento`):** Tabs for **Despesa**, **Receita**, **Transferência**, and **Investimento** (`Aporte` / `Resgate` linked directly to an investment asset and bank account, supporting both creation and editing).
3. **Parcelamentos (`/installments`):**
   * Active and completed installment groups showing `description`, `counterparty`, `account`, progress (`X/N parcelas`), `valor parcela`, `valor restante`, and actions to delete the group or edit individual installments.
4. **Checagem Bancária (`/reconciliation`):**
   * Displays all **12 months (`Jan`–`Dez`)** of the selected global year.
   * Top **Resumo Unificado** table (`Mês`, `Começo`, `Lucro`, `Gasto`, `Final`, `Status`).
   * Per-account monthly cards/tables with inline editable `Saldo Esperado` input (`R$`) and instant `CERTO` / `ERRADO` (exact diff) / `PENDENTE` status badge.
5. **Investimentos (`/investments`):**
   * Top 3 KPI cards (`Saldo Atual`, `Total Aportado Acumulado`, `Lucro Total Acumulado` with `%`).
   * Header controls: **`+ Novo Investimento`** button and **`Ativos`** / **`Encerrados`** tabs.
   * Table columns: `Ativo` (clickable to edit), `Banco/Conta`, `Vencimento/Liquidez`, `Aporte Acumulado`, `Saldo Atual`, `Lucro Acumulado`, `Rendimento Mês`, and **inline row action buttons**: **`+ Aportar`**, **`- Resgatar`**, **`Atualizar Saldo`**, and a **`•••` secondary actions menu** (`Editar ativo`, `Histórico`, `Encerrar ativo`; or `Editar`, `Histórico`, `Reativar` in `Encerrados`).
6. **Configurações (`/settings`):**
   * Full CRUD (create, edit, toggle active/archived via `isActive: 0 | 1`) for all dropdown sources: **Bancos & Contas** (`name`, `type`, `initialBalanceCents`, `initialYear`, `creditClosingDay`, `color`), **Categorias** (`name`, `type`, `color`), and **Formas de Pagamento** (`name`, `isCredit`).