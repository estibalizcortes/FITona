import { describe, expect, it } from 'vitest';
import { COUNTRIES, buildGraph, buildWeek, mapPoint, priorities, spainStats, travelStats, visitDates, visitTitle, weekOf } from './atlas';
import { compareCategories } from './money';
import { SHAPES } from './world-map';

const task = { id: 't1', title: 'Reservar hotel en Lisboa', status: 'TODO', priority: 'HIGH' as const, dueDate: '2026-12-14', recurrence: 'WEEKLY', projectId: null, projectName: null, parentId: null };
const habit = { id: 'h1', title: 'Leer', module: 'care', days: '1010000', priority: 'NORMAL' as const, done: ['2026-12-16'] };
const trip = { id: 'v1', country: 'PT', city: 'Lisboa', date: null, note: null, wish: true };

describe('atlas', () => {
  it('cuenta países sin repetir y separa deseados', () => {
    const s = travelStats([trip, { ...trip, id: 'v2', country: 'ES', wish: false }, { ...trip, id: 'v3', country: 'ES', city: 'lisboa', wish: false }]);
    expect([s.visited.size, s.wished.size, s.cities]).toEqual([1, 1, 1]);
    expect(new Set(COUNTRIES.map((c) => c.code)).size).toBe(COUNTRIES.length);
    expect(COUNTRIES.length).toBe(196);
  });
  it('cuenta pueblos y provincias de España y admite viajes sin fecha', () => {
    const at = (place: string | null, city: string, more = {}) => ({ ...trip, id: city, country: 'ES', wish: false, place, city, ...more });
    const s = spainStats([at('41024', 'Carmona'), at('41091', 'Sevilla'), at('41', 'Una aldea'), at('41024', 'Carmona', { wish: true }), at('50297', 'Zaragoza', { wish: true }), at(null, 'Ronda')]);
    expect([s.provinces, s.towns, s.wishes, [...s.wished]]).toEqual([1, 2, 1, ['50297', '50']]);
    expect(s.regions).toEqual([{ name: 'Andalucía', total: 785, visited: 2 }]);
    expect([visitTitle(at('41091', 'Sevilla')), visitTitle(at('41024', 'Carmona')), visitTitle(at(null, 'Ronda'))]).toEqual(['Sevilla', 'Carmona, Sevilla', 'Ronda, España']);
    expect(visitDates(at('41', 'x'))).toBe('Sin fecha');
    expect(visitDates(at('41', 'x', { date: '2025-08-04', endDate: '2025-08-12' }))).toBe('4 ago – 12 ago 2025 · 9 días');
  });
  it('cada silueta del mapa cae donde está su país', () => {
    for (const c of COUNTRIES.filter((x) => SHAPES[x.code])) {
      const xs: number[] = [], ys: number[] = [], [x, y] = mapPoint(c.lon, c.lat);
      for (const ring of SHAPES[c.code].split('M').slice(1)) {
        let px = 0, py = 0;
        for (const q of ring.replace('z', '').split(/[l ]/)) { const [a, b] = q.split(',').map(Number); xs.push((px += a)); ys.push((py += b)); }
      }
      expect(x >= Math.min(...xs) - 15 && x <= Math.max(...xs) + 15 && y >= Math.min(...ys) - 15 && y <= Math.max(...ys) + 15, c.name).toBe(true);
    }
  });
  it('monta la semana de lunes a domingo sin duplicar tareas', () => {
    const days = weekOf('2026-12-16');
    expect([days[0], days[6]]).toEqual(['2026-12-14', '2026-12-20']);
    const w = buildWeek(days, [{ module: 'work', kind: 'Tarea', date: '2026-12-14', time: null, title: task.title, route: '/trabajo' }], [task], [habit]);
    expect(w[0].entries.map((e) => e.type)).toEqual(['task', 'habit']);
    expect(w[2].entries[0].done).toBe(true);
    expect(w[1].entries.length).toBe(0);
    expect(priorities([task], '2026-12-16')[0].overdue).toBe(true);
  });
  it('une una tarea con el viaje que nombra', () => {
    const g = buildGraph({ modules: [{ id: 'work', name: 'Trabajo', home: '/trabajo' }, { id: 'travel', name: 'Viajes', home: '/viajes' }], tasks: [task], habits: [], goals: [], visits: [trip], events: [] });
    expect(g.edges).toContainEqual(['t:t1', 'v:PT']);
    expect(g.nodes.every((n) => Number.isFinite(n.x + n.y))).toBe(true);
  });
  it('compara categorías entre dos meses', () => {
    expect(compareCategories([{ category: 'Ocio', amount: 30 }], [{ category: 'Ropa', amount: 50 }]).map((c) => [c.category, c.diff])).toEqual([['Ropa', -50], ['Ocio', 30]]);
  });
});
