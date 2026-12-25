import { describe, expect, it } from 'vitest';
import { Wish, byWeek, linkOf, wishChart, wishNote, wishStats } from './wishes';

const wish = (prices: [string, number][], target = 89): Wish => ({ id: 'a', title: 'Zapatillas', url: 'https://tienda.es/x', variant: '43', target, inStock: true, status: 'OK', checkedAt: null, prices: prices.map(([date, price]) => ({ date, price })) });

describe('deseos', () => {
  it('se queda con el enlace de lo que comparte la tienda', () => {
    expect(linkOf('Mira esto: https://tienda.es/p?a=1 ')).toBe('https://tienda.es/p?a=1');
    expect(linkOf(' hola ')).toBe('hola');
  });
  it('agrupa de lunes a domingo con el precio más bajo y sin inventar semanas', () => {
    expect(byWeek(wish([['2026-12-21', 120], ['2026-12-27', 99], ['2027-01-11', 110]]).prices)).toEqual([{ date: '2026-12-21', price: 99 }, { date: '2027-01-11', price: 110 }]);
  });
  it('la gráfica cabe en su lienzo, también con un solo precio', () => {
    for (const w of [[['2026-12-21', 120]], [['2026-12-21', 120], ['2026-12-28', 89]], [['2026-12-21', 89], ['2026-12-28', 89]], [['2026-12-21', 0.5], ['2026-12-28', 99999999]]] as [string, number][][]) {
      const c = wishChart(wish(w).prices, 89);
      for (const v of [...c.dots.map((d) => d.y), ...c.ticks.map((t) => t.y), c.targetY]) { expect(v).toBeGreaterThanOrEqual(9.9); expect(v).toBeLessThanOrEqual(118.1); }
      for (const d of c.dots) { expect(d.x).toBeGreaterThanOrEqual(46); expect(d.x).toBeLessThanOrEqual(292); }
      expect(c.ticks.length).toBeLessThanOrEqual(6);
    }
  });
  it('compara con el mínimo solo si ha cambiado', () => {
    expect(wishStats(wish([]))).toBeNull();
    expect(wishStats(wish([['2026-12-21', 120]]))!.phrase).toBe('');
    expect(wishStats(wish([['2026-12-21', 92], ['2026-12-23', 95]]))!.phrase).toMatch(/^Está a 3,00\s€ de su mínimo/);
    expect(wishStats(wish([['2026-12-21', 120], ['2026-12-23', 89]]))).toMatchObject({ min: 89, max: 120, reached: true, phrase: 'Es el precio más bajo desde que lo sigues.' });
  });
  it('avisa cuando el precio no es el de la talla', () => {
    expect(wishNote({ url: 'https://a.es', status: 'GENERAL', variant: '43' })).toContain('43');
    expect(wishNote({ url: null, status: null, variant: null })).toContain('Sin enlace');
  });
});
