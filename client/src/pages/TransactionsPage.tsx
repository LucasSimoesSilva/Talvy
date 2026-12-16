import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpDown,
  CalendarClock,
  CopyPlus,
  Pencil,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { TransactionFiltersBar } from '../components/TransactionFiltersBar';
import {
  TALVY_SHORTCUT_EVENTS,
  useShortcutListener,
} from '../hooks/useGlobalShortcuts';
import {
  deleteTransaction,
  duplicateTransactionNextMonth,
  fetchCounterparties,
  fetchTransactions,
  formatBrlFromCents,
} from '../lib/api';
import {
  formatIsoDateToBr,
  formatYearMonthToBr,
  getTodayIsoDate,
} from '../lib/billingMonth';
import type {
  Account,
  Category,
  PaymentMethod,
  Transaction,
  TransactionFilters,
  TransactionSortField,
} from '../types';

interface TransactionsPageProps {
  years: number[];
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onEditTransaction: (tx: Transaction) => void;
  refreshTrigger?: number;
  onDataChanged?: () => void;
}

const FILTERS_STORAGE_KEY = 'talvy-transactions-filters';

const DEFAULT_FILTERS: TransactionFilters = {
  sortBy: 'purchaseDate',
  sortDir: 'desc',
};

function loadSavedFilters(): TransactionFilters {
  try {
    const raw = sessionStorage.getItem(FILTERS_STORAGE_KEY);
    if (!raw) return DEFAULT_FILTERS;
    const parsed = JSON.parse(raw) as TransactionFilters;
    return {
      ...DEFAULT_FILTERS,
      ...parsed,
    };
  } catch {
    return DEFAULT_FILTERS;
  }
}

interface TransactionRowProps {
  tx: Transaction;
  isFuture: boolean;
  sourceAccount?: Account;
  destAccount?: Account;
  category?: Category;
  paymentMethod?: PaymentMethod;
  isBusy: boolean;
  onEdit: (tx: Transaction) => void;
  onDuplicate: (tx: Transaction) => void;
  onDelete: (tx: Transaction) => void;
}

const TransactionRow = memo(function TransactionRow({
  tx,
  isFuture,
  sourceAccount,
  destAccount,
  category,
  paymentMethod,
  isBusy,
  onEdit,
  onDuplicate,
  onDelete,
}: TransactionRowProps) {
  const originLabel =
    tx.counterparty ||
    tx.investmentName ||
    (tx.kind === 'transfer'
      ? 'Transferência entre contas'
      : tx.kind === 'investment'
        ? 'Investimento'
        : '—');

  const investmentBadgeLabel =
    tx.investmentMovementType === 'contribution'
      ? 'Investimento • Aporte'
      : tx.investmentMovementType === 'redemption'
        ? 'Investimento • Resgate'
        : 'Investimento';

  return (
    <tr className="tx-table-row hover:bg-slate-50/90 dark:hover:bg-slate-800/40">
      {/* Data Compra + Previsto Badge */}
      <td className="whitespace-nowrap px-4 py-3">
        <div className="flex items-center gap-2">
          <span className="font-mono-num text-slate-800 dark:text-slate-200">
            {formatIsoDateToBr(tx.purchaseDate)}
          </span>
          {isFuture && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:text-amber-400">
              <CalendarClock className="h-3 w-3" />
              Previsto
            </span>
          )}
        </div>
      </td>

      {/* Mês Fatura */}
      <td className="font-mono-num whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
        {formatYearMonthToBr(tx.billingMonth)}
      </td>

      {/* Estabelecimento / Origem */}
      <td className="max-w-[220px] truncate px-4 py-3 font-medium text-slate-900 dark:text-slate-100">
        {originLabel}
        {tx.installmentNumber != null && (
          <span className="font-mono-num ml-1.5 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 dark:bg-slate-800 dark:text-slate-300">
            #{tx.installmentNumber}
          </span>
        )}
      </td>

      {/* Observações */}
      <td className="max-w-[200px] truncate px-4 py-3 text-slate-500 dark:text-slate-400">
        {tx.notes || '—'}
      </td>

      {/* Categoria */}
      <td className="whitespace-nowrap px-4 py-3">
        {tx.kind === 'transfer' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/15 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:text-indigo-300">
            <ArrowLeftRight className="h-3 w-3" />
            Transferência
          </span>
        ) : tx.kind === 'investment' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-300">
            <TrendingUp className="h-3 w-3" />
            {investmentBadgeLabel}
          </span>
        ) : category ? (
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200">
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: category.color }}
            />
            {category.name}
          </span>
        ) : (
          <span className="text-xs text-slate-400">—</span>
        )}
      </td>

      {/* Conta */}
      <td className="whitespace-nowrap px-4 py-3 text-slate-700 dark:text-slate-300">
        {tx.kind === 'transfer' ? (
          <span className="inline-flex items-center gap-1 text-xs font-medium">
            <span>{sourceAccount?.name ?? '?'}</span>
            <span className="text-slate-400">→</span>
            <span>{destAccount?.name ?? '?'}</span>
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs font-medium">
            {sourceAccount && (
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: sourceAccount.color }}
              />
            )}
            {sourceAccount?.name ?? '—'}
          </span>
        )}
      </td>

      {/* Forma */}
      <td className="whitespace-nowrap px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
        {tx.kind === 'transfer' || tx.kind === 'investment'
          ? '—'
          : paymentMethod?.name ?? '—'}
      </td>

      {/* Valor */}
      <td className="font-mono-num whitespace-nowrap px-4 py-3 text-right font-semibold">
        {tx.kind === 'income' && (
          <span className="text-emerald-600 dark:text-emerald-400">
            + {formatBrlFromCents(tx.amountCents)}
          </span>
        )}
        {tx.kind === 'expense' && (
          <span className="text-rose-600 dark:text-rose-400">
            - {formatBrlFromCents(tx.amountCents)}
          </span>
        )}
        {tx.kind === 'transfer' && (
          <span className="text-indigo-600 dark:text-indigo-400">
            {formatBrlFromCents(tx.amountCents)}
          </span>
        )}
        {tx.kind === 'investment' && (
          <span className="text-amber-600 dark:text-amber-400">
            {tx.investmentMovementType === 'redemption' ? '+' : '-'}{' '}
            {formatBrlFromCents(tx.amountCents)}
          </span>
        )}
      </td>

      {/* Ações */}
      <td className="whitespace-nowrap px-4 py-3 text-right">
        <div className="inline-flex items-center justify-end gap-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onEdit(tx)}
            title="Editar lançamento"
            aria-label="Editar lançamento"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
          >
            <Pencil className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDuplicate(tx)}
            title="Duplicar p/ próximo mês"
            aria-label="Duplicar p/ próximo mês"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-emerald-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-emerald-400"
          >
            <CopyPlus className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={isBusy}
            onClick={() => onDelete(tx)}
            title="Excluir lançamento"
            aria-label="Excluir lançamento"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
          >
            <Trash2 className="h-4 w-4" />
          </button>
        </div>
      </td>
    </tr>
  );
});

export function TransactionsPage({
  years,
  accounts,
  categories,
  paymentMethods,
  onEditTransaction,
  refreshTrigger = 0,
  onDataChanged,
}: TransactionsPageProps) {
  const counterpartyInputRef = useRef<HTMLInputElement>(null);

  const [filters, setFilters] = useState<TransactionFilters>(loadSavedFilters);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [counterparties, setCounterparties] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyRowId, setBusyRowId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Persist active filters across route switches and reloads within the session
  useEffect(() => {
    try {
      sessionStorage.setItem(FILTERS_STORAGE_KEY, JSON.stringify(filters));
    } catch {
      // Ignore storage quota errors
    }
  }, [filters]);

  // Auto-dismiss error toast after 6 seconds (matches Settings.tsx)
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  const handleResetFilters = useCallback(() => {
    setFilters((prev) => ({
      sortBy: prev.sortBy ?? 'purchaseDate',
      sortDir: prev.sortDir ?? 'desc',
    }));
  }, []);

  const handleFocusSearch = useCallback(() => {
    counterpartyInputRef.current?.focus();
    counterpartyInputRef.current?.select();
  }, []);

  const handleStepMonth = useCallback(
    (delta: -1 | 1) => {
      const now = new Date();
      const baseYear =
        filters.year ??
        (years.includes(now.getFullYear())
          ? now.getFullYear()
          : (years[years.length - 1] ?? now.getFullYear()));
      const baseMonth = filters.month ?? now.getMonth() + 1;

      let nextMonth = baseMonth + delta;
      let nextYear = baseYear;

      if (nextMonth < 1) {
        if (!years.includes(baseYear - 1)) return;
        nextMonth = 12;
        nextYear = baseYear - 1;
      } else if (nextMonth > 12) {
        if (!years.includes(baseYear + 1)) return;
        nextMonth = 1;
        nextYear = baseYear + 1;
      }

      setFilters((prev) => ({
        ...prev,
        year: nextYear,
        month: nextMonth,
      }));
    },
    [filters.year, filters.month, years],
  );

  const handleCurrentPeriod = useCallback(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const targetYear = years.includes(currentYear)
      ? currentYear
      : (years[years.length - 1] ?? currentYear);

    setFilters((prev) => ({
      ...prev,
      year: targetYear,
      month: now.getMonth() + 1,
    }));
  }, [years]);

  const handlePrevMonth = useCallback(
    () => handleStepMonth(-1),
    [handleStepMonth],
  );
  const handleNextMonth = useCallback(
    () => handleStepMonth(1),
    [handleStepMonth],
  );

  useShortcutListener(TALVY_SHORTCUT_EVENTS.FOCUS_SEARCH, handleFocusSearch);
  useShortcutListener(TALVY_SHORTCUT_EVENTS.CLEAR_FILTERS, handleResetFilters);
  useShortcutListener(TALVY_SHORTCUT_EVENTS.PREV_MONTH, handlePrevMonth);
  useShortcutListener(TALVY_SHORTCUT_EVENTS.NEXT_MONTH, handleNextMonth);
  useShortcutListener(TALVY_SHORTCUT_EVENTS.CURRENT_PERIOD, handleCurrentPeriod);

  const accountMap = useMemo(() => {
    const map = new Map<number, Account>();
    for (const acc of accounts) map.set(acc.id, acc);
    return map;
  }, [accounts]);

  const categoryMap = useMemo(() => {
    const map = new Map<number, Category>();
    for (const cat of categories) map.set(cat.id, cat);
    return map;
  }, [categories]);

  const paymentMethodMap = useMemo(() => {
    const map = new Map<number, PaymentMethod>();
    for (const pm of paymentMethods) map.set(pm.id, pm);
    return map;
  }, [paymentMethods]);

  const loadTransactions = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchTransactions(filters);
      setTransactions(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar os lançamentos.',
      );
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => {
    loadTransactions();
  }, [loadTransactions, refreshTrigger]);

  useEffect(() => {
    let cancelled = false;
    fetchCounterparties()
      .then((list) => {
        if (!cancelled) setCounterparties(list);
      })
      .catch(() => {
        // Non-blocking autocomplete load
      });
    return () => {
      cancelled = true;
    };
  }, [refreshTrigger]);

  function handleSort(field: TransactionSortField) {
    setFilters((prev) => {
      const isSameField = prev.sortBy === field;
      const nextDir =
        isSameField && prev.sortDir === 'desc' ? 'asc' : 'desc';
      return {
        ...prev,
        sortBy: field,
        sortDir: nextDir,
      };
    });
  }

  const handleDuplicateNextMonth = useCallback(
    async (tx: Transaction) => {
      try {
        setBusyRowId(tx.id);
        setErrorMessage(null);
        await duplicateTransactionNextMonth(tx.id);
        await loadTransactions();
        onDataChanged?.();
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Erro ao duplicar lançamento para o próximo mês.',
        );
      } finally {
        setBusyRowId(null);
      }
    },
    [loadTransactions, onDataChanged],
  );

  const handleDelete = useCallback(
    async (tx: Transaction) => {
      const label =
        tx.counterparty || tx.investmentName || formatBrlFromCents(tx.amountCents);
      const confirmed = window.confirm(
        `Deseja realmente excluir o lançamento "${label}"?`,
      );
      if (!confirmed) return;

      try {
        setBusyRowId(tx.id);
        setErrorMessage(null);
        await deleteTransaction(tx.id);
        await loadTransactions();
        onDataChanged?.();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Erro ao excluir lançamento.',
        );
      } finally {
        setBusyRowId(null);
      }
    },
    [loadTransactions, onDataChanged],
  );

  const todayIso = getTodayIsoDate();

  const summary = useMemo(() => {
    let incomeCents = 0;
    let expenseCents = 0;
    for (const tx of transactions) {
      if (tx.kind === 'income') incomeCents += tx.amountCents;
      if (tx.kind === 'expense') expenseCents += tx.amountCents;
    }
    return {
      count: transactions.length,
      incomeCents,
      expenseCents,
    };
  }, [transactions]);

  function renderSortIcon(field: TransactionSortField) {
    if (filters.sortBy !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 opacity-40" />;
    }
    return filters.sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-500" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-500" />
    );
  }

  return (
    <div className="space-y-4">
      {/* Floating Error Toast (always visible regardless of scroll position) */}
      {errorMessage && (
        <div
          role="alert"
          className="fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-3 rounded-xl border border-rose-500/40 bg-white px-4 py-3 text-sm font-medium text-rose-600 shadow-xl dark:bg-slate-900 dark:text-rose-400"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-rose-500" />
          <span className="flex-1">{errorMessage}</span>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Independent 10-field filter toolbar */}
      <TransactionFiltersBar
        filters={filters}
        onChange={setFilters}
        onReset={handleResetFilters}
        years={years}
        accounts={accounts}
        categories={categories}
        paymentMethods={paymentMethods}
        counterpartySuggestions={counterparties}
        counterpartyInputRef={counterpartyInputRef}
      />

      {/* Compact strip with filtered totals */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-900">
        <span className="font-medium text-slate-600 dark:text-slate-400">
          Exibindo{' '}
          <strong className="font-mono-num text-slate-900 dark:text-slate-100">
            {summary.count}
          </strong>{' '}
          {summary.count === 1 ? 'lançamento' : 'lançamentos'}
        </span>

        <div className="flex flex-wrap items-center gap-4">
          <span className="text-slate-600 dark:text-slate-400">
            Receitas:{' '}
            <strong className="font-mono-num text-emerald-600 dark:text-emerald-400">
              {formatBrlFromCents(summary.incomeCents)}
            </strong>
          </span>
          <span className="text-slate-600 dark:text-slate-400">
            Despesas:{' '}
            <strong className="font-mono-num text-rose-600 dark:text-rose-400">
              {formatBrlFromCents(summary.expenseCents)}
            </strong>
          </span>
        </div>
      </div>

      {/* Sortable Ledger Table */}
      <div className="rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold tracking-wider text-slate-600 uppercase dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="rounded-tl-xl px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('purchaseDate')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Data Compra
                    {renderSortIcon('purchaseDate')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('billingMonth')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Mês Fatura
                    {renderSortIcon('billingMonth')}
                  </button>
                </th>
                <th className="px-4 py-3">
                  <button
                    type="button"
                    onClick={() => handleSort('counterparty')}
                    className="inline-flex items-center gap-1.5 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Estabelecimento / Origem
                    {renderSortIcon('counterparty')}
                  </button>
                </th>
                <th className="px-4 py-3">Observações</th>
                <th className="px-4 py-3">Categoria</th>
                <th className="px-4 py-3">Conta</th>
                <th className="px-4 py-3">Forma</th>
                <th className="px-4 py-3 text-right">
                  <button
                    type="button"
                    onClick={() => handleSort('amountCents')}
                    className="ml-auto inline-flex items-center justify-end gap-1.5 hover:text-slate-900 dark:hover:text-slate-100"
                  >
                    Valor
                    {renderSortIcon('amountCents')}
                  </button>
                </th>
                <th className="rounded-tr-xl px-4 py-3 text-right">Ações</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {loading ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Carregando lançamentos...
                  </td>
                </tr>
              ) : transactions.length === 0 ? (
                <tr>
                  <td
                    colSpan={9}
                    className="px-4 py-10 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Nenhum lançamento encontrado para os filtros selecionados.
                  </td>
                </tr>
              ) : (
                transactions.map((tx) => (
                  <TransactionRow
                    key={tx.id}
                    tx={tx}
                    isFuture={tx.purchaseDate > todayIso}
                    sourceAccount={accountMap.get(tx.accountId)}
                    destAccount={
                      tx.destinationAccountId != null
                        ? accountMap.get(tx.destinationAccountId)
                        : undefined
                    }
                    category={
                      tx.categoryId != null
                        ? categoryMap.get(tx.categoryId)
                        : undefined
                    }
                    paymentMethod={
                      tx.paymentMethodId != null
                        ? paymentMethodMap.get(tx.paymentMethodId)
                        : undefined
                    }
                    isBusy={busyRowId === tx.id}
                    onEdit={onEditTransaction}
                    onDuplicate={handleDuplicateNextMonth}
                    onDelete={handleDelete}
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}