import { describe, expect, it } from 'vitest';
import { frequentTx, missingThisMonth, nextHabit, quickTask, sportHabits, usualFor } from './insights';
import { SSession } from './sport';
import { navActive, GLOBAL_NAV, MODULES } from './modules';

const TODAY = '2026-12-23'; // miércoles
const run = (date: string, status = 'DONE'): SSession => ({ id: date, date, status, type: 'RUN', durationMin: 30, sets: [] }) as unknown as SSession;
const tx = (date: string, title: string, amount: number, kind = 'EXPENSE') => ({ date, title, amount, kind, category: 'Vivienda' });

describe('sugerencias a partir de lo registrado', () => {
  it('entiende la fecha al final de una tarea', () => {
    expect(quickTask('Llamar a Marta mañana', TODAY)).toEqual({ title: 'Llamar a Marta', dueDate: '2026-12-24', priority: 'NORMAL' });
    expect(quickTask('Informe el viernes!', TODAY)).toEqual({ title: 'Informe', dueDate: '2026-12-25', priority: 'HIGH' });
    expect(quickTask('Pagar pasado mañana', TODAY)).toEqual({ title: 'Pagar', dueDate: '2026-12-25', priority: 'NORMAL' });
    expect(quickTask('Revisar el miércoles', TODAY).dueDate).toBe('2026-12-30');
    expect(quickTask('Correr por la mañana', TODAY)).toEqual({ title: 'Correr por la mañana', dueDate: null, priority: 'NORMAL' });
  });
  it('no habla de costumbres con menos de tres semanas', () => {
    const dos = [run('2026-12-08'), run('2026-12-15')];
    expect(sportHabits(dos, TODAY).usualDays).toEqual([]);
    const h = sportHabits([...dos, run('2026-12-01')], TODAY);
    expect(h.usualDays).toEqual([1]);
    expect(nextHabit(h, [], TODAY)).toEqual({ date: '2026-12-29', type: 'RUN' });
    expect(nextHabit(h, [run('2026-12-29', 'PLANNED')], TODAY)).toBeNull();
  });
  it('avisa de un pago que se repite cada mes y aún no está', () => {
    const l = [tx('2026-09-01', 'Alquiler', 650), tx('2026-10-01', 'Alquiler', 650), tx('2026-11-01', 'Alquiler', 650)];
    expect(missingThisMonth(l, TODAY).map((m) => m.title)).toEqual(['Alquiler']);
    expect(missingThisMonth([...l, tx('2026-12-01', 'Alquiler', 650)], TODAY)).toEqual([]);
    expect(missingThisMonth(l.map((t) => ({ ...t, kind: 'TRANSFER' })), TODAY)).toEqual([]);
  });
  it('recuerda la categoría y los conceptos frecuentes', () => {
    const l = [tx('2026-12-01', 'Café', 2), tx('2026-12-05', 'cafe', 3)];
    expect(usualFor('CAFÉ', 'EXPENSE', l)?.amount).toBe(3);
    expect(usualFor('ca', 'EXPENSE', l)).toBeNull();
    expect(frequentTx(l, 'EXPENSE', TODAY)).toHaveLength(1);
  });
});

describe('menú inferior', () => {
  const on = (id: string, url: string): string[] => MODULES.find((m) => m.id === id)!.nav.filter((n) => navActive(n, url)).map((n) => n.label);
  it('marca una sola pestaña', () => {
    expect(on('sport', '/deporte')).toEqual(['Semana']);
    expect(on('sport', '/deporte?tab=progreso')).toEqual(['Progreso']);
    expect(on('sport', '/deporte?tab=estadisticas')).toEqual(['Estadísticas']);
    expect(on('health', '/salud?tab=citas')).toEqual(['Más']);
    expect(on('work', '/trabajo/registrar?id=1')).toEqual(['Cuaderno']);
    expect(GLOBAL_NAV.filter((n) => navActive(n, '/semana')).map((n) => n.label)).toEqual(['Agenda']);
  });
});
