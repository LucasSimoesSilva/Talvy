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