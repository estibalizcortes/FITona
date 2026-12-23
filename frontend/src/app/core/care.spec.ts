import { describe, expect, it } from 'vitest';
import { CRoutine, defaultRoutine, endOf, moveStep, paoDate, statusText } from './care';

describe('care', () => {
  it('sin registro no se presenta como incumplimiento', () => {
    expect(statusText(null)).toBe('Sin apuntar');
    expect(statusText('SKIPPED')).toContain('No la hiciste');
  });
  it('ordena los pasos sin salirse de la lista', () => {
    expect(moveStep(['a', 'b', 'c'], 1, -1)).toEqual(['b', 'a', 'c']);
    expect(moveStep(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
    expect(moveStep(['a', 'b'], 1, 1)).toEqual(['a', 'b']);
  });
  it('estima la fecha PAO solo si hay apertura y meses', () => {
    expect(paoDate('2026-01-15', 6)).toBe('2026-07-15');
    expect(paoDate(null, 6)).toBeNull();
    expect(paoDate('2026-01-15', null)).toBeNull();
  });
  it('caduca por lo que llegue antes: la fecha impresa o los meses desde que se abrió', () => {
    expect(endOf({ openedOn: '2026-01-10', paoMonths: 6, expiresOn: '2027-01-01' })).toBe('2026-07-10');
    expect(endOf({ openedOn: null, paoMonths: 6, expiresOn: null })).toBeNull();
  });
  it('propone la rutina del momento y, si no hay, la que vale para cualquiera', () => {
    const r = (id: string, period: string, active = true) => ({ id, name: id, period, active, steps: [{ productId: 'p', productName: 'P', active: true, note: null }] }) as CRoutine;
    expect(defaultRoutine([r('x', 'ANY'), r('m', 'AM')], 'AM')?.id).toBe('m');
    expect(defaultRoutine([r('x', 'ANY'), r('n', 'PM', false)], 'PM')?.id).toBe('x');
    expect(defaultRoutine([], 'AM')).toBeNull();
  });
});
