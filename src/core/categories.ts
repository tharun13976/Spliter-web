/**
 * Shared category list for the personal Ledger (AGENT_BUILD_SPEC.md §11.2), generated from
 * `docs/test-vectors/categories.json`. Order is meaningful (display order of the chips/bars); the
 * last two entries are income categories. `LEDGER` is the one place the feature name is spelled out —
 * no other module may hard-code it.
 */
export const LEDGER = 'Ledger';

/** Every category, expense and income, in display order. */
export const CATEGORIES: readonly string[] = [
  'Food',
  'Groceries',
  'Milk & newspaper',
  'Rent',
  'Electricity',
  'Water',
  'Internet & phone',
  'Transport',
  'Fuel',
  'Health',
  'Shopping',
  'Entertainment',
  'Travel',
  'Education',
  'EMI & loans',
  'Insurance',
  'Other',
  'Salary',
  'Other income',
];

/** The subset of `CATEGORIES` used for Income entries. */
export const INCOME_CATEGORIES: readonly string[] = ['Salary', 'Other income'];

/** The subset of `CATEGORIES` used for Expense entries. */
export const EXPENSE_CATEGORIES: readonly string[] = CATEGORIES.filter((c) => !INCOME_CATEGORIES.includes(c));

export const isIncomeCategory = (category: string | undefined): boolean =>
  !!category && INCOME_CATEGORIES.includes(category);

/** Default category to prefill when starting a Ledger income entry (AGENT_BUILD_SPEC.md §10.6). */
export const OTHER_INCOME_CATEGORY = 'Other income';
