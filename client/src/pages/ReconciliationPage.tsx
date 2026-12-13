import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, Clock, Layers, X, XCircle } from 'lucide-react';
import { AccountReconciliationCard } from '../components/AccountReconciliationCard';
import {
  fetchYearlyReconciliation,
  formatBrlFromCents,
  MONTHS_PT,
} from '../lib/api';
import type {
  MonthlyReconciliationRow,
  YearlyReconciliationResponse,
} from '../types';

interface ReconciliationPageProps {
  selectedYear: number;
  refreshTrigger?: number;
}

function getMonthName(month: number): string {
  return MONTHS_PT.find((item) => item.value === month)?.label ?? String(month);
}

function formatSignedBrl(cents: number): string {
  if (cents > 0) return `+${formatBrlFromCents(cents)}`;
  return formatBrlFromCents(cents);
}

function StatusBadge({ row }: { row: MonthlyReconciliationRow }) {
  if (row.status === 'CERTO') {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-semibold text-emerald-600 dark:text-emerald-400">
        <CheckCircle2 className="h-3.5 w-3.5" />
        CERTO
      </span>
    );
  }

  if (row.status === 'ERRADO') {
    const diffLabel =
      row.differenceCents !== null ? ` (${formatSignedBrl(row.differenceCents)})` : '';
    return (
      <span className="font-mono-num inline-flex items-center gap-1.5 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-0.5 text-xs font-semibold text-rose-600 dark:text-rose-400">
        <XCircle className="h-3.5 w-3.5 shrink-0" />
        <span>ERRADO{diffLabel}</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-0.5 text-xs font-semibold text-amber-600 dark:text-amber-400">
      <Clock className="h-3.5 w-3.5" />
      PENDENTE
    </span>
  );
}

export function ReconciliationPage({
  selectedYear,
  refreshTrigger = 0,
}: ReconciliationPageProps) {
  const [data, setData] = useState<YearlyReconciliationResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const loadReconciliation = useCallback(async (showSpinner = true) => {
    if (showSpinner) {
      setIsLoading(true);
    }
    try {
      const response = await fetchYearlyReconciliation(selectedYear);
      setData(response);
      setErrorMessage(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Erro ao carregar dados de checagem bancária.',
      );
    } finally {
      if (showSpinner) {
        setIsLoading(false);
      }
    }
  }, [selectedYear]);

  useEffect(() => {
    loadReconciliation(true);
  }, [loadReconciliation, refreshTrigger]);

  // Auto-dismiss floating error toast after 6000ms
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => {
      setErrorMessage(null);
    }, 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  const handleSilentRefresh = useCallback(async () => {
    await loadReconciliation(false);
  }, [loadReconciliation]);

  const unifiedMonths = data?.unified.months ?? [];
  const firstMonthOpening = unifiedMonths[0]?.openingCents ?? 0;
  const lastMonthClosing = unifiedMonths[unifiedMonths.length - 1]?.closingCents ?? 0;

  return (
    <div className="space-y-6">
      {/* Consolidated 12-Month Unified Summary */}
      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600/10 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
              <Layers className="h-4 w-4" />
            </div>
            <h3 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">
              Resumo Unificado — <span className="font-mono-num">{selectedYear}</span>
            </h3>
          </div>

          {data && (
            <div className="flex items-center gap-4 text-xs">
              <span className="text-slate-500 dark:text-slate-400">
                Lucro Anual:{' '}
                <strong
                  className={`font-mono-num font-semibold ${
                    data.unified.annualNetChangeCents >= 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  {formatSignedBrl(data.unified.annualNetChangeCents)}
                </strong>
              </span>
              <span className="text-slate-500 dark:text-slate-400">
                Gasto Anual:{' '}
                <strong className="font-mono-num font-semibold text-rose-600 dark:text-rose-400">
                  {formatBrlFromCents(data.unified.annualExpenseCents)}
                </strong>
              </span>
            </div>
          )}
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                <th className="px-4 py-3">Mês</th>
                <th className="px-4 py-3 text-right">Começo</th>
                <th className="px-4 py-3 text-right">Lucro</th>
                <th className="px-4 py-3 text-right">Gasto</th>
                <th className="px-4 py-3 text-right">Final</th>
                <th className="px-4 py-3 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {isLoading && !data ? (
                <tr>
                  <td
                    colSpan={6}
                    className="px-4 py-8 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    Carregando consolidação de {selectedYear}...
                  </td>
                </tr>
              ) : (
                unifiedMonths.map((row) => (
                  <tr
                    key={row.yearMonth}
                    className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {getMonthName(row.month)}
                    </td>
                    <td className="font-mono-num px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                      {formatBrlFromCents(row.openingCents)}
                    </td>
                    <td
                      className={`font-mono-num px-4 py-2.5 text-right font-medium ${
                        row.netChangeCents > 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : row.netChangeCents < 0
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatSignedBrl(row.netChangeCents)}
                    </td>
                    <td className="font-mono-num px-4 py-2.5 text-right text-rose-600 dark:text-rose-400">
                      {formatBrlFromCents(row.expenseCents)}
                    </td>
                    <td className="font-mono-num px-4 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                      {formatBrlFromCents(row.closingCents)}
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      <StatusBadge row={row} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>

            {data && (
              <tfoot>
                <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold dark:border-slate-800 dark:bg-slate-950/80">
                  <td className="px-4 py-3 text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300">
                    Total {selectedYear}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-slate-700 dark:text-slate-300">
                    {formatBrlFromCents(firstMonthOpening)}
                  </td>
                  <td
                    className={`font-mono-num px-4 py-3 text-right ${
                      data.unified.annualNetChangeCents >= 0
                        ? 'text-emerald-600 dark:text-emerald-400'
                        : 'text-rose-600 dark:text-rose-400'
                    }`}
                  >
                    {formatSignedBrl(data.unified.annualNetChangeCents)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-rose-600 dark:text-rose-400">
                    {formatBrlFromCents(data.unified.annualExpenseCents)}
                  </td>
                  <td className="font-mono-num px-4 py-3 text-right text-slate-900 dark:text-slate-100">
                    {formatBrlFromCents(lastMonthClosing)}
                  </td>
                  <td className="px-4 py-3 text-right text-xs text-slate-400">—</td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </section>

      {/* Per-Account Monthly Breakdown Cards */}
      {data && data.accounts.length > 0 && (
        <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
          {data.accounts.map((account) => (
            <AccountReconciliationCard
              key={account.accountId}
              account={account}
              onSaved={handleSilentRefresh}
              onError={setErrorMessage}
            />
          ))}
        </div>
      )}

      {data && data.accounts.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Nenhuma conta ativa cadastrada para checagem bancária.
        </div>
      )}

      {/* Floating Bottom-Right Error Toast */}
      {errorMessage && (
        <div
          role="alert"
          className="fixed right-5 bottom-5 z-50 flex max-w-md items-start gap-3 rounded-xl border border-rose-500/30 bg-white px-4 py-3 text-sm text-rose-700 shadow-lg dark:border-rose-500/40 dark:bg-slate-900 dark:text-rose-300"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500" />
          <p className="flex-1 leading-snug">{errorMessage}</p>
          <button
            type="button"
            aria-label="Fechar alerta"
            onClick={() => setErrorMessage(null)}
            className="rounded p-0.5 text-rose-500 transition-colors hover:bg-rose-500/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
    </div>
  );
}