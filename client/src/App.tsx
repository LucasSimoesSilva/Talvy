import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  CheckCircle2,
  CreditCard,
  Keyboard,
  LayoutDashboard,
  Moon,
  Plus,
  Settings as SettingsIcon,
  Sun,
  TrendingUp,
  Vault,
} from 'lucide-react';
import { ShortcutsHelpModal } from './components/ShortcutsHelpModal';
import { TransactionModal } from './components/TransactionModal';
import { useGlobalShortcuts } from './hooks/useGlobalShortcuts';
import { apiRequest } from './lib/api';
import { DashboardPage } from './pages/DashboardPage';
import { InstallmentsPage } from './pages/InstallmentsPage';
import { InvestmentsPage } from './pages/InvestmentsPage';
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
  const [activeRoute, setActiveRoute] = useState<RouteKey>('dashboard');
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('talvy-theme');
    return saved === 'light' ? 'light' : 'dark';
  });

  const [years, setYears] = useState<number[]>(() => [new Date().getFullYear()]);

  // Shared lookup entities for TransactionModal and pages
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);

  // Global modal states
  const [isTransactionModalOpen, setIsTransactionModalOpen] = useState(false);
  const [editingTransaction, setEditingTransaction] = useState<Transaction | null>(null);
  const [isShortcutsHelpOpen, setIsShortcutsHelpOpen] = useState(false);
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

  const handleOpenNewTransactionModal = useCallback(() => {
    setEditingTransaction(null);
    setIsTransactionModalOpen(true);
  }, []);

  const handleCloseTransactionModal = useCallback(() => {
    setIsTransactionModalOpen(false);
    setEditingTransaction(null);
  }, []);

  const handleToggleShortcutsHelp = useCallback(() => {
    setIsShortcutsHelpOpen((prev) => !prev);
  }, []);

  const handleCloseShortcutsHelp = useCallback(() => {
    setIsShortcutsHelpOpen(false);
  }, []);

  const routeKeys = useMemo(() => NAV_ITEMS.map((item) => item.key), []);

  useGlobalShortcuts({
    routes: routeKeys,
    activeRoute,
    onNavigate: setActiveRoute,
    onOpenNewTransaction: handleOpenNewTransactionModal,
    onToggleTheme: toggleTheme,
    isTransactionModalOpen,
    onCloseTransactionModal: handleCloseTransactionModal,
    isHelpModalOpen: isShortcutsHelpOpen,
    onToggleHelpModal: handleToggleShortcutsHelp,
    onCloseHelpModal: handleCloseShortcutsHelp,
  });

  const loadYears = useCallback(async () => {
    try {
      const data = await apiRequest<number[]>('/api/years');
      if (data.length > 0) {
        setYears(data);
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
          {NAV_ITEMS.map((item, index) => {
            const Icon = item.icon;
            const isActive = activeRoute === item.key;
            const shortcutLabel = `Alt+${index + 1}`;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveRoute(item.key)}
                title={`${item.label} (${shortcutLabel})`}
                className={`group flex w-full items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors ${
                  isActive
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800/70'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                <kbd
                  className={`rounded px-1.5 py-0.5 font-mono-num text-[10px] transition-opacity ${
                    isActive
                      ? 'bg-indigo-500/70 text-indigo-100'
                      : 'bg-slate-100 text-slate-400 opacity-0 group-hover:opacity-100 dark:bg-slate-800 dark:text-slate-400'
                  }`}
                >
                  {shortcutLabel}
                </kbd>
              </button>
            );
          })}
        </nav>

        <div className="space-y-2.5 border-t border-slate-200 p-4 dark:border-slate-800">
          <div className="flex items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            <span className="h-2 w-2 rounded-full bg-emerald-500" />
            <span className="font-mono-num">talvy.db local • SQLite</span>
          </div>

          <button
            type="button"
            onClick={handleToggleShortcutsHelp}
            title="Atalhos de Teclado (?)"
            className="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <span className="flex items-center gap-2">
              <Keyboard className="h-4 w-4 text-slate-500 dark:text-slate-400" />
              Atalhos
            </span>
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              ?
            </kbd>
          </button>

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

          <button
            type="button"
            onClick={handleOpenNewTransactionModal}
            title="Novo Lançamento (Alt+N)"
            className="flex h-9 items-center gap-2 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white transition-colors hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Lançamento</span>
            <kbd className="rounded bg-indigo-500/80 px-1.5 py-0.5 font-mono-num text-[10px] text-indigo-100">
              Alt+N
            </kbd>
          </button>
        </header>

        <main className="flex-1 p-6">
          {activeRoute === 'dashboard' ? (
            <DashboardPage
              years={years}
              onYearsChanged={loadYears}
              refreshTrigger={transactionsRefreshTrigger}
            />
          ) : activeRoute === 'transactions' ? (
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
              years={years}
              onYearsChanged={loadYears}
              refreshTrigger={transactionsRefreshTrigger}
            />
          ) : activeRoute === 'investments' ? (
            <InvestmentsPage
              years={years}
              accounts={accounts}
              refreshTrigger={transactionsRefreshTrigger}
              onDataChanged={loadYears}
            />
          ) : (
            <Settings
              onYearsChanged={() => {
                loadYears();
                loadLookups();
              }}
            />
          )}
        </main>
      </div>

      {/* Global Transaction Modal */}
      <TransactionModal
        isOpen={isTransactionModalOpen}
        onClose={handleCloseTransactionModal}
        onSaved={handleTransactionSaved}
        accounts={accounts}
        categories={categories}
        paymentMethods={paymentMethods}
        editingTransaction={editingTransaction}
      />

      {/* Keyboard Shortcuts Help Modal */}
      <ShortcutsHelpModal
        isOpen={isShortcutsHelpOpen}
        onClose={handleCloseShortcutsHelp}
      />
    </div>
  );
}

export default App;