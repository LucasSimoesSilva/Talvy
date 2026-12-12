import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  CreditCard,
  Pencil,
  Trash2,
  X,
} from 'lucide-react';
import {
  deleteInstallmentGroup,
  fetchInstallmentGroups,
  formatBrlFromCents,
  updateInstallmentGroup,
} from '../lib/api';
import { formatIsoDateToBr, formatYearMonthToBr } from '../lib/billingMonth';
import type {
  Account,
  Category,
  InstallmentGroup,
  PaymentMethod,
  Transaction,
} from '../types';

interface InstallmentsPageProps {
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  onEditTransaction: (tx: Transaction) => void;
  refreshTrigger?: number;
  onDataChanged?: () => void;
}

type StatusTab = 'active' | 'completed';

export function InstallmentsPage({
  accounts,
  categories,
  paymentMethods,
  onEditTransaction,
  refreshTrigger = 0,
  onDataChanged,
}: InstallmentsPageProps) {
  const [groups, setGroups] = useState<InstallmentGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<StatusTab>('active');
  const [expandedGroupIds, setExpandedGroupIds] = useState<Set<number>>(new Set());
  const [busyGroupId, setBusyGroupId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Edit Installment Group Modal state
  const [editingGroup, setEditingGroup] = useState<InstallmentGroup | null>(null);
  const [editDescription, setEditDescription] = useState('');
  const [editCounterparty, setEditCounterparty] = useState('');
  const [editAccountId, setEditAccountId] = useState<number>(0);
  const [editCategoryId, setEditCategoryId] = useState<number>(0);
  const [editPaymentMethodId, setEditPaymentMethodId] = useState<number>(0);
  const [savingEdit, setSavingEdit] = useState(false);
  const [modalErrorMessage, setModalErrorMessage] = useState<string | null>(null);

  // Auto-dismiss floating page error toast after 6000ms
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  // Auto-dismiss modal inline error alert after 6000ms
  useEffect(() => {
    if (!modalErrorMessage) return;
    const timer = window.setTimeout(() => setModalErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [modalErrorMessage]);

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

  const loadGroups = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchInstallmentGroups();
      setGroups(data);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao carregar os parcelamentos.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadGroups();
  }, [loadGroups, refreshTrigger]);

  const activeGroups = useMemo(
    () => groups.filter((group) => !group.isCompleted),
    [groups],
  );
  const completedGroups = useMemo(
    () => groups.filter((group) => group.isCompleted),
    [groups],
  );

  const displayedGroups =
    activeTab === 'active' ? activeGroups : completedGroups;

  const kpiSummary = useMemo(() => {
    let totalRemainingCents = 0;
    let nextMonthCommitmentCents = 0;

    for (const group of activeGroups) {
      totalRemainingCents += group.remainingAmountCents;
      if (group.nextInstallmentAmountCents != null) {
        nextMonthCommitmentCents += group.nextInstallmentAmountCents;
      }
    }

    return {
      activeCount: activeGroups.length,
      totalRemainingCents,
      nextMonthCommitmentCents,
    };
  }, [activeGroups]);

  function toggleExpand(groupId: number) {
    setExpandedGroupIds((prev) => {
      const next = new Set(prev);
      if (next.has(groupId)) {
        next.delete(groupId);
      } else {
        next.add(groupId);
      }
      return next;
    });
  }

  function handleOpenEditModal(group: InstallmentGroup) {
    setEditingGroup(group);
    setEditDescription(group.description);
    setEditCounterparty(group.counterparty ?? '');
    setEditAccountId(group.accountId);
    setEditCategoryId(group.categoryId);
    setEditPaymentMethodId(group.paymentMethodId);
    setModalErrorMessage(null);
  }

  async function handleSaveGroupEdit(event: React.FormEvent) {
    event.preventDefault();
    if (!editingGroup) return;

    const trimmedDesc = editDescription.trim();
    if (!trimmedDesc) {
      setModalErrorMessage('Informe a descrição do parcelamento.');
      return;
    }

    try {
      setSavingEdit(true);
      setModalErrorMessage(null);
      await updateInstallmentGroup(editingGroup.id, {
        description: trimmedDesc,
        counterparty: editCounterparty.trim() || null,
        accountId: editAccountId,
        categoryId: editCategoryId,
        paymentMethodId: editPaymentMethodId,
      });
      setEditingGroup(null);
      await loadGroups();
      onDataChanged?.();
    } catch (err) {
      setModalErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao atualizar o parcelamento.',
      );
    } finally {
      setSavingEdit(false);
    }
  }

  async function handleDeleteGroup(group: InstallmentGroup) {
    const confirmed = window.confirm(
      `Deseja realmente excluir o parcelamento "${group.description}" (${group.totalInstallments}x) e todas as suas parcelas vinculadas?`,
    );
    if (!confirmed) return;

    try {
      setBusyGroupId(group.id);
      setErrorMessage(null);
      await deleteInstallmentGroup(group.id);
      await loadGroups();
      onDataChanged?.();
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Erro ao excluir o parcelamento.',
      );
    } finally {
      setBusyGroupId(null);
    }
  }

  const selectableAccounts = useMemo(() => {
    const map = new Map<number, Account>();
    for (const acc of accounts.filter((a) => a.isActive === 1)) {
      map.set(acc.id, acc);
    }
    if (editingGroup) {
      const orig = accounts.find((a) => a.id === editingGroup.accountId);
      if (orig) map.set(orig.id, orig);
    }
    return Array.from(map.values());
  }, [accounts, editingGroup]);

  const selectableCategories = useMemo(() => {
    const map = new Map<number, Category>();
    for (const cat of categories.filter(
      (c) => c.isActive === 1 && (c.type === 'expense' || c.type === 'both'),
    )) {
      map.set(cat.id, cat);
    }
    if (editingGroup) {
      const orig = categories.find((c) => c.id === editingGroup.categoryId);
      if (orig) map.set(orig.id, orig);
    }
    return Array.from(map.values());
  }, [categories, editingGroup]);

  const selectablePaymentMethods = useMemo(() => {
    const map = new Map<number, PaymentMethod>();
    for (const pm of paymentMethods.filter((p) => p.isActive === 1)) {
      map.set(pm.id, pm);
    }
    if (editingGroup) {
      const orig = paymentMethods.find(
        (p) => p.id === editingGroup.paymentMethodId,
      );
      if (orig) map.set(orig.id, orig);
    }
    return Array.from(map.values());
  }, [paymentMethods, editingGroup]);

  return (
    <div className="space-y-5">
      {/* Floating Error Toast */}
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

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Parcelamentos Ativos
          </span>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {kpiSummary.activeCount}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Saldo Devedor Restante
          </span>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-rose-600 dark:text-rose-400">
            {formatBrlFromCents(kpiSummary.totalRemainingCents)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Próximas Parcelas (Ciclo)
          </span>
          <div className="font-mono-num mt-1.5 text-2xl font-bold text-indigo-600 dark:text-indigo-400">
            {formatBrlFromCents(kpiSummary.nextMonthCommitmentCents)}
          </div>
        </div>
      </div>

      {/* Status Tabs */}
      <div className="flex items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'active'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span>Ativos</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.5 text-xs ${
                activeTab === 'active'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {activeGroups.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'completed'
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span>Concluídos</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.5 text-xs ${
                activeTab === 'completed'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {completedGroups.length}
            </span>
          </button>
        </div>
      </div>

      {/* Installment Groups List */}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          Carregando parcelamentos...
        </div>
      ) : displayedGroups.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white p-12 text-center dark:border-slate-800 dark:bg-slate-900">
          <CreditCard className="h-8 w-8 text-slate-400" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            {activeTab === 'active'
              ? 'Nenhum parcelamento ativo no momento.'
              : 'Nenhum parcelamento concluído.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedGroups.map((group) => {
            const account = accountMap.get(group.accountId);
            const category = categoryMap.get(group.categoryId);
            const paymentMethod = paymentMethodMap.get(group.paymentMethodId);
            const isExpanded = expandedGroupIds.has(group.id);
            const isBusy = busyGroupId === group.id;
            const progressPercent = Math.min(
              100,
              Math.round((group.paidCount / group.totalInstallments) * 100),
            );
            const standardInstallmentCents = Math.floor(
              group.totalAmountCents / group.totalInstallments,
            );

            return (
              <div
                key={group.id}
                className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xs dark:border-slate-800 dark:bg-slate-900"
              >
                <div className="p-5">
                  <div className="flex flex-wrap items-start justify-between gap-4">
                    {/* Left: Title & Badges */}
                    <div className="min-w-[220px] flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                          {group.description}
                        </h3>
                        {group.counterparty && (
                          <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                            {group.counterparty}
                          </span>
                        )}
                        {group.isCompleted && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            Quitado
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
                        {account && (
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: account.color }}
                            />
                            {account.name}
                          </span>
                        )}
                        <span>•</span>
                        {category && (
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="h-2 w-2 rounded-full"
                              style={{ backgroundColor: category.color }}
                            />
                            {category.name}
                          </span>
                        )}
                        {paymentMethod && (
                          <>
                            <span>•</span>
                            <span>{paymentMethod.name}</span>
                          </>
                        )}
                        <span>•</span>
                        <span className="font-mono-num">
                          Compra em {formatIsoDateToBr(group.purchaseDate)}
                        </span>
                      </div>
                    </div>

                    {/* Middle: Financial Metrics */}
                    <div className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                      <div>
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Progresso
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {group.paidCount}/{group.totalInstallments} parcelas
                        </span>
                      </div>

                      <div>
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Valor Parcela
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {formatBrlFromCents(
                            group.nextInstallmentAmountCents ?? standardInstallmentCents,
                          )}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Restante
                        </span>
                        <span
                          className={`font-mono-num text-sm font-semibold ${
                            group.remainingAmountCents > 0
                              ? 'text-rose-600 dark:text-rose-400'
                              : 'text-emerald-600 dark:text-emerald-400'
                          }`}
                        >
                          {formatBrlFromCents(group.remainingAmountCents)}
                        </span>
                      </div>

                      <div>
                        <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          Valor Total
                        </span>
                        <span className="font-mono-num text-sm font-semibold text-slate-700 dark:text-slate-300">
                          {formatBrlFromCents(group.totalAmountCents)}
                        </span>
                      </div>
                    </div>

                    {/* Right: Actions */}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => toggleExpand(group.id)}
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <span>Parcelas</span>
                        {isExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleOpenEditModal(group)}
                        title="Editar parcelamento"
                        aria-label="Editar parcelamento"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-indigo-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleDeleteGroup(group)}
                        title="Excluir parcelamento"
                        aria-label="Excluir parcelamento"
                        className="rounded-lg p-1.5 text-slate-500 transition hover:bg-slate-100 hover:text-rose-600 disabled:opacity-40 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  {/* Progress Bar */}
                  <div className="mt-4 space-y-1.5">
                    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${
                          group.isCompleted ? 'bg-emerald-500' : 'bg-indigo-600'
                        }`}
                        style={{ width: `${progressPercent}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                      <span className="font-mono-num">
                        Pago: {formatBrlFromCents(group.paidAmountCents)} ({progressPercent}%)
                      </span>
                      {group.nextBillingMonth ? (
                        <span className="font-mono-num">
                          Próxima fatura: {formatYearMonthToBr(group.nextBillingMonth)}
                        </span>
                      ) : (
                        <span>Todas as parcelas faturadas</span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Expandable Child Installments Table */}
                {isExpanded && (
                  <div className="border-t border-slate-200 bg-slate-50/70 px-5 py-3 dark:border-slate-800 dark:bg-slate-950/50">
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-slate-200 text-[11px] font-semibold tracking-wider text-slate-500 uppercase dark:border-slate-800 dark:text-slate-400">
                            <th className="py-2 pr-4">Parcela</th>
                            <th className="py-2 pr-4">Mês Fatura</th>
                            <th className="py-2 pr-4">Data Referência</th>
                            <th className="py-2 pr-4">Observações</th>
                            <th className="py-2 pr-4 text-right">Valor</th>
                            <th className="py-2 text-right">Editar</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200/70 dark:divide-slate-800/70">
                          {group.installments.map((item) => (
                            <tr
                              key={item.id}
                              className="hover:bg-slate-100/70 dark:hover:bg-slate-900/60"
                            >
                              <td className="font-mono-num py-2 pr-4 font-semibold text-slate-800 dark:text-slate-200">
                                {item.installmentNumber}/{group.totalInstallments}
                              </td>
                              <td className="font-mono-num py-2 pr-4 text-slate-700 dark:text-slate-300">
                                {formatYearMonthToBr(item.billingMonth)}
                              </td>
                              <td className="font-mono-num py-2 pr-4 text-slate-600 dark:text-slate-400">
                                {formatIsoDateToBr(item.purchaseDate)}
                              </td>
                              <td className="max-w-[260px] truncate py-2 pr-4 text-slate-500 dark:text-slate-400">
                                {item.notes || '—'}
                              </td>
                              <td className="font-mono-num py-2 pr-4 text-right font-semibold text-rose-600 dark:text-rose-400">
                                {formatBrlFromCents(item.amountCents)}
                              </td>
                              <td className="py-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => onEditTransaction(item)}
                                  title="Editar parcela individual"
                                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-slate-600 transition hover:bg-slate-200/70 hover:text-indigo-600 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-indigo-400"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Edit Installment Group Modal */}
      {editingGroup && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-installment-group-title"
        >
          <div className="w-full max-w-lg rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h3
                id="edit-installment-group-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Editar Parcelamento ({editingGroup.totalInstallments}x)
              </h3>
              <button
                type="button"
                onClick={() => setEditingGroup(null)}
                className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                aria-label="Fechar modal"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGroupEdit} className="space-y-4 p-6">
              {modalErrorMessage && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="flex-1">{modalErrorMessage}</span>
                  <button
                    type="button"
                    onClick={() => setModalErrorMessage(null)}
                    className="rounded p-0.5 text-rose-500/70 hover:text-rose-600 dark:hover:text-rose-300"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Descrição
                </label>
                <input
                  type="text"
                  value={editDescription}
                  onChange={(e) => setEditDescription(e.target.value)}
                  required
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Estabelecimento / Loja
                </label>
                <input
                  type="text"
                  value={editCounterparty}
                  onChange={(e) => setEditCounterparty(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Conta
                  </label>
                  <select
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {selectableAccounts.map((acc) => (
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
                    value={editCategoryId}
                    onChange={(e) => setEditCategoryId(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {selectableCategories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Forma
                  </label>
                  <select
                    value={editPaymentMethodId}
                    onChange={(e) => setEditPaymentMethodId(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {selectablePaymentMethods.map((pm) => (
                      <option key={pm.id} value={pm.id}>
                        {pm.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingGroup(null)}
                  disabled={savingEdit}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEdit}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-indigo-500 disabled:opacity-50"
                >
                  {savingEdit ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}