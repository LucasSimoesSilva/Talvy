const SHORT_MONTHS_PT = [
  'Jan',
  'Fev',
  'Mar',
  'Abr',
  'Mai',
  'Jun',
  'Jul',
  'Ago',
  'Set',
  'Out',
  'Nov',
  'Dez',
];

/**
 * Returns today's local date formatted as YYYY-MM-DD.
 */
export function getTodayIsoDate(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Adds a signed number of months to a YYYY-MM string.
 */
export function addMonthsToYearMonth(yearMonth: string, monthsToAdd: number): string {
  const [yearStr, monthStr] = yearMonth.split('-');
  const year = Number(yearStr);
  const monthIndex = Number(monthStr) - 1;

  if (Number.isNaN(year) || Number.isNaN(monthIndex)) {
    return yearMonth;
  }

  const totalMonths = year * 12 + monthIndex + monthsToAdd;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;

  return `${String(targetYear).padStart(4, '0')}-${String(targetMonth).padStart(2, '0')}`;
}

/**
 * Computes the credit card billing month (YYYY-MM) from purchaseDate and closing day.
 * - If closingDay is set and purchase day > closingDay -> purchaseDate + 2 months
 * - Otherwise -> purchaseDate + 1 month
 */
export function calculateCreditBillingMonth(
  purchaseDate: string,
  creditClosingDay: number | null | undefined,
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(purchaseDate)) {
    return purchaseDate.slice(0, 7);
  }

  const baseYearMonth = purchaseDate.slice(0, 7);
  const purchaseDay = Number(purchaseDate.slice(8, 10));

  if (creditClosingDay != null && purchaseDay > creditClosingDay) {
    return addMonthsToYearMonth(baseYearMonth, 2);
  }

  return addMonthsToYearMonth(baseYearMonth, 1);
}

/**
 * Resolves the default billingMonth (YYYY-MM) based on payment method type and account closing day.
 */
export function resolveDefaultBillingMonth(params: {
  purchaseDate: string;
  isCredit: boolean;
  creditClosingDay: number | null | undefined;
}): string {
  if (!params.purchaseDate || params.purchaseDate.length < 7) {
    return getTodayIsoDate().slice(0, 7);
  }

  if (params.isCredit) {
    return calculateCreditBillingMonth(params.purchaseDate, params.creditClosingDay);
  }

  return params.purchaseDate.slice(0, 7);
}

/**
 * Formats YYYY-MM-DD to DD/MM/YYYY.
 */
export function formatIsoDateToBr(isoDate: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return isoDate;
  const [year, month, day] = isoDate.split('-');
  return `${day}/${month}/${year}`;
}

/**
 * Formats YYYY-MM to "Mês/AAAA" (e.g., "Mar/2026").
 */
export function formatYearMonthToBr(yearMonth: string): string {
  if (!/^\d{4}-\d{2}$/.test(yearMonth)) return yearMonth;
  const [year, monthStr] = yearMonth.split('-');
  const monthIdx = Number(monthStr) - 1;
  const label = SHORT_MONTHS_PT[monthIdx] ?? monthStr;
  return `${label}/${year}`;
}