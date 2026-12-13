import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeftRight,
  CalendarPlus,
  CheckCircle2,
  CreditCard,
  LayoutDashboard,
  Moon,
  Plus,
  Settings as SettingsIcon,
  Sun,
  TrendingUp,
  Vault,
} from 'lucide-react';
import { TransactionModal } from './components/TransactionModal';
import { apiRequest, MONTHS_PT } from './lib/api';
import { InstallmentsPage } from './pages/InstallmentsPage';
import { ReconciliationPage } from './pages/ReconciliationPage';
import { Settings } from './pages/Settings';
import { TransactionsPage } from './pages/TransactionsPage';
import type {
  Account,
  Category,
  PaymentMethod,
  RouteKey,
  Transaction,
} from './types';

const NAV_ITEMS: Array<{ key: RouteKey; label: string; icon: typeof LayoutDashboard }> = [
  { key: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { key: 'transactions', label: 'Lançamentos', icon: ArrowLeftRight },
  { key: 'installments', label: 'Parcelamentos', icon: CreditCard },
  { key: 'reconciliation', label: 'Checagem Bancária', icon: CheckCircle2 },
  { key: 'investments', label: 'Investimentos', icon: TrendingUp },
  { key: 'settings', label: 'Configurações', icon: SettingsIcon },
];

export function App() {
  const [activeRoute, setActiveRoute] = useState<RouteKey>('transactions');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('talvy-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [selectedMonth, setSelectedMonth] = useState<number>(() => new Date().getMonth() + 1);
  const [years, setYears] = useState<number[]>([2026]);
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [isAddingYear, setIsAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');

  // Shared lookup entities for TransactionModal and pages
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);

  // Global TransactionModal state
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [transactionsRefreshTrigger, setTransactionsRefreshTrigger] = useState(0);

  // Sync theme class with document root and localStorage
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('talvy-theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  // Keyboard shortcut Alt+T to toggle Dark/Light theme
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.altKey && event.key.toLowerCase() === 't') {
        event.preventDefault();
        toggleTheme();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [toggleTheme]);

  const loadYears = useCallback(async () => {
    try {
      const data = await apiRequest<number[]>('/api/years');
      if (data.length > 0) {
        setYears(data);
        setSelectedYear((prev) => (data.includes(prev) ? prev : data[data.length - 1]));
      }
    } catch {
      // Keep fallback year if server is still starting
    }
  }, []);

  const loadLookups = useCallback(async () => {
    try {
      const [accountsData, categoriesData, paymentMethodsData] = await Promise.all([
        apiRequest<Account[]>('/api/accounts'),
        apiRequest<Category[]>('/api/categories'),
        apiRequest<PaymentMethod[]>('/api/payment-methods'),
      ]);
      setAccounts(accountsData);
      setCategories(categoriesData);
      setPaymentMethods(paymentMethodsData);
    } catch {
      // Keep current lookup state on transient fetch error
    }
  }, []);

  useEffect(() => {
    loadYears();
    loadLookups();
  }, [loadYears, loadLookups]);

  // Refresh lookups when navigating away from Settings so edits reflect immediately
  useEffect(() => {
    if (activeRoute !== 'settings') {
      loadLookups();
    }
  }, [activeRoute, loadLookups]);

  const handleCreateYear = async (event: React.FormEvent) => {
    event.preventDefault();
    const parsed = Number.parseInt(newYearInput, 10);
    if (Number.isNaN(parsed) || parsed < 2000 || parsed > 2100) return;

    const result = await apiRequest<{ year: number; years: number[] }>('/api/years', {
      method: 'POST',
      body: JSON.stringify({ year: parsed }),
    });
    setYears(result.years);
    setSelectedYear(result.year);
    setNewYearInput('');
    setIsAddingYear(false);
  };

  const handleOpenNewTransactionModal = () => {
    setEditingTransaction(null);
    setIsTransactionModalOpen(true);
  };

  const handleOpenEditTransactionModal = (tx: Transaction) => {
    setEditingTransaction(tx);
    setIsTransactionModalOpen(true);
  };

  const handleTransactionSaved = () => {
    setTransactionsRefreshTrigger((prev) => prev + 1);
    loadYears();
  };

  const currentNav = NAV_ITEMS.find((item) => item.key === activeRoute) ?? NAV_ITEMS[0];

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100">
      {/* Sticky Left Sidebar */}
      <aside className="sticky top-0 flex h-screen w-64 shrink-0 flex-col border-r border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex h-16 items-center gap-3 border-b border-slate-200 px-5 dark:border-slate-800">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white">
            <Vault className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold leading-tight tracking-tight">Talvy</h1>
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Cofre de checagem bancária
            </span>
          </div>
        </div>

        <nav className="flex-1 space-y-1 p-3">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveRoute(item.key)}
                className={`flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="space-y-3 border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-mono-num">talvy.db local • SQLite</span>
          </div>

          <button
            type="button"
            onClick={toggleTheme}
            title="Alternar tema (Alt+T)"
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              {theme === 'dark' ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-indigo-600" />
              )}
              {theme === 'dark' ? 'Modo Claro' : 'Modo Escuro'}
            </span>
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Alt+T
            </kbd>
          </button>
        </div>
      </aside>

      {/* Main Content Shell */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between border-b border-slate-200 bg-white/90 px-6 backdrop-blur dark:border-slate-800 dark:bg-slate-900/90">
          <h2 className="text-lg font-semibold tracking-tight">{currentNav.label}</h2>

          <div className="flex items-center gap-2.5">
            {/* Global Month Selector */}
            <select
              aria-label="Mês"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {MONTHS_PT.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            {/* Dynamic Year Selector */}
            <select
              aria-label="Ano"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="font-mono-num h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>

            {isAddingYear ? (
              <form onSubmit={handleCreateYear} className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={2000}
                  max={2100}
                  placeholder="2027"
                  value={newYearInput}
                  onChange={(e) => setNewYearInput(e.target.value)}
                  className="font-mono-num h-9 w-24 rounded-lg border border-slate-200 bg-white px-2.5 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
                  autoFocus
                />
                <button
                  type="submit"
                  className="h-9 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500"
                >
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => setIsAddingYear(false)}
                  className="h-9 rounded-lg border border-slate-200 px-2.5 text-xs font-medium hover:bg-slate-100 dark:border-slate-800 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setNewYearInput(String(Math.max(...years) + 1));
                  setIsAddingYear(true);
                }}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <CalendarPlus className="h-3.5 w-3.5" />
                <span>Novo Ano</span>
              </button>
            )}

            <button
              type="button"
              onClick={handleOpenNewTransactionModal}
              className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
            >
              <Plus className="h-4 w-4" />
              <span>Novo Lançamento</span>
            </button>
          </div>
        </header>

        <main className="flex-1 p-6">
          {activeRoute === 'transactions' ? (
            <TransactionsPage
              years={years}
              accounts={accounts}
              categories={categories}
              paymentMethods={paymentMethods}
              onEditTransaction={handleOpenEditTransactionModal}
              refreshTrigger={transactionsRefreshTrigger}
              onDataChanged={loadYears}
            />
          ) : activeRoute === 'installments' ? (
            <InstallmentsPage
              accounts={accounts}
              categories={categories}
              paymentMethods={paymentMethods}
              onEditTransaction={handleOpenEditTransactionModal}
              refreshTrigger={transactionsRefreshTrigger}
              onDataChanged={loadYears}
            />
          ) : activeRoute === 'reconciliation' ? (
            <ReconciliationPage
              selectedYear={selectedYear}
              refreshTrigger={transactionsRefreshTrigger}
            />
          ) : activeRoute === 'settings' ? (
            <Settings
              onYearsChanged={() => {
                loadYears();
                loadLookups();
              }}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
              {currentNav.label} — {MONTHS_PT.find((m) => m.value === selectedMonth)?.label}{' '}
              <span className="font-mono-num">{selectedYear}</span>
            </div>
          )}
        </main>
      </div>

      {/* Global Transaction Modal */}
      <TransactionModal
        isOpen={isTransactionModalOpen}
        onClose={() => {
          setIsTransactionModalOpen(false);
          setEditingTransaction(null);
        }}
        onSaved={handleTransactionSaved}
        accounts={accounts}
        categories={categories}
        paymentMethods={paymentMethods}
        editingTransaction={editingTransaction}
      />
    </div>
  );
}

export default App;