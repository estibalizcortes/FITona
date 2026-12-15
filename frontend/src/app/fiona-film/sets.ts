import { Geo, M4, Mesh, RX, RY, RZ, S, Surf, T, V3, ball, chain, hex, lathe, lerp, mix3, rnd, torus, tube } from './gl';

/** Decorados de la intro, modelados con primitivas: la rama de la noche y las seis islas (una por módulo). */
const I = S(1), round = ball(), box = ball(0.28);
const CREAM = hex('#fff3dc'), DARK = hex('#2d2a3e'), WHITE = hex('#fbfaf6'), LEAF = hex('#5fae45'), LEAF2 = hex('#8dd64c'), WOOD = hex('#8a5a3a');
const at = (x: number, y: number, z: number, ...r: M4[]): M4 => chain(T(x, y, z), ...r);

const leafShape: Surf = (u, v) => { const w = Math.sin(Math.PI * Math.pow(v, 0.75)) * 0.3, x = (u - 0.5) * 2; return [x * w, -v, 0.22 * v * v - Math.abs(x) * w * 0.4]; };

export function branch(gl: WebGL2RenderingContext): Mesh {
  const bark = (p: V3): V3 => mix3(hex('#5b4250'), hex('#8b6a62'), 0.5 + 0.5 * Math.sin(p[0] * 9 + p[1] * 23 + p[2] * 17));
  const limb = (t: number): V3 => [lerp(-9, 5.6, t), -1.36 + Math.sin(t * 5.2) * 0.2 - (1 - t) * 0.8, -0.1 + Math.sin(t * 3) * 0.3];
  const g = new Geo().add(tube(limb, (t) => lerp(0.62, 0.09, Math.pow(t, 0.7)) + Math.sin(t * 60) * 0.012), I, bark, 14, 70)
    .add(tube((t) => [lerp(2.3, 4.6, t), -1.3 + t * t * 1.9, 0.1 - t * 0.6], (t) => lerp(0.13, 0.035, t)), I, bark, 10, 20)
    .add(tube((t) => [lerp(-3.6, -5.2, t), -1.6 + t * 2.4, -0.2 - t * 0.5], (t) => lerp(0.2, 0.04, t)), I, bark, 10, 20);
  const green = [hex('#2f7d4f'), hex('#4f9a45'), hex('#256b55')];
  const leaves = (n: number, f: (t: number) => V3, from: number, seed: number) => {
    for (let i = 0; i < n; i++) {
      const p = f(lerp(from, 1, i / n)), s = 0.55 + rnd(seed + i) * 0.4;
      g.add(leafShape, chain(T(p[0], p[1] + 0.02, p[2]), RY(rnd(seed + i * 3) * 6.28), RZ(0.6 + rnd(i + seed) * 1.6), S(s)), green[i % 3], 6, 8);
    }
  };
  leaves(14, limb, 0.8, 3);
  leaves(16, (t) => [lerp(2.3, 4.6, t), -1.3 + t * t * 1.9, 0.1 - t * 0.6], 0.3, 40);
  leaves(16, (t) => [lerp(-3.6, -5.2, t), -1.6 + t * 2.4, -0.2 - t * 0.5], 0.3, 80);
  return g.build(gl);
}

/** Suelo flotante: hierba del color del módulo, tierra y una raíz de roca. */
function ground(g: Geo, tint: V3, seed: number): Geo {
  const wob = (a: number, y: number) => 1 + 0.09 * Math.sin(a * 3 + seed) + 0.06 * Math.sin(a * 7 + seed * 2 + y * 2);
  const under = lathe([3.35, -0.12], [3.2, -0.8], [2.5, -1.7], [1.75, -2.6], [0.95, -3.7], [0.35, -4.6], [0, -5]);
  g.add((u, v) => { const p = under(u, v), k = wob(u * 6.2832, p[1]) * (1 + 0.07 * Math.sin(p[1] * 5 + seed)); return [p[0] * k, p[1], p[2] * k]; }, I,
    (p) => mix3(hex('#c99a80'), hex('#80648c'), Math.min(1, -p[1] / 4) + 0.12 * Math.sin(p[1] * 7)), 40, 26);
  const top = lathe([0, 0.1], [1.6, 0.1], [2.9, 0.04], [3.45, -0.1], [3.6, -0.32], [3.45, -0.52], [3.1, -0.56]);
  g.add((u, v) => { const p = top(u, v), k = wob(u * 6.2832, 0); return [p[0] * k, p[1] - (v > 0.6 ? Math.abs(Math.sin(u * 44)) * 0.2 : 0), p[2] * k]; }, I, tint, 88, 18);
  for (let i = 0; i < 9; i++) {
    const a = 2.2 + rnd(seed + i) * 4.4, r = 2.2 + rnd(seed + i + 9) * 0.9;
    g.add(round, at(Math.sin(a) * r, 0.16, Math.cos(a) * r, S(0.2 + rnd(i + seed) * 0.22, 0.14 + rnd(i) * 0.16, 0.22)), mix3(tint, WHITE, 0.25), 10, 8);
  }
  return g;
}
function tree(g: Geo, x: number, z: number, s: number, c: V3): void {
  g.add(tube((t) => [x + Math.sin(t * 2) * 0.1 * s, t * 1.5 * s, z], (t) => lerp(0.15, 0.07, t) * s), I, WOOD, 10, 8);
  for (const [dx, dy, dz, r] of [[0, 1.75, 0, 0.72], [0.45, 1.45, 0.15, 0.48], [-0.45, 1.5, -0.1, 0.5], [0.05, 2.25, 0.05, 0.46]]) {
    g.add(round, at(x + dx * s, dy * s, z + dz * s, S(r * s)), (p) => mix3(c, WHITE, Math.max(0, p[1] / s - 1.7) * 0.22), 16, 12);
  }
}

/** `base`: suelo y objetos quietos. `hero`: el objeto protagonista, que cobra vida al visitarla (origen = su punto de apoyo). */
export interface SetPiece { base: Mesh; hero: Mesh; pos: V3 }

export function islands(gl: WebGL2RenderingContext): SetPiece[] {
  const make = (tint: string, seed: number, pos: V3, dress: (base: Geo, hero: Geo) => void): SetPiece => {
    const base = ground(new Geo(), hex(tint), seed), hero = new Geo();
    dress(base, hero);
    return { base: base.build(gl), hero: hero.build(gl), pos };
  };
  const carrot = (g: Geo, m: M4) => {
    g.add(lathe([0, 0], [0.16, -0.04], [0.19, -0.2], [0.13, -0.6], [0.02, -1], [0, -1.02]), m, hex('#f58a3a'), 14, 18);
    for (const a of [-0.4, 0, 0.4]) g.add(leafShape, chain(m, RZ(Math.PI + a), S(0.5, 0.55, 0.5)), LEAF2, 6, 8);
  };
  const tomato = (g: Geo, x: number, z: number, r: number) => {
    g.add(round, at(x, r * 0.95, z, S(r, r * 0.88, r)), hex('#ee4e40'), 20, 14);
    for (let i = 0; i < 5; i++) g.add(leafShape, at(x, r * 1.8, z, RY(i * 1.257), RX(-1.25), S(r * 0.8)), LEAF, 6, 6);
  };
  return [
    // Comida: la olla
    make('#8dd64c', 1, [0.95, 0.1, -0.3], (b, h) => {
      h.add(lathe([0, 0], [0.95, 0.02], [1.16, 0.2], [1.22, 0.7], [1.2, 1.25], [1.3, 1.34], [1.24, 1.42], [1.08, 1.36], [1.04, 1.1], [0, 1.08]), I, (p) => (p[1] > 1.06 && Math.hypot(p[0], p[2]) < 1.07 ? hex('#ffe08a') : hex('#ff9a5c')), 40, 36)
        .add(torus(0.28, 0.09, 0.5), at(1.2, 0.95, 0, RZ(-Math.PI / 2)), hex('#e0734a'), 16, 10).add(torus(0.28, 0.09, 0.5), at(-1.2, 0.95, 0, RZ(Math.PI / 2)), hex('#e0734a'), 16, 10)
        .add(round, at(0.35, 1.15, 0.25, S(0.26, 0.2, 0.26)), hex('#ee4e40'), 14, 10).add(round, at(-0.35, 1.13, 0.1, S(0.24, 0.18, 0.24)), LEAF, 14, 10).add(round, at(0.05, 1.12, -0.4, S(0.22, 0.18, 0.22)), hex('#f58a3a'), 14, 10)
        .add(tube((t) => [0.2 + t * 0.9, 1.1 + t * 1.35, -0.2 - t * 0.2], () => 0.065), I, hex('#c98a55'), 10, 8).add(round, at(1.15, 2.5, -0.42, S(0.12)), hex('#c98a55'), 10, 8);
      tomato(b, 2.45, 1.05, 0.34); tomato(b, 1.85, 1.65, 0.26);
      carrot(b, at(-0.2, 0.3, 1.9, RZ(1.25), RY(0.3))); carrot(b, at(0.35, 0.3, 2.25, RZ(1.4), RX(0.3), S(0.85)));
      tree(b, -1.9, -1.9, 0.95, hex('#58a848')); tree(b, 2.6, -1.5, 0.7, hex('#7cc351'));
    }),
    // Trabajo: el portátil
    make('#8ed0ee', 2, [0.95, 0.1, -0.2], (b, h) => {
      h.add(box, at(0, 0.1, 0.35, S(1.3, 0.1, 0.8)), hex('#dfe5f1'), 28, 16).add(box, at(0, 1.02, -0.62, RX(-0.2), S(1.3, 0.88, 0.08)), hex('#4a5878'), 28, 16)
        .add(box, at(0, 1.03, -0.53, RX(-0.2), S(1.16, 0.75, 0.05)), hex('#d9f3ff'), 24, 14);
      [[-0.45, 1.45, 0.55, '#56bceb'], [-0.2, 1.18, 0.8, '#c5a3ef'], [-0.55, 0.9, 0.45, '#8dd64c'], [-0.1, 0.62, 0.9, '#ffad76']].forEach(([x, y, w, c]) => h.add(box, at(+x, +y, -0.62 + (+y) * 0.2 - 0.06 - (+y - 1) * 0.42, RX(-0.2), S(+w * 0.75, 0.075, 0.04)), hex(String(c)), 14, 8));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 8; c++) h.add(box, at(-0.98 + c * 0.28, 0.21, 0.02 + r * 0.24, S(0.11, 0.03, 0.09)), hex('#7c8aa8'), 8, 6);
      b.add(lathe([0, 0.1], [0.3, 0.12], [0.34, 0.7], [0.3, 0.72], [0.26, 0.5], [0, 0.48]), at(2.55, 0, 0.9), WHITE, 20, 18).add(torus(0.17, 0.055, 1), at(2.95, 0.42, 0.9), WHITE, 18, 10);
      b.add(box, at(1.6, 0.25, 1.95, RY(0.3), S(0.62, 0.1, 0.45)), hex('#c5a3ef'), 18, 10).add(box, at(1.66, 0.42, 1.95, RY(-0.1), S(0.55, 0.08, 0.4)), hex('#ffd25e'), 18, 10);
      tree(b, -2, -1.8, 0.95, hex('#57a6c9')); tree(b, 2.5, -1.7, 0.75, hex('#79c3de'));
    }),
    // Salud: el corazón
    make('#f9b3cb', 3, [0.95, 1.75, -0.2], (b, h) => {
      h.add((u, v) => {
        const a = u * 2 * Math.PI, x = 16 * Math.sin(a) ** 3, y = 13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a), c = Math.cos((v - 0.5) * Math.PI), s = Math.sin((v - 0.5) * Math.PI);
        const r = Math.pow(c, 0.62) / 12.5; return [x * r, (y + 2) * r - 0.1, s * 0.62];
      }, I, hex('#f0447c'), 60, 26);
      for (let i = 0; i < 8; i++) {
        const a = 0.3 + i * 0.42, x = Math.cos(a) * 2.5 + 0.2, z = Math.sin(a) * 1.9 + 0.35, c = [hex('#ff8fb4'), hex('#fff3dc'), hex('#c5a3ef')][i % 3];
        b.add(tube((t) => [x + Math.sin(t * 2) * 0.05, t * 0.6, z], () => 0.035), I, LEAF, 8, 6).add(round, at(x, 0.68, z, S(0.1)), hex('#ffd25e'), 10, 8);
        for (let j = 0; j < 5; j++) b.add(round, at(x + Math.cos(j * 1.257) * 0.15, 0.68 + Math.sin(j * 1.257) * 0.15, z, S(0.1, 0.1, 0.05)), c, 10, 8);
      }
      tree(b, -2, -1.8, 0.95, hex('#e0719a')); tree(b, 2.5, -1.8, 0.75, hex('#f39bb9'));
    }),
    // Economía: las monedas
    make('#cdb3f0', 4, [0.85, 0.1, -0.3], (b, h) => {
      const gold = hex('#ffc93c'), edge = hex('#e8a020');
      const coin = (g: Geo, m: M4) => g.add(lathe([0, 0.1], [0.6, 0.1], [0.64, 0.14], [0.74, 0.14], [0.78, 0.08], [0.78, -0.08], [0.74, -0.14], [0, -0.14]), m, (p) => mix3(gold, edge, 0.25 + 0.25 * Math.sin(p[0] * 3)), 36, 22);
      const big = at(0.1, 1.95, 0, RX(Math.PI / 2 - 0.05), S(1.5));
      coin(h, big);
      h.add(torus(0.42, 0.085, 0.72), at(0.16, 1.95, 0.24, RZ(0.9), S(1.1)), edge, 30, 10);
      for (const y of [0.13, -0.13]) h.add(box, at(-0.18, 1.95 + y, 0.24, S(0.4, 0.055, 0.075)), edge, 12, 8);
      [[1.5, 0.95, 4], [2.35, 0.1, 6], [-0.1, 1.9, 2], [2.4, 1.6, 2]].forEach(([x, z, n]) => { for (let i = 0; i < n; i++) coin(b, at(x + (rnd(i + x) - 0.5) * 0.12, 0.22 + i * 0.24, z + (rnd(i + z) - 0.5) * 0.12, S(0.72, 0.85, 0.72))); });
      tree(b, -2, -1.8, 0.95, hex('#9b77cc')); tree(b, 2.5, -1.9, 0.75, hex('#b797e2'));
    }),
    // Deporte: la mancuerna
    make('#ffc59e', 5, [0.95, 0.92, -0.1], (b, h) => {
      h.add(lathe([0, 1.05], [0.11, 1.04], [0.11, -1.04], [0, -1.05]), RZ(Math.PI / 2), hex('#c3cbdc'), 14, 8);
      for (const s of [-1, 1]) for (const [x, r, c] of [[0.72, 0.8, '#ff8a4c'], [1.02, 0.6, '#3c4564']] as const) h.add(lathe([0, 0.14], [r - 0.08, 0.14], [r, 0.07], [r, -0.07], [r - 0.08, -0.14], [0, -0.14]), at(s * x, 0, 0, RZ(Math.PI / 2)), hex(c), 34, 18);
      b.add((u, v) => { const p = torus(2.75, 0.3)(u, v); return [p[0], p[2] * 0.16 + 0.16, p[1]]; }, I, hex('#e8663c'), 60, 10);
      for (let i = 0; i < 4; i++) { const a = 0.5 + i * 0.55; b.add(lathe([0, 0.62], [0.06, 0.58], [0.2, 0.06], [0.3, 0.04], [0.3, 0]), at(Math.cos(a) * 2.75, 0.2, Math.sin(a) * 2.5), (p) => (p[1] > 0.45 && p[1] < 0.62 ? WHITE : hex('#ff7a3c')), 16, 14); }
      tree(b, -1.7, -1.5, 0.95, hex('#6fae4e')); tree(b, 1.9, -1.5, 0.75, hex('#8cc95c'));
    }),
    // Cuidado personal: el frasco y el patito
    make('#a3e6d3', 6, [0.95, 0.1, -0.3], (b, h) => {
      h.add(lathe([0, 0], [0.7, 0.02], [0.82, 0.14], [0.84, 1.3], [0.74, 1.62], [0.34, 1.78], [0.3, 1.98], [0, 2]), I, hex('#3fc4a0'), 34, 34)
        .add(lathe([0, 2.5], [0.17, 2.46], [0.17, 1.98], [0, 1.96]), I, WHITE, 18, 10).add(box, at(0.22, 2.56, 0, S(0.46, 0.1, 0.15)), WHITE, 18, 10).add(round, at(0.64, 2.44, 0, S(0.08, 0.13, 0.08)), WHITE, 10, 8)
        .add(round, at(0, 0.82, 0.62, S(0.48, 0.48, 0.26)), CREAM, 22, 14).add(leafShape, at(0.05, 1.08, 0.9, RZ(0.3), S(0.52)), LEAF, 8, 10);
      const duck = hex('#ffd84d');
      b.add(round, at(2.35, 0.42, 1.05, S(0.52, 0.36, 0.4)), duck, 20, 14).add(round, at(2.12, 0.92, 1.15, S(0.3)), duck, 18, 12).add(round, at(1.84, 0.88, 1.26, RY(-0.5), S(0.16, 0.07, 0.13)), hex('#ff8a3c'), 12, 8)
        .add(round, at(1.98, 1, 1.4, S(0.045)), DARK, 8, 6).add(round, at(2.8, 0.6, 1, RZ(0.7), S(0.2, 0.1, 0.16)), duck, 12, 8)
        .add(box, at(0.5, 0.26, 1.95, RY(0.25), S(0.5, 0.16, 0.32)), hex('#f9b3cb'), 18, 12);
      tree(b, -2, -1.8, 0.95, hex('#3fa98a')); tree(b, 2.5, -1.9, 0.75, hex('#6fcdb2'));
    }),
  ];
}
