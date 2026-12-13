import type {
  CreateInstallmentGroupPayload,
  CreateInvestmentPayload,
  EnrichedInvestment,
  InstallmentGroup,
  InvestmentPortfolioResponse,
  RecordInvestmentMovementPayload,
  Transaction,
  TransactionFilters,
  TransactionPayload,
  UpdateInstallmentGroupPayload,
  UpdateInvestmentPayload,
  UpsertReconciliationPayload,
  UpsertReconciliationResult,
  YearlyReconciliationResponse,
  DashboardResponse,
  DateBasis,
} from '../types';
export async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const hasBody = options?.body !== undefined;

  const response = await fetch(url, {
    ...options,
    headers: {
      ...(hasBody ? { 'Content-Type': 'application/json' } : {}),
      ...(options?.headers ?? {}),
    },
  });

  if (!response.ok) {
    const errorBody = await response.json().catch(() => ({}));
    throw new Error(errorBody.message || 'Erro ao comunicar com o servidor.');
  }

  return response.json() as Promise<T>;
}

export function formatBrlFromCents(cents: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(cents / 100);
}

export function parseBrlInputToCents(raw: string): number {
  const cleaned = raw.replace(/[^\d,-]/g, '').replace(',', '.');
  const parsed = Number.parseFloat(cleaned);
  if (Number.isNaN(parsed)) return 0;
  return Math.round(parsed * 100);
}

export function centsToInputString(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',');
}

export const MONTHS_PT: Array<{ value: number; label: string }> = [
  { value: 1, label: 'Janeiro' },
  { value: 2, label: 'Fevereiro' },
  { value: 3, label: 'Março' },
  { value: 4, label: 'Abril' },
  { value: 5, label: 'Maio' },
  { value: 6, label: 'Junho' },
  { value: 7, label: 'Julho' },
  { value: 8, label: 'Agosto' },
  { value: 9, label: 'Setembro' },
  { value: 10, label: 'Outubro' },
  { value: 11, label: 'Novembro' },
  { value: 12, label: 'Dezembro' },
];

export function fetchTransactions(filters: TransactionFilters = {}): Promise<Transaction[]> {
  const params = new URLSearchParams();

  if (filters.year != null) params.set('year', String(filters.year));
  if (filters.month != null) params.set('month', String(filters.month));
  if (filters.accountId != null) params.set('accountId', String(filters.accountId));
  if (filters.categoryId != null) params.set('categoryId', String(filters.categoryId));
  if (filters.paymentMethodId != null) {
    params.set('paymentMethodId', String(filters.paymentMethodId));
  }
  if (filters.kind) params.set('kind', filters.kind);
  if (filters.billingMonth) params.set('billingMonth', filters.billingMonth);
  if (filters.purchaseDate) params.set('purchaseDate', filters.purchaseDate);
  if (filters.counterparty?.trim()) params.set('counterparty', filters.counterparty.trim());
  if (filters.notes?.trim()) params.set('notes', filters.notes.trim());
  if (filters.sortBy) params.set('sortBy', filters.sortBy);
  if (filters.sortDir) params.set('sortDir', filters.sortDir);

  const queryString = params.toString();
  const url = queryString ? `/api/transactions?${queryString}` : '/api/transactions';
  return apiRequest<Transaction[]>(url);
}

export function fetchCounterparties(search?: string): Promise<string[]> {
  const params = new URLSearchParams();
  if (search?.trim()) {
    params.set('search', search.trim());
  }
  const queryString = params.toString();
  const url = queryString
    ? `/api/transactions/counterparties?${queryString}`
    : '/api/transactions/counterparties';

  return apiRequest<string[]>(url);
}

export function createTransaction(payload: TransactionPayload): Promise<Transaction> {
  return apiRequest<Transaction>('/api/transactions', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateTransaction(
  id: number,
  payload: TransactionPayload,
): Promise<Transaction> {
  return apiRequest<Transaction>(`/api/transactions/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function deleteTransaction(id: number): Promise<Transaction> {
  return apiRequest<Transaction>(`/api/transactions/${id}`, {
    method: 'DELETE',
  });
}

export function duplicateTransactionNextMonth(id: number): Promise<Transaction> {
  return apiRequest<Transaction>(`/api/transactions/${id}/duplicate-next-month`, {
    method: 'POST',
  });
}

export function fetchInstallmentGroups(): Promise<InstallmentGroup[]> {
  return apiRequest<InstallmentGroup[]>('/api/installments');
}

export function createInstallmentGroup(
  payload: CreateInstallmentGroupPayload,
): Promise<InstallmentGroup> {
  return apiRequest<InstallmentGroup>('/api/installments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateInstallmentGroup(
  id: number,
  payload: UpdateInstallmentGroupPayload,
): Promise<InstallmentGroup> {
  return apiRequest<InstallmentGroup>(`/api/installments/${id}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function deleteInstallmentGroup(id: number): Promise<{ id: number }> {
  return apiRequest<{ id: number }>(`/api/installments/${id}`, {
    method: 'DELETE',
  });
}

export function fetchYearlyReconciliation(year: number): Promise<YearlyReconciliationResponse> {
  return apiRequest<YearlyReconciliationResponse>(`/api/reconciliations?year=${year}`);
}

export function upsertMonthlyReconciliation(
  payload: UpsertReconciliationPayload,
): Promise<UpsertReconciliationResult> {
  return apiRequest<UpsertReconciliationResult>('/api/reconciliations', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function fetchInvestments(params?: {
  year?: number;
  month?: number;
  yearMonth?: string;
}): Promise<InvestmentPortfolioResponse> {
  const search = new URLSearchParams();
  if (params?.yearMonth) {
    search.set('yearMonth', params.yearMonth);
  } else {
    if (params?.year != null) search.set('year', String(params.year));
    if (params?.month != null) search.set('month', String(params.month));
  }
  const qs = search.toString();
  return apiRequest<InvestmentPortfolioResponse>(
    qs ? `/api/investments?${qs}` : '/api/investments',
  );
}

export function createInvestment(
  payload: CreateInvestmentPayload,
): Promise<EnrichedInvestment> {
  return apiRequest<EnrichedInvestment>('/api/investments', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function updateInvestment(
  id: number,
  payload: UpdateInvestmentPayload,
): Promise<EnrichedInvestment> {
  return apiRequest<EnrichedInvestment>(`/api/investments/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export function recordInvestmentMovement(
  investmentId: number,
  payload: RecordInvestmentMovementPayload,
): Promise<EnrichedInvestment> {
  return apiRequest<EnrichedInvestment>(`/api/investments/${investmentId}/movements`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function deleteInvestmentMovement(
  investmentId: number,
  movementId: number,
): Promise<EnrichedInvestment> {
  return apiRequest<EnrichedInvestment>(
    `/api/investments/${investmentId}/movements/${movementId}`,
    {
      method: 'DELETE',
    },
  );
}

export function fetchDashboardSummary(params: {
  year: number;
  month: number;
  basis: DateBasis;
}): Promise<DashboardResponse> {
  const search = new URLSearchParams({
    year: String(params.year),
    month: String(params.month),
    basis: params.basis,
  });
  return apiRequest<DashboardResponse>(`/api/dashboard?${search.toString()}`);
}