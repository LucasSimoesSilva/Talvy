import { useCallback, useEffect, useState } from 'react';
import { AlertCircle, Archive, Check, Pencil, Plus, RotateCcw, X } from 'lucide-react';
import {
  apiRequest,
  centsToInputString,
  formatBrlFromCents,
  parseBrlInputToCents,
} from '../lib/api';
import type { Account, AccountType, Category, CategoryType, PaymentMethod } from '../types';

interface SettingsProps {
  onYearsChanged: () => void;
}

const ACCOUNT_TYPE_LABELS: Record<AccountType, string> = {
  checking: 'Conta Corrente',
  cash: 'Dinheiro Físico',
  savings: 'Poupança',
};

const CATEGORY_TYPE_LABELS: Record<CategoryType, string> = {
  expense: 'Despesa',
  income: 'Receita',
  both: 'Ambos',
};

export function Settings({ onYearsChanged }: SettingsProps) {
  const [accounts, setAccounts] = useState<Account[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [paymentMethods, setPaymentMethods] = useState<PaymentMethod[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Account form state (empty initial balance so placeholder is visible)
  const [editingAccountId, setEditingAccountId] = useState<number | null>(null);
  const [accName, setAccName] = useState('');
  const [accType, setAccType] = useState<AccountType>('checking');
  const [accInitialBalance, setAccInitialBalance] = useState('');
  const [accInitialYear, setAccInitialYear] = useState(2026);
  const [accClosingDay, setAccClosingDay] = useState('');
  const [accColor, setAccColor] = useState('#6366f1');

  // Category form state
  const [editingCategoryId, setEditingCategoryId] = useState<number | null>(null);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<CategoryType>('expense');
  const [catColor, setCatColor] = useState('#64748b');

  // Payment method form state
  const [editingMethodId, setEditingMethodId] = useState<number | null>(null);
  const [pmName, setPmName] = useState('');
  const [pmIsCredit, setPmIsCredit] = useState(false);

  // Auto-dismiss error toast after 6 seconds
  useEffect(() => {
    if (!errorMessage) return;
    const timer = window.setTimeout(() => setErrorMessage(null), 6000);
    return () => window.clearTimeout(timer);
  }, [errorMessage]);

  const loadAll = useCallback(async () => {
    try {
      const [accs, cats, methods] = await Promise.all([
        apiRequest<Account[]>('/api/accounts'),
        apiRequest<Category[]>('/api/categories'),
        apiRequest<PaymentMethod[]>('/api/payment-methods'),
      ]);
      setAccounts(accs);
      setCategories(cats);
      setPaymentMethods(methods);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao carregar configurações.');
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const resetAccountForm = () => {
    setEditingAccountId(null);
    setAccName('');
    setAccType('checking');
    setAccInitialBalance('');
    setAccInitialYear(2026);
    setAccClosingDay('');
    setAccColor('#6366f1');
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const payload = {
      name: accName.trim(),
      type: accType,
      initialBalanceCents: parseBrlInputToCents(accInitialBalance),
      initialYear: Number(accInitialYear),
      creditClosingDay: accClosingDay ? Number(accClosingDay) : null,
      color: accColor,
    };

    try {
      if (editingAccountId !== null) {
        await apiRequest(`/api/accounts/${editingAccountId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/accounts', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetAccountForm();
      await loadAll();
      onYearsChanged();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar conta.');
    }
  };

  const startEditAccount = (account: Account) => {
    setEditingAccountId(account.id);
    setAccName(account.name);
    setAccType(account.type);
    setAccInitialBalance(centsToInputString(account.initialBalanceCents));
    setAccInitialYear(account.initialYear);
    setAccClosingDay(account.creditClosingDay ? String(account.creditClosingDay) : '');
    setAccColor(account.color);
  };

  const toggleAccountActive = async (account: Account) => {
    setErrorMessage(null);
    try {
      await apiRequest(`/api/accounts/${account.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: account.isActive === 1 ? 0 : 1 }),
      });
      await loadAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao atualizar conta.');
    }
  };

  const resetCategoryForm = () => {
    setEditingCategoryId(null);
    setCatName('');
    setCatType('expense');
    setCatColor('#64748b');
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const payload = {
      name: catName.trim(),
      type: catType,
      color: catColor,
    };

    try {
      if (editingCategoryId !== null) {
        await apiRequest(`/api/categories/${editingCategoryId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/categories', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetCategoryForm();
      await loadAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar categoria.');
    }
  };

  const startEditCategory = (category: Category) => {
    setEditingCategoryId(category.id);
    setCatName(category.name);
    setCatType(category.type);
    setCatColor(category.color);
  };

  const toggleCategoryActive = async (category: Category) => {
    setErrorMessage(null);
    try {
      await apiRequest(`/api/categories/${category.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: category.isActive === 1 ? 0 : 1 }),
      });
      await loadAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao atualizar categoria.');
    }
  };

  const resetMethodForm = () => {
    setEditingMethodId(null);
    setPmName('');
    setPmIsCredit(false);
  };

  const handleSaveMethod = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);
    const payload = {
      name: pmName.trim(),
      isCredit: pmIsCredit ? 1 : 0,
    };

    try {
      if (editingMethodId !== null) {
        await apiRequest(`/api/payment-methods/${editingMethodId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      } else {
        await apiRequest('/api/payment-methods', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
      }
      resetMethodForm();
      await loadAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao salvar forma de pagamento.');
    }
  };

  const startEditMethod = (method: PaymentMethod) => {
    setEditingMethodId(method.id);
    setPmName(method.name);
    setPmIsCredit(method.isCredit === 1);
  };

  const toggleMethodActive = async (method: PaymentMethod) => {
    setErrorMessage(null);
    try {
      await apiRequest(`/api/payment-methods/${method.id}`, {
        method: 'PUT',
        body: JSON.stringify({ isActive: method.isActive === 1 ? 0 : 1 }),
      });
      await loadAll();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Erro ao atualizar forma de pagamento.');
    }
  };

  return (
    <div className="space-y-6">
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

      {/* Section 1: Bancos & Contas */}
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <h3 className="mb-4 text-base font-semibold">Bancos &amp; Contas</h3>

        <form onSubmit={handleSaveAccount} className="mb-5 grid grid-cols-1 gap-3 md:grid-cols-7">
          <input
            type="text"
            required
            placeholder="Nome (ex: BB)"
            value={accName}
            onChange={(e) => setAccName(e.target.value)}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
          />
          <select
            value={accType}
            onChange={(e) => setAccType(e.target.value as AccountType)}
            className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
          >
            <option value="checking">Conta Corrente</option>
            <option value="cash">Dinheiro Físico</option>
            <option value="savings">Poupança</option>
          </select>
          <input
            type="text"
            placeholder="Saldo Inicial (R$)"
            value={accInitialBalance}
            onChange={(e) => setAccInitialBalance(e.target.value)}
            className="font-mono-num h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
          />
          <input
            type="number"
            required
            min={2000}
            max={2100}
            placeholder="Ano Inicial"
            value={accInitialYear}
            onChange={(e) => setAccInitialYear(Number(e.target.value))}
            className="font-mono-num h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
          />
          <input
            type="number"
            min={1}
            max={31}
            placeholder="Fech. Fatura (1-31)"
            value={accClosingDay}
            onChange={(e) => setAccClosingDay(e.target.value)}
            className="font-mono-num h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
          />
          <div className="flex items-center gap-2">
            <input
              type="color"
              value={accColor}
              onChange={(e) => setAccColor(e.target.value)}
              className="h-9 w-12 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5 dark:border-slate-800"
            />
            <span className="font-mono-num text-xs text-slate-500">{accColor}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="submit"
              className="flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-500"
            >
              {editingAccountId !== null ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{editingAccountId !== null ? 'Atualizar' : 'Adicionar'}</span>
            </button>
            {editingAccountId !== null && (
              <button
                type="button"
                onClick={resetAccountForm}
                className="flex h-9 items-center justify-center rounded-lg border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="pb-2.5 font-medium">Conta</th>
                <th className="pb-2.5 font-medium">Tipo</th>
                <th className="pb-2.5 font-medium">Saldo Inicial</th>
                <th className="pb-2.5 font-medium">Ano Inicial</th>
                <th className="pb-2.5 font-medium">Fechamento</th>
                <th className="pb-2.5 font-medium">Status</th>
                <th className="pb-2.5 text-right font-medium">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {accounts.map((acc) => (
                <tr key={acc.id} className={acc.isActive === 0 ? 'opacity-50' : ''}>
                  <td className="py-2.5 font-medium">
                    <span className="inline-flex items-center gap-2">
                      <span
                        className="h-3 w-3 rounded-full"
                        style={{ backgroundColor: acc.color }}
                      />
                      {acc.name}
                    </span>
                  </td>
                  <td className="py-2.5 text-slate-600 dark:text-slate-300">
                    {ACCOUNT_TYPE_LABELS[acc.type]}
                  </td>
                  <td className="font-mono-num py-2.5">{formatBrlFromCents(acc.initialBalanceCents)}</td>
                  <td className="font-mono-num py-2.5">{acc.initialYear}</td>
                  <td className="font-mono-num py-2.5">
                    {acc.creditClosingDay ? `Dia ${acc.creditClosingDay}` : '—'}
                  </td>
                  <td className="py-2.5">
                    <span
                      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                        acc.isActive === 1
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {acc.isActive === 1 ? 'Ativa' : 'Arquivada'}
                    </span>
                  </td>
                  <td className="py-2.5 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditAccount(acc)}
                        title="Editar"
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleAccountActive(acc)}
                        title={acc.isActive === 1 ? 'Arquivar' : 'Reativar'}
                        className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                      >
                        {acc.isActive === 1 ? (
                          <Archive className="h-4 w-4" />
                        ) : (
                          <RotateCcw className="h-4 w-4" />
                        )}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom Grid: Categorias & Formas de Pagamento */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Section 2: Categorias */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-base font-semibold">Categorias</h3>

          <form onSubmit={handleSaveCategory} className="mb-5 flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              required
              placeholder="Nome da categoria"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              className="h-9 min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
            />
            <select
              value={catType}
              onChange={(e) => setCatType(e.target.value as CategoryType)}
              className="h-9 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
            >
              <option value="expense">Despesa</option>
              <option value="income">Receita</option>
              <option value="both">Ambos</option>
            </select>
            <input
              type="color"
              value={catColor}
              onChange={(e) => setCatColor(e.target.value)}
              className="h-9 w-11 cursor-pointer rounded border border-slate-200 bg-transparent p-0.5 dark:border-slate-800"
            />
            <button
              type="submit"
              className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-500"
            >
              {editingCategoryId !== null ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{editingCategoryId !== null ? 'Atualizar' : 'Adicionar'}</span>
            </button>
            {editingCategoryId !== null && (
              <button
                type="button"
                onClick={resetCategoryForm}
                className="flex h-9 items-center justify-center rounded-lg border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>

          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Categoria</th>
                  <th className="pb-2.5 font-medium">Tipo</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {categories.map((cat) => (
                  <tr key={cat.id} className={cat.isActive === 0 ? 'opacity-50' : ''}>
                    <td className="py-2 font-medium">
                      <span className="inline-flex items-center gap-2">
                        <span
                          className="h-3 w-3 rounded-full"
                          style={{ backgroundColor: cat.color }}
                        />
                        {cat.name}
                      </span>
                    </td>
                    <td className="py-2 text-slate-600 dark:text-slate-300">
                      {CATEGORY_TYPE_LABELS[cat.type]}
                    </td>
                    <td className="py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          cat.isActive === 1
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {cat.isActive === 1 ? 'Ativa' : 'Arquivada'}
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditCategory(cat)}
                          title="Editar"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCategoryActive(cat)}
                          title={cat.isActive === 1 ? 'Arquivar' : 'Reativar'}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          {cat.isActive === 1 ? (
                            <Archive className="h-4 w-4" />
                          ) : (
                            <RotateCcw className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* Section 3: Formas de Pagamento */}
        <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="mb-4 text-base font-semibold">Formas de Pagamento</h3>

          <form onSubmit={handleSaveMethod} className="mb-5 flex flex-wrap items-center gap-2.5">
            <input
              type="text"
              required
              placeholder="Nome (ex: Pix)"
              value={pmName}
              onChange={(e) => setPmName(e.target.value)}
              className="h-9 min-w-[160px] flex-1 rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm focus:border-indigo-500 focus:outline-none dark:border-slate-800 dark:bg-slate-950"
            />
            <label className="flex h-9 cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 text-xs font-medium dark:border-slate-800">
              <input
                type="checkbox"
                checked={pmIsCredit}
                onChange={(e) => setPmIsCredit(e.target.checked)}
                className="rounded accent-indigo-600"
              />
              <span>Cartão de Crédito</span>
            </label>
            <button
              type="submit"
              className="flex h-9 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-sm font-medium text-white hover:bg-indigo-500"
            >
              {editingMethodId !== null ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
              <span>{editingMethodId !== null ? 'Atualizar' : 'Adicionar'}</span>
            </button>
            {editingMethodId !== null && (
              <button
                type="button"
                onClick={resetMethodForm}
                className="flex h-9 items-center justify-center rounded-lg border border-slate-200 px-2.5 text-slate-600 hover:bg-slate-100 dark:border-slate-800 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </form>

          <div className="max-h-96 overflow-y-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-800 dark:text-slate-400">
                  <th className="pb-2.5 font-medium">Forma</th>
                  <th className="pb-2.5 font-medium">Modalidade</th>
                  <th className="pb-2.5 font-medium">Status</th>
                  <th className="pb-2.5 text-right font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {paymentMethods.map((method) => (
                  <tr key={method.id} className={method.isActive === 0 ? 'opacity-50' : ''}>
                    <td className="py-2 font-medium">{method.name}</td>
                    <td className="py-2">
                      {method.isCredit === 1 ? (
                        <span className="inline-flex rounded-full bg-indigo-500/15 px-2 py-0.5 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                          Crédito
                        </span>
                      ) : (
                        <span className="text-slate-500 dark:text-slate-400">À vista</span>
                      )}
                    </td>
                    <td className="py-2">
                      <span
                        className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium ${
                          method.isActive === 1
                            ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                            : 'bg-slate-500/15 text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {method.isActive === 1 ? 'Ativa' : 'Arquivada'}
                      </span>
                    </td>
                    <td className="py-2 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => startEditMethod(method)}
                          title="Editar"
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleMethodActive(method)}
                          title={method.isActive === 1 ? 'Arquivar' : 'Reativar'}
                          className="rounded p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                        >
                          {method.isActive === 1 ? (
                            <Archive className="h-4 w-4" />
                          ) : (
                            <RotateCcw className="h-4 w-4" />
                          )}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}