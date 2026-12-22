import { shiftDate } from './format';

/** Lo anotado en una semana, por módulo. null = no se ha podido consultar (no es lo mismo que «nada»). */
export interface WeekData {
  meals: { date: string; kcal: number | null }[] | null;
  sport: { date: string; minutes: number | null; km: number | null }[] | null;
  sleep: { date: string; minutes: number }[] | null;
  spending: { date: string; amount: number; category: string }[] | null;
  work: { date: string }[] | null;
  care: { date: string }[] | null;
}
export interface WeekDay { date: string; marks: string[] }

/** Lunes de la semana de una fecha. */
export function mondayOf(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return shiftDate(iso, -((new Date(y, m - 1, d).getDay() + 6) % 7));
}

const MARKS: [keyof WeekData, string][] = [['meals', '🥗'], ['work', '💼'], ['sleep', '😴'], ['spending', '💶'], ['sport', '🏃'], ['care', '🧴']];

/** Los siete días con un símbolo por módulo del que hay algo anotado. Un día vacío es solo un día sin anotar. */
export function weekDays(monday: string, w: WeekData): WeekDay[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(monday, i);
    return { date, marks: MARKS.filter(([k]) => w[k]?.some((x) => x.date === date)).map(([, icon]) => icon) };
  });
}

/** Media de los valores conocidos, redondeada; null si no hay ninguno. */
export function average(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
}
/** Suma de los valores conocidos; null si no hay ninguno (desconocido no es 0). */
export function total(values: (number | null)[]): number | null {
  const v = values.filter((x): x is number => x !== null);
  return v.length ? v.reduce((a, b) => a + b, 0) : null;
}
/** Categoría con más gasto. */
export function topCategory(tx: { amount: number; category: string }[]): string | null {
  const m = new Map<string, number>();
  for (const t of tx) m.set(t.category, (m.get(t.category) ?? 0) + t.amount);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}
export const daysWith = (rows: { date: string }[]): number => new Set(rows.map((r) => r.date)).size;
