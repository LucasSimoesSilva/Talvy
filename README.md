<h1 align="center" id="title">Talvy</h1>

<p align="center">
  <strong>Seu cofre de checagem bancária</strong>
</p>

<p id="description">
  A lightweight, local-first personal finance and bank reconciliation web application built to replace multi-sheet Excel workbooks. Talvy tracks multi-account cashflow, credit card billing cycles, installments, and investment portfolios in a single portable SQLite database—with a 100% Brazilian Portuguese (PT-BR) interface and zero external cloud dependencies.
</p>

<br>

<h2>🧐 Features</h2>

- **12-Month Bank Reconciliation (`Checagem Bancária`)**: Continuous month-over-month balance chaining (`Opening + Net Flow = Calculated Closing`) across all active accounts and a consolidated unified summary, validating actual bank app balances as `CERTO`, `ERRADO` (with exact discrepancy), or `PENDENTE`.
- **Distortion-Free Transfers & Investments**: Single-entry inter-account transfers and investment contributions/redemptions update account balances automatically without inflating monthly personal expenses or income metrics.
- **Smart Credit Card & Installment Engine**: Automatically calculates credit card `billingMonth` from `purchaseDate` and each account's closing day, splits installment purchases to the exact cent, and tracks active/completed installment plans.
- **Future Entries & Fast Ledger Controls**: Schedule upcoming salaries or recurring bills (`Previsto` badge), duplicate any entry to the next month in one click, and filter or sort across year, month, account, category, payment method, billing month, counterparty, and notes.
- **Unified Investment Portfolio**: Link multiple investment assets directly to bank accounts, track historical cost basis vs. current balance, log mid-month/month-end balance snapshots, and execute partial or full redemptions (`Ativos` vs. `Encerrados`).
- **Dynamic Category Dashboard**: Interactive 12-month category X-ray chart (`Mês Pagamento` vs. `Data Compra`) paired with a monthly expense/income matrix showing exact `R$` values and percentage shares.
- **100% Configurable Lookups**: Manage all banks/accounts, categories, payment methods, and tracked years directly in **Configurações**—zero hardcoded dropdown lists.
- **Dark & Light Theme**: Modern fintech aesthetic with `Inter` and tabular `JetBrains Mono` typography, instant theme switching (`Alt+T`), and local persistence.

<br>

<h2>💻 Built with</h2>

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Lucide Icons, Recharts
- **Backend**: Node.js (ESM), Fastify, TypeScript, Zod
- **Database**: Built-in SQLite (`node:sqlite` / `DatabaseSync`) + Drizzle ORM v1.0 (`rc`)

<br>

<h2>🚀 Mandatory Technologies to run</h2>

- [Node.js](https://nodejs.org/) (v22.5+ / v24+ / v26+ with built-in `node:sqlite` support)
- npm (bundled with Node.js)

<br>

<h2>📂 Project Structure</h2>

```text
talvy/
├── client/          # React + Vite + Tailwind CSS v4 frontend
├── server/          # Fastify + Drizzle ORM + node:sqlite backend (ESM)
├── data/            # Local SQLite database directory (git-ignored)
├── start.bat        # Windows one-click launcher
├── start.sh         # Linux / macOS one-click launcher
└── SPEC.md          # Technical specification & architecture rules
```

<br>

<h2>🛠️ How to use</h2>

No `.env` file or external database setup is required—Talvy automatically creates and seeds `data/talvy.db` on first startup.

In the terminal:

```bash
# Clone the project
git clone [https://github.com/YOUR_USERNAME/talvy.git](https://github.com/YOUR_USERNAME/talvy.git)

# Go to the project folder
cd talvy

# Install dependencies (root, client, and server)
npm install
npm --prefix client install
npm --prefix server install

# Run the application (starts Fastify on :3001 and Vite on :5173)
npm run dev
```

Or use the one-click local launchers after installing dependencies:
- **Windows**: Double-click `start.bat`
- **Linux / macOS**: Run `./start.sh`

Then open `http://localhost:5173` in your browser.