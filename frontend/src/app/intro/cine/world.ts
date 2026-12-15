import { Mesh, V3, hex, rnd } from '../../fiona-film/gl';
import { FACADE, Face, Over, Soup } from './soup';
import { buildLandmarks } from './landmarks';
import { Place } from './places';

export interface CarSpec { axis: 'x' | 'z'; line: number; lane: number; speed: number; phase: number; tint: V3 }
export interface World { city: Mesh; car: Mesh; cars: CarSpec[]; clouds: number[]; park: [number, number, number, number] }

export const PITCH = 56;
const K = hex;
const brick = (h: string): V3 => { const c = K(h); return [-c[0], c[1], c[2]]; };
const glass = (h: string): V3 => { const c = K(h); return [c[0], -c[1], c[2]]; };
export const PARK: [number, number, number, number] = [-28, -84, 19.5, 19.5];

export interface Hole { f: Face; u: [number, number]; v: [number, number] }
export interface ShellOpt { t?: number; ext: V3; extMat?: number; inn: V3; holes?: Hole[]; roof?: boolean; floor?: { c: V3; m: number } | false }

/** Habitación o edificio hueco: cuatro muros con huecos (puertas, ventanas), suelo y techo. La cara exterior lleva el material de fachada. */
export function shell(s: Soup, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, o: ShellOpt): void {
  const t = o.t ?? 0.3, holes = o.holes ?? [], em = o.extMat ?? FACADE;
  const pieces = (f: Face, u0: number, u1: number): [number, number, number, number][] => {
    const hs = holes.filter((h) => h.f === f), cuts = [...new Set([u0, u1, ...hs.flatMap((h) => h.u).filter((x) => x > u0 && x < u1)])].sort((a, b) => a - b), out: [number, number, number, number][] = [];
    for (let i = 0; i < cuts.length - 1; i++) {
      const a = cuts[i], b = cuts[i + 1], h = hs.find((q) => (a + b) / 2 > q.u[0] && (a + b) / 2 < q.u[1]);
      if (!h) out.push([a, b, y0, y1]); else { if (h.v[0] > y0) out.push([a, b, y0, h.v[0]]); if (h.v[1] < y1) out.push([a, b, h.v[1], y1]); }
    }
    return out;
  };
  const ov = (f: Face): Over => ({ [f]: { m: em, c: o.ext } });
  pieces('pz', x0, x1).forEach(([a, b, c, d]) => s.box(a, b, c, d, z1 - t, z1, o.inn, 0, ov('pz')));
  pieces('nz', x0, x1).forEach(([a, b, c, d]) => s.box(a, b, c, d, z0, z0 + t, o.inn, 0, ov('nz')));
  pieces('px', z0 + t, z1 - t).forEach(([a, b, c, d]) => s.box(x1 - t, x1, c, d, a, b, o.inn, 0, ov('px')));
  pieces('nx', z0 + t, z1 - t).forEach(([a, b, c, d]) => s.box(x0, x0 + t, c, d, a, b, o.inn, 0, ov('nx')));
  if (o.roof !== false) s.box(x0, x1, y1, y1 + t, z0, z1, o.inn, 0, { py: { c: o.ext } });
  if (o.floor !== false) s.box(x0, x1, y0 - t, y0, z0, z1, o.floor ? o.floor.c : o.inn, o.floor ? o.floor.m : 0, { ny: { c: o.ext, m: 0 } });
}

function blocks(s: Soup): void {
  const special = new Set(['0,0', '3,-1', '1,-3', '-1,-3', '-3,-1', '-1,-2']);
  const pal: [V3, number][] = [[K('#cdc5b6'), 0], [K('#e6e3dc'), 0], [brick('#9a5742'), 0], [glass('#3f7390'), 0], [glass('#26384a'), 0]];
  // suelo: una sola losa grande, el sombreador dibuja calles, aceras, parque y estanque
  s.box(-900, 900, -0.5, 0, -900, 900, K('#ffffff'), 10);
  for (let i = -6; i < 6; i++) for (let j = -6; j < 6; j++) {
    if (special.has(`${i},${j}`)) continue;
    const cx = (i + 0.5) * PITCH, cz = (j + 0.5) * PITCH, r = (k: number) => rnd(i * 31 + j * 17 + k), d = Math.hypot(cx + 140, cz + 28);
    const maxH = d < 130 ? 55 + r(1) * 65 : d < 230 ? 20 + r(2) * 40 : 9 + r(3) * 20, n = r(4) < 0.3 ? 1 : r(4) < 0.65 ? 2 : 4;
    const rects: [number, number, number, number][] = n === 1 ? [[cx - 18, cx + 18, cz - 18, cz + 18]] : n === 2
      ? (r(5) < 0.5 ? [[cx - 18, cx - 1.5, cz - 18, cz + 18], [cx + 1.5, cx + 18, cz - 18, cz + 18]] : [[cx - 18, cx + 18, cz - 18, cz - 1.5], [cx - 18, cx + 18, cz + 1.5, cz + 18]])
      : [[cx - 18, cx - 1.5, cz - 18, cz - 1.5], [cx + 1.5, cx + 18, cz - 18, cz - 1.5], [cx - 18, cx - 1.5, cz + 1.5, cz + 18], [cx + 1.5, cx + 18, cz + 1.5, cz + 18]];
    rects.forEach(([x0, x1, z0, z1], q) => {
      const rr = (k: number) => rnd(i * 131 + j * 71 + q * 13 + k), h = Math.max(8, maxH * (n === 1 ? 1 : 0.55 + rr(1) * 0.55));
      const [col] = d < 130 && rr(2) < 0.75 ? pal[3 + (rr(3) < 0.5 ? 1 : 0)] : pal[Math.floor(rr(4) * 3)];
      const top = h > 38 ? h * 0.8 : h;
      s.box(x0, x1, 0, top, z0, z1, col, FACADE);
      if (top < h) s.box(x0 + 3.5, x1 - 3.5, top, h, z0 + 3.5, z1 - 3.5, [col[0], col[1], col[2]], FACADE);
      const hh = h, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, rim = K('#6b6a68');
      s.box(top < h ? x0 + 3.3 : x0 - 0.2, top < h ? x1 - 3.3 : x1 + 0.2, hh, hh + 0.6, top < h ? z0 + 3.3 : z0 - 0.2, top < h ? z1 - 3.3 : z1 + 0.2, rim);
      for (let a = 0; a < 3; a++) s.box(mx - 7 + a * 5 + rr(10 + a) * 2, mx - 4.5 + a * 5 + rr(10 + a) * 2, hh + 0.6, hh + 2.1, mz - 3 + rr(20 + a) * 5, mz - 0.5 + rr(20 + a) * 5, K('#8d9094'), 5);
      if (rr(6) < 0.5) s.cyl(mx + 6, hh + 0.6, mz - 5, 1.6, 3.2, K('#7a5a42'), 0, 10);
      if (h > 50) s.cyl(mx, hh + 0.6, mz, 0.18, 14, K('#9aa0a6'), 5, 6);
    });
  }
  // zonas de los edificios singulares: plaza y jardines
  for (const [i, j] of [[3, -1], [1, -3], [-1, -3], [-3, -1], [0, 0]]) {
    const cx = (i + 0.5) * PITCH, cz = (j + 0.5) * PITCH;
    s.box(cx - 19.4, cx + 19.4, 0, 0.12, cz - 19.4, cz + 19.4, K('#a9a79e'), 2);
  }
}

function trees(s: Soup): void {
  const trunk = K('#5a3f2c');
  const tree = (x: number, z: number, sc: number, k: number) => {
    const g = K(['#3c7a35', '#4f8f3a', '#2e6a3c', '#6a9a3e'][Math.floor(rnd(k) * 4)]);
    const col = (n: V3): V3 => { const t = 0.75 + 0.35 * (n[1] * 0.5 + 0.5); return [g[0] * t, g[1] * t, g[2] * t]; };
    s.cyl(x, 0, z, 0.22 * sc, 3.2 * sc, trunk, 0, 6, 0.14 * sc);
    s.ball(x, 4.6 * sc, z, 2.5 * sc, 2.2 * sc, 2.5 * sc, col, 8, 9, 6);
    s.ball(x + 1.2 * sc, 3.6 * sc, z + 0.6 * sc, 1.6 * sc, 1.4 * sc, 1.6 * sc, col, 8, 8, 5);
  };
  let k = 0;
  for (let l = -4; l <= 4; l++) for (let a = -240; a <= 240; a += 24) {
    if (Math.abs(((a % PITCH) + PITCH) % PITCH - 0) < 10 || Math.abs(((a % PITCH) + PITCH) % PITCH - PITCH) < 10) continue;
    for (const side of [-1, 1]) {
      tree(l * PITCH + side * 7.6, a + rnd(k) * 3, 0.9 + rnd(k + 1) * 0.5, k++);
      tree(a + rnd(k) * 3, l * PITCH + side * 7.6, 0.9 + rnd(k + 1) * 0.5, k++);
    }
  }
  const [px, pz, hx, hz] = PARK;
  for (let i = 0; i < 90; i++) {
    const x = px + (rnd(i * 3 + 500) - 0.5) * 2 * (hx - 2), z = pz + (rnd(i * 3 + 501) - 0.5) * 2 * (hz - 2);
    if (Math.hypot((x - px - 9) * 1, (z - pz + 6) * 1.4) < 14) continue; // estanque
    tree(x, z, 1.1 + rnd(i + 700) * 0.9, i + 900);
  }
  // farolas
  for (let l = -3; l <= 3; l++) for (let a = -170; a <= 170; a += 28) {
    for (const [x, z] of [[l * PITCH + 6.5, a + 14], [a + 14, l * PITCH - 6.5]]) {
      s.cyl(x, 0, z, 0.08, 6, K('#3b3e44'), 5, 6); s.box(x - 0.5, x + 0.5, 6, 6.12, z - 0.15, z + 0.15, K('#3b3e44'), 5); s.box(x - 0.45, x + 0.45, 5.9, 6, z - 0.12, z + 0.12, K('#fff0c8'), 4);
    }
  }
}

function carMesh(): Soup {
  const s = new Soup(), white: V3 = [1, 1, 1], dark = K('#15161a');
  s.box(-0.92, 0.92, 0.38, 0.98, -2.15, 2.15, white, 5);
  s.box(-0.8, 0.8, 0.98, 1.48, -1.0, 1.25, white, 5);
  s.box(-0.82, 0.82, 1.03, 1.42, -0.92, 1.18, K('#1a2430'), 6);
  for (const [x, z] of [[-0.9, 1.35], [0.9, 1.35], [-0.9, -1.35], [0.9, -1.35]]) s.tube([x - 0.1, 0.34, z], [x + 0.1, 0.34, z], 0.34, 0.34, dark, 0, 10);
  s.box(-0.78, -0.4, 0.6, 0.78, 2.14, 2.17, K('#fff2cc'), 4); s.box(0.4, 0.78, 0.6, 0.78, 2.14, 2.17, K('#fff2cc'), 4);
  s.box(-0.85, -0.4, 0.65, 0.8, -2.17, -2.14, K('#ff2a1a'), 4); s.box(0.4, 0.85, 0.65, 0.8, -2.17, -2.14, K('#ff2a1a'), 4);
  return s;
}

export function buildWorld(gl: WebGL2RenderingContext): World {
  const s = new Soup();
  blocks(s); trees(s); buildLandmarks(s);
  const tints = ['#e9e9e7', '#b63a30', '#2f4f7a', '#d8b24a', '#3a3d42', '#6b8f71', '#c9c4b8', '#8c2f3f'].map((h) => K(h));
  const cars: CarSpec[] = Array.from({ length: 44 }, (_, i) => ({
    axis: i % 2 ? 'x' : 'z', line: Math.floor(rnd(i * 5) * 7) - 3, lane: i % 4 < 2 ? 1 : -1, speed: 5 + rnd(i * 7) * 7, phase: rnd(i * 11) * 500, tint: tints[i % tints.length],
  }));
  const clouds: number[] = [];
  for (let i = 0; i < 34; i++) clouds.push((rnd(i * 3) - 0.5) * 1100, 120 + rnd(i * 3 + 1) * 110, (rnd(i * 3 + 2) - 0.5) * 1100, 45 + rnd(i + 40) * 55);
  return { city: s.build(gl), car: carMesh().build(gl), cars, clouds, park: PARK };
}
export type { Place };
