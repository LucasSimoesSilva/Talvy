import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Clock, Loader2, Wallet, XCircle } from 'lucide-react';
import {
  centsToInputString,
  formatBrlFromCents,
  MONTHS_PT,
  parseBrlInputToCents,
  upsertMonthlyReconciliation,
} from '../lib/api';
import type {
  AccountReconciliationSummary,
  AccountType,
  MonthlyReconciliationRow,
} from '../types';

interface AccountReconciliationCardProps {
  account: AccountReconciliationSummary;
  onSaved: () => Promise<void> | void;
  onError: (message: string) => void;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta Corrente',
  cash: 'Dinheiro Físico',
  savings: 'Poupança',
};

function getMonthName(month: number): string {
  return MONTHS_PT.find((item) => item.value === month)?.label ?? String(month);
}

function formatSignedBrl(cents: number): string {
  if (cents > 0) return `+${formatBrlFromCents(cents)}`;
  return formatBrlFromCents(cents);
}

function AccountMonthStatusBadge({ row }: { row: MonthlyReconciliationRow }) {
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

interface ExpectedBalanceCellProps {
  accountId: number;
  row: MonthlyReconciliationRow;
  inputRef: (el: HTMLInputElement | null) => void;
  onAdvanceNextPending: (currentMonth: number) => void;
  onSaved: () => Promise<void> | void;
  onError: (message: string) => void;
}

function ExpectedBalanceCell({
  accountId,
  row,
  inputRef,
  onAdvanceNextPending,
  onSaved,
  onError,
}: ExpectedBalanceCellProps) {
  const [draft, setDraft] = useState<string>(() =>
    row.expectedBalanceCents !== null ? centsToInputString(row.expectedBalanceCents) : '',
  );
  const [isSaving, setIsSaving] = useState(false);
  const skipNextBlurRef = useRef(false);

  // Sync local input string whenever server data changes
  useEffect(() => {
    setDraft(
      row.expectedBalanceCents !== null ? centsToInputString(row.expectedBalanceCents) : '',
    );
  }, [row.expectedBalanceCents, row.yearMonth]);

  const commitChange = async () => {
    if (skipNextBlurRef.current) {
      skipNextBlurRef.current = false;
      return;
    }
    if (isSaving) return;

    const trimmed = draft.trim();
    const nextCents = trimmed === '' ? null : parseBrlInputToCents(trimmed);

    // Avoid redundant network request if value did not change
    if (nextCents === row.expectedBalanceCents) {
      setDraft(nextCents !== null ? centsToInputString(nextCents) : '');
      return;
    }

    setIsSaving(true);
    try {
      await upsertMonthlyReconciliation({
        accountId,
        yearMonth: row.yearMonth,
        expectedBalanceCents: nextCents,
      });
      await onSaved();
    } catch (err) {
      // Revert input draft on save failure and trigger floating error toast
      setDraft(
        row.expectedBalanceCents !== null ? centsToInputString(row.expectedBalanceCents) : '',
      );
      onError(
        err instanceof Error ? err.message : 'Erro ao salvar saldo esperado da conta.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      // Focusing the next pending input triggers onBlur on this input to commit its value
      onAdvanceNextPending(row.month);
    } else if (event.key === 'Escape') {
      skipNextBlurRef.current = true;
      setDraft(
        row.expectedBalanceCents !== null ? centsToInputString(row.expectedBalanceCents) : '',
      );
      event.currentTarget.blur();
    }
  };

  return (
    <div className="inline-flex items-center justify-end gap-1.5">
      <div className="relative flex items-center">
        <span className="pointer-events-none absolute left-2.5 text-xs text-slate-400">
          R$
        </span>
        <input
          ref={inputRef}
          type="text"
          inputMode="decimal"
          aria-label={`Saldo esperado ${getMonthName(row.month)}`}
          placeholder="—"
          value={draft}
          disabled={isSaving}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitChange}
          onKeyDown={handleKeyDown}
          className="font-mono-num h-8 w-32 rounded-lg border border-slate-200 bg-white pr-2.5 pl-8 text-right text-xs font-medium text-slate-900 transition-colors placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none disabled:opacity-60 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
        />
      </div>
      {isSaving && <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-500" />}
    </div>
  );
}

export function AccountReconciliationCard({
  account,
  onSaved,
  onError,
}: AccountReconciliationCardProps) {
  const monthInputRefs = useRef<Record<number, HTMLInputElement | null>>({});

  const firstMonthOpening = account.months[0]?.openingCents ?? 0;
  const lastMonthClosing = account.months[account.months.length - 1]?.closingCents ?? 0;

  const handleAdvanceNextPending = (currentMonth: number) => {
    const nextPendingAfter = account.months.find(
      (m) => m.month > currentMonth && m.expectedBalanceCents === null,
    );
    const targetRow =
      nextPendingAfter ??
      account.months.find(
        (m) => m.month !== currentMonth && m.expectedBalanceCents === null,
      );

    if (targetRow) {
      const nextInput = monthInputRefs.current[targetRow.month];
      if (nextInput) {
        nextInput.focus();
        nextInput.select();
        return;
      }
    }

    monthInputRefs.current[currentMonth]?.blur();
  };

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      {/* Account Card Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-5 py-3.5 dark:border-slate-800">
        <div className="flex items-center gap-2.5">
          <span
            className="h-3.5 w-3.5 shrink-0 rounded-full"
            style={{ backgroundColor: account.accountColor }}
          />
          <Wallet className="h-4 w-4 text-slate-500 dark:text-slate-400" />
          <h3 className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {account.accountName}
          </h3>
          <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
            {ACCOUNT_TYPE_LABELS[account.accountType]}
          </span>
        </div>

        <div className="flex items-center gap-4 text-xs">
          <span className="text-slate-500 dark:text-slate-400">
            Lucro Anual:{' '}
            <strong
              className={`font-mono-num font-semibold ${
                account.annualNetChangeCents >= 0
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatSignedBrl(account.annualNetChangeCents)}
            </strong>
          </span>
          <span className="text-slate-500 dark:text-slate-400">
            Gasto Anual:{' '}
            <strong className="font-mono-num font-semibold text-rose-600 dark:text-rose-400">
              {formatBrlFromCents(account.annualExpenseCents)}
            </strong>
          </span>
        </div>
      </div>

      {/* 12-Month Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
              <th className="px-4 py-2.5">Mês</th>
              <th className="px-4 py-2.5 text-right">Começo</th>
              <th className="px-4 py-2.5 text-right">Lucro</th>
              <th className="px-4 py-2.5 text-right">Gasto</th>
              <th className="px-4 py-2.5 text-right">Final</th>
              <th className="px-4 py-2.5 text-right">Saldo Esperado</th>
              <th className="px-4 py-2.5 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {account.months.map((row) => (
              <tr
                key={row.yearMonth}
                className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
              >
                <td className="px-4 py-2 font-medium text-slate-900 dark:text-slate-100">
                  {getMonthName(row.month)}
                </td>
                <td className="font-mono-num px-4 py-2 text-right text-slate-700 dark:text-slate-300">
                  {formatBrlFromCents(row.openingCents)}
                </td>
                <td
                  className={`font-mono-num px-4 py-2 text-right font-medium ${
                    row.netChangeCents > 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : row.netChangeCents < 0
                        ? 'text-rose-600 dark:text-rose-400'
                        : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {formatSignedBrl(row.netChangeCents)}
                </td>
                <td className="font-mono-num px-4 py-2 text-right text-rose-600 dark:text-rose-400">
                  {formatBrlFromCents(row.expenseCents)}
                </td>
                <td className="font-mono-num px-4 py-2 text-right font-semibold text-slate-900 dark:text-slate-100">
                  {formatBrlFromCents(row.closingCents)}
                </td>
                <td className="px-4 py-2 text-right">
                  <ExpectedBalanceCell
                    accountId={account.accountId}
                    row={row}
                    inputRef={(el) => {
                      if (el) {
                        monthInputRefs.current[row.month] = el;
                      } else {
                        delete monthInputRefs.current[row.month];
                      }
                    }}
                    onAdvanceNextPending={handleAdvanceNextPending}
                    onSaved={onSaved}
                    onError={onError}
                  />
                </td>
                <td className="px-4 py-2 text-right">
                  <AccountMonthStatusBadge row={row} />
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-200 bg-slate-50 font-semibold dark:border-slate-800 dark:bg-slate-950/80">
              <td className="px-4 py-2.5 text-xs uppercase tracking-wider text-slate-600 dark:text-slate-300">
                Total
              </td>
              <td className="font-mono-num px-4 py-2.5 text-right text-slate-700 dark:text-slate-300">
                {formatBrlFromCents(firstMonthOpening)}
              </td>
              <td
                className={`font-mono-num px-4 py-2.5 text-right ${
                  account.annualNetChangeCents >= 0
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-rose-600 dark:text-rose-400'
                }`}
              >
                {formatSignedBrl(account.annualNetChangeCents)}
              </td>
              <td className="font-mono-num px-4 py-2.5 text-right text-rose-600 dark:text-rose-400">
                {formatBrlFromCents(account.annualExpenseCents)}
              </td>
              <td className="font-mono-num px-4 py-2.5 text-right text-slate-900 dark:text-slate-100">
                {formatBrlFromCents(lastMonthClosing)}
              </td>
              <td className="px-4 py-2.5 text-right text-xs text-slate-400">—</td>
              <td className="px-4 py-2.5 text-right text-xs text-slate-400">—</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}