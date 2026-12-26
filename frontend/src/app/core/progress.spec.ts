import { describe, expect, it } from 'vitest';
import { advice, load, metrics, monthPair, movers, raceMinutes, shape, span, turn, vdot } from './progress';
import { SSession } from './sport';

const T = '2026-12-26';
const s = (date: string, over: Partial<SSession> = {}): SSession => ({ id: date, date, status: 'DONE', type: 'RUN', label: null, subtype: null, durationMin: 30, distanceKm: 5, paceSecPerKm: 360, avgHr: null, rpe: null, feeling: null, techniques: null, note: null, routineId: null, routineName: null, sets: null, maxHr: null, kcal: null, elevationM: null, steps: null, ...over });

describe('progress', () => {
  it('compara los últimos 30 días con los 30 anteriores y no inventa lo que falta', () => {
    const l = [s('2026-12-26', { steps: 5000 }), s('2026-11-27'), s('2026-11-26', { durationMin: 60 }), s('2026-10-28'), s('2026-10-27'), s('2026-12-20', { status: 'PLANNED' })];
    const { now, before } = monthPair(l, T);
    expect([now.sessions, now.minutes, now.km, now.steps, now.hr, now.climb]).toEqual([2, 60, 10, 5000, null, null]);
    expect([before.sessions, before.minutes, before.steps]).toEqual([2, 90, null]);
  });
  it('pondera el pulso por la duración', () => { expect(span([s(T, { avgHr: 150, durationMin: 30 }), s(T, { avgHr: 120, durationMin: 60 }), s(T)]).hr).toBe(130); });
  it('dice qué sube y qué baja por actividad', () => {
    const l = [s('2026-12-20', { type: 'STRENGTH', durationMin: 60 }), s('2026-11-10', { durationMin: 90 }), s('2026-12-10', { type: 'CUSTOM', label: 'Kizomba', durationMin: 60 }), s('2026-11-10', { type: 'CUSTOM', label: 'Kizomba', durationMin: 55 }), s('2026-12-10', { type: 'WALK', durationMin: null })];
    expect(Object.fromEntries(movers(l, T).map((m) => [m.name, m.turn]))).toEqual({ Fuerza: 'up', Carrera: 'down', Kizomba: 'same' });
    expect(turn(130, 100, 20)).toBe('up');
  });
  it('estima VO₂ máx. y marcas como las tablas de Daniels (VDOT 30 y 50)', () => {
    expect(vdot(5, 30 + 40 / 60)).toBeCloseTo(30, 0); expect(vdot(5, 19 + 57 / 60)).toBeCloseTo(50, 0);
    for (const [km, min] of [[10, 63.77], [21.0975, 141.07], [42.195, 289.28]]) expect(Math.abs(raceMinutes(30, km) - min)).toBeLessThan(0.6);
  });
  it('usa carreras recientes, avisa si son antiguas y descarta GPS imposibles', () => {
    const r = shape([s('2026-12-01', { distanceKm: 5, durationMin: 31 }), s('2026-12-02', { distanceKm: 10, durationMin: 12 }), s('2026-08-01', { distanceKm: 5, durationMin: 28 })], T)!;
    expect(r.from.date).toBe('2026-12-01'); expect(r.old).toBe(false); expect(r.before).toBeGreaterThan(r.vo2);
    expect(r.races.map((x) => x.far)).toEqual([false, true, true, true]); expect(Math.abs(r.races[0].seconds - 1860)).toBeLessThan(3);
    expect(r.threshold).toBeGreaterThan(360); expect(r.threshold).toBeLessThan(400);
    expect(shape([s('2026-05-01')], T)!.old).toBe(true); expect(shape([s('2026-12-01', { distanceKm: 2 })], T)).toBeNull();
  });
  it('resume la carga reciente', () => {
    expect(load([], T).name).toBe('En pausa'); expect(load([s(T)], T).name).toBe('Retomando');
    const base = ['2026-11-25', '2026-12-02', '2026-12-09', '2026-12-16'].map((d) => s(d));
    expect(load([...base, s(T)], T).name).toBe('Manteniendo'); expect(load([...base, s(T, { durationMin: 120 })], T).name).toBe('Subiendo muy rápido');
  });
  it('recomienda más o menos según lo apuntado y calla sin datos', () => {
    expect(advice([], [], T)).toEqual({ more: [], less: [] });
    const daily = Array.from({ length: 28 }, (_, i) => s(new Date(Date.UTC(2026, 11, 26 - i)).toISOString().slice(0, 10)));
    const a = advice(daily, [], T); expect(a.more.map((x) => x.title)).toEqual(['Fuerza']); expect(a.less.map((x) => x.title)).toEqual(['Días seguidos']);
    const old = ['01', '02', '03', '04', '05'].map((d) => s('2026-10-' + d)); expect(advice(old, [], T).more.map((x) => x.title)).toContain('Volver a correr, suave');
    const nights = Array.from({ length: 5 }, (_, i) => ({ date: `2026-12-2${i}`, minutes: 380, quality: null })); expect(advice(old, nights, T).more.at(-1)).toMatchObject({ title: 'Dormir' });
  });
  it('cada punto de la gráfica suma los 30 días anteriores y solo ofrece medidas con datos', () => {
    const m = metrics([s(T), s('2026-11-26', { durationMin: 60 })], [], [{ date: T, value: 58 }], T); const time = m.list[0];
    expect([m.dates.length, m.dates.at(-1)]).toEqual([14, T]); expect(m.list.map((x) => x.name)).toEqual(['Tiempo', 'Carrera', 'Kilómetros', 'Velocidad corriendo', 'Pulso medido']);
    expect([time.values.at(-1), time.before, time.values[0]]).toEqual([30, 60, 0]); expect(m.list[3].values.at(-1)).toBe(10); expect(m.list[3].values[0]).toBeNull();
    expect(metrics([s(T)], [], [], T, 364).dates).toHaveLength(27);
  });
});
