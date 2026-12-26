import { describe, expect, it } from 'vitest';
import { curve, ticks } from './line-chart';

describe('line-chart', () => {
  it('pone marcas redondas que abarcan los datos', () => {
    expect(ticks(0, 106, true)).toEqual([0, 60, 120]); expect(ticks(0, 9.4, false)).toEqual([0, 5, 10]);
    expect(ticks(-450, -380, true)).toEqual([-450, -420, -390, -360]); expect(ticks(7, 7, false).length).toBeGreaterThan(1);
  });
  it('la curva pasa por los puntos y no se sale de ellos', () => {
    expect(curve([[0, 10], [30, 10], [60, 0]])).toBe('M0.00,10.00C10.00,10.00 20.00,10.00 30.00,10.00C40.00,10.00 50.00,3.33 60.00,0.00'); expect(curve([[1, 2]])).toBe('M1.00,2.00');
  });
});
