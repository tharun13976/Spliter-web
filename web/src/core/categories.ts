/** Fixed category list shared by every client (order matters). Checked against docs/test-vectors/categories.json. */
export const CATEGORIES = [
  'Food', 'Groceries', 'Milk & newspaper', 'Rent', 'Electricity', 'Water', 'Internet & phone', 'Transport', 'Fuel',
  'Health', 'Shopping', 'Entertainment', 'Travel', 'Education', 'EMI & loans', 'Insurance', 'Other', 'Salary', 'Other income',
] as const;

export const INCOME_CATEGORIES: readonly string[] = ['Salary', 'Other income'];

export const isIncomeCategory = (c: string) => INCOME_CATEGORIES.includes(c);
export const expenseCategories = (): string[] => CATEGORIES.filter(c => !isIncomeCategory(c));
export const incomeCategories = (): string[] => [...INCOME_CATEGORIES];
