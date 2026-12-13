import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowUpRight,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Landmark,
  Scale,
  TrendingUp,
  Wallet,
  X,
  XCircle,
} from 'lucide-react';
import {
  Bar,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  TALVY_SHORTCUT_EVENTS,
  useShortcutListener,
} from '../hooks/useGlobalShortcuts';
import {
  apiRequest,
  fetchDashboardSummary,
  formatBrlFromCents,
  MONTHS_PT,
} from '../lib/api';
import type {
  DashboardCategorySeries,
  DashboardResponse,
  DateBasis,
} from '../types';

interface DashboardPageProps {
  years: number[];
  onYearsChanged: () => Promise<void> | void;
  refreshTrigger: number;
}

type MatrixKind = 'expense' | 'income';
type MatrixPeriodFilter = 'full' | 'h1' | 'h2' | 'selected';

const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

function formatSignedCents(cents: number): string {
  if (cents === 0) return formatBrlFromCents(0);
  const sign = cents > 0 ? '+' : '-';
  return `${sign}${formatBrlFromCents(Math.abs(cents))}`;
}

function formatPercent(value: number): string {
  return `${value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  })}%`;
}

function formatSignedPercent(value: number): string {
  const formatted = value.toLocaleString('pt-BR', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  if (value > 0) return `+${formatted}%`;
  return `${formatted}%`;
}

function formatCompactAxisBrl(valueReais: number): string {
  if (Math.abs(valueReais) >= 1000) {
    return `R$ ${(valueReais / 1000).toLocaleString('pt-BR', {
      maximumFractionDigits: 1,
    })}k`;
  }
  return `R$ ${valueReais.toLocaleString('pt-BR', {
    maximumFractionDigits: 0,
  })}`;
}

interface ChartPoint {
  month: number;
  monthLabel: string;
  fullMonthLabel: string;
  amountReais: number;
  amountCents: number;
  sharePercent: number;
  isSelectedMonth: boolean;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload: ChartPoint }>;
  categoryColor: string;
  kindLabel: string;
}

function CategoryXRayTooltip({
  active,
  payload,
  categoryColor,
  kindLabel,
}: CustomTooltipProps) {
  if (!active || !payload || payload.length === 0) return null;
  const point = payload[0].payload;

  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg dark:border-slate-700 dark:bg-slate-900">
      <div className="mb-1.5 flex items-center gap-2 font-semibold text-slate-900 dark:text-slate-100">
        <span
          className="h-2.5 w-2.5 rounded-full"
          style={{ backgroundColor: categoryColor }}
        />
        <span>{point.fullMonthLabel}</span>
      </div>
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">Valor:</span>
          <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
            {formatBrlFromCents(point.amountCents)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400">
            Fatia ({kindLabel}):
          </span>
          <span className="font-mono-num font-semibold text-indigo-600 dark:text-indigo-400">
            {formatPercent(point.sharePercent)}
          </span>
        </div>
      </div>
    </div>
  );
}

export function DashboardPage({
  years,
  onYearsChanged,
  refreshTrigger,
}: DashboardPageProps) {
  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => new Date().getMonth() + 1,
  );
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const currentYear = new Date().getFullYear();
    if (years.includes(currentYear)) return currentYear;
    return years[years.length - 1] ?? currentYear;
  });

  const [isAddingYear, setIsAddingYear] = useState(false);
  const [newYearInput, setNewYearInput] = useState('');
  const [savingYear, setSavingYear] = useState(false);

  const [data, setData] = useState<DashboardResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [pageError, setPageError] = useState<string | null>(null);

  const [dateBasis, setDateBasis] = useState<DateBasis>('billingMonth');
  const [matrixKind, setMatrixKind] = useState<MatrixKind>('expense');
  const [periodFilter, setPeriodFilter] = useState<MatrixPeriodFilter>('full');
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>('');

  // Keep selectedYear valid when discovered years list updates
  useEffect(() => {
    if (years.length > 0 && !years.includes(selectedYear)) {
      const currentYear = new Date().getFullYear();
      setSelectedYear(
        years.includes(currentYear) ? currentYear : years[years.length - 1],
      );
    }
  }, [years, selectedYear]);

  // Chronological period navigation shortcuts (Alt+Left, Alt+Right, Alt+H)
  const handleStepMonth = useCallback(
    (delta: -1 | 1) => {
      let nextMonth = selectedMonth + delta;
      let nextYear = selectedYear;

      if (nextMonth < 1) {
        if (!years.includes(selectedYear - 1)) return;
        nextMonth = 12;
        nextYear = selectedYear - 1;
      } else if (nextMonth > 12) {
        if (!years.includes(selectedYear + 1)) return;
        nextMonth = 1;
        nextYear = selectedYear + 1;
      }

      setSelectedYear(nextYear);
      setSelectedMonth(nextMonth);
    },
    [selectedMonth, selectedYear, years],
  );

  const handleCurrentPeriod = useCallback(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    setSelectedYear(
      years.includes(currentYear)
        ? currentYear
        : (years[years.length - 1] ?? currentYear),
    );
    setSelectedMonth(now.getMonth() + 1);
  }, [years]);

  useShortcutListener(
    TALVY_SHORTCUT_EVENTS.PREV_MONTH,
    useCallback(() => handleStepMonth(-1), [handleStepMonth]),
  );
  useShortcutListener(
    TALVY_SHORTCUT_EVENTS.NEXT_MONTH,
    useCallback(() => handleStepMonth(1), [handleStepMonth]),
  );
  useShortcutListener(TALVY_SHORTCUT_EVENTS.CURRENT_PERIOD, handleCurrentPeriod);

  // Auto-dismiss page error after 6 seconds
  useEffect(() => {
    if (!pageError) return;
    const timer = window.setTimeout(() => setPageError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [pageError]);

  const loadDashboard = useCallback(async () => {
    try {
      setLoading(true);
      const response = await fetchDashboardSummary({
        year: selectedYear,
        month: selectedMonth,
        basis: dateBasis,
      });
      setData(response);
    } catch (err) {
      setPageError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os dados do dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth, dateBasis]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard, refreshTrigger]);

  async function handleCreateYear(event: React.FormEvent) {
    event.preventDefault();
    const parsed = Number.parseInt(newYearInput, 10);
    if (Number.isNaN(parsed) || parsed < 2000 || parsed > 2100) {
      setPageError('Informe um ano válido entre 2000 e 2100.');
      return;
    }

    try {
      setSavingYear(true);
      const result = await apiRequest<{ year: number; years: number[] }>('/api/years', {
        method: 'POST',
        body: JSON.stringify({ year: parsed }),
      });
      setSelectedYear(result.year);
      setNewYearInput('');
      setIsAddingYear(false);
      await onYearsChanged();
    } catch (err) {
      setPageError(
        err instanceof Error ? err.message : 'Não foi possível adicionar o ano.',
      );
    } finally {
      setSavingYear(false);
    }
  }

  // Combined list of all categories available for X-Ray selector
  const allSeries = useMemo<DashboardCategorySeries[]>(() => {
    if (!data) return [];
    return [...data.expenseCategories, ...data.incomeCategories];
  }, [data]);

  // Keep selectedCategoryKey valid whenever data or matrixKind changes
  useEffect(() => {
    if (!data || allSeries.length === 0) return;
    const exists = allSeries.some(
      (s) => `${s.kind}:${s.categoryId}` === selectedCategoryKey,
    );
    if (!exists) {
      const preferredList =
        matrixKind === 'expense' ? data.expenseCategories : data.incomeCategories;
      const fallback = preferredList[0] ?? allSeries[0];
      if (fallback) {
        setSelectedCategoryKey(`${fallback.kind}:${fallback.categoryId}`);
      }
    }
  }, [data, allSeries, selectedCategoryKey, matrixKind]);

  const activeChartSeries = useMemo<DashboardCategorySeries | null>(() => {
    if (allSeries.length === 0) return null;
    return (
      allSeries.find((s) => `${s.kind}:${s.categoryId}` === selectedCategoryKey) ??
      allSeries[0]
    );
  }, [allSeries, selectedCategoryKey]);

  const chartData = useMemo<ChartPoint[]>(() => {
    if (!activeChartSeries) return [];
    return activeChartSeries.months.map((pt, idx) => ({
      month: pt.month,
      monthLabel: SHORT_MONTHS_PT[idx],
      fullMonthLabel: MONTHS_PT[idx]?.label ?? SHORT_MONTHS_PT[idx],
      amountReais: Number((pt.amountCents / 100).toFixed(2)),
      amountCents: pt.amountCents,
      sharePercent: pt.sharePercent,
      isSelectedMonth: pt.month === selectedMonth,
    }));
  }, [activeChartSeries, selectedMonth]);

  // Period-filtered months (0-based indices) for Matrix Table
  const visibleMonthIndices = useMemo<number[]>(() => {
    if (periodFilter === 'h1') return [0, 1, 2, 3, 4, 5];
    if (periodFilter === 'h2') return [6, 7, 8, 9, 10, 11];
    if (periodFilter === 'selected') return [selectedMonth - 1];
    return [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
  }, [periodFilter, selectedMonth]);

  const matrixCategories = useMemo<DashboardCategorySeries[]>(() => {
    if (!data) return [];
    return matrixKind === 'expense' ? data.expenseCategories : data.incomeCategories;
  }, [data, matrixKind]);

  const matrixPeriodGrandTotalCents = useMemo(() => {
    if (!data) return 0;
    const totalsArray =
      matrixKind === 'expense'
        ? data.monthlyTotals.expenseCents
        : data.monthlyTotals.incomeCents;
    return visibleMonthIndices.reduce((sum, idx) => sum + (totalsArray[idx] ?? 0), 0);
  }, [data, matrixKind, visibleMonthIndices]);

  function handleSelectMatrixCategory(series: DashboardCategorySeries) {
    setSelectedCategoryKey(`${series.kind}:${series.categoryId}`);
  }

  function handleSwitchMatrixKind(nextKind: MatrixKind) {
    setMatrixKind(nextKind);
    if (!data) return;
    const list =
      nextKind === 'expense' ? data.expenseCategories : data.incomeCategories;
    if (list.length > 0) {
      setSelectedCategoryKey(`${list[0].kind}:${list[0].categoryId}`);
    }
  }

  const kpis = data?.kpis;
  const selectedMonthName =
    MONTHS_PT.find((m) => m.value === selectedMonth)?.label ?? '';
  const investedProfitPos = (kpis?.investedProfitCents ?? 0) >= 0;
  const monthlyNetPos = (kpis?.monthlyNetCents ?? 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Page Period Controls: Month + Year + New Year */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="text-sm font-medium text-slate-700 dark:text-slate-300">
          Competência:{' '}
          <span className="font-semibold text-slate-900 dark:text-slate-100">
            {selectedMonthName} <span className="font-mono-num">{selectedYear}</span>
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Mês"
            title="Mês (Alt+← / Alt+→)"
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
                disabled={savingYear}
                className="h-9 rounded-lg bg-indigo-600 px-3 text-xs font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
              >
                {savingYear ? '...' : 'Salvar'}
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
        </div>
      </div>

      {/* Top 5 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        {/* 1. Saldo em Contas */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Saldo em Contas
            </span>
            <Wallet className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
            {formatBrlFromCents(kpis?.accountsBalanceCents ?? 0)}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Fechamento {selectedMonthName.slice(0, 3)}/{selectedYear}
          </div>
        </div>

        {/* 2. Patrimônio Investido */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Patrimônio Investido
            </span>
            <TrendingUp className="h-4 w-4 text-amber-500" />
          </div>
          <div className="font-mono-num mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
            {formatBrlFromCents(kpis?.investedBalanceCents ?? 0)}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.2 text-[11px] font-semibold ${
                investedProfitPos
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatSignedCents(kpis?.investedProfitCents ?? 0)} (
              {formatSignedPercent(kpis?.investedProfitPercent ?? 0)})
            </span>
          </div>
        </div>

        {/* 3. Entradas */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Entradas ({selectedMonthName.slice(0, 3)})
            </span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="font-mono-num mt-2 text-xl font-bold text-emerald-600 dark:text-emerald-400">
            {formatBrlFromCents(kpis?.monthlyIncomeCents ?? 0)}
          </div>
        </div>

        {/* 4. Gastos */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Gastos ({selectedMonthName.slice(0, 3)})
            </span>
            <ArrowUpRight className="h-4 w-4 text-rose-500" />
          </div>
          <div className="font-mono-num mt-2 text-xl font-bold text-rose-600 dark:text-rose-400">
            {formatBrlFromCents(kpis?.monthlyExpenseCents ?? 0)}
          </div>
        </div>

        {/* 5. Balanço do Mês */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Balanço do Mês
            </span>
            <Scale className="h-4 w-4 text-indigo-500" />
          </div>
          <div
            className={`font-mono-num mt-2 text-xl font-bold ${
              monthlyNetPos
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatSignedCents(kpis?.monthlyNetCents ?? 0)}
          </div>
          <div className="mt-1 flex items-center gap-1.5">
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.2 text-[11px] font-semibold ${
                monthlyNetPos
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
              }`}
            >
              Economia: {formatSignedPercent(kpis?.savingsRatePercent ?? 0)}
            </span>
          </div>
        </div>
      </div>

      {/* Middle Section 1: Raio-X por Categoria (12-Month Chart) */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Raio-X por Categoria
            </h3>
            {activeChartSeries && (
              <span
                className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                  activeChartSeries.kind === 'expense'
                    ? 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
                    : 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                }`}
              >
                {activeChartSeries.kind === 'expense' ? 'Despesa' : 'Receita'}
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Category Selector */}
            <select
              aria-label="Categoria do Raio-X"
              value={selectedCategoryKey}
              onChange={(e) => setSelectedCategoryKey(e.target.value)}
              className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {data && data.expenseCategories.length > 0 && (
                <optgroup label="Despesas">
                  {data.expenseCategories.map((cat) => (
                    <option
                      key={`expense:${cat.categoryId}`}
                      value={`expense:${cat.categoryId}`}
                    >
                      {cat.categoryName} ({formatBrlFromCents(cat.annualTotalCents)})
                    </option>
                  ))}
                </optgroup>
              )}
              {data && data.incomeCategories.length > 0 && (
                <optgroup label="Receitas">
                  {data.incomeCategories.map((cat) => (
                    <option
                      key={`income:${cat.categoryId}`}
                      value={`income:${cat.categoryId}`}
                    >
                      {cat.categoryName} ({formatBrlFromCents(cat.annualTotalCents)})
                    </option>
                  ))}
                </optgroup>
              )}
            </select>

            {/* Date Basis Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setDateBasis('billingMonth')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  dateBasis === 'billingMonth'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Mês Pagamento
              </button>
              <button
                type="button"
                onClick={() => setDateBasis('purchaseDate')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  dateBasis === 'purchaseDate'
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Data Compra
              </button>
            </div>
          </div>
        </div>

        {/* Selected Category Summary Strip */}
        {activeChartSeries && (
          <div className="mb-4 flex flex-wrap items-center gap-4 rounded-lg border border-slate-200/80 bg-slate-50/70 px-4 py-2.5 text-xs dark:border-slate-800 dark:bg-slate-950/60">
            <div className="flex items-center gap-2">
              <span
                className="h-3 w-3 rounded-full"
                style={{ backgroundColor: activeChartSeries.categoryColor }}
              />
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {activeChartSeries.categoryName}
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-400">
              Total {selectedYear}:{' '}
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {formatBrlFromCents(activeChartSeries.annualTotalCents)}
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-400">
              Fatia anual:{' '}
              <span className="font-mono-num font-semibold text-indigo-600 dark:text-indigo-400">
                {formatPercent(activeChartSeries.annualSharePercent)}
              </span>
            </div>
            <div className="text-slate-600 dark:text-slate-400">
              {selectedMonthName}:{' '}
              <span className="font-mono-num font-semibold text-slate-900 dark:text-slate-100">
                {formatBrlFromCents(
                  activeChartSeries.months[selectedMonth - 1]?.amountCents ?? 0,
                )}
              </span>{' '}
              (
              <span className="font-mono-num">
                {formatPercent(
                  activeChartSeries.months[selectedMonth - 1]?.sharePercent ?? 0,
                )}
              </span>
              )
            </div>
          </div>
        )}

        {/* Recharts 12-Month Chart */}
        {loading && !data ? (
          <div className="flex h-72 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Carregando gráfico...
          </div>
        ) : chartData.length === 0 ? (
          <div className="flex h-72 items-center justify-center text-sm text-slate-500 dark:text-slate-400">
            Nenhuma categoria cadastrada.
          </div>
        ) : (
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart
                data={chartData}
                margin={{ top: 10, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                  stroke="#334155"
                  opacity={0.22}
                />
                <XAxis
                  dataKey="monthLabel"
                  tick={{ fontSize: 12, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  yAxisId="left"
                  tickFormatter={formatCompactAxisBrl}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={74}
                />
                <YAxis
                  yAxisId="right"
                  orientation="right"
                  domain={[0, 100]}
                  tickFormatter={(v: number) => `${v}%`}
                  tick={{ fontSize: 11, fill: '#94a3b8' }}
                  axisLine={false}
                  tickLine={false}
                  width={44}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(99, 102, 241, 0.08)' }}
                  content={
                    <CategoryXRayTooltip
                      categoryColor={activeChartSeries?.categoryColor ?? '#6366f1'}
                      kindLabel={
                        activeChartSeries?.kind === 'income' ? 'Receitas' : 'Despesas'
                      }
                    />
                  }
                />
                <Bar
                  yAxisId="left"
                  dataKey="amountReais"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={42}
                >
                  {chartData.map((entry) => (
                    <Cell
                      key={entry.month}
                      fill={activeChartSeries?.categoryColor ?? '#6366f1'}
                      fillOpacity={entry.isSelectedMonth ? 1 : 0.72}
                    />
                  ))}
                </Bar>
                <Line
                  yAxisId="right"
                  type="monotone"
                  dataKey="sharePercent"
                  stroke="#f59e0b"
                  strokeWidth={2}
                  dot={{ r: 3, fill: '#f59e0b', strokeWidth: 0 }}
                  activeDot={{ r: 5 }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Middle Section 2: Resumo Mensal por Categoria (Interactive Matrix Table) */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-4 dark:border-slate-800">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Resumo Mensal por Categoria
          </h3>

          <div className="flex flex-wrap items-center gap-2.5">
            {/* Despesas / Receitas Toggle */}
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 dark:border-slate-800 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => handleSwitchMatrixKind('expense')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  matrixKind === 'expense'
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Despesas
              </button>
              <button
                type="button"
                onClick={() => handleSwitchMatrixKind('income')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                  matrixKind === 'income'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                }`}
              >
                Receitas
              </button>
            </div>

            {/* Period Filter */}
            <select
              aria-label="Período da matriz"
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value as MatrixPeriodFilter)}
              className="h-8 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              <option value="full">Ano Completo (12m)</option>
              <option value="h1">1º Semestre (Jan–Jun)</option>
              <option value="h2">2º Semestre (Jul–Dez)</option>
              <option value="selected">Mês Selecionado ({selectedMonthName})</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 dark:bg-slate-950">
                  Categoria
                </th>
                {visibleMonthIndices.map((idx) => (
                  <th
                    key={idx}
                    className={`px-3 py-3 text-right ${
                      idx + 1 === selectedMonth
                        ? 'text-indigo-600 dark:text-indigo-400'
                        : ''
                    }`}
                  >
                    {SHORT_MONTHS_PT[idx]}
                  </th>
                ))}
                <th className="px-4 py-3 text-right">Total (R$)</th>
                <th className="px-4 py-3 text-right">%</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {matrixCategories.length === 0 ? (
                <tr>
                  <td
                    colSpan={visibleMonthIndices.length + 3}
                    className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Nenhuma categoria encontrada.
                  </td>
                </tr>
              ) : (
                matrixCategories.map((series) => {
                  const isSynced =
                    selectedCategoryKey === `${series.kind}:${series.categoryId}`;
                  const periodSubtotalCents = visibleMonthIndices.reduce(
                    (sum, idx) => sum + (series.months[idx]?.amountCents ?? 0),
                    0,
                  );
                  const periodSharePercent =
                    matrixPeriodGrandTotalCents > 0
                      ? (periodSubtotalCents / matrixPeriodGrandTotalCents) * 100
                      : 0;

                  return (
                    <tr
                      key={`${series.kind}:${series.categoryId}`}
                      onClick={() => handleSelectMatrixCategory(series)}
                      className={`cursor-pointer transition-colors ${
                        isSynced
                          ? 'bg-indigo-500/10 dark:bg-indigo-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/50'
                      }`}
                    >
                      <td className="sticky left-0 z-10 bg-inherit px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                        <div className="flex items-center gap-2 whitespace-nowrap">
                          <span
                            className="h-2.5 w-2.5 shrink-0 rounded-full"
                            style={{ backgroundColor: series.categoryColor }}
                          />
                          <span>{series.categoryName}</span>
                        </div>
                      </td>

                      {visibleMonthIndices.map((idx) => {
                        const cell = series.months[idx];
                        const val = cell?.amountCents ?? 0;
                        return (
                          <td
                            key={idx}
                            className={`font-mono-num whitespace-nowrap px-3 py-2.5 text-right ${
                              val === 0
                                ? 'text-slate-400 dark:text-slate-600'
                                : 'text-slate-700 dark:text-slate-200'
                            }`}
                          >
                            <div>{formatBrlFromCents(val)}</div>
                            {val > 0 && (
                              <div className="text-[10px] text-slate-400 dark:text-slate-500">
                                {formatPercent(cell?.sharePercent ?? 0)}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatBrlFromCents(periodSubtotalCents)}
                      </td>

                      <td className="font-mono-num whitespace-nowrap px-4 py-2.5 text-right font-semibold text-indigo-600 dark:text-indigo-400">
                        {formatPercent(periodSharePercent)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            {matrixCategories.length > 0 && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50/90 font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-950/80 dark:text-slate-100">
                  <td className="sticky left-0 z-10 bg-slate-50 px-4 py-3 dark:bg-slate-950">
                    Total {matrixKind === 'expense' ? 'Despesas' : 'Receitas'}
                  </td>
                  {visibleMonthIndices.map((idx) => {
                    const monthTotal =
                      matrixKind === 'expense'
                        ? (data?.monthlyTotals.expenseCents[idx] ?? 0)
                        : (data?.monthlyTotals.incomeCents[idx] ?? 0);
                    return (
                      <td
                        key={idx}
                        className="font-mono-num whitespace-nowrap px-3 py-3 text-right"
                      >
                        {formatBrlFromCents(monthTotal)}
                      </td>
                    );
                  })}
                  <td className="font-mono-num whitespace-nowrap px-4 py-3 text-right">
                    {formatBrlFromCents(matrixPeriodGrandTotalCents)}
                  </td>
                  <td className="font-mono-num whitespace-nowrap px-4 py-3 text-right">
                    {matrixPeriodGrandTotalCents > 0 ? '100,0%' : '0,0%'}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Bottom Section: Account Balance & Reconciliation Status Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Contas & Checagem — {selectedMonthName} {selectedYear}
          </h3>
        </div>

        {!data || data.accountCards.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
            Nenhuma conta ativa cadastrada.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {data.accountCards.map((acc) => {
              const isNetPos = acc.netChangeCents >= 0;

              return (
                <div
                  key={acc.accountId}
                  className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span
                        className="flex h-7 w-7 items-center justify-center rounded-lg text-white"
                        style={{ backgroundColor: acc.accountColor }}
                      >
                        <Landmark className="h-3.5 w-3.5" />
                      </span>
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {acc.accountName}
                      </span>
                    </div>

                    {acc.status === 'CERTO' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        <CheckCircle2 className="h-3 w-3" />
                        CERTO
                      </span>
                    ) : acc.status === 'ERRADO' ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[11px] font-semibold text-rose-700 dark:text-rose-400">
                        <XCircle className="h-3 w-3" />
                        ERRADO
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        <Clock className="h-3 w-3" />
                        PENDENTE
                      </span>
                    )}
                  </div>

                  <div className="font-mono-num mt-3 text-xl font-bold text-slate-900 dark:text-slate-100">
                    {formatBrlFromCents(acc.closingCents)}
                  </div>

                  <div className="mt-2 flex items-center justify-between border-t border-slate-100 pt-2 text-xs dark:border-slate-800">
                    <span className="text-slate-500 dark:text-slate-400">
                      Variação mês:
                    </span>
                    <span
                      className={`font-mono-num font-medium ${
                        acc.netChangeCents === 0
                          ? 'text-slate-500 dark:text-slate-400'
                          : isNetPos
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {formatSignedCents(acc.netChangeCents)}
                    </span>
                  </div>

                  {acc.status === 'ERRADO' && acc.differenceCents !== null && (
                    <div className="font-mono-num mt-1.5 rounded-md bg-rose-500/10 px-2 py-1 text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Diferença: {formatSignedCents(acc.differenceCents)}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Floating Bottom-Right Error Toast */}
      {pageError && (
        <div
          role="alert"
          className="fixed right-5 bottom-5 z-50 flex max-w-md items-center gap-2.5 rounded-xl border border-rose-500/40 bg-white px-4 py-3 text-sm font-medium text-rose-600 shadow-lg dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-400"
        >
          <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
          <span className="flex-1">{pageError}</span>
          <button
            type="button"
            onClick={() => setPageError(null)}
            className="rounded p-0.5 text-rose-500/70 hover:text-rose-600 dark:hover:text-rose-300"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}