import { describe, expect, it } from 'vitest';
import { Item, Overview, agendaOf, groupByDate, itemLink, itemTitle, summaryLine } from './global';

const empty: Overview = { food: { kcal: null, targetKcal: null, entries: 0 }, work: { dueTasks: 0, blocked: 0, meetingsToday: 0 }, health: { general: null, mood: null, activeMeds: 0 },
  money: { expense: 0, income: 0, budget: null }, sport: { weekSessions: 0, weekMinutes: 0, nextPlanned: null }, care: { am: null, pm: null } };
const eur = (n: number) => `${n} €`;

describe('global', () => {
  it('sin datos reales no se muestra ningún resumen', () => {
    for (const m of ['food', 'work', 'health', 'money', 'sport', 'care']) expect(summaryLine(m, empty, eur)).toBeNull();
    expect(summaryLine('food', null, eur)).toBeNull();
  });
  it('resume solo lo registrado', () => {
    expect(summaryLine('food', { ...empty, food: { kcal: 1200.4, targetKcal: 2000, entries: 2 } }, eur)).toBe('1200 kcal de ≈ 2000');
    expect(summaryLine('money', { ...empty, money: { expense: 100, income: 0, budget: 300 } }, eur)).toBe('Gastos del mes 100 € · quedan 200 €');
    expect(summaryLine('care', { ...empty, care: { am: 'DONE', pm: null } }, eur)).toBe('Mañana ✓');
  });
  it('concuerda singular y plural', () => {
    expect(summaryLine('work', { ...empty, work: { dueTasks: 1, blocked: 0, meetingsToday: 1 } }, eur)).toBe('1 tarea para hoy · 1 reunión');
    expect(summaryLine('work', { ...empty, work: { dueTasks: 2, blocked: 1, meetingsToday: 0 } }, eur)).toBe('2 tareas para hoy · 1 bloqueada');
  });
  it('la agenda ordena por hora, conserva tareas anteriores abiertas y no arrastra lo demás', () => {
    const it = (kind: string, date: string, time: string | null, title: string): Item => ({ module: 'work', kind, date, time, title, route: '/' });
    const a = agendaOf([it('Tarea', '2026-12-20', null, 'atrasada'), it('Reunión', '2026-12-20', '09:00', 'pasada'), it('Reunión', '2026-12-22', '12:30', 'hoy'), it('Tarea', '2026-12-24', null, 'luego')],
      [{ medId: 'm', name: 'M', dose: null, time: '09:00', status: 'PENDING' }, { medId: 'm', name: 'M', dose: null, time: '08:00', status: 'TAKEN' }], '2026-12-22');
    expect(a.today.map((r) => r.item?.title ?? r.slot?.time)).toEqual(['09:00', 'hoy', 'atrasada']);
    expect(a.next.map((i) => i.title)).toEqual(['luego']);
  });
  it('cada elemento enlaza con su pestaña y el deporte sin nombre se traduce', () => {
    expect(itemLink({ kind: 'Cita médica', route: '/salud' })).toEqual(['/salud', { tab: 'citas' }]);
    expect(itemLink({ kind: 'Comida registrada', route: '/hoy?date=2026-01-02' })).toEqual(['/hoy', { date: '2026-01-02' }]);
    expect(itemTitle({ module: 'sport', title: 'RUN' })).toBe('Carrera');
    expect(itemTitle({ module: 'work', title: 'RUN' })).toBe('RUN');
  });
  it('agrupa el calendario por fecha y hora', () => {
    const g = groupByDate([{ module: 'work', kind: 'Reunión', date: '2026-01-02', time: '10:00', title: 'b', route: '/' }, { module: 'work', kind: 'Reunión', date: '2026-01-01', time: null, title: 'a', route: '/' }]);
    expect(g.map((x) => x[0])).toEqual(['2026-01-01', '2026-01-02']);
  });
});
