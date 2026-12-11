import { describe, expect, it } from 'vitest';
import { Overview, groupByDate, summaryLine } from './global';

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
    expect(summaryLine('care', { ...empty, care: { am: 'DONE', pm: null } }, eur)).toBe('Mañana ✓ · Noche ·');
  });
  it('agrupa el calendario por fecha y hora', () => {
    const g = groupByDate([{ module: 'work', kind: 'Reunión', date: '2026-01-02', time: '10:00', title: 'b', route: '/' }, { module: 'work', kind: 'Reunión', date: '2026-01-01', time: null, title: 'a', route: '/' }]);
    expect(g.map((x) => x[0])).toEqual(['2026-01-01', '2026-01-02']);
  });
});
