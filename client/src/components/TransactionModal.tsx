import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  X,
} from 'lucide-react';
import {
  centsToInputString,
  createTransaction,
  fetchCounterparties,
  parseBrlInputToCents,
  updateTransaction,
} from '../lib/api';
import { getTodayIsoDate, resolveDefaultBillingMonth } from '../lib/billingMonth';
import type {
  Account,
  Category,
  PaymentMethod,
  Transaction,
  TransactionKind,
  TransactionPayload,
} from '../types';

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (saved: Transaction) => void;
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  editingTransaction?: Transaction | null;
}

const KIND_TABS: Array<{
  key: TransactionKind;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    key: 'expense',
    label: 'Despesa',
    icon: ArrowUpRight,
    activeClass:
      'bg-rose-600 text-white shadow-sm dark:bg-rose-600 dark:text-white',
  },
  {
    key: 'income',
    label: 'Receita',
    icon: ArrowDownLeft,
    activeClass:
      'bg-emerald-600 text-white shadow-sm dark:bg-emerald-600 dark:text-white',
  },
  {
    key: 'transfer',
    label: 'Transferência',
    icon: ArrowLeftRight,
    activeClass:
      'bg-indigo-600 text-white shadow-sm dark:bg-indigo-600 dark:text-white',
  },
];

export function TransactionModal({
  isOpen,
  onClose,
  onSaved,
  accounts,
  categories,
  paymentMethods,
  editingTransaction,
}: TransactionModalProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((acc) => acc.isActive === 1),
    [accounts],
  );
  const activeCategories = useMemo(
    () => categories.filter((cat) => cat.isActive === 1),
    [categories],
  );
  const activePaymentMethods = useMemo(
    () => paymentMethods.filter((pm) => pm.isActive === 1),
    [paymentMethods],
  );

  const selectableAccountsForSource = useMemo(() => {
    const map = new Map<number, Account>();
    for (const acc of activeAccounts) map.set(acc.id, acc);
    if (editingTransaction) {
      const orig = accounts.find((a) => a.id === editingTransaction.accountId);
      if (orig) map.set(orig.id, orig);
    }
    return Array.from(map.values());
  }, [activeAccounts, accounts, editingTransaction]);

  const selectableAccountsForDestination = useMemo(() => {
    const map = new Map<number, Account>();
    for (const acc of activeAccounts) map.set(acc.id, acc);
    if (editingTransaction?.destinationAccountId) {
      const origDest = accounts.find(
        (a) => a.id === editingTransaction.destinationAccountId,
      );
      if (origDest) map.set(origDest.id, origDest);
    }
    return Array.from(map.values());
  }, [activeAccounts, accounts, editingTransaction]);

  const selectablePaymentMethods = useMemo(() => {
    const map = new Map<number, PaymentMethod>();
    for (const pm of activePaymentMethods) map.set(pm.id, pm);
    if (editingTransaction?.paymentMethodId) {
      const origPm = paymentMethods.find(
        (p) => p.id === editingTransaction.paymentMethodId,
      );
      if (origPm) map.set(origPm.id, origPm);
    }
    return Array.from(map.values());
  }, [activePaymentMethods, paymentMethods, editingTransaction]);

  const [kind, setKind] = useState<TransactionKind>('expense');
  const [amountInput, setAmountInput] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(getTodayIsoDate());
  const [billingMonth, setBillingMonth] = useState(getTodayIsoDate().slice(0, 7));
  const [billingMonthTouched, setBillingMonthTouched] = useState(false);
  const [accountId, setAccountId] = useState<number>(0);
  const [destinationAccountId, setDestinationAccountId] = useState<number>(0);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [paymentMethodId, setPaymentMethodId] = useState<number>(0);
  const [counterparty, setCounterparty] = useState('');
  const [notes, setNotes] = useState('');
  const [counterpartySuggestions, setCounterpartySuggestions] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const filteredCategories = useMemo(() => {
    if (kind === 'transfer') return [];
    return activeCategories.filter(
      (cat) => cat.type === kind || cat.type === 'both',
    );
  }, [activeCategories, kind]);

  // Auto-dismiss modal error after 6 seconds
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  // Load distinct counterparties for autocomplete when modal opens
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    fetchCounterparties()
      .then((list) => {
        if (!cancelled) setCounterpartySuggestions(list);
      })
      .catch(() => {
        // Non-blocking autocomplete fetch
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  // Initialize or reset form fields when opening or changing editingTransaction
  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);

    if (editingTransaction) {
      setKind(editingTransaction.kind);
      setAmountInput(centsToInputString(editingTransaction.amountCents));
      setPurchaseDate(editingTransaction.purchaseDate);
      setBillingMonth(editingTransaction.billingMonth);
      setBillingMonthTouched(true);
      setAccountId(editingTransaction.accountId);
      setDestinationAccountId(editingTransaction.destinationAccountId ?? 0);
      setCategoryId(editingTransaction.categoryId ?? 0);
      setPaymentMethodId(editingTransaction.paymentMethodId ?? 0);
      setCounterparty(editingTransaction.counterparty ?? '');
      setNotes(editingTransaction.notes ?? '');
      return;
    }

    const today = getTodayIsoDate();
    const defaultAccount = activeAccounts[0] ?? accounts[0];
    const secondAccount = activeAccounts[1] ?? accounts[1];
    const defaultMethod = activePaymentMethods[0] ?? paymentMethods[0];
    const defaultExpenseCategories = activeCategories.filter(
      (cat) => cat.type === 'expense' || cat.type === 'both',
    );
    const defaultCategory = defaultExpenseCategories[0] ?? activeCategories[0];

    const initialAccountId = defaultAccount?.id ?? 0;
    const initialMethodId = defaultMethod?.id ?? 0;
    const initialBilling = resolveDefaultBillingMonth({
      purchaseDate: today,
      isCredit: defaultMethod?.isCredit === 1,
      creditClosingDay: defaultAccount?.creditClosingDay,
    });

    setKind('expense');
    setAmountInput('');
    setPurchaseDate(today);
    setBillingMonth(initialBilling);
    setBillingMonthTouched(false);
    setAccountId(initialAccountId);
    setDestinationAccountId(secondAccount?.id ?? 0);
    setCategoryId(defaultCategory?.id ?? 0);
    setPaymentMethodId(initialMethodId);
    setCounterparty('');
    setNotes('');
  }, [
    isOpen,
    editingTransaction,
    accounts,
    activeAccounts,
    activeCategories,
    paymentMethods,
    activePaymentMethods,
  ]);

  // Keep category selection valid when switching between Despesa and Receita
  useEffect(() => {
    if (!isOpen || kind === 'transfer') return;
    const existsInFiltered = filteredCategories.some((cat) => cat.id === categoryId);
    if (!existsInFiltered) {
      setCategoryId(filteredCategories[0]?.id ?? 0);
    }
  }, [isOpen, kind, filteredCategories, categoryId]);

  // Auto-calculate billingMonth when purchaseDate, account, paymentMethod, or kind changes (unless manually overridden)
  useEffect(() => {
    if (!isOpen || billingMonthTouched) return;

    if (kind === 'transfer') {
      setBillingMonth(purchaseDate.slice(0, 7));
      return;
    }

    const selectedAccount = accounts.find((acc) => acc.id === accountId);
    const selectedMethod = paymentMethods.find((pm) => pm.id === paymentMethodId);

    const calculated = resolveDefaultBillingMonth({
      purchaseDate,
      isCredit: selectedMethod?.isCredit === 1,
      creditClosingDay: selectedAccount?.creditClosingDay,
    });
    setBillingMonth(calculated);
  }, [
    isOpen,
    billingMonthTouched,
    kind,
    purchaseDate,
    accountId,
    paymentMethodId,
    accounts,
    paymentMethods,
  ]);

  if (!isOpen) return null;

  const isFutureEntry = purchaseDate > getTodayIsoDate();

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);

    const amountCents = parseBrlInputToCents(amountInput);
    if (amountCents <= 0) {
      setErrorMessage('Informe um valor maior que R$ 0,00.');
      return;
    }

    if (!accountId) {
      setErrorMessage('Selecione uma conta.');
      return;
    }

    if (kind === 'transfer') {
      if (!destinationAccountId) {
        setErrorMessage('Selecione a conta de destino.');
        return;
      }
      if (destinationAccountId === accountId) {
        setErrorMessage('A conta de destino deve ser diferente da conta de origem.');
        return;
      }
    }

    const payload: TransactionPayload = {
      kind,
      amountCents,
      purchaseDate,
      billingMonth,
      accountId,
      destinationAccountId: kind === 'transfer' ? destinationAccountId : null,
      categoryId: kind === 'transfer' ? null : categoryId || null,
      paymentMethodId: kind === 'transfer' ? null : paymentMethodId || null,
      counterparty: counterparty.trim() || null,
      notes: notes.trim() || null,
    };

    try {
      setSubmitting(true);
      const saved = editingTransaction
        ? await updateTransaction(editingTransaction.id, payload)
        : await createTransaction(payload);
      onSaved(saved);
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Não foi possível salvar o lançamento.',
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="transaction-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <h3
              id="transaction-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {editingTransaction ? 'Editar Lançamento' : 'Novo Lançamento'}
            </h3>
            {isFutureEntry && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                <CalendarClock className="h-3.5 w-3.5" />
                Previsto
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Fechar modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Kind Tabs */}
          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-950">
            {KIND_TABS.map((tab) => {
              const Icon = tab.icon;
              const isSelected = kind === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    setKind(tab.key);
                    setErrorMessage(null);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium transition ${
                    isSelected
                      ? tab.activeClass
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
              <span className="flex-1">{errorMessage}</span>
              <button
                type="button"
                onClick={() => setErrorMessage(null)}
                className="rounded p-0.5 text-rose-500/70 hover:text-rose-600 dark:hover:text-rose-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}

          {/* Amount + Purchase Date + Billing Month */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Valor (R$)
              </label>
              <input
                type="text"
                inputMode="decimal"
                placeholder="0,00"
                value={amountInput}
                onChange={(e) => setAmountInput(e.target.value)}
                required
                className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Data da Compra
              </label>
              <input
                type="date"
                value={purchaseDate}
                onChange={(e) => {
                  setPurchaseDate(e.target.value);
                  setBillingMonthTouched(false);
                }}
                required
                className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                Mês Fatura
              </label>
              <input
                type="month"
                value={billingMonth}
                onChange={(e) => {
                  setBillingMonth(e.target.value);
                  setBillingMonthTouched(true);
                }}
                required
                className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Account(s) */}
          {kind === 'transfer' ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Conta de Origem
                </label>
                <select
                  value={accountId}
                  onChange={(e) => setAccountId(Number(e.target.value))}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0} disabled>
                    Selecione...
                  </option>
                  {selectableAccountsForSource.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Conta de Destino
                </label>
                <select
                  value={destinationAccountId}
                  onChange={(e) => setDestinationAccountId(Number(e.target.value))}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0} disabled>
                    Selecione...
                  </option>
                  {selectableAccountsForDestination.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  {kind === 'income' ? 'Conta de Destino' : 'Conta'}
                </label>
                <select
                  value={accountId}
                  onChange={(e) => {
                    setAccountId(Number(e.target.value));
                    setBillingMonthTouched(false);
                  }}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0} disabled>
                    Selecione...
                  </option>
                  {selectableAccountsForSource.map((acc) => (
                    <option key={acc.id} value={acc.id}>
                      {acc.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Categoria
                </label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0}>Sem categoria</option>
                  {filteredCategories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Forma de Pagamento
                </label>
                <select
                  value={paymentMethodId}
                  onChange={(e) => {
                    setPaymentMethodId(Number(e.target.value));
                    setBillingMonthTouched(false);
                  }}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                >
                  <option value={0}>Sem forma</option>
                  {selectablePaymentMethods.map((pm) => (
                    <option key={pm.id} value={pm.id}>
                      {pm.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
          )}

          {/* Counterparty with autocomplete */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              {kind === 'transfer'
                ? 'Descrição / Motivo (opcional)'
                : 'Estabelecimento / Origem'}
            </label>
            <input
              type="text"
              list="talvy-counterparties-list"
              placeholder={
                kind === 'income'
                  ? 'Ex.: Salário, Cliente, Reembolso...'
                  : kind === 'transfer'
                    ? 'Ex.: Reserva mensal, Pix entre contas...'
                    : 'Ex.: Supermercado, iFood, Farmácia...'
              }
              value={counterparty}
              onChange={(e) => setCounterparty(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <datalist id="talvy-counterparties-list">
              {counterpartySuggestions.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>

          {/* Notes */}
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
              Observações
            </label>
            <input
              type="text"
              placeholder="Detalhes adicionais (opcional)"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          {/* Footer Actions */}
          <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
            >
              {submitting
                ? 'Salvando...'
                : editingTransaction
                  ? 'Salvar Alterações'
                  : 'Salvar Lançamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}