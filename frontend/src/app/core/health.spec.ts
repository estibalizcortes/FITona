import { describe, expect, it } from 'vitest';
import { cycleDay, hoursText, nightBar, parseTimes, sleepMinutes, usualTime, weekLabel } from './health';

describe('health', () => {
  it('calcula el sueño cruzando la medianoche', () => {
    expect(sleepMinutes('23:30', '07:00')).toBe(450);
    expect(sleepMinutes('01:00', '08:30')).toBe(450);
    expect(sleepMinutes('07:00', '07:00')).toBeNull();
    expect(sleepMinutes('25:00', '07:00')).toBeNull();
  });
  it('muestra horas legibles y sin dato cuando falta', () => {
    expect(hoursText(450)).toBe('7 h 30 min');
    expect(hoursText(null)).toBe('—');
  });
  it('propone la hora habitual solo con tres noches y entiende la madrugada', () => {
    expect(usualTime(['23:30', '00:30'])).toBeNull();
    expect(usualTime(['23:30', '00:30', '00:00'])).toBe('00:00');
  });
  it('dibuja la noche entre las 20:00 y las 12:00 y deja fuera una siesta', () => {
    expect(nightBar('20:00', '12:00')).toEqual({ top: 0, height: 100 });
    expect(nightBar('00:00', '08:00')).toEqual({ top: 25, height: 50 });
    expect(nightBar('16:00', '17:00')).toBeNull();
  });
  it('lee horas escritas de varias formas y rechaza las que no lo son', () => {
    expect(parseTimes('21:00, 9:00 21:00')).toEqual(['09:00', '21:00']);
    expect(parseTimes('')).toEqual([]);
    expect(parseTimes('cada 8 horas')).toBeNull();
  });
});

describe('ciclo y semanas', () => {
  it('cuenta el día del ciclo desde el último periodo empezado', () => {
    const p = [{ start: '2026-12-20' }, { start: '2026-11-22' }];
    expect(cycleDay(p, '2026-12-20')).toBe(1);
    expect(cycleDay(p, '2026-12-19')).toBe(28);
    expect(cycleDay(p, '2026-11-01')).toBeNull();
    expect(cycleDay([], '2026-12-20')).toBeNull();
  });
  it('la semana dice día, mes y año', () => {
    expect(weekLabel('2024-01-08', '2024-01-14')).toMatch(/8.*14.*ene.*2024/);
    expect(weekLabel('2025-12-29', '2026-01-04')).toMatch(/2025.*2026/);
  });
});
