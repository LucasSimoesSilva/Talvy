import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownLeft,
  ArrowLeftRight,
  ArrowUpRight,
  CalendarClock,
  CreditCard,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  centsToInputString,
  createInstallmentGroup,
  createTransaction,
  fetchCounterparties,
  fetchInvestments,
  formatBrlFromCents,
  parseBrlInputToCents,
  recordInvestmentMovement,
  updateTransaction,
} from '../lib/api';
import {
  addMonthsToYearMonth,
  formatYearMonthToBr,
  getTodayIsoDate,
  resolveDefaultBillingMonth,
} from '../lib/billingMonth';
import type {
  Account,
  Category,
  EnrichedInvestment,
  InstallmentGroup,
  PaymentMethod,
  Transaction,
  TransactionKind,
  TransactionPayload,
} from '../types';

type ModalTabKey = TransactionKind;

interface TransactionModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSaved: (saved: Transaction | InstallmentGroup | EnrichedInvestment) => void;
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  editingTransaction?: Transaction | null;
}

const MODAL_TABS: Array<{
  key: ModalTabKey;
  label: string;
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
  activeClass: string;
}> = [
  {
    key: 'expense',
    label: 'Despesa',
    shortcut: 'Alt+Q',
    icon: ArrowUpRight,
    activeClass: 'bg-rose-600 text-white shadow-sm dark:bg-rose-600 dark:text-white',
  },
  {
    key: 'income',
    label: 'Receita',
    shortcut: 'Alt+W',
    icon: ArrowDownLeft,
    activeClass:
      'bg-emerald-600 text-white shadow-sm dark:bg-emerald-600 dark:text-white',
  },
  {
    key: 'transfer',
    label: 'Transferência',
    shortcut: 'Alt+E',
    icon: ArrowLeftRight,
    activeClass:
      'bg-indigo-600 text-white shadow-sm dark:bg-indigo-600 dark:text-white',
  },
  {
    key: 'investment',
    label: 'Investimento',
    shortcut: 'Alt+R',
    icon: TrendingUp,
    activeClass: 'bg-amber-600 text-white shadow-sm dark:bg-amber-600 dark:text-white',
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
  const formRef = useRef<HTMLFormElement>(null);
  const amountInputRef = useRef<HTMLInputElement>(null);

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

  const [activeTab, setActiveTab] = useState<ModalTabKey>('expense');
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
  const [isInstallment, setIsInstallment] = useState(false);
  const [totalInstallments, setTotalInstallments] = useState<number>(2);
  const [installmentDescription, setInstallmentDescription] = useState('');
  const [counterpartySuggestions, setCounterpartySuggestions] = useState<string[]>([]);

  // Investment tab state
  const [selectableInvestments, setSelectableInvestments] = useState<EnrichedInvestment[]>([]);
  const [loadingInvestments, setLoadingInvestments] = useState(false);
  const [selectedInvestmentId, setSelectedInvestmentId] = useState<number>(0);
  const [investmentDirection, setInvestmentDirection] = useState<
    'contribution' | 'redemption'
  >('contribution');
  const [closeAssetAfterRedemption, setCloseAssetAfterRedemption] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const availableTabs = useMemo(() => {
    if (!editingTransaction) return MODAL_TABS;
    if (editingTransaction.kind === 'investment') {
      return MODAL_TABS.filter((t) => t.key === 'investment');
    }
    return MODAL_TABS.filter((t) => t.key !== 'investment');
  }, [editingTransaction]);

  const filteredCategories = useMemo(() => {
    if (activeTab === 'transfer' || activeTab === 'investment') return [];
    return activeCategories.filter(
      (cat) => cat.type === activeTab || cat.type === 'both',
    );
  }, [activeCategories, activeTab]);

  const selectedInvestment = useMemo(
    () =>
      selectableInvestments.find((inv) => inv.id === selectedInvestmentId) ?? null,
    [selectableInvestments, selectedInvestmentId],
  );

  // Auto-dismiss modal error after 6 seconds
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  // Focus amount input when modal opens
  useEffect(() => {
    if (!isOpen) return;
    const timer = window.setTimeout(() => {
      amountInputRef.current?.focus();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [isOpen]);

  // Keyboard shortcuts inside modal: Alt+Q/W/E/R to switch tabs, Ctrl/Cmd+Enter to submit
  useEffect(() => {
    if (!isOpen) return;

    const TAB_SHORTCUT_MAP: Record<string, ModalTabKey> = {
      q: 'expense',
      w: 'income',
      e: 'transfer',
      r: 'investment',
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      const isPureAlt = event.altKey && !event.ctrlKey && !event.metaKey;

      if (isPureAlt) {
        const targetTab = TAB_SHORTCUT_MAP[event.key.toLowerCase()];
        if (targetTab && availableTabs.some((t) => t.key === targetTab)) {
          event.preventDefault();
          handleSelectTab(targetTab);
        }
        return;
      }

      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        const isDisabled =
          submitting ||
          (activeTab === 'investment' && selectableInvestments.length === 0);
        if (!isDisabled) {
          event.preventDefault();
          formRef.current?.requestSubmit();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  });

  // Load distinct counterparties and investment assets when modal opens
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

    const shouldLoadInvestments =
      !editingTransaction || editingTransaction.kind === 'investment';

    if (shouldLoadInvestments) {
      setLoadingInvestments(true);
      fetchInvestments()
        .then((portfolio) => {
          if (cancelled) return;
          const filtered = portfolio.investments.filter(
            (inv) =>
              inv.status === 'active' ||
              (editingTransaction?.kind === 'investment' &&
                inv.id === editingTransaction.investmentId),
          );
          setSelectableInvestments(filtered);

          if (
            editingTransaction?.kind === 'investment' &&
            editingTransaction.investmentId != null
          ) {
            setSelectedInvestmentId(editingTransaction.investmentId);
          } else if (filtered.length > 0) {
            setSelectedInvestmentId((prev) =>
              filtered.some((a) => a.id === prev) ? prev : filtered[0].id,
            );
          } else {
            setSelectedInvestmentId(0);
          }
        })
        .catch(() => {
          if (!cancelled) setSelectableInvestments([]);
        })
        .finally(() => {
          if (!cancelled) setLoadingInvestments(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isOpen, editingTransaction]);

  // Initialize or reset form fields when opening or changing editingTransaction
  useEffect(() => {
    if (!isOpen) return;
    setErrorMessage(null);

    if (editingTransaction) {
      setActiveTab(editingTransaction.kind);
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
      setIsInstallment(false);
      setTotalInstallments(2);
      setInstallmentDescription('');
      setSelectedInvestmentId(editingTransaction.investmentId ?? 0);
      setInvestmentDirection(
        editingTransaction.investmentMovementType ?? 'contribution',
      );
      setCloseAssetAfterRedemption(false);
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

    setActiveTab('expense');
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
    setIsInstallment(false);
    setTotalInstallments(2);
    setInstallmentDescription('');
    setInvestmentDirection('contribution');
    setCloseAssetAfterRedemption(false);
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
    if (!isOpen || activeTab === 'transfer' || activeTab === 'investment') return;
    const existsInFiltered = filteredCategories.some((cat) => cat.id === categoryId);
    if (!existsInFiltered) {
      setCategoryId(filteredCategories[0]?.id ?? 0);
    }
  }, [isOpen, activeTab, filteredCategories, categoryId]);

  // Disable installment mode if user switches away from Despesa
  useEffect(() => {
    if (activeTab !== 'expense' && isInstallment) {
      setIsInstallment(false);
    }
  }, [activeTab, isInstallment]);

  // Auto-calculate billingMonth when purchaseDate, account, paymentMethod, or tab changes
  useEffect(() => {
    if (!isOpen || billingMonthTouched) return;

    if (activeTab === 'transfer' || activeTab === 'investment') {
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
    activeTab,
    purchaseDate,
    accountId,
    paymentMethodId,
    accounts,
    paymentMethods,
  ]);

  const installmentPreview = useMemo(() => {
    if (!isInstallment || activeTab !== 'expense' || editingTransaction) return null;

    const totalCents = parseBrlInputToCents(amountInput);
    const count = Math.max(2, Math.min(120, Math.floor(totalInstallments || 2)));
    const baseCents = Math.floor(totalCents / count);
    const remainderCents = totalCents % count;
    const firstInstallmentCents = baseCents + remainderCents;
    const lastBillingMonth = addMonthsToYearMonth(billingMonth, count - 1);

    return {
      totalCents,
      count,
      baseCents,
      firstInstallmentCents,
      hasRemainder: remainderCents > 0,
      lastBillingMonth,
    };
  }, [
    isInstallment,
    activeTab,
    editingTransaction,
    amountInput,
    totalInstallments,
    billingMonth,
  ]);

  if (!isOpen) return null;

  const isFutureEntry = purchaseDate > getTodayIsoDate();
  const canConfigureInstallment = !editingTransaction && activeTab === 'expense';

  function handleSelectTab(nextTab: ModalTabKey) {
    setActiveTab(nextTab);
    setErrorMessage(null);
    if (nextTab === 'investment' && !editingTransaction && selectedInvestment) {
      setAccountId(selectedInvestment.accountId);
    }
  }

  function handleSelectInvestmentAsset(nextAssetId: number) {
    setSelectedInvestmentId(nextAssetId);
    const foundAsset = selectableInvestments.find((inv) => inv.id === nextAssetId);
    if (foundAsset) {
      setAccountId(foundAsset.accountId);
    }
  }

  function handleToggleInstallment(nextChecked: boolean) {
    setIsInstallment(nextChecked);
    if (nextChecked) {
      if (!installmentDescription.trim() && counterparty.trim()) {
        setInstallmentDescription(counterparty.trim());
      }
      const creditMethod = selectablePaymentMethods.find((pm) => pm.isCredit === 1);
      const currentMethod = selectablePaymentMethods.find(
        (pm) => pm.id === paymentMethodId,
      );
      if (creditMethod && currentMethod?.isCredit !== 1) {
        setPaymentMethodId(creditMethod.id);
        setBillingMonthTouched(false);
      }
    }
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setErrorMessage(null);

    const amountCents = parseBrlInputToCents(amountInput);
    if (amountCents <= 0) {
      setErrorMessage('Informe um valor maior que R$ 0,00.');
      return;
    }

    // Handle Investment Movement Tab (Create or Edit)
    if (activeTab === 'investment') {
      if (!selectedInvestmentId) {
        setErrorMessage('Selecione um ativo de investimento.');
        return;
      }
      if (!accountId) {
        setErrorMessage('Selecione a conta bancária vinculada.');
        return;
      }

      try {
        setSubmitting(true);
        if (editingTransaction) {
          const updatedTx = await updateTransaction(editingTransaction.id, {
            kind: 'investment',
            amountCents,
            purchaseDate,
            billingMonth: purchaseDate.slice(0, 7),
            accountId,
            investmentId: selectedInvestmentId,
            investmentMovementType: investmentDirection,
            closeAsset:
              investmentDirection === 'redemption' ? closeAssetAfterRedemption : undefined,
            notes: notes.trim() || null,
          });
          onSaved(updatedTx);
        } else {
          const updatedAsset = await recordInvestmentMovement(selectedInvestmentId, {
            type: investmentDirection,
            amountCents,
            date: purchaseDate,
            yearMonth: purchaseDate.slice(0, 7),
            accountId,
            closeAsset:
              investmentDirection === 'redemption' ? closeAssetAfterRedemption : undefined,
            notes: notes.trim() || null,
          });
          onSaved(updatedAsset);
        }
        onClose();
      } catch (err) {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Não foi possível salvar a movimentação de investimento.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    if (!accountId) {
      setErrorMessage('Selecione uma conta.');
      return;
    }

    if (activeTab === 'transfer') {
      if (!destinationAccountId) {
        setErrorMessage('Selecione a conta de destino.');
        return;
      }
      if (destinationAccountId === accountId) {
        setErrorMessage('A conta de destino deve ser diferente da conta de origem.');
        return;
      }
    }

    if (canConfigureInstallment && isInstallment) {
      const normalizedCount = Math.floor(totalInstallments);
      if (normalizedCount < 2 || normalizedCount > 120) {
        setErrorMessage('O número de parcelas deve estar entre 2 e 120.');
        return;
      }
      if (amountCents < normalizedCount) {
        setErrorMessage('O valor total deve ser de pelo menos R$ 0,01 por parcela.');
        return;
      }
      if (!categoryId) {
        setErrorMessage('Selecione uma categoria para o parcelamento.');
        return;
      }
      if (!paymentMethodId) {
        setErrorMessage('Selecione uma forma de pagamento para o parcelamento.');
        return;
      }

      const resolvedDescription =
        installmentDescription.trim() || counterparty.trim() || notes.trim();
      if (!resolvedDescription) {
        setErrorMessage('Informe a descrição do parcelamento.');
        return;
      }

      try {
        setSubmitting(true);
        const createdGroup = await createInstallmentGroup({
          description: resolvedDescription,
          totalAmountCents: amountCents,
          totalInstallments: normalizedCount,
          purchaseDate,
          startBillingMonth: billingMonth,
          accountId,
          categoryId,
          paymentMethodId,
          counterparty: counterparty.trim() || null,
          notes: notes.trim() || null,
        });
        onSaved(createdGroup);
        onClose();
      } catch (err) {
        setErrorMessage(
          err instanceof Error ? err.message : 'Não foi possível criar o parcelamento.',
        );
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const payload: TransactionPayload = {
      kind: activeTab,
      amountCents,
      purchaseDate,
      billingMonth,
      accountId,
      destinationAccountId: activeTab === 'transfer' ? destinationAccountId : null,
      categoryId: activeTab === 'transfer' ? null : categoryId || null,
      paymentMethodId: activeTab === 'transfer' ? null : paymentMethodId || null,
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
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <h3
              id="transaction-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {editingTransaction ? 'Editar Lançamento' : 'Novo Lançamento'}
            </h3>
            {isFutureEntry && activeTab !== 'investment' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                <CalendarClock className="h-3.5 w-3.5" />
                Previsto
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            title="Fechar (Esc)"
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            aria-label="Fechar modal"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form ref={formRef} onSubmit={handleSubmit} className="space-y-4 p-6">
          {/* Kind Tabs */}
          <div
            className={`grid gap-1.5 rounded-lg bg-slate-100 p-1 dark:bg-slate-950 ${
              availableTabs.length === 4
                ? 'grid-cols-2 sm:grid-cols-4'
                : availableTabs.length === 1
                  ? 'grid-cols-1'
                  : 'grid-cols-3'
            }`}
          >
            {availableTabs.map((tab) => {
              const Icon = tab.icon;
              const isSelected = activeTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  title={`${tab.label} (${tab.shortcut})`}
                  onClick={() => handleSelectTab(tab.key)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-md px-2 py-1.5 text-sm font-medium transition ${
                    isSelected
                      ? tab.activeClass
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Icon className="h-4 w-4" />
                    <span>{tab.label}</span>
                  </span>
                  <kbd
                    className={`font-mono-num text-[9px] leading-none ${
                      isSelected
                        ? 'text-white/80'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {tab.shortcut}
                  </kbd>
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

          {/* INVESTMENT TAB BODY */}
          {activeTab === 'investment' ? (
            <>
              {/* Aporte / Resgate Segmented Toggle */}
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 bg-slate-50 p-1 dark:border-slate-800 dark:bg-slate-950">
                <button
                  type="button"
                  onClick={() => {
                    setInvestmentDirection('contribution');
                    setCloseAssetAfterRedemption(false);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                    investmentDirection === 'contribution'
                      ? 'bg-indigo-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Aporte
                </button>
                <button
                  type="button"
                  onClick={() => setInvestmentDirection('redemption')}
                  className={`flex items-center justify-center gap-1.5 rounded-md py-2 text-xs font-semibold transition ${
                    investmentDirection === 'redemption'
                      ? 'bg-emerald-600 text-white shadow-xs'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  Resgate
                </button>
              </div>

              {/* Active Asset Selector */}
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Ativo de Investimento
                </label>
                {loadingInvestments ? (
                  <div className="rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-500 dark:border-slate-800 dark:text-slate-400">
                    Carregando ativos...
                  </div>
                ) : selectableInvestments.length === 0 ? (
                  <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2.5 text-xs text-amber-700 dark:text-amber-300">
                    Nenhum ativo ativo cadastrado. Crie um ativo na página{' '}
                    <strong>Investimentos</strong> antes de registrar aportes ou resgates.
                  </div>
                ) : (
                  <>
                    <select
                      value={selectedInvestmentId}
                      onChange={(e) =>
                        handleSelectInvestmentAsset(Number(e.target.value))
                      }
                      required
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {selectableInvestments.map((inv) => (
                        <option key={inv.id} value={inv.id}>
                          {inv.name} ({inv.accountName}) — Saldo:{' '}
                          {formatBrlFromCents(inv.currentBalanceCents)}
                        </option>
                      ))}
                    </select>
                    {selectedInvestment && (
                      <div className="mt-1.5 flex items-center justify-between rounded-md bg-slate-100/80 px-3 py-1.5 text-xs text-slate-600 dark:bg-slate-950 dark:text-slate-400">
                        <span>Banco vinculado: {selectedInvestment.accountName}</span>
                        <span className="font-mono-num font-medium text-slate-800 dark:text-slate-200">
                          Saldo atual:{' '}
                          {formatBrlFromCents(selectedInvestment.currentBalanceCents)}
                        </span>
                      </div>
                    )}
                  </>
                )}
              </div>

              {/* Amount + Date + Bank Account */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Valor (R$)
                  </label>
                  <input
                    ref={amountInputRef}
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
                    Data
                  </label>
                  <input
                    type="date"
                    value={purchaseDate}
                    onChange={(e) => setPurchaseDate(e.target.value)}
                    required
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {investmentDirection === 'contribution'
                      ? 'Conta de Origem'
                      : 'Conta de Destino'}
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
              </div>

              {/* Close Asset Option on Redemption */}
              {investmentDirection === 'redemption' &&
                selectedInvestment?.status !== 'closed' && (
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={closeAssetAfterRedemption}
                      onChange={(e) => setCloseAssetAfterRedemption(e.target.checked)}
                      className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-700"
                    />
                    <span>Encerrar ativo após resgate</span>
                  </label>
                )}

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
            </>
          ) : (
            /* STANDARD TRANSACTION TABS (EXPENSE / INCOME / TRANSFER) */
            <>
              {/* Installment Purchase Toggle (New Expense only) */}
              {canConfigureInstallment && (
                <div className="rounded-lg border border-slate-200 bg-slate-50/80 p-3.5 dark:border-slate-800 dark:bg-slate-950/60">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <CreditCard className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                      <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
                        Compra Parcelada
                      </span>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isInstallment}
                      onClick={() => handleToggleInstallment(!isInstallment)}
                      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-none ${
                        isInstallment
                          ? 'bg-indigo-600'
                          : 'bg-slate-300 dark:bg-slate-700'
                      }`}
                    >
                      <span
                        className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-xs transition duration-200 ${
                          isInstallment ? 'translate-x-5' : 'translate-x-0'
                        }`}
                      />
                    </button>
                  </div>

                  {isInstallment && (
                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="sm:col-span-2">
                          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Descrição do Parcelamento
                          </label>
                          <input
                            type="text"
                            placeholder="Ex.: Notebook, Passagem aérea, Sofá..."
                            value={installmentDescription}
                            onChange={(e) => setInstallmentDescription(e.target.value)}
                            required={isInstallment}
                            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                            Número de Parcelas
                          </label>
                          <input
                            type="number"
                            min={2}
                            max={120}
                            value={totalInstallments}
                            onChange={(e) =>
                              setTotalInstallments(
                                Math.max(
                                  2,
                                  Math.min(120, Number.parseInt(e.target.value, 10) || 2),
                                ),
                              )
                            }
                            required={isInstallment}
                            className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {installmentPreview && (
                        <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-indigo-500/20 bg-indigo-500/10 px-3 py-2 text-xs text-indigo-700 dark:text-indigo-300">
                          <span className="font-mono-num font-medium">
                            {installmentPreview.count}x de{' '}
                            {formatBrlFromCents(installmentPreview.baseCents)}
                            {installmentPreview.hasRemainder &&
                              ` (1ª de ${formatBrlFromCents(installmentPreview.firstInstallmentCents)})`}
                          </span>
                          <span className="font-mono-num text-slate-600 dark:text-slate-400">
                            Total: {formatBrlFromCents(installmentPreview.totalCents)} •{' '}
                            {formatYearMonthToBr(billingMonth)} até{' '}
                            {formatYearMonthToBr(installmentPreview.lastBillingMonth)}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Amount + Purchase Date + Billing Month */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {isInstallment ? 'Valor Total (R$)' : 'Valor (R$)'}
                  </label>
                  <input
                    ref={amountInputRef}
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
                    {isInstallment ? '1ª Fatura' : 'Mês Fatura'}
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
              {activeTab === 'transfer' ? (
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
                      {activeTab === 'income' ? 'Conta de Destino' : 'Conta'}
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
                      required={isInstallment}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {!isInstallment && <option value={0}>Sem categoria</option>}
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
                      required={isInstallment}
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    >
                      {!isInstallment && <option value={0}>Sem forma</option>}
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
                  {activeTab === 'transfer'
                    ? 'Descrição / Motivo (opcional)'
                    : 'Estabelecimento / Origem'}
                </label>
                <input
                  type="text"
                  list="talvy-counterparties-list"
                  placeholder={
                    activeTab === 'income'
                      ? 'Ex.: Salário, Cliente, Reembolso...'
                      : activeTab === 'transfer'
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
            </>
          )}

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
              title="Salvar (Ctrl+Enter)"
              disabled={
                submitting ||
                (activeTab === 'investment' && selectableInvestments.length === 0)
              }
              className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
            >
              <span>
                {submitting
                  ? 'Salvando...'
                  : editingTransaction
                    ? 'Salvar Alterações'
                    : activeTab === 'investment'
                      ? investmentDirection === 'contribution'
                        ? 'Registrar Aporte'
                        : 'Registrar Resgate'
                      : isInstallment
                        ? `Criar ${totalInstallments} Parcelas`
                        : 'Salvar Lançamento'}
              </span>
              <kbd className="rounded bg-indigo-500/80 px-1.5 py-0.5 font-mono-num text-[10px] text-indigo-100">
                Ctrl+Enter
              </kbd>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}