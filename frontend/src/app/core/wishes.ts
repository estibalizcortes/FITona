import { shiftDate } from './format';
import { eur } from './money';

export interface WishPrice { date: string; price: number }
export interface Wish {
  id: string; title: string; url: string | null; variant: string | null; target: number; inStock: boolean | null;
  /** Última lectura de la tienda; null si aún no se ha hecho. */
  status: 'OK' | 'GENERAL' | 'UNREADABLE' | 'BLOCKED' | 'GONE' | null; checkedAt: string | null; prices: WishPrice[];
}
export interface WishProposal { status: string; title: string | null; price: number | null; inStock: boolean | null; variants: string[] }

/** Las tiendas comparten texto y enlace juntos: se queda con el enlace. */
export function linkOf(text: string): string { return /https:\/\/\S+/i.exec(text)?.[0] ?? text.trim(); }

/** El precio más bajo de cada semana (de lunes a domingo). Una semana sin precio no aparece: no se sabe cuánto costaba. */
export function byWeek(prices: WishPrice[]): WishPrice[] {
  const out = new Map<string, number>();
  for (const { date, price } of prices) {
    const [y, m, d] = date.split('-').map(Number);
    const monday = shiftDate(date, -((new Date(y, m - 1, d).getDay() + 6) % 7));
    out.set(monday, Math.min(price, out.get(monday) ?? Infinity));
  }
  return [...out].map(([date, price]) => ({ date, price })).sort((a, b) => a.date.localeCompare(b.date));
}

/** Dibujo de la gráfica en un lienzo de 300×130 con el eje de precios a la izquierda. */
export function wishChart(weeks: WishPrice[], target: number) {
  const all = [...weeks.map((w) => w.price), target];
  const span = Math.max(...all) - Math.min(...all) || Math.max(1, target * 0.1);
  const step = [1, 2, 5].flatMap((n) => [-2, -1, 0, 1, 2, 3, 4, 5, 6, 7].map((e) => n * 10 ** e)).sort((a, b) => a - b).find((s) => span / s <= 3)!;
  const lo = Math.max(0, Math.floor((Math.min(...all) - span * 0.1) / step) * step), hi = Math.ceil((Math.max(...all) + span * 0.1) / step) * step;
  const y = (v: number): number => 118 - ((v - lo) / (hi - lo)) * 108;
  const day = (iso: string): number => Date.parse(iso) / 86_400_000;
  const from = day(weeks[0].date), length = day(weeks[weeks.length - 1].date) - from;
  const dots = weeks.map((w) => ({ ...w, x: length ? 46 + ((day(w.date) - from) / length) * 246 : 169, y: y(w.price) }));
  const ticks = Array.from({ length: Math.round((hi - lo) / step) + 1 }, (_, i) => lo + i * step).map((v) => ({ y: y(v), label: `${v.toLocaleString('es-ES', { maximumFractionDigits: 2 })} €` }));
  return { dots, ticks, targetY: y(target), line: dots.map((d) => `${d.x},${d.y}`).join(' ') };
}

export function wishStats(w: Wish) {
  if (!w.prices.length) return null;
  const now = w.prices[w.prices.length - 1].price, all = w.prices.map((p) => p.price);
  const min = Math.min(...all), max = Math.max(...all);
  const phrase = min === max ? '' : now === min ? 'Es el precio más bajo desde que lo sigues.' : `Está a ${eur(Math.round((now - min) * 100) / 100)} de su mínimo desde que lo sigues.`;
  return { now, min, max, reached: now <= w.target, phrase };
}

/** Qué ha pasado al mirar la tienda, sin presentar como seguro lo que no se ha podido comprobar. */
export function wishNote(w: Pick<Wish, 'url' | 'status' | 'variant'>): string {
  if (!w.url) return 'Sin enlace no puedo mirar el precio. Apúntalo tú cuando lo veas.';
  switch (w.status) {
    case 'OK': return '';
    case 'GENERAL': return w.variant ? `La tienda no dice el precio de «${w.variant}». Este es el más bajo del producto.` : '';
    case 'BLOCKED': return 'Esta tienda no me deja consultar el precio. Puedes apuntarlo a mano.';
    case 'GONE': return 'El producto ya no está en ese enlace. Prueba a cambiarlo.';
    case 'UNREADABLE': return 'No encuentro el precio en esa página. Puedes apuntarlo a mano.';
    default: return 'Aún no he mirado esta tienda.';
  }
}
