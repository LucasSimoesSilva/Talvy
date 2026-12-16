import type React from 'react';
import { FilterX, Search } from 'lucide-react';
import { MONTHS_PT } from '../lib/api';
import type {
  Account,
  Category,
  PaymentMethod,
  TransactionFilters,
  TransactionKind,
} from '../types';

interface TransactionFiltersBarProps {
  filters: TransactionFilters;
  onChange: (next: TransactionFilters) => void;
  onReset: () => void;
  years: number[];
  accounts: Account[];
  categories: Category[];
  paymentMethods: PaymentMethod[];
  counterpartySuggestions?: string[];
  counterpartyInputRef?: React.RefObject<HTMLInputElement | null>;
}

export function TransactionFiltersBar({
  filters,
  onChange,
  onReset,
  years,
  accounts,
  categories,
  paymentMethods,
  counterpartySuggestions = [],
  counterpartyInputRef,
}: TransactionFiltersBarProps) {
  const hasActiveFilters = Boolean(
    filters.year != null ||
      filters.month != null ||
      filters.accountId != null ||
      filters.categoryId != null ||
      filters.paymentMethodId != null ||
      filters.kind != null ||
      filters.billingMonth ||
      filters.purchaseDate ||
      filters.counterparty?.trim() ||
      filters.notes?.trim(),
  );

  function updateField<K extends keyof TransactionFilters>(
    key: K,
    value: TransactionFilters[K],
  ) {
    onChange({
      ...filters,
      [key]: value,
    });
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-2xs dark:border-slate-800 dark:bg-slate-900">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {/* 1. Ano */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Ano
          </label>
          <select
            value={filters.year ?? ''}
            onChange={(e) =>
              updateField(
                'year',
                e.target.value === '' ? undefined : Number(e.target.value),
              )
            }
            className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todos os Anos</option>
            {years.map((year) => (
              <option key={year} value={year}>
                {year}
              </option>
            ))}
          </select>
        </div>

        {/* 2. Mês */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Mês
          </label>
          <select
            value={filters.month ?? ''}
            onChange={(e) =>
              updateField(
                'month',
                e.target.value === '' ? undefined : Number(e.target.value),
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todos os Meses</option>
            {MONTHS_PT.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </div>

        {/* 3. Conta */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Conta
          </label>
          <select
            value={filters.accountId ?? ''}
            onChange={(e) =>
              updateField(
                'accountId',
                e.target.value === '' ? undefined : Number(e.target.value),
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todas as Contas</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>
        </div>

        {/* 4. Categoria */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Categoria
          </label>
          <select
            value={filters.categoryId ?? ''}
            onChange={(e) => {
              const value = e.target.value;
              updateField(
                'categoryId',
                value === ''
                  ? undefined
                  : value === 'transfer' || value === 'investment'
                    ? value
                    : Number(value),
              );
            }}
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todas as Categorias</option>
            <option value="transfer">Transferência</option>
            <option value="investment">Investimento</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>
        </div>

        {/* 5. Forma de Pagamento */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Forma de Pagamento
          </label>
          <select
            value={filters.paymentMethodId ?? ''}
            onChange={(e) =>
              updateField(
                'paymentMethodId',
                e.target.value === '' ? undefined : Number(e.target.value),
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todas as Formas</option>
            {paymentMethods.map((pm) => (
              <option key={pm.id} value={pm.id}>
                {pm.name}
              </option>
            ))}
          </select>
        </div>

        {/* 6. Tipo */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Tipo
          </label>
          <select
            value={filters.kind ?? ''}
            onChange={(e) =>
              updateField(
                'kind',
                e.target.value === ''
                  ? undefined
                  : (e.target.value as TransactionKind),
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          >
            <option value="">Todos os Tipos</option>
            <option value="expense">Despesa</option>
            <option value="income">Receita</option>
            <option value="transfer">Transferência</option>
            <option value="investment">Investimento</option>
          </select>
        </div>

        {/* 7. Mês Fatura */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Mês Fatura
          </label>
          <input
            type="month"
            value={filters.billingMonth ?? ''}
            onChange={(e) =>
              updateField('billingMonth', e.target.value || undefined)
            }
            className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* 8. Data Compra */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Data Compra
          </label>
          <input
            type="date"
            value={filters.purchaseDate ?? ''}
            onChange={(e) =>
              updateField('purchaseDate', e.target.value || undefined)
            }
            className="font-mono-num w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
          />
        </div>

        {/* 9. Estabelecimento / Origem */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Estabelecimento / Origem
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              ref={counterpartyInputRef}
              type="text"
              list="filter-counterparties-list"
              placeholder="Buscar origem..."
              title="Focar busca (/)"
              value={filters.counterparty ?? ''}
              onChange={(e) =>
                updateField('counterparty', e.target.value || undefined)
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-7 pl-8 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            {!filters.counterparty && (
              <kbd className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 rounded bg-slate-100 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-400 dark:bg-slate-800 dark:text-slate-500">
                /
              </kbd>
            )}
            <datalist id="filter-counterparties-list">
              {counterpartySuggestions.map((item) => (
                <option key={item} value={item} />
              ))}
            </datalist>
          </div>
        </div>

        {/* 10. Observações */}
        <div>
          <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400">
            Observações
          </label>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Buscar observação..."
              value={filters.notes ?? ''}
              onChange={(e) =>
                updateField('notes', e.target.value || undefined)
              }
              className="w-full rounded-lg border border-slate-300 bg-white py-1.5 pr-2.5 pl-8 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      {hasActiveFilters && (
        <div className="mt-3 flex justify-end border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <button
            type="button"
            onClick={onReset}
            title="Limpar filtros (Alt+L)"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <FilterX className="h-3.5 w-3.5" />
            <span>Limpar filtros</span>
            <kbd className="rounded bg-slate-100 px-1.5 py-0.5 font-mono-num text-[10px] text-slate-500 dark:bg-slate-800 dark:text-slate-400">
              Alt+L
            </kbd>
          </button>
        </div>
      )}
    </div>
  );
}