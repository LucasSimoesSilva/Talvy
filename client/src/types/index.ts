export type AccountType = 'checking' | 'cash' | 'savings';
export type CategoryType = 'expense' | 'income' | 'both';

export type RouteKey =
  | 'dashboard'
  | 'transactions'
  | 'installments'
  | 'reconciliation'
  | 'investments'
  | 'settings';

export interface Account {
  id: number;
  name: string;
  type: AccountType;
  initialBalanceCents: number;
  initialYear: number;
  creditClosingDay: number | null;
  color: string;
  isActive: number;
  createdAt: string;
}

export interface Category {
  id: number;
  name: string;
  type: CategoryType;
  color: string;
  isActive: number;
}

export interface PaymentMethod {
  id: number;
  name: string;
  isCredit: number;
  isActive: number;
}

export type TransactionKind = 'income' | 'expense' | 'transfer';
export type TransactionSortField = 'purchaseDate' | 'billingMonth' | 'counterparty' | 'amountCents';
export type SortDirection = 'asc' | 'desc';

export interface Transaction {
  id: number;
  kind: TransactionKind;
  amountCents: number;
  purchaseDate: string;
  billingMonth: string;
  accountId: number;
  destinationAccountId: number | null;
  categoryId: number | null;
  paymentMethodId: number | null;
  counterparty: string | null;
  notes: string | null;
  installmentGroupId: number | null;
  installmentNumber: number | null;
  createdAt: string;
}

export interface TransactionFilters {
  year?: number;
  month?: number;
  accountId?: number;
  categoryId?: number;
  paymentMethodId?: number;
  kind?: TransactionKind;
  billingMonth?: string;
  purchaseDate?: string;
  counterparty?: string;
  notes?: string;
  sortBy?: TransactionSortField;
  sortDir?: SortDirection;
}

export interface TransactionPayload {
  kind: TransactionKind;
  amountCents: number;
  purchaseDate: string;
  billingMonth?: string;
  accountId: number;
  destinationAccountId?: number | null;
  categoryId?: number | null;
  paymentMethodId?: number | null;
  counterparty?: string | null;
  notes?: string | null;
}

export interface InstallmentGroup {
  id: number;
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  purchaseDate: string;
  accountId: number;
  categoryId: number;
  paymentMethodId: number;
  counterparty: string | null;
  createdAt: string;
  paidCount: number;
  remainingCount: number;
  paidAmountCents: number;
  remainingAmountCents: number;
  nextInstallmentAmountCents: number | null;
  nextBillingMonth: string | null;
  isCompleted: boolean;
  installments: Transaction[];
}

export interface CreateInstallmentGroupPayload {
  description: string;
  totalAmountCents: number;
  totalInstallments: number;
  purchaseDate: string;
  startBillingMonth?: string;
  accountId: number;
  categoryId: number;
  paymentMethodId: number;
  counterparty?: string | null;
  notes?: string | null;
}

export interface UpdateInstallmentGroupPayload {
  description?: string;
  counterparty?: string | null;
  accountId?: number;
  categoryId?: number;
  paymentMethodId?: number;
}

export type ReconciliationStatus = 'CERTO' | 'ERRADO' | 'PENDENTE';

export interface MonthlyReconciliationRow {
  month: number;
  yearMonth: string;
  openingCents: number;
  netChangeCents: number;
  expenseCents: number;
  closingCents: number;
  expectedBalanceCents: number | null;
  differenceCents: number | null;
  status: ReconciliationStatus;
  notes: string | null;
}

export interface AccountReconciliationSummary {
  accountId: number;
  accountName: string;
  accountType: AccountType;
  accountColor: string;
  initialYear: number;
  initialBalanceCents: number;
  annualNetChangeCents: number;
  annualExpenseCents: number;
  months: MonthlyReconciliationRow[];
}

export interface YearlyReconciliationResponse {
  year: number;
  unified: {
    months: MonthlyReconciliationRow[];
    annualNetChangeCents: number;
    annualExpenseCents: number;
  };
  accounts: AccountReconciliationSummary[];
}

export interface UpsertReconciliationPayload {
  accountId: number;
  yearMonth: string;
  expectedBalanceCents: number | null;
  notes?: string | null;
}

export interface UpsertReconciliationResult {
  accountId: number;
  yearMonth: string;
  expectedBalanceCents: number | null;
  notes: string | null;
}