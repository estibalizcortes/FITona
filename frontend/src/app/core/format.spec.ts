import { describe, expect, it } from 'vitest';
import { approxPrefix, formatValue, hasFigures, count, dec, parseQty, reliability, shiftDate, shortDate, showQty } from './format';
import { Totals } from './models';

function totals(kcal: number | null, complete: boolean, quality: string, precision: string): Totals {
  const empty = { value: null, complete: false };
  return {
    nutrients: {
      energyKcal: { value: kcal, complete }, proteinG: empty, carbsG: empty, sugarsG: empty, fatG: empty,
      satFatG: empty, fiberG: empty, saltG: empty, alcoholG: empty,
    },
    quality,
    precision,
  };
}

describe('format', () => {
  it('muestra fiabilidad con símbolo y texto', () => {
    expect(reliability('VERIFIED')).toEqual({ symbol: '●', label: 'Dato contrastado' });
    expect(reliability('CUSTOM').label).toBe('Dato personalizado');
    expect(reliability('NONE').symbol).toBe('');
  });

  it('un dato exacto y contrastado no lleva prefijo', () => {
    const t = totals(100, true, 'VERIFIED', 'EXACT');
    expect(approxPrefix(t, t.nutrients.energyKcal)).toBe('');
  });

  it('los datos incompletos se marcan como mínimo (≥)', () => {
    const t = totals(100, false, 'VERIFIED', 'EXACT');
    expect(formatValue(t, 'energyKcal', 'kcal')).toBe('≥ 100 kcal');
  });

  it('las estimaciones y cantidades groseras usan ~; las aproximadas ≈', () => {
    expect(formatValue(totals(300, true, 'ESTIMATE', 'EXACT'), 'energyKcal', 'kcal')).toBe('~ 300 kcal');
    expect(formatValue(totals(300, true, 'VERIFIED', 'ROUGH'), 'energyKcal', 'kcal')).toBe('~ 300 kcal');
    expect(formatValue(totals(192, true, 'CUSTOM', 'APPROXIMATE'), 'energyKcal', 'kcal')).toBe('≈ 192 kcal');
  });

  it('un nutriente desconocido nunca se muestra como 0', () => {
    const t = totals(null, false, 'NONE', 'ROUGH');
    expect(formatValue(t, 'proteinG', 'g')).toBe('sin dato');
    expect(hasFigures(t)).toBe(false);
  });

  it('desplaza fechas sin errores de mes', () => {
    expect(shiftDate('2026-11-30', 1)).toBe('2026-12-01');
    expect(shiftDate('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('cantidades escritas a mano', () => {
  it('entiende enteros, comas, fracciones y mixtos', () => {
    expect(parseQty('2')).toBe(2);
    expect(parseQty('1,5')).toBe(1.5);
    expect(parseQty('1/2')).toBe(0.5);
    expect(parseQty('½')).toBe(0.5);
    expect(parseQty('1 1/2')).toBe(1.5);
  });
  it('rechaza lo que no es una cantidad', () => {
    expect(parseQty('')).toBeNaN();
    expect(parseQty('dos')).toBeNaN();
    expect(parseQty('1/0')).toBeNaN();
  });
  it('muestra fracciones habituales', () => {
    expect(showQty(0.5)).toBe('½');
    expect(showQty(1.25)).toBe('1 ¼');
    expect(showQty(3)).toBe('3');
    expect(showQty(2.3)).toBe('2.3');
  });
});

describe('fechas, plurales y decimales para mostrar', () => {
  it('fecha corta relativa a hoy, con el año solo si es otro', () => {
    const today = '2026-12-31';
    expect(shortDate(today, today)).toBe('hoy');
    expect(shortDate('2026-12-30', today)).toBe('ayer');
    expect(shortDate('2027-01-01', today)).toBe('mañana');
    expect(shortDate('2026-03-05', today)).toBe('5 mar');
    expect(shortDate('2025-03-05', today)).toBe('5 mar 2025');
  });
  it('singular, plural y coma decimal', () => {
    expect(count(1, 'tarea', 'tareas')).toBe('1 tarea');
    expect(count(0, 'tarea', 'tareas')).toBe('0 tareas');
    expect(count(1.5, 'ración', 'raciones')).toBe('1,5 raciones');
    expect(dec(5.2)).toBe('5,2');
  });
});
