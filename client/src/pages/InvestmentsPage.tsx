import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Archive,
  ArrowDownLeft,
  ArrowUpRight,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  createInvestment,
  deleteInvestmentMovement,
  fetchInvestments,
  formatBrlFromCents,
  MONTHS_PT,
  parseBrlInputToCents,
  recordInvestmentMovement,
  updateInvestment,
} from '../lib/api';
import { getTodayIsoDate } from '../lib/billingMonth';
import type {
  Account,
  EnrichedInvestment,
  InvestmentMovementType,
  InvestmentPortfolioResponse,
  InvestmentStatus,
} from '../types';

interface InvestmentsPageProps {
  years: number[];
  accounts: Account[];
  refreshTrigger: number;
  onDataChanged: () => void;
}

function formatIsoDateBr(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [y, m, d] = isoDate.split('-');
  return `${d}/${m}/${y}`;
}

function formatCentsToInput(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

function formatSignedCents(cents: number): string {
  if (cents === 0) return formatBrlFromCents(0);
  const sign = cents > 0 ? '+' : '-';
  return `${sign}${formatBrlFromCents(Math.abs(cents))}`;
}

function formatSignedPercent(value: number): string {
  const formatted = value.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (value > 0) return `+${formatted}%`;
  return `${formatted}%`;
}

function getMovementBadge(type: InvestmentMovementType): {
  label: string;
  className: string;
} {
  if (type === 'contribution') {
    return {
      label: 'Aporte',
      className:
        'bg-indigo-500/15 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300',
    };
  }
  if (type === 'redemption') {
    return {
      label: 'Resgate',
      className:
        'bg-emerald-500/15 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300',
    };
  }
  return {
    label: 'Atualização de Saldo',
    className:
      'bg-amber-500/15 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300',
  };
}

export function InvestmentsPage({
  years,
  accounts,
  refreshTrigger,
  onDataChanged,
}: InvestmentsPageProps) {
  const activeAccounts = useMemo(
    () => accounts.filter((acc) => acc.isActive === 1),
    [accounts],
  );

  const [selectedMonth, setSelectedMonth] = useState<number>(
    () => new Date().getMonth() + 1,
  );
  const [selectedYear, setSelectedYear] = useState<number>(() => {
    const currentYear = new Date().getFullYear();
    if (years.includes(currentYear)) return currentYear;
    return years[years.length - 1] ?? currentYear;
  });

  const [portfolio, setPortfolio] = useState<InvestmentPortfolioResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<InvestmentStatus>('active');
  const [pageError, setPageError] = useState<string | null>(null);

  // Row secondary actions menu state (•••)
  const [openMenuAssetId, setOpenMenuAssetId] = useState<number | null>(null);
  const openMenuContainerRef = useRef<HTMLDivElement | null>(null);

  // Create Investment Modal state
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newAccountId, setNewAccountId] = useState<number>(0);
  const [newInitialContributed, setNewInitialContributed] = useState('');
  const [newInitialBalance, setNewInitialBalance] = useState('');
  const [newInitialBalanceTouched, setNewInitialBalanceTouched] = useState(false);
  const [newStartDate, setNewStartDate] = useState(getTodayIsoDate());
  const [newMaturityDate, setNewMaturityDate] = useState('');
  const [newNotes, setNewNotes] = useState('');
  const [creatingAsset, setCreatingAsset] = useState(false);
  const [createModalError, setCreateModalError] = useState<string | null>(null);

  // Edit Investment Modal state
  const [editingAsset, setEditingAsset] = useState<EnrichedInvestment | null>(null);
  const [editName, setEditName] = useState('');
  const [editAccountId, setEditAccountId] = useState<number>(0);
  const [editInitialContributed, setEditInitialContributed] = useState('');
  const [editInitialBalance, setEditInitialBalance] = useState('');
  const [editStartDate, setEditStartDate] = useState('');
  const [editMaturityDate, setEditMaturityDate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [updatingAsset, setUpdatingAsset] = useState(false);
  const [editModalError, setEditModalError] = useState<string | null>(null);

  // Inline Movement Modal state (+ Aportar / - Resgatar / Atualizar Saldo)
  const [movementModalState, setMovementModalState] = useState<{
    asset: EnrichedInvestment;
    type: InvestmentMovementType;
  } | null>(null);
  const [movAmountInput, setMovAmountInput] = useState('');
  const [movDate, setMovDate] = useState(getTodayIsoDate());
  const [movAccountId, setMovAccountId] = useState<number>(0);
  const [movCloseAsset, setMovCloseAsset] = useState(false);
  const [movNotes, setMovNotes] = useState('');
  const [submittingMovement, setSubmittingMovement] = useState(false);
  const [movModalError, setMovModalError] = useState<string | null>(null);

  // History Modal state
  const [historyAssetId, setHistoryAssetId] = useState<number | null>(null);
  const [deletingMovementId, setDeletingMovementId] = useState<number | null>(null);
  const [togglingStatusId, setTogglingStatusId] = useState<number | null>(null);

  // Close secondary actions menu on outside click or Escape
  useEffect(() => {
    if (openMenuAssetId === null) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        openMenuContainerRef.current &&
        !openMenuContainerRef.current.contains(event.target as Node)
      ) {
        setOpenMenuAssetId(null);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpenMenuAssetId(null);
      }
    }

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [openMenuAssetId]);

  // Keep selectedYear valid when discovered years list updates
  useEffect(() => {
    if (years.length > 0 && !years.includes(selectedYear)) {
      const currentYear = new Date().getFullYear();
      setSelectedYear(
        years.includes(currentYear) ? currentYear : years[years.length - 1],
      );
    }
  }, [years, selectedYear]);

  // Page-level 6s error auto-dismiss
  useEffect(() => {
    if (!pageError) return;
    const timer = window.setTimeout(() => setPageError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [pageError]);

  // Modal-level 6s error auto-dismiss
  useEffect(() => {
    if (!createModalError) return;
    const timer = window.setTimeout(() => setCreateModalError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [createModalError]);

  useEffect(() => {
    if (!editModalError) return;
    const timer = window.setTimeout(() => setEditModalError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [editModalError]);

  useEffect(() => {
    if (!movModalError) return;
    const timer = window.setTimeout(() => setMovModalError(null), 6000);
    return () => window.clearTimeout(timer);
  }, [movModalError]);

  const loadPortfolio = useCallback(async () => {
    try {
      setLoading(true);
      const data = await fetchInvestments({
        year: selectedYear,
        month: selectedMonth,
      });
      setPortfolio(data);
    } catch (err) {
      setPageError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar a carteira de investimentos.',
      );
    } finally {
      setLoading(false);
    }
  }, [selectedYear, selectedMonth]);

  useEffect(() => {
    loadPortfolio();
  }, [loadPortfolio, refreshTrigger]);

  const activeAssets = useMemo(
    () => (portfolio?.investments ?? []).filter((inv) => inv.status === 'active'),
    [portfolio],
  );

  const closedAssets = useMemo(
    () => (portfolio?.investments ?? []).filter((inv) => inv.status === 'closed'),
    [portfolio],
  );

  const displayedAssets = activeTab === 'active' ? activeAssets : closedAssets;

  const historyAsset = useMemo(
    () =>
      historyAssetId !== null
        ? (portfolio?.investments.find((inv) => inv.id === historyAssetId) ?? null)
        : null,
    [portfolio, historyAssetId],
  );

  const selectedMonthLabel =
    MONTHS_PT.find((m) => m.value === selectedMonth)?.label ?? '';

  function openCreateModal() {
    setCreateModalError(null);
    setNewName('');
    setNewAccountId(activeAccounts[0]?.id ?? accounts[0]?.id ?? 0);
    setNewInitialContributed('');
    setNewInitialBalance('');
    setNewInitialBalanceTouched(false);
    setNewStartDate(getTodayIsoDate());
    setNewMaturityDate('');
    setNewNotes('');
    setIsCreateModalOpen(true);
  }

  async function handleCreateAsset(event: React.FormEvent) {
    event.preventDefault();
    setCreateModalError(null);

    if (!newName.trim()) {
      setCreateModalError('Informe o nome do investimento.');
      return;
    }
    if (!newAccountId) {
      setCreateModalError('Selecione a conta bancária vinculada.');
      return;
    }

    const contributedCents = parseBrlInputToCents(newInitialContributed);
    const balanceCents = newInitialBalanceTouched
      ? parseBrlInputToCents(newInitialBalance)
      : contributedCents;

    if (contributedCents < 0 || balanceCents < 0) {
      setCreateModalError('Os valores iniciais não podem ser negativos.');
      return;
    }

    try {
      setCreatingAsset(true);
      await createInvestment({
        name: newName.trim(),
        accountId: newAccountId,
        initialContributedCents: contributedCents,
        initialBalanceCents: balanceCents,
        startDate: newStartDate,
        maturityDate: newMaturityDate.trim() || null,
        notes: newNotes.trim() || null,
      });
      setIsCreateModalOpen(false);
      await loadPortfolio();
      onDataChanged();
    } catch (err) {
      setCreateModalError(
        err instanceof Error ? err.message : 'Não foi possível criar o investimento.',
      );
    } finally {
      setCreatingAsset(false);
    }
  }

  function openEditModal(asset: EnrichedInvestment) {
    setOpenMenuAssetId(null);
    setEditModalError(null);
    setEditingAsset(asset);
    setEditName(asset.name);
    setEditAccountId(asset.accountId);
    setEditInitialContributed(formatCentsToInput(asset.initialContributedCents));
    setEditInitialBalance(formatCentsToInput(asset.initialBalanceCents));
    setEditStartDate(asset.startDate);
    setEditMaturityDate(asset.maturityDate ?? '');
    setEditNotes(asset.notes ?? '');
  }

  async function handleUpdateAsset(event: React.FormEvent) {
    event.preventDefault();
    if (!editingAsset) return;
    setEditModalError(null);

    if (!editName.trim()) {
      setEditModalError('Informe o nome do investimento.');
      return;
    }
    if (!editAccountId) {
      setEditModalError('Selecione a conta bancária vinculada.');
      return;
    }

    const contributedCents = parseBrlInputToCents(editInitialContributed);
    const balanceCents = parseBrlInputToCents(editInitialBalance);

    if (contributedCents < 0 || balanceCents < 0) {
      setEditModalError('Os valores iniciais não podem ser negativos.');
      return;
    }

    try {
      setUpdatingAsset(true);
      await updateInvestment(editingAsset.id, {
        name: editName.trim(),
        accountId: editAccountId,
        initialContributedCents: contributedCents,
        initialBalanceCents: balanceCents,
        startDate: editStartDate,
        maturityDate: editMaturityDate.trim() || null,
        notes: editNotes.trim() || null,
      });
      setEditingAsset(null);
      await loadPortfolio();
      onDataChanged();
    } catch (err) {
      setEditModalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível atualizar o investimento.',
      );
    } finally {
      setUpdatingAsset(false);
    }
  }

  function openMovementModal(
    asset: EnrichedInvestment,
    type: InvestmentMovementType,
  ) {
    setOpenMenuAssetId(null);
    setMovModalError(null);
    setMovementModalState({ asset, type });
    setMovAmountInput(
      type === 'balance_update'
        ? formatCentsToInput(asset.currentBalanceCents)
        : '',
    );
    setMovDate(getTodayIsoDate());
    setMovAccountId(asset.accountId);
    setMovCloseAsset(false);
    setMovNotes('');
  }

  async function handleRecordMovement(event: React.FormEvent) {
    event.preventDefault();
    if (!movementModalState) return;
    setMovModalError(null);

    const amountCents = parseBrlInputToCents(movAmountInput);
    if (movementModalState.type === 'balance_update') {
      if (amountCents < 0) {
        setMovModalError('O saldo atualizado não pode ser negativo.');
        return;
      }
    } else if (amountCents <= 0) {
      setMovModalError('Informe um valor maior que R$ 0,00.');
      return;
    }

    try {
      setSubmittingMovement(true);
      await recordInvestmentMovement(movementModalState.asset.id, {
        type: movementModalState.type,
        amountCents,
        date: movDate,
        yearMonth: movDate.slice(0, 7),
        accountId:
          movementModalState.type === 'balance_update' ? null : movAccountId,
        closeAsset:
          movementModalState.type === 'redemption' ? movCloseAsset : undefined,
        notes: movNotes.trim() || null,
      });
      setMovementModalState(null);
      await loadPortfolio();
      onDataChanged();
    } catch (err) {
      setMovModalError(
        err instanceof Error
          ? err.message
          : 'Não foi possível registrar a movimentação.',
      );
    } finally {
      setSubmittingMovement(false);
    }
  }

  async function handleToggleAssetStatus(asset: EnrichedInvestment) {
    setOpenMenuAssetId(null);
    const nextStatus: InvestmentStatus =
      asset.status === 'active' ? 'closed' : 'active';
    try {
      setTogglingStatusId(asset.id);
      await updateInvestment(asset.id, { status: nextStatus });
      await loadPortfolio();
      onDataChanged();
    } catch (err) {
      setPageError(
        err instanceof Error
          ? err.message
          : 'Não foi possível alterar o status do ativo.',
      );
    } finally {
      setTogglingStatusId(null);
    }
  }

  async function handleDeleteMovement(investmentId: number, movementId: number) {
    try {
      setDeletingMovementId(movementId);
      await deleteInvestmentMovement(investmentId, movementId);
      await loadPortfolio();
      onDataChanged();
    } catch (err) {
      setPageError(
        err instanceof Error
          ? err.message
          : 'Não foi possível excluir a movimentação.',
      );
    } finally {
      setDeletingMovementId(null);
    }
  }

  const summary = portfolio?.summary;
  const profitPositive = (summary?.activeTotalProfitCents ?? 0) >= 0;

  return (
    <div className="space-y-6">
      {/* Top 3 KPI Cards */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Saldo Atual
            </span>
            <TrendingUp className="h-4 w-4 text-indigo-500" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatBrlFromCents(summary?.activeCurrentBalanceCents ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Total Aportado Acumulado
            </span>
            <ArrowUpRight className="h-4 w-4 text-slate-400" />
          </div>
          <div className="font-mono-num mt-2 text-2xl font-bold text-slate-900 dark:text-slate-100">
            {formatBrlFromCents(summary?.activeTotalContributedCents ?? 0)}
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Lucro Total Acumulado
            </span>
            <span
              className={`font-mono-num rounded-full px-2 py-0.5 text-xs font-semibold ${
                profitPositive
                  ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400'
                  : 'bg-rose-500/15 text-rose-700 dark:text-rose-400'
              }`}
            >
              {formatSignedPercent(summary?.activeProfitPercent ?? 0)}
            </span>
          </div>
          <div
            className={`font-mono-num mt-2 text-2xl font-bold ${
              profitPositive
                ? 'text-emerald-600 dark:text-emerald-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatSignedCents(summary?.activeTotalProfitCents ?? 0)}
          </div>
        </div>
      </div>

      {/* Action Bar: Tabs + Yield Month/Year Filter + New Investment Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900">
          <button
            type="button"
            onClick={() => setActiveTab('active')}
            className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'active'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span>Ativos</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.2 text-xs ${
                activeTab === 'active'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {activeAssets.length}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('closed')}
            className={`flex items-center gap-2 rounded-md px-3.5 py-1.5 text-sm font-medium transition ${
              activeTab === 'closed'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            <span>Encerrados</span>
            <span
              className={`font-mono-num rounded-full px-1.5 py-0.2 text-xs ${
                activeTab === 'closed'
                  ? 'bg-indigo-500 text-white'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {closedAssets.length}
            </span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1.5">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
              Rendimento:
            </span>
            <select
              aria-label="Mês do rendimento"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(Number(e.target.value))}
              className="h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {MONTHS_PT.map((m) => (
                <option key={m.value} value={m.value}>
                  {m.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Ano do rendimento"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="font-mono-num h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-800 focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950 dark:text-slate-100"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3.5 text-sm font-medium text-white transition hover:bg-indigo-500"
          >
            <Plus className="h-4 w-4" />
            <span>Novo Investimento</span>
          </button>
        </div>
      </div>

      {/* Assets Table */}
      <div className="rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        {loading ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Carregando investimentos...
          </div>
        ) : displayedAssets.length === 0 ? (
          <div className="p-10 text-center text-sm text-slate-500 dark:text-slate-400">
            {activeTab === 'active'
              ? 'Nenhum investimento ativo cadastrado.'
              : 'Nenhum investimento encerrado.'}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-400">
                  <th className="rounded-tl-xl px-4 py-3">Ativo</th>
                  <th className="px-4 py-3">Banco/Conta</th>
                  <th className="px-4 py-3">Vencimento/Liquidez</th>
                  <th className="px-4 py-3 text-right">Aporte Acumulado</th>
                  <th className="px-4 py-3 text-right">Saldo Atual</th>
                  <th className="px-4 py-3 text-right">Lucro Acumulado</th>
                  <th className="px-4 py-3 text-right">
                    Rendimento ({selectedMonthLabel.slice(0, 3)}/{selectedYear})
                  </th>
                  <th className="rounded-tr-xl px-4 py-3 text-right">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {displayedAssets.map((asset) => {
                  const isProfitPos = asset.totalProfitCents >= 0;
                  const isYieldPos = asset.monthlyYieldCents >= 0;
                  const isMenuOpen = openMenuAssetId === asset.id;

                  return (
                    <tr
                      key={asset.id}
                      className="transition-colors hover:bg-slate-50/80 dark:hover:bg-slate-800/40"
                    >
                      <td className="px-4 py-3.5">
                        <button
                          type="button"
                          onClick={() => openEditModal(asset)}
                          title="Editar investimento"
                          className="text-left font-medium text-slate-900 hover:text-indigo-600 dark:text-slate-100 dark:hover:text-indigo-400"
                        >
                          {asset.name}
                        </button>
                        {asset.notes && (
                          <div className="mt-0.5 max-w-xs truncate text-xs text-slate-500 dark:text-slate-400">
                            {asset.notes}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3.5">
                        <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: asset.accountColor }}
                          />
                          {asset.accountName}
                        </span>
                      </td>

                      <td className="font-mono-num px-4 py-3.5 text-xs text-slate-600 dark:text-slate-400">
                        {asset.maturityDate
                          ? formatIsoDateBr(asset.maturityDate)
                          : 'Liquidez diária'}
                      </td>

                      <td className="font-mono-num px-4 py-3.5 text-right text-slate-700 dark:text-slate-300">
                        {formatBrlFromCents(asset.totalContributedCents)}
                      </td>

                      <td className="font-mono-num px-4 py-3.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                        {formatBrlFromCents(asset.currentBalanceCents)}
                      </td>

                      <td className="font-mono-num px-4 py-3.5 text-right">
                        <div
                          className={`font-medium ${
                            isProfitPos
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {formatSignedCents(asset.totalProfitCents)}
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {formatSignedPercent(asset.profitPercent)}
                        </div>
                      </td>

                      <td
                        className={`font-mono-num px-4 py-3.5 text-right font-medium ${
                          asset.monthlyYieldCents === 0
                            ? 'text-slate-500 dark:text-slate-400'
                            : isYieldPos
                              ? 'text-emerald-600 dark:text-emerald-400'
                              : 'text-rose-600 dark:text-rose-400'
                        }`}
                      >
                        {formatSignedCents(asset.monthlyYieldCents)}
                      </td>

                      <td className="px-4 py-3.5">
                        <div className="flex items-center justify-end gap-1.5">
                          {asset.status === 'active' ? (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  openMovementModal(asset, 'contribution')
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-500/20 dark:text-indigo-300"
                              >
                                <ArrowUpRight className="h-3 w-3" />
                                Aportar
                              </button>

                              <button
                                type="button"
                                onClick={() => openMovementModal(asset, 'redemption')}
                                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 transition hover:bg-emerald-500/20 dark:text-emerald-300"
                              >
                                <ArrowDownLeft className="h-3 w-3" />
                                Resgatar
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  openMovementModal(asset, 'balance_update')
                                }
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <RefreshCw className="h-3 w-3" />
                                Atualizar Saldo
                              </button>

                              {/* Secondary Actions Menu (•••) */}
                              <div
                                ref={isMenuOpen ? openMenuContainerRef : undefined}
                                className="relative"
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setOpenMenuAssetId(isMenuOpen ? null : asset.id)
                                  }
                                  title="Mais ações"
                                  aria-label="Mais ações"
                                  aria-expanded={isMenuOpen}
                                  className="inline-flex items-center rounded-md border border-slate-200 p-1.5 text-slate-600 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                                >
                                  <MoreHorizontal className="h-3.5 w-3.5" />
                                </button>

                                {isMenuOpen && (
                                  <div
                                    role="menu"
                                    className="absolute right-0 z-30 mt-1.5 w-44 rounded-lg border border-slate-200 bg-white py-1 shadow-xl dark:border-slate-700 dark:bg-slate-900"
                                  >
                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => openEditModal(asset)}
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <Pencil className="h-3.5 w-3.5 text-indigo-500" />
                                      Editar ativo
                                    </button>

                                    <button
                                      type="button"
                                      role="menuitem"
                                      onClick={() => {
                                        setOpenMenuAssetId(null);
                                        setHistoryAssetId(asset.id);
                                      }}
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 dark:text-slate-200 dark:hover:bg-slate-800"
                                    >
                                      <History className="h-3.5 w-3.5 text-slate-500 dark:text-slate-400" />
                                      Histórico
                                    </button>

                                    <div className="my-1 border-t border-slate-100 dark:border-slate-800" />

                                    <button
                                      type="button"
                                      role="menuitem"
                                      disabled={togglingStatusId === asset.id}
                                      onClick={() => handleToggleAssetStatus(asset)}
                                      className="flex w-full items-center gap-2 px-3 py-2 text-left text-xs font-medium text-amber-700 hover:bg-slate-100 disabled:opacity-50 dark:text-amber-400 dark:hover:bg-slate-800"
                                    >
                                      <Archive className="h-3.5 w-3.5" />
                                      Encerrar ativo
                                    </button>
                                  </div>
                                )}
                              </div>
                            </>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => openEditModal(asset)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <Pencil className="h-3 w-3" />
                                Editar
                              </button>

                              <button
                                type="button"
                                onClick={() => setHistoryAssetId(asset.id)}
                                className="inline-flex items-center gap-1 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                              >
                                <History className="h-3 w-3" />
                                Histórico
                              </button>

                              <button
                                type="button"
                                disabled={togglingStatusId === asset.id}
                                onClick={() => handleToggleAssetStatus(asset)}
                                className="inline-flex items-center gap-1 rounded-md border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1 text-xs font-medium text-indigo-700 transition hover:bg-indigo-500/20 disabled:opacity-50 dark:text-indigo-300"
                              >
                                <RotateCcw className="h-3 w-3" />
                                Reativar
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Modal: + Novo Investimento */}
      {isCreateModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Novo Investimento
              </h3>
              <button
                type="button"
                onClick={() => setIsCreateModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAsset} className="space-y-4 p-6">
              {createModalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="flex-1">{createModalError}</span>
                  <button
                    type="button"
                    onClick={() => setCreateModalError(null)}
                    className="rounded p-0.5 text-rose-500/70 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nome do Ativo
                  </label>
                  <input
                    type="text"
                    placeholder="Ex.: CDB 100% CDI, Caixinha..."
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Banco / Conta Vinculada
                  </label>
                  <select
                    value={newAccountId}
                    onChange={(e) => setNewAccountId(Number(e.target.value))}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    <option value={0} disabled>
                      Selecione...
                    </option>
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Total Já Aportado (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={newInitialContributed}
                    onChange={(e) => {
                      setNewInitialContributed(e.target.value);
                      if (!newInitialBalanceTouched) {
                        setNewInitialBalance(e.target.value);
                      }
                    }}
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Saldo Atual Inicial (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={newInitialBalance}
                    onChange={(e) => {
                      setNewInitialBalance(e.target.value);
                      setNewInitialBalanceTouched(true);
                    }}
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    value={newStartDate}
                    onChange={(e) => setNewStartDate(e.target.value)}
                    required
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Vencimento / Liquidez (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="AAAA-MM-DD ou Liquidez diária"
                    value={newMaturityDate}
                    onChange={(e) => setNewMaturityDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Observações
                </label>
                <input
                  type="text"
                  placeholder="Detalhes adicionais (opcional)"
                  value={newNotes}
                  onChange={(e) => setNewNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setIsCreateModalOpen(false)}
                  disabled={creatingAsset}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingAsset}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {creatingAsset ? 'Salvando...' : 'Criar Investimento'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Editar Investimento */}
      {editingAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                Editar Investimento
              </h3>
              <button
                type="button"
                onClick={() => setEditingAsset(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleUpdateAsset} className="space-y-4 p-6">
              {editModalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="flex-1">{editModalError}</span>
                  <button
                    type="button"
                    onClick={() => setEditModalError(null)}
                    className="rounded p-0.5 text-rose-500/70 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Nome do Ativo
                  </label>
                  <input
                    type="text"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    required
                    autoFocus
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Banco / Conta Vinculada
                  </label>
                  <select
                    value={editAccountId}
                    onChange={(e) => setEditAccountId(Number(e.target.value))}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {accounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Aporte Inicial Histórico (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={editInitialContributed}
                    onChange={(e) => setEditInitialContributed(e.target.value)}
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Saldo Atual Inicial (R$)
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={editInitialBalance}
                    onChange={(e) => setEditInitialBalance(e.target.value)}
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Data de Início
                  </label>
                  <input
                    type="date"
                    value={editStartDate}
                    onChange={(e) => setEditStartDate(e.target.value)}
                    required
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Vencimento / Liquidez (opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="AAAA-MM-DD ou Liquidez diária"
                    value={editMaturityDate}
                    onChange={(e) => setEditMaturityDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Observações
                </label>
                <input
                  type="text"
                  placeholder="Detalhes adicionais (opcional)"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setEditingAsset(null)}
                  disabled={updatingAsset}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={updatingAsset}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {updatingAsset ? 'Salvando...' : 'Salvar Alterações'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Inline Row Movement (+ Aportar / - Resgatar / Atualizar Saldo) */}
      {movementModalState && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  {movementModalState.type === 'contribution'
                    ? 'Registrar Aporte'
                    : movementModalState.type === 'redemption'
                      ? 'Registrar Resgate'
                      : 'Atualizar Saldo do Ativo'}
                </h3>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  {movementModalState.asset.name} • Saldo atual:{' '}
                  <span className="font-mono-num">
                    {formatBrlFromCents(movementModalState.asset.currentBalanceCents)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setMovementModalState(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleRecordMovement} className="space-y-4 p-6">
              {movModalError && (
                <div
                  role="alert"
                  className="flex items-center gap-2.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-sm font-medium text-rose-600 dark:text-rose-400"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-500" />
                  <span className="flex-1">{movModalError}</span>
                  <button
                    type="button"
                    onClick={() => setMovModalError(null)}
                    className="rounded p-0.5 text-rose-500/70 hover:text-rose-600"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {movementModalState.type === 'balance_update'
                      ? 'Novo Saldo Total (R$)'
                      : 'Valor (R$)'}
                  </label>
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="0,00"
                    value={movAmountInput}
                    onChange={(e) => setMovAmountInput(e.target.value)}
                    required
                    autoFocus
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Data
                  </label>
                  <input
                    type="date"
                    value={movDate}
                    onChange={(e) => setMovDate(e.target.value)}
                    required
                    className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  />
                </div>
              </div>

              {movementModalState.type !== 'balance_update' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                    {movementModalState.type === 'contribution'
                      ? 'Conta Bancária de Origem'
                      : 'Conta Bancária de Destino'}
                  </label>
                  <select
                    value={movAccountId}
                    onChange={(e) => setMovAccountId(Number(e.target.value))}
                    required
                    className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                  >
                    {activeAccounts.map((acc) => (
                      <option key={acc.id} value={acc.id}>
                        {acc.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {movementModalState.type === 'redemption' && (
                <label className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={movCloseAsset}
                    onChange={(e) => setMovCloseAsset(e.target.checked)}
                    className="h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 dark:border-slate-700"
                  />
                  <span>Encerrar ativo após resgate</span>
                </label>
              )}

              <div>
                <label className="mb-1 block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Observações
                </label>
                <input
                  type="text"
                  placeholder="Opcional"
                  value={movNotes}
                  onChange={(e) => setMovNotes(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5 border-t border-slate-200 pt-4 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setMovementModalState(null)}
                  disabled={submittingMovement}
                  className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submittingMovement}
                  className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
                >
                  {submittingMovement ? 'Salvando...' : 'Confirmar'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Asset Movement History */}
      {historyAsset && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-2xl dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Histórico — {historyAsset.name}
                </h3>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Aporte inicial:{' '}
                  <span className="font-mono-num">
                    {formatBrlFromCents(historyAsset.initialContributedCents)}
                  </span>{' '}
                  • Saldo inicial:{' '}
                  <span className="font-mono-num">
                    {formatBrlFromCents(historyAsset.initialBalanceCents)}
                  </span>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setHistoryAssetId(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="p-6">
              {historyAsset.movements.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500 dark:text-slate-400">
                  Nenhuma movimentação registrada neste ativo.
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50 text-slate-500 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
                        <th className="px-3 py-2.5">Data</th>
                        <th className="px-3 py-2.5">Tipo</th>
                        <th className="px-3 py-2.5">Conta</th>
                        <th className="px-3 py-2.5">Observações</th>
                        <th className="px-3 py-2.5 text-right">Valor</th>
                        <th className="px-3 py-2.5 text-right"></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {historyAsset.movements.map((mov) => {
                        const badge = getMovementBadge(mov.type);
                        return (
                          <tr key={mov.id}>
                            <td className="font-mono-num px-3 py-2.5 text-slate-700 dark:text-slate-300">
                              {formatIsoDateBr(mov.date)}
                            </td>
                            <td className="px-3 py-2.5">
                              <span
                                className={`inline-block rounded-full px-2 py-0.5 font-medium ${badge.className}`}
                              >
                                {badge.label}
                              </span>
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                              {mov.accountName ?? '—'}
                            </td>
                            <td className="px-3 py-2.5 text-slate-600 dark:text-slate-400">
                              {mov.notes ?? '—'}
                            </td>
                            <td className="font-mono-num px-3 py-2.5 text-right font-semibold text-slate-900 dark:text-slate-100">
                              {formatBrlFromCents(mov.amountCents)}
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                disabled={deletingMovementId === mov.id}
                                onClick={() =>
                                  handleDeleteMovement(historyAsset.id, mov.id)
                                }
                                title="Excluir movimentação"
                                className="rounded p-1 text-slate-400 hover:bg-rose-500/10 hover:text-rose-600 disabled:opacity-50"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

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