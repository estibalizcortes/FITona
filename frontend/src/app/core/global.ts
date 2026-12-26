import { count, dec, shortDate } from './format';
import type { HSlot } from './health';
import { TYPE_NAMES } from './sport';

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
export const MODULE_NAMES: Record<string, string> = { food: 'Comida', work: 'Trabajo', health: 'Salud', money: 'Economía', sport: 'Deporte', care: 'Cuidado personal', travel: 'Viajes' };
export const MODULE_ICONS: Record<string, string> = { food: '🥗', work: '💼', health: '❤️', money: '💶', sport: '🏃', care: '🧴', travel: '✈️', wishes: '🏷️', ideas: '💡', reading: '📚' };
export const MODULE_COLORS: Record<string, string> = { food: '#8dd64c', work: '#56bceb', health: '#f58eb3', money: '#c5a3ef', sport: '#ffad76', care: '#5ed1b1', travel: '#ffd24d', wishes: '#8f9bf6', ideas: '#ff9489', reading: '#dcae78', me: '#8a5a3b' };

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
    case 'food': return o.food.entries === 0 ? null : o.food.kcal === null ? count(o.food.entries, 'comida sin cifras', 'comidas sin cifras') : `${dec(Math.round(o.food.kcal))} kcal${o.food.targetKcal ? ' de ≈ ' + dec(o.food.targetKcal) : ''}`;
    case 'work': {
      const { dueTasks, blocked, meetingsToday } = o.work;
      return [...(dueTasks ? [count(dueTasks, 'tarea para hoy', 'tareas para hoy')] : []), ...(meetingsToday ? [count(meetingsToday, 'reunión', 'reuniones')] : []), ...(blocked ? [count(blocked, 'bloqueada', 'bloqueadas')] : [])].join(', ') || null;
    }
    case 'health': return o.health.general === null && o.health.mood === null ? (o.health.activeMeds ? count(o.health.activeMeds, 'medicación activa', 'medicaciones activas') : null) : 'Hoy ya has anotado cómo estás';
    case 'money': return o.money.expense === 0 && o.money.income === 0 ? null : o.money.budget ? `Quedan ${fmtEur(Math.max(0, o.money.budget - o.money.expense))} de tu presupuesto` : `${fmtEur(o.money.expense)} gastados este mes`;
    case 'sport': return o.sport.weekSessions ? `${count(o.sport.weekSessions, 'sesión', 'sesiones')} esta semana` : o.sport.nextPlanned ? `Próxima: ${shortDate(o.sport.nextPlanned)}` : null;
    case 'care': { const done = [o.care.am === 'DONE' && 'la mañana', o.care.pm === 'DONE' && 'la noche'].filter(Boolean); return done.length ? `Hecha ${done.join(' y ')}` : null; }
    default: return null;
  }
}

/** Dónde vive cada elemento: ruta y pestaña de su módulo (el servidor solo conoce la ruta general). */
const LINKS: Record<string, [string, string?]> = {
  Tarea: ['/trabajo/tareas'], Proyecto: ['/trabajo/tareas', 'proyectos'], Reunión: ['/trabajo/tareas', 'reuniones'], 'Cita médica': ['/salud', 'citas'], Cita: ['/salud', 'citas'], Síntoma: ['/salud', 'sintomas'],
  Medicación: ['/salud', 'medicacion'], 'Entrenamiento planificado': ['/deporte', 'calendario'], Entrenamiento: ['/deporte', 'calendario'], Movimiento: ['/economia', 'movs'], Producto: ['/cuidado', 'productos'],
};
export function itemLink(i: { kind: string; route: string }): [string, Record<string, string>] {
  const l = LINKS[i.kind];
  if (l) return [l[0], l[1] ? { tab: l[1] } : {}];
  const [path, query] = i.route.split('?');
  return [path, Object.fromEntries(new URLSearchParams(query ?? ''))];
}
/** El tipo de entrenamiento llega como código («RUN») si no tiene nombre propio. */
export function itemTitle(i: { module: string; title: string }): string {
  return (i.module === 'sport' && (TYPE_NAMES as Record<string, string>)[i.title]) || i.title;
}

export interface AgendaRow { time: string | null; item?: Item; slot?: HSlot }
/** Hoy (con las tareas abiertas de días anteriores y la medicación pendiente), por hora y lo que no tiene hora al final; y lo siguiente (hasta 3). */
export function agendaOf(items: Item[], slots: HSlot[], today: string): { today: AgendaRow[]; next: Item[] } {
  const rows: AgendaRow[] = [
    ...items.filter((i) => i.date === today || (i.kind === 'Tarea' && i.date < today)).map((item) => ({ time: item.time, item })),
    ...slots.filter((s) => s.status === 'PENDING').map((slot) => ({ time: slot.time, slot })),
  ];
  rows.sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99'));
  const next = items.filter((i) => i.date > today).sort((a, b) => a.date.localeCompare(b.date) || (a.time ?? '99').localeCompare(b.time ?? '99')).slice(0, 3);
  return { today: rows, next };
}
