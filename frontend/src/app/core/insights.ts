import { shiftDate } from './format';
import { plain } from './photo';
import type { SSession, SType } from './sport';

export const WEEKDAYS = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
/** 0 = lunes … 6 = domingo. */
export function weekday(iso: string): number { const [y, m, d] = iso.split('-').map(Number); return (new Date(y, m - 1, d).getDay() + 6) % 7; }
export function mondayOf(iso: string): string { return shiftDate(iso, -weekday(iso)); }
/** «martes, jueves y sábado» */
export function listOf(words: string[]): string { return words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} y ${words.at(-1)}`; }
function mostCommon<T>(l: T[]): T | null {
  const n = new Map<T, number>();
  for (const x of l) n.set(x, (n.get(x) ?? 0) + 1);
  return [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

export interface SportHabits { weeks: { from: string; minutes: number; sessions: number }[]; byDay: number[]; usualDays: number[]; usualType: (SType | null)[]; perWeek: number; plannedDone: number; planned: number }
/**
 * Costumbres de las últimas {@code n} semanas completas (la actual va aparte: aún no ha terminado). Un día es «habitual» si se ha entrenado
 * en al menos la mitad de las semanas con actividad, y solo se dice con 3 semanas o más: con menos no hay costumbre que contar.
 */
export function sportHabits(all: SSession[], today: string, n = 8): SportHabits {
  const start = shiftDate(mondayOf(today), -7 * n);
  const done = all.filter((s) => s.status === 'DONE' && s.date >= start && s.date <= today);
  const weeks = Array.from({ length: n + 1 }, (_, i) => {
    const from = shiftDate(start, 7 * i); const l = done.filter((s) => s.date >= from && s.date < shiftDate(from, 7));
    return { from, minutes: l.reduce((t, s) => t + (s.durationMin ?? 0), 0), sessions: l.length };
  });
  const past = done.filter((s) => s.date < mondayOf(today));
  const active = weeks.slice(0, n).filter((w) => w.sessions > 0).length;
  const byDay = WEEKDAYS.map((_, d) => new Set(past.filter((s) => weekday(s.date) === d).map((s) => s.date)).size);
  const plans = all.filter((s) => s.date >= start && s.date < today && (s.status === 'PLANNED' || s.status === 'CANCELLED' || s.status === 'DONE'));
  return {
    weeks, byDay, usualDays: active < 3 ? [] : byDay.flatMap((c, d) => (c >= Math.max(2, active / 2) ? [d] : [])),
    usualType: WEEKDAYS.map((_, d) => mostCommon(past.filter((s) => weekday(s.date) === d).map((s) => s.type))),
    perWeek: active ? Math.round((past.length / active) * 10) / 10 : 0, plannedDone: plans.filter((s) => s.status === 'DONE').length, planned: plans.filter((s) => s.status !== 'DONE').length,
  };
}
/** Próximo día habitual sin nada apuntado (hoy incluido) y lo que se suele hacer; null si no hay costumbre clara. */
export function nextHabit(h: SportHabits, all: SSession[], today: string): { date: string; type: SType } | null {
  for (let i = 0; i < 7; i++) {
    const date = shiftDate(today, i); const d = weekday(date); const type = h.usualType[d];
    if (h.usualDays.includes(d) && type && !all.some((s) => s.date === date)) return { date, type };
  }
  return null;
}

export interface TxLike { date: string; kind: string; amount: number; category: string; title: string; accountId?: string | null }
/** Categoría (y cuenta) que la persona le puso la última vez a este mismo concepto. */
export function usualFor<T extends TxLike>(title: string, kind: string, history: T[]): T | null {
  const t = plain(title);
  return t.length < 3 ? null : [...history].sort((a, b) => b.date.localeCompare(a.date)).find((h) => h.kind === kind && plain(h.title) === t) ?? null;
}
export interface Repeated { title: string; kind: string; amount: number; category: string; day: number; accountId: string | null }
/** Pagos o ingresos que se repiten (≥ 3 meses distintos, importe parecido) y aún no han llegado este mes. */
export function missingThisMonth(history: TxLike[], today: string): Repeated[] {
  const month = today.slice(0, 7); const groups = new Map<string, TxLike[]>();
  for (const t of history) if (t.kind !== 'TRANSFER') { const k = t.kind + '|' + plain(t.title); groups.set(k, [...(groups.get(k) ?? []), t]); }
  const out: Repeated[] = [];
  for (const g of groups.values()) {
    const months = new Set(g.map((t) => t.date.slice(0, 7)));
    if (months.has(month) || months.size < 3 || g.length > months.size) continue;
    const last = [...g].sort((a, b) => b.date.localeCompare(a.date));
    if (last[0].date < shiftDate(today, -62) || Math.abs(last[0].amount - last[1].amount) > last[1].amount * 0.25) continue;
    out.push({ title: last[0].title, kind: last[0].kind, amount: last[0].amount, category: last[0].category, day: Number(last[0].date.slice(8)), accountId: last[0].accountId ?? null });
  }
  return out.sort((a, b) => a.day - b.day);
}

/** Conceptos que más se repiten en los últimos {@code days} días: atajos para no volver a escribirlos. */
export function frequentTx<T extends TxLike>(history: T[], kind: string, today: string, n = 5, days = 60): T[] {
  const from = shiftDate(today, -days); const g = new Map<string, T[]>();
  for (const t of [...history].sort((a, b) => b.date.localeCompare(a.date))) if (t.kind === kind && t.date >= from) { const k = plain(t.title); g.set(k, [...(g.get(k) ?? []), t]); }
  return [...g.values()].filter((l) => l.length > 1).sort((a, b) => b.length - a.length).slice(0, n).map((l) => l[0]);
}
/** Gasto del mes {@code month} hasta el día {@code day} incluido. */
export function spentUntil(history: TxLike[], month: string, day: number): number {
  return Math.round(history.filter((t) => t.kind === 'EXPENSE' && t.date.startsWith(month) && Number(t.date.slice(8)) <= day).reduce((s, t) => s + t.amount, 0) * 100) / 100;
}

const DAY_WORDS = ['lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado', 'domingo'];
/** «Llamar a Marta mañana» → tarea con fecha. Entiende hoy, mañana, pasado mañana y los días de la semana al final de la frase, y «!» como prioridad alta. */
export function quickTask(text: string, today: string): { title: string; dueDate: string | null; priority: 'NORMAL' | 'HIGH' } {
  let title = text.trim(); let priority: 'NORMAL' | 'HIGH' = 'NORMAL'; let dueDate: string | null = null;
  if (/!+$/.test(title)) { priority = 'HIGH'; title = title.replace(/\s*!+$/, ''); }
  const m = /^(.*?\S)\s+(?:para\s+)?(?:el\s+)?(hoy|pasado ma[nñ]ana|ma[nñ]ana|lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)$/i.exec(title);
  // «por la mañana» no es una fecha.
  if (m && !/\b(la|esta|cada|de)$/i.test(m[1])) {
    const w = plain(m[2]);
    const d = DAY_WORDS.indexOf(w);
    dueDate = w === 'hoy' ? today : w === 'manana' ? shiftDate(today, 1) : w === 'pasado manana' ? shiftDate(today, 2) : shiftDate(today, ((d - weekday(today) + 6) % 7) + 1);
    title = m[1];
  }
  return { title, dueDate, priority };
}
