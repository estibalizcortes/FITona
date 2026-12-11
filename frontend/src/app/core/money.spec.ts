import { describe, expect, it } from 'vitest';
import { budgetState, parseMoney, pctUsed, shiftMonth } from './money';

describe('money', () => {
  it('entiende importes españoles y con punto decimal', () => {
    expect(parseMoney('12,50')).toBe(12.5);
    expect(parseMoney('1.250,5')).toBe(1250.5);
    expect(parseMoney('12.5')).toBe(12.5);
    expect(parseMoney('3 €')).toBe(3);
    expect(parseMoney('abc')).toBeNaN();
    expect(parseMoney('')).toBeNaN();
  });
  it('cambia de mes sin saltarse años', () => {
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    expect(shiftMonth('2026-01', -1)).toBe('2025-12');
  });
  it('estados de presupuesto con texto además de color', () => {
    expect(pctUsed(50, 0)).toBe(0);
    expect(budgetState(50, 100)).toBe('ok');
    expect(budgetState(85, 100)).toBe('near');
    expect(budgetState(101, 100)).toBe('over');
  });
});
