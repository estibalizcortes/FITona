import { V3, hex, lerp, norm } from '../../fiona-film/gl';
import { Look } from './frame';

const d2r = Math.PI / 180;
/** Dirección hacia el sol: elevación y acimut en grados (0 = sur, +90 = este, −90 = oeste; la fachada de la casa mira al sur). */
const sun = (el: number, az: number): V3 => [Math.cos(el * d2r) * Math.sin(az * d2r), Math.sin(el * d2r), Math.cos(el * d2r) * Math.cos(az * d2r)];

const mk = (el: number, az: number, o: Omit<Look, 'key'> & { key?: V3 }): Look => ({ ...o, key: sun(el, az) });
const base = { cirrus: 0.5, bloom: 0.7, dof: 0.55, vig: 0.28, shafts: 0.5, night: 0 };

/** Un ambiente por parada: 07:30, 10:00, 13:00, 16:00, 18:00, 19:30 y 20:30. */
export const LOOKS: Look[] = [
  mk(18, 55, { ...base, zen: hex('#6b9ad8'), hor: hex('#ffd2a0'), low: hex('#b8a999'), glow: [1, 0.55, 0.25], keyC: [2.2, 1.55, 0.95], amb: [0.3, 0.34, 0.45], gnd: [0.22, 0.16, 0.12], cl: [1, 0.92, 0.82], cs: [0.55, 0.6, 0.75], fog: 0.0028, dusk: 0 }),
  mk(40, 60, { ...base, zen: hex('#3f7fd8'), hor: hex('#cfe3f5'), low: hex('#a9b0b5'), glow: [1, 0.85, 0.6], keyC: [2.7, 2.5, 2.2], amb: [0.32, 0.4, 0.52], gnd: [0.2, 0.2, 0.2], cl: [1, 1, 1], cs: [0.6, 0.68, 0.85], fog: 0.0022, dusk: 0 }),
  mk(58, 10, { ...base, zen: hex('#2f74d6'), hor: hex('#d6e8f7'), low: hex('#aab2b8'), glow: [1, 0.9, 0.7], keyC: [3.1, 2.9, 2.6], amb: [0.34, 0.42, 0.56], gnd: [0.22, 0.22, 0.2], cl: [1, 1, 1], cs: [0.62, 0.7, 0.88], fog: 0.002, dusk: 0 }),
  mk(34, -42, { ...base, zen: hex('#4a82c8'), hor: hex('#ffe2b8'), low: hex('#b9ab98'), glow: [1, 0.7, 0.4], keyC: [2.7, 2.1, 1.45], amb: [0.32, 0.36, 0.48], gnd: [0.24, 0.19, 0.13], cl: [1, 0.93, 0.82], cs: [0.6, 0.62, 0.78], fog: 0.0024, dusk: 0 }),
  mk(19, -68, { ...base, zen: hex('#4b6fb8'), hor: hex('#ffb87a'), low: hex('#9d8473'), glow: [1, 0.5, 0.2], keyC: [2.5, 1.4, 0.75], amb: [0.3, 0.3, 0.42], gnd: [0.25, 0.16, 0.1], cl: [1, 0.8, 0.65], cs: [0.5, 0.5, 0.68], fog: 0.0028, dusk: 0.12, bloom: 0.85 }),
  mk(6, -84, { ...base, zen: hex('#32508f'), hor: hex('#ff8a50'), low: hex('#7a5a60'), glow: [1, 0.4, 0.15], keyC: [1.9, 0.85, 0.4], amb: [0.22, 0.22, 0.38], gnd: [0.2, 0.12, 0.09], cl: [1, 0.65, 0.5], cs: [0.4, 0.38, 0.6], fog: 0.003, dusk: 0.55, night: 0.08, bloom: 1, vig: 0.34 }),
  mk(3, -92, { ...base, zen: hex('#1c2a5c'), hor: hex('#e8734e'), low: hex('#4d3a52'), glow: [0.9, 0.35, 0.2], keyC: [1.0, 0.45, 0.3], amb: [0.16, 0.18, 0.34], gnd: [0.14, 0.09, 0.09], cl: [0.9, 0.55, 0.5], cs: [0.3, 0.3, 0.5], fog: 0.0032, dusk: 1, night: 0.45, bloom: 1.15, vig: 0.4 }),
];

export function mixLook(a: Look, b: Look, t: number): Look {
  const o = { ...b } as unknown as Record<string, number | V3>;
  for (const k of Object.keys(o)) {
    const x = (a as unknown as Record<string, number | V3>)[k], y = (b as unknown as Record<string, number | V3>)[k];
    o[k] = typeof x === 'number' ? lerp(x, y as number, t) : ([0, 1, 2].map((i) => lerp(x[i], (y as V3)[i], t)) as V3);
  }
  const l = o as unknown as Look;
  l.key = norm(l.key);
  return l;
}
