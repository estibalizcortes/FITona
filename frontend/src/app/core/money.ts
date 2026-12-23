import { todayIso } from './format';

export interface MAccount { id: string; name: string; openingBalance: number; balance: number; archived: boolean; separate: boolean }
export interface MTx { id: string; date: string; kind: 'EXPENSE' | 'INCOME' | 'TRANSFER'; amount: number; category: string; title: string; note: string | null; accountId: string | null; toAccountId: string | null; fixed: boolean; recurringId: string | null }
export interface MRecurring { id: string; title: string; kind: 'EXPENSE' | 'INCOME'; amount: number; category: string; period: 'WEEKLY' | 'MONTHLY' | 'YEARLY'; nextDate: string; active: boolean; accountId: string | null; monthlyEquivalent: number }
export interface MSummary {
  month: string; income: number; expense: number; balance: number; fixedExpense: number; variableExpense: number; prevIncome: number; prevExpense: number;
  available: number; savedInGoals: number; byCategory: { category: string; amount: number }[]; budgets: { category: string | null; budget: number; spent: number }[]; upcoming: MRecurring[];
}
export interface MSeries { months: { month: string; income: number; expense: number; saving: number; balanceEnd: number }[]; days: { date: string; cumulative: number }[] }
export interface MGoal { id: string; name: string; target: number; dueDate: string | null; saved: number; remaining: number; percent: number }

export const EXPENSE_CATEGORIES = ['Alimentación', 'Restaurantes', 'Transporte', 'Combustible', 'Vivienda', 'Facturas', 'Telefonía e Internet', 'Suscripciones', 'Ropa', 'Salud',
  'Deporte', 'Cuidado personal', 'Ocio', 'Viajes', 'Regalos', 'Trabajo', 'Caprichos', 'Otros'];
export const INCOME_CATEGORIES = ['Nómina', 'Ingresos adicionales', 'Devoluciones', 'Suscripciones', 'Regalos', 'Otros'];
export const PALETTE = ['#9b6ae0', '#ffb347', '#4dbdf2', '#ff8fb4', '#4fd3b3', '#ffcf3d', '#6f7fe0', '#ff9c57', '#8dd64c', '#b9b2c9'];
const EUR = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' });

export const eur = (n: number | null | undefined): string => (n === null || n === undefined ? '—' : EUR.format(n));
export const monthNow = (): string => todayIso().slice(0, 7);
export function shiftMonth(m: string, d: number): string {
  const [y, mo] = m.split('-').map(Number);
  const t = new Date(Date.UTC(y, mo - 1 + d, 1));
  return `${t.getUTCFullYear()}-${String(t.getUTCMonth() + 1).padStart(2, '0')}`;
}
export function monthLabel(m: string): string {
  const [y, mo] = m.split('-').map(Number);
  const l = new Date(y, mo - 1, 1).toLocaleDateString('es-ES', { month: 'long', year: 'numeric' });
  return l.charAt(0).toUpperCase() + l.slice(1);
}
/** Importe escrito a mano («12,50», «1.250,5», «12.5») → número con 2 decimales, o NaN. */
export function parseMoney(t: string): number {
  const s = t.trim().replace(/\s|€/g, '');
  if (!/^\d{1,3}(\.\d{3})*(,\d+)?$|^\d+([.,]\d+)?$/.test(s)) return NaN;
  const n = /,/.test(s) ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s);
  return Math.round(n * 100) / 100;
}
/** Gasto por categoría de dos meses, ordenado por la diferencia (mayor primero). */
export function compareCategories(now: { category: string; amount: number }[], before: { category: string; amount: number }[]) {
  const of = (l: typeof now, c: string) => l.find((x) => x.category === c)?.amount ?? 0;
  return [...new Set([...now, ...before].map((x) => x.category))]
    .map((category) => ({ category, now: of(now, category), before: of(before, category), diff: Math.round((of(now, category) - of(before, category)) * 100) / 100 }))
    .sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}

const EMOJI: Record<string, string> = { Alimentación: '🛒', Restaurantes: '🍽️', Transporte: '🚌', Combustible: '⛽', Vivienda: '🏠', Facturas: '💡', 'Telefonía e Internet': '📶', Suscripciones: '🔁', Ropa: '👕', Salud: '💊',
  Deporte: '🏃', 'Cuidado personal': '🧴', Ocio: '🎟️', Viajes: '✈️', Regalos: '🎁', Trabajo: '💼', Caprichos: '🍩', Nómina: '💶', 'Ingresos adicionales': '➕', Devoluciones: '↩️', Traspaso: '🔀' };
export function moneyIcon(category: string): string { return EMOJI[category] ?? '🏷️'; }
/** Lo que habría que apartar cada mes para llegar a la fecha (el mes en curso cuenta); null sin fecha o si ya ha pasado. */
export function monthlyToGoal(g: Pick<MGoal, 'remaining' | 'dueDate'>, today: string): number | null {
  if (!g.dueDate || g.dueDate < today || g.remaining <= 0) return null;
  const [y, m] = today.split('-').map(Number); const [y2, m2] = g.dueDate.split('-').map(Number);
  return Math.ceil((g.remaining / ((y2 - y) * 12 + m2 - m + 1)) * 100) / 100;
}
