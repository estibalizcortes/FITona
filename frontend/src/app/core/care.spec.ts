import { describe, expect, it } from 'vitest';
import { moveStep, paoDate, statusText } from './care';

describe('care', () => {
  it('sin registro no se presenta como incumplimiento', () => {
    expect(statusText(null)).toBe('· Sin registrar');
    expect(statusText('SKIPPED')).toContain('No realizada');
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
});
