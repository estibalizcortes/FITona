export interface Hit { module: string; kind: string; title: string; subtitle: string | null; date: string | null; route: string }
export interface Item { module: string; kind: string; date: string; time: string | null; title: string; route: string }
export interface Overview {
  food: { kcal: number | null; targetKcal: number | null; entries: number };
  work: { dueTasks: number; blocked: number; meetingsToday: number };
  health: { general: number | null; mood: number | null; activeMeds: number };
  money: { expense: number; income: number; budget: number | null };
  sport: { weekSessions: number; weekMinutes: number; nextPlanned: string | null };
  care: { am: string | null; pm: string | null };
}
export const MODULE_NAMES: Record<string, string> = { food: 'Comida', work: 'Trabajo', health: 'Salud', money: 'Economía', sport: 'Deporte', care: 'Cuidado personal' };
export const MODULE_ICONS: Record<string, string> = { food: '🥗', work: '💼', health: '❤️', money: '💶', sport: '🏃', care: '🧴' };

export function groupByModule(hits: Hit[]): [string, Hit[]][] {
  const m = new Map<string, Hit[]>();
  for (const h of hits) m.set(h.module, [...(m.get(h.module) ?? []), h]);
  return [...m.entries()];
}
export function groupByDate(items: Item[]): [string, Item[]][] {
  const m = new Map<string, Item[]>();
  for (const i of [...items].sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '').localeCompare(b.time ?? ''))) m.set(i.date, [...(m.get(i.date) ?? []), i]);
  return [...m.entries()];
}
/** Resumen de una línea para la tarjeta de un módulo, o null si no hay nada real que mostrar (nunca se inventa). */
export function summaryLine(module: string, o: Overview | null, fmtEur: (n: number) => string): string | null {
  if (!o) return null;
  switch (module) {
    case 'food': return o.food.entries === 0 ? null : `${Math.round(o.food.kcal ?? 0)} kcal${o.food.targetKcal ? ' de ≈ ' + o.food.targetKcal : ''}${o.food.kcal === null ? ' (sin cifras)' : ''}`;
    case 'work': return o.work.dueTasks + o.work.blocked + o.work.meetingsToday === 0 ? null : `${o.work.dueTasks} tareas para hoy${o.work.blocked ? ' · ' + o.work.blocked + ' bloqueadas' : ''}${o.work.meetingsToday ? ' · ' + o.work.meetingsToday + ' reuniones' : ''}`;
    case 'health': return o.health.general === null && o.health.mood === null ? (o.health.activeMeds ? `${o.health.activeMeds} medicación activa` : null) : `Hoy: estado ${o.health.general ?? '—'}/5 · ánimo ${o.health.mood ?? '—'}/5`;
    case 'money': return o.money.expense === 0 && o.money.income === 0 ? null : `Gastos del mes ${fmtEur(o.money.expense)}${o.money.budget ? ' · quedan ' + fmtEur(Math.max(0, o.money.budget - o.money.expense)) : ''}`;
    case 'sport': return o.sport.weekSessions === 0 && !o.sport.nextPlanned ? null : `${o.sport.weekSessions} esta semana${o.sport.nextPlanned ? ' · próximo ' + o.sport.nextPlanned : ''}`;
    case 'care': return !o.care.am && !o.care.pm ? null : `Mañana ${sym(o.care.am)} · Noche ${sym(o.care.pm)}`;
    default: return null;
  }
}
function sym(s: string | null): string { return s === 'DONE' ? '✓' : s === 'PARTIAL' ? '◐' : s === 'SKIPPED' ? '✕' : '·'; }
