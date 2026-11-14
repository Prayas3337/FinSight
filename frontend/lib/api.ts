export const API_BASE = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000/api/v1";

export type Overview = {
  income: string;
  expenditure: string;
  net_savings: string;
  savings_rate: number | null;
  transaction_count: number;
};

export type MonthlyPoint = { month: string; income: string; expenditure: string };
export type CategoryTotal = { category: string; expenditure: string };
export type Transaction = {
  id: number; date: string; description: string; amount: string;
  type: "income" | "expense"; category: string | null; category_source: string;
};

export async function apiGet<T>(path: string): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, { cache: "no-store" });
  if (!response.ok) throw new Error(`Request failed (${response.status})`);
  return response.json() as Promise<T>;
}

export function money(value: string | number) {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value));
}
