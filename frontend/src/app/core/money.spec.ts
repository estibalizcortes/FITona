import { describe, expect, it } from 'vitest';
import { monthlyToGoal, parseMoney, shiftMonth } from './money';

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
  it('reparte lo que falta de un objetivo entre los meses que quedan', () => {
    expect(monthlyToGoal({ remaining: 580, dueDate: '2027-04-22' }, '2026-12-23')).toBe(116);
    expect(monthlyToGoal({ remaining: 100, dueDate: null }, '2026-12-23')).toBeNull();
    expect(monthlyToGoal({ remaining: 100, dueDate: '2026-12-01' }, '2026-12-23')).toBeNull();
  });
});
