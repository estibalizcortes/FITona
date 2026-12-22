import { describe, expect, it } from 'vitest';
import { WeekData, average, daysWith, mondayOf, topCategory, total, weekDays } from './week';

const none: WeekData = { meals: [], sport: [], sleep: [], spending: [], work: [], care: null };

describe('semana', () => {
  it('la semana empieza en lunes, también en domingo y al cambiar de año', () => {
    expect(mondayOf('2026-12-21')).toBe('2026-12-21');
    expect(mondayOf('2026-12-27')).toBe('2026-12-21');
    expect(mondayOf('2027-01-01')).toBe('2026-12-28');
  });
  it('marca cada día solo con lo anotado; sin datos queda vacío', () => {
    const d = weekDays('2026-12-21', { ...none, meals: [{ date: '2026-12-22', kcal: null }], sport: [{ date: '2026-12-22', minutes: 30, km: null }] });
    expect(d).toHaveLength(7);
    expect(d[1]).toEqual({ date: '2026-12-22', marks: ['🥗', '🏃'] });
    expect(d[6]).toEqual({ date: '2026-12-27', marks: [] });
  });
  it('lo desconocido no cuenta como cero', () => {
    expect(average([null, 400, 500])).toBe(450);
    expect(average([null])).toBeNull();
    expect(total([null, null])).toBeNull();
    expect(total([null, 30])).toBe(30);
  });
  it('categoría con más gasto y días distintos', () => {
    expect(topCategory([{ amount: 5, category: 'Ocio' }, { amount: 4, category: 'Viajes' }, { amount: 4, category: 'Viajes' }])).toBe('Viajes');
    expect(topCategory([])).toBeNull();
    expect(daysWith([{ date: 'a' }, { date: 'a' }, { date: 'b' }])).toBe(2);
  });
});
