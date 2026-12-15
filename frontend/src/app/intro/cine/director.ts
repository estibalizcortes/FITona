import { V3, add, clamp, lerp, norm, pulse, ramp, rnd, sub } from '../../fiona-film/gl';
import { Pose, REST, blend } from '../../fiona-film/fiona-3d';
import { catmull } from '../camera';
import { Frame, Light } from './frame';
import { LOOKS, mixLook } from './looks';
import { BANK, GYM, HOME, OFFICE, Place, SPA, toW } from './places';

/** Rig de cámara: dónde está, a qué mira y con qué lente. */
interface Cam { eye: V3; at: V3; lens: number; roll: number }
interface Rig { F: V3; T: V3; t: number }
type Shot = (r: Rig) => Cam;
const L = (p: Place, x: number, y: number, z: number): V3 => toW(p, [x, y, z]);
const SIZE = 0.15, STAND = SIZE * 1.1;

// ── Planos
const chase = (d: number, h: number, ahead: number, lens = 1, side = 0): Shot => ({ F, T }) => {
  const right: V3 = norm([T[2], 0, -T[0]]);
  return { eye: [F[0] - T[0] * d + right[0] * side, F[1] - T[1] * d * 0.6 + h, F[2] - T[2] * d + right[2] * side], at: [F[0] + T[0] * ahead, F[1] + T[1] * ahead * 0.5, F[2] + T[2] * ahead], lens, roll: 0 };
};
const fixed = (eye: V3, lens = 1, lead = 0): Shot => ({ F, T }) => ({ eye, at: [F[0] + T[0] * lead, F[1] + T[1] * lead, F[2] + T[2] * lead], lens, roll: 0 });
const orbit = (c: V3, rad: number, a0: number, a1: number, h: number, t0: number, t1: number, lens = 1): Shot => ({ F, t }) => {
  const a = lerp(a0, a1, clamp((t - t0) / (t1 - t0)));
  return { eye: [c[0] + Math.cos(a) * rad, c[1] + h, c[2] + Math.sin(a) * rad], at: F, lens, roll: 0 };
};

// ── Trayectorias de Fiona con tiempos: posición (Catmull-Rom entre nodos) suavizada y derivadas por diferencias finitas
type Node = [number, V3];
class Path {
  readonly dur: number;
  private readonly pts: V3[]; private readonly ts: number[];
  constructor(nodes: Node[]) { this.ts = nodes.map((n) => n[0]); this.pts = nodes.map((n) => n[1]); this.dur = this.ts[this.ts.length - 1]; }
  private raw(t: number): V3 {
    const n = this.ts.length - 1, c = clamp(t, 0, this.dur);
    let i = 0; while (i < n - 1 && c > this.ts[i + 1]) i++;
    return catmull(this.pts, (i + (c - this.ts[i]) / (this.ts[i + 1] - this.ts[i])) / n);
  }
  at(t: number): V3 { const a = this.raw(t - 0.12), b = this.raw(t), c = this.raw(t + 0.12); return [(a[0] + 2 * b[0] + c[0]) / 4, (a[1] + 2 * b[1] + c[1]) / 4, (a[2] + 2 * b[2] + c[2]) / 4]; }
  vel(t: number): V3 { return sub(this.at(t + 0.1), this.at(t - 0.1)).map((v) => v / 0.2) as V3; }
}
const yawOf = (v: V3): number => Math.atan2(v[0], v[2]);
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

interface Flight { path: Path; shots: { t: number; x: number; shot: Shot }[]; room: [number, number]; duct?: [number, number]; blur?: number }
interface Hold { place: Place; pos: V3; yaw: number; eye: V3; at: V3; lens: number; idle: (t: number) => Partial<Pose> }

const idle = (extra: (t: number) => Partial<Pose> = () => ({})) => (t: number): Partial<Pose> => {
  const b = (t % 3.9) < 0.13 ? 0 : 1;
  return { lid: 0.92 * b, hy: 0.28 * Math.sin(t * 0.5) + 0.1 * Math.sin(t * 1.7), hp: 0.07 * Math.sin(t * 1.1), hr: 0.05 * Math.sin(t * 0.7), sq: 1 + 0.012 * Math.sin(t * 2.2), tail: 0.1 + 0.03 * Math.sin(t * 0.9), ...extra(t) };
};

const HOLDS: Hold[] = [
  { place: HOME, pos: [-5.6, 0.77 + STAND, -3.0], yaw: -1.1, eye: [-9.4, 1.5, -0.7], at: [-5.8, 1.0, -3.2], lens: 1,
    idle: idle((t) => { const k = Math.pow(Math.max(0, Math.sin(t * 2.1)), 3); return { hp: 0.5 * k - 0.05, jaw: 0.5 * k, hy: -0.35 + 0.1 * Math.sin(t * 0.6) }; }) },
  { place: OFFICE, pos: [4.6, 22.76 + STAND, -5.4], yaw: -0.5, eye: [2.3, 23.75, -1.5], at: [4.5, 23.0, -5.4], lens: 1, idle: idle((t) => ({ hr: 0.3 * Math.sin(t * 0.7), hy: 0.35 * Math.sin(t * 0.45) + 0.2 })) },
  { place: GYM, pos: [6.5, 1.375 + STAND, -9.6], yaw: -0.55, eye: [3.8, 1.85, -5.6], at: [6.4, 1.55, -9.6], lens: 1,
    idle: idle((t) => { const w = pulse(t % 6, 0.5, 0.8, 1.8, 2.2); return { wave: w, waveA: 0.6, happy: 0.5 * w }; }) },
  { place: SPA, pos: [1.0, 1.1 + 0.05 + STAND, -3.2], yaw: -0.5, eye: [-1.2, 1.75, 0.0], at: [0.9, 1.35, -3.2], lens: 1, idle: idle((t) => ({ lid: 0.25 + 0.1 * Math.sin(t * 0.4), happy: 0.6, hy: 0.15 * Math.sin(t * 0.3), sq: 1 + 0.02 * Math.sin(t * 1.4) })) },
  { place: BANK, pos: [1.2, 1.22 + STAND, -12.8], yaw: 0.45, eye: [3.8, 1.95, -6.8], at: [1.1, 1.45, -12.8], lens: 1, idle: idle((t) => ({ hr: 0.2 * Math.sin(t * 0.6), hp: 0.15 + 0.06 * Math.sin(t * 0.9) })) },
  { place: HOME, pos: [3.5, 3.6 + 0.9 + STAND, -6.3], yaw: -0.25, eye: [1.3, 5.2, -2.3], at: [3.5, 4.8, -6.3], lens: 1, idle: idle((t) => ({ hy: 0.3 * Math.sin(t * 0.55), hp: 0.1 + 0.08 * Math.sin(t * 1.3), happy: 0.4 })) },
  { place: HOME, pos: [-5.9, 5.0 + STAND, -1.6], yaw: 0, eye: [-6.3, 5.5, -4.3], at: [-5.9, 5.0, 2.0], lens: 0.92, idle: idle((t) => ({ open: 0.12 + 0.05 * Math.sin(t * 0.8), happy: 0.7, lid: 0.55 + 0.3 * Math.sin(t * 0.3) ** 2, hy: 0.12 * Math.sin(t * 0.4) })) },
];
const holdPos = (h: Hold): V3 => L(h.place, h.pos[0], h.pos[1], h.pos[2]);
const holdCam = (k: number, t: number): Cam => {
  const h = HOLDS[k], eye = L(h.place, ...h.eye), at = L(h.place, ...h.at), push = Math.min(t, 14) * 0.035;
  const e = add(eye, [(at[0] - eye[0]) * push + 0.05 * Math.sin(t * 0.4), 0.03 * Math.sin(t * 0.55), (at[2] - eye[2]) * push + 0.04 * Math.cos(t * 0.35)]);
  return { eye: e, at, lens: h.lens, roll: 0.008 * Math.sin(t * 0.3) };
};

// ── Seis vuelos (parada k → k+1), con nodos de Fiona (segundos) y planos de cámara
const FLIGHTS: Flight[] = [
  { // comida → trabajo: puerta, calle, vuelo sobre la ciudad, ventana de la oficina
    path: new Path([[0, L(HOME, -5.6, 0.94, -3.0)], [0.8, L(HOME, -6.0, 1.3, -2.3)], [1.7, L(HOME, -6.7, 1.55, -0.8)], [2.5, L(HOME, -6.7, 1.8, 2.0)], [3.4, L(HOME, -6.0, 3.4, 6.5)],
      [4.6, [34, 13, 60]], [6.0, [66, 24, 60]], [7.4, [104, 34, 42]], [8.8, [142, 36, 12]], [10.2, [168, 29, -14]], [11.2, [176, 25.0, -28]], [11.9, [182.4, 24.1, -28]], [12.8, L(OFFICE, 1.4, 23.5, -4.2)], [14.0, L(OFFICE, 4.6, 22.93, -5.4)]]),
    room: [2.6, 11.4],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(HOME, -9.4, 1.55, -0.7), 1) }, { t: 1.7, x: 0.8, shot: fixed(L(HOME, -3.2, 1.7, 9.0), 1.05) }, { t: 3.6, x: 1.2, shot: chase(7, 2.6, 4, 1) },
      { t: 6.6, x: 1.2, shot: fixed([112, 64, 92], 0.9, 6) }, { t: 9.6, x: 1.0, shot: chase(3.4, 0.5, 3, 1) }], blur: 1 },
  { // trabajo → deporte: rejilla, conducto, estallido al exterior y vuelo hasta el gimnasio
    path: new Path([[0, L(OFFICE, 4.6, 22.93, -5.4)], [0.9, L(OFFICE, 5.2, 23.9, -8.0)], [1.9, L(OFFICE, 6.0, 24.6, -12.4)], [2.7, L(OFFICE, 6.0, 24.6, -15.6)], [3.6, L(OFFICE, 6.0, 24.6, -19.2)],
      [4.2, L(OFFICE, 7.4, 24.6, -20.0)], [5.4, L(OFFICE, 12.6, 24.6, -20.0)], [6.2, L(OFFICE, 17.5, 25.2, -20.0)], [7.4, [203, 33, -2]], [9.0, [190, 52, 4]], [10.6, [160, 60, -22]], [12.4, [124, 56, -60]],
      [14.0, [98, 44, -98]], [15.2, [88, 24, -114]], [16.0, [85, 6, -121]], [16.7, [84, 2.7, -126.5]], [17.5, L(GYM, 2.0, 2.2, -6.0)], [18.6, L(GYM, 6.5, 1.55, -9.6)]]),
    room: [0.5, 16.8], duct: [1.9, 6.0],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(OFFICE, 2.8, 23.9, -1.4), 1) }, { t: 1.8, x: 0.4, shot: chase(1.9, 0.12, 3, 1.18) }, { t: 5.9, x: 0.35, shot: fixed(L(OFFICE, 20.5, 25.6, -17), 1.0, 0) },
      { t: 7.6, x: 1.0, shot: chase(9, 5, 5, 1) }, { t: 11.4, x: 1.2, shot: fixed([120, 40, -150], 1.0, 8) }, { t: 15.0, x: 0.9, shot: chase(3.2, 0.6, 3, 1) }], blur: 1 },
  { // deporte → salud: puerta del gimnasio, parque, centro de bienestar
    path: new Path([[0, L(GYM, 6.5, 1.55, -9.6)], [0.9, L(GYM, 4.2, 2.3, -7.0)], [2.0, L(GYM, 1.0, 2.5, -2.5)], [2.8, L(GYM, 0.2, 2.6, 1.0)], [3.8, [84, 5, -118]], [5.0, [66, 12, -108]], [6.6, [28, 11, -96]],
      [8.0, [-2, 8.5, -90]], [9.4, [-18, 6.6, -92]], [10.8, [-27, 5.4, -104]], [12.0, [-28, 4.0, -118]], [12.9, [-28, 2.8, -126]], [13.7, L(SPA, 0.0, 2.3, -3.0)], [14.6, L(SPA, 1.0, 1.32, -3.2)]]),
    room: [1.2, 12.9],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(GYM, 3.8, 1.9, -5.6), 1) }, { t: 2.6, x: 0.6, shot: fixed(L(GYM, -4.0, 1.6, 10), 1.0, 2) }, { t: 4.2, x: 1.0, shot: chase(5, 1.6, 4, 1) },
      { t: 8.0, x: 1.0, shot: orbit([-18, 6, -92], 16, 0.3, 1.6, 4.5, 7, 11.5, 1) }, { t: 11.2, x: 0.8, shot: chase(3.0, 0.7, 3, 1) }], blur: 0.6 },
  { // salud → economía: calle, cañón de rascacielos, plaza del banco, puerta principal
    path: new Path([[0, L(SPA, 1.0, 1.32, -3.2)], [0.9, L(SPA, 0.0, 2.2, -2.4)], [1.8, L(SPA, 0.0, 2.6, 0.5)], [2.8, [-28, 3.4, -124]], [4.0, [-30, 8, -115]], [5.4, [-44, 16, -104]], [6.6, [-56, 22, -94]],
      [8.0, [-56, 26, -62]], [9.4, [-56, 29, -32]], [10.6, [-58, 30, -8]], [11.6, [-72, 29, -2]], [13.0, [-100, 27, -2]], [14.0, [-111, 22, -8]], [15.0, [-112, 14, -20]], [15.9, [-112, 7, -26]],
      [16.6, [-118, 4.2, -28]], [17.4, [-124.2, 3.3, -28]], [18.4, L(BANK, 0.8, 2.6, -6.0)], [19.4, L(BANK, 1.2, 1.39, -12.8)]]),
    room: [1.4, 17.5],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(SPA, -1.2, 1.75, 0.0), 1) }, { t: 2.0, x: 0.7, shot: fixed(L(SPA, 5, 1.6, 7), 1.05, 2) }, { t: 4.0, x: 1.0, shot: chase(6, 2.4, 4, 1) }, { t: 7.6, x: 1.2, shot: fixed([60, 150, -40], 0.95, 20) },
      { t: 11.8, x: 1.2, shot: chase(7, 3, 6, 1.05) }, { t: 15.2, x: 0.8, shot: fixed([-98, 5, -34], 1.0, 4) }, { t: 17.2, x: 0.8, shot: chase(3.6, 0.7, 3, 1) }], blur: 1 },
  { // economía → cuidado: salida del banco, vuelo al atardecer hasta casa, ventana del baño
    path: new Path([[0, L(BANK, 1.2, 1.39, -12.8)], [1.0, L(BANK, 0.8, 2.4, -7.0)], [2.0, L(BANK, 0.0, 3.2, -1.0)], [2.8, [-121, 3.8, -28]], [3.8, [-114, 7, -27]], [5.0, [-112, 18, -14]], [6.2, [-112, 24, 6]], [7.4, [-112, 22, 30]],
      [8.6, [-108, 18, 54]], [10.0, [-80, 18, 56]], [11.4, [-40, 16, 56]], [12.8, [-2, 14, 56]], [13.8, [18, 10, 52]], [14.8, [29, 7.5, 46]], [15.5, [31.8, 5.9, 40.5]], [16.1, [32.0, 5.5, 38.0]], [16.9, L(HOME, 3.8, 5.3, -2.6)], [17.8, L(HOME, 3.5, 4.67, -6.3)]]),
    room: [1.6, 16.2],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(BANK, 3.8, 1.95, -6.8), 1) }, { t: 2.2, x: 0.7, shot: fixed(L(BANK, 0, 3, 8), 1.05, 3) }, { t: 4.2, x: 1.0, shot: chase(6, 2.6, 4, 1) }, { t: 8.4, x: 1.2, shot: fixed([-60, 80, 90], 0.95, 18) },
      { t: 12.0, x: 1.2, shot: chase(8, 3, 6, 1) }, { t: 15.0, x: 0.7, shot: chase(3.0, 0.5, 3, 1.05) }], blur: 1 },
  { // cuidado → final: del baño al salón, junto al ventanal
    path: new Path([[0, L(HOME, 3.5, 4.67, -6.3)], [0.8, L(HOME, 3.2, 5.3, -5.0)], [1.7, L(HOME, 1.6, 5.3, -4.0)], [2.5, L(HOME, 0.2, 5.2, -3.5)], [3.3, L(HOME, -1.6, 5.35, -3.0)], [4.2, L(HOME, -4.3, 5.4, -2.2)], [5.2, L(HOME, -5.9, 5.17, -1.6)]]),
    room: [99, 99],
    shots: [{ t: 0, x: 0.5, shot: fixed(L(HOME, 1.3, 5.2, -2.3), 1) }, { t: 1.6, x: 0.7, shot: chase(2.6, 0.4, 2.5, 1) }, { t: 3.4, x: 0.7, shot: fixed(L(HOME, -2.6, 5.0, -5.4), 1, 2) }], blur: 0.2 },
];
const EXIT_DUR = 5;

const IDLE_BASE: Pose = { ...REST, size: SIZE };

export class Director {
  stop = 0;
  mode: 'hold' | 'fly' | 'exit' = 'hold';
  finished = false;
  private clock = 0;
  private time = 0;
  private start: Cam | null = null;
  private camNow: Cam | null = null;
  private fadeIn = 1.6;
  speedScale = 1;

  /** Progreso 0–1 del recorrido (las paradas están en k/6). */
  get progress(): number {
    return this.mode === 'fly' ? (this.stop + clamp(this.clock / FLIGHTS[this.stop].path.dur)) / 6 : this.mode === 'exit' ? 1 : this.stop / 6;
  }
  get busy(): boolean { return this.mode !== 'hold'; }
  tap(): void {
    if (this.mode !== 'hold') return;
    this.start = this.camNow; this.clock = 0;
    this.mode = this.stop < 6 ? 'fly' : 'exit';
  }
  /** Para pruebas y movimiento reducido: coloca la película en una parada o a mitad de un vuelo. */
  jump(stop: number, mode: 'hold' | 'fly' | 'exit', clock: number): void { this.stop = stop; this.mode = mode; this.clock = clock; this.start = null; this.fadeIn = 0; }

  step(dt: number): void {
    this.time += dt; this.clock += dt * this.speedScale;
    if (this.mode === 'fly' && this.clock >= FLIGHTS[this.stop].path.dur) { this.stop++; this.mode = 'hold'; this.clock = 0; this.start = null; }
    else if (this.mode === 'exit' && this.clock >= EXIT_DUR) this.finished = true;
  }

  frame(): Frame {
    const t = this.clock, k = this.stop;
    let pose: Pose, cam: Cam, focus: V3, shadow = 5, fade = 0, flash = 0, speed = 0, duct = false;
    const lights: Light[] = [];
    let look = LOOKS[k];
    if (this.mode === 'hold') {
      const h = HOLDS[k], p = holdPos(h);
      pose = { ...IDLE_BASE, ...h.idle(t), x: p[0], y: p[1], z: p[2], yaw: h.place.yaw + h.yaw };
      cam = holdCam(k, t); focus = p;
      if (k === 0) fade = 1 - ramp(this.time, 0.2, this.fadeIn);
    } else if (this.mode === 'fly') {
      const fl = FLIGHTS[k], f = fl.path, u = t / f.dur, p = f.at(t), v = f.vel(t), sp = Math.hypot(...v), T: V3 = sp > 0.3 ? [v[0] / sp, v[1] / sp, v[2] / sp] : [0, 0, 1];
      const yaw = Math.atan2(T[0], T[2]), v2 = f.vel(t + 0.25), yawN = Math.atan2(v2[0], v2[2]);
      const h0 = HOLDS[k], h1 = HOLDS[k + 1], a = ramp(t, 0, 0.9), b = ramp(t, f.dur - 1.0, f.dur);
      const w = 17, ph = t * w, climb = T[1];
      const amp = clamp(0.62 + 1.7 * climb, 0.14, 1) * (sp < 3 ? 1 : 1) * (1 - b * 0.15);
      const flying: Pose = {
        ...IDLE_BASE, x: p[0], y: p[1] + 0.012 * Math.sin(ph * 2), z: p[2], yaw: sp > 0.5 ? yaw : lerp(h0.place.yaw + h0.yaw, h1.place.yaw + h1.yaw, u),
        pitch: -0.1 - 0.85 * Math.asin(clamp(T[1], -1, 1)) - 0.55 * b, roll: clamp(wrap(yawN - yaw) * 2.0, -0.9, 0.9),
        open: 1, raise: 0.1 + amp * 0.8 * Math.sin(ph), bend: 0.3 * amp * Math.cos(ph - 0.7), flap: 0.06 * Math.sin(ph), tail: 0.35 + 0.2 * b, tuck: 0.9 * (1 - b) * ramp(t, 0.5, 1.2), lid: 0.95, happy: 0.3, hy: 0, hp: 0.08 * Math.sin(ph * 2),
      };
      const from = { ...IDLE_BASE, ...h0.idle(t + 5), x: holdPos(h0)[0], y: holdPos(h0)[1], z: holdPos(h0)[2], yaw: h0.place.yaw + h0.yaw };
      pose = t < 0.9 ? blend(from, flying, a) : flying;
      if (t < 0.5) pose.sq = lerp(1, 0.86, pulse(t, 0, 0.25, 0.3, 0.5));
      const to = { ...IDLE_BASE, ...h1.idle(0), x: holdPos(h1)[0], y: holdPos(h1)[1], z: holdPos(h1)[2], yaw: h1.place.yaw + h1.yaw };
      if (b > 0.85) pose = blend(pose, to, ramp(b, 0.85, 1));
      focus = p; const inRoom = t < fl.room[0] || t > fl.room[1];
      shadow = lerp(24, 5, inRoom ? 1 : 0);
      if (fl.room[0] < t && t < fl.room[0] + 0.5) shadow = lerp(5, 24, (t - fl.room[0]) / 0.5);
      if (t > fl.room[1] - 0.5 && t < fl.room[1]) shadow = lerp(24, 5, (t - (fl.room[1] - 0.5)) / 0.5);
      duct = !!fl.duct && t > fl.duct[0] - 0.2 && t < fl.duct[1];
      if (duct) lights.push({ p: add(p, [0, 0.25, 0]), r: 7, c: [1.1, 1.25, 1.4] });
      const rig: Rig = { F: p, T, t };
      cam = fl.shots[0].shot(rig);
      for (let i = 1; i < fl.shots.length; i++) { const s = fl.shots[i], x = ramp(t, s.t - s.x / 2, s.t + s.x / 2); if (x > 0) cam = mixCam(cam, s.shot(rig), x); }
      // arranque desde la cámara de la parada y llegada a la de la siguiente
      if (this.start) cam = mixCam(this.start, cam, ramp(t, 0, 0.9));
      const endCam = holdCam(k + 1, 0);
      cam = mixCam(cam, endCam, ramp(t, f.dur - 1.3, f.dur));
      speed = clamp((sp - 9) / 90, 0, 0.16) * (fl.blur ?? 1);
      // atardecer progresivo entre paradas
      look = mixLook(LOOKS[k], LOOKS[k + 1], ramp(u, 0.1, 0.9));
    } else {
      const h = HOLDS[6], p = holdPos(h), e = ramp(t, 0.8, 4.2), ph = this.time * 17;
      const lift = ramp(t, 0.5, 1.4), out = ramp(t, 1.2, 3.8);
      const fly = L(h.place, h.pos[0] + 0.5 * out, h.pos[1] + 0.6 * lift + 0.4 * out, h.pos[2] + 14 * out * out);
      pose = { ...IDLE_BASE, ...h.idle(t), x: lerp(p[0], fly[0], lift), y: lerp(p[1], fly[1], lift), z: lerp(p[2], fly[2], lift), yaw: h.place.yaw, open: ramp(t, 0.3, 0.9), raise: 0.1 + 0.75 * lift * Math.sin(ph), bend: 0.3 * lift * Math.cos(ph - 0.7), tuck: 0.9 * ramp(t, 1.0, 1.6), pitch: -0.3 * lift, lid: 0.95 };
      const c0 = holdCam(6, 0), eye = L(h.place, -5.4 + 1.2 * e, 5.4 + 0.25 * e, -4.3 + 12.5 * ramp(t, 0.4, 4.6) ** 1.6);
      cam = { eye, at: add(L(h.place, -5.4, 5.3, 2.0 + 14 * e), [0, 0, 0]), lens: lerp(c0.lens, 0.8, e), roll: 0 };
      focus = p; look = LOOKS[6]; shadow = 6;
      fade = ramp(t, 3.2, 4.8); flash = 0.35 * pulse(t, 3.0, 3.8, 3.9, 4.6); speed = 0.1 * e;
    }
    this.camNow = cam;
    // luces de interior: las más cercanas al punto de interés
    const rooms = ROOM_LIGHTS.map((l) => ({ ...l, d: Math.hypot(l.p[0] - focus[0], l.p[1] - focus[1], l.p[2] - focus[2]) })).sort((x, y) => x.d - y.d);
    for (const r of rooms) if (lights.length < 3 && r.d < r.r * 2.2) lights.push(r);
    return { time: this.time, cam: { p: cam.eye, t: cam.at, roll: cam.roll, lens: cam.lens }, pose, look, fade, flash, speed, focus, shadow, lights, sprites: this.sprites(focus, t) };
  }

  private sprites(focus: V3, t: number): number[] {
    const s: number[] = [], time = this.time;
    // motas de polvo y partículas en el aire junto a Fiona: dan profundidad y escala
    for (let i = 0; i < 46; i++) {
      const r = (n: number) => rnd(i * 7 + n), ph = r(1) * 6.28;
      const x = focus[0] + (r(2) - 0.5) * 6 + Math.sin(time * 0.3 + ph) * 0.3, y = focus[1] + (r(3) - 0.3) * 3 + Math.sin(time * 0.4 + ph) * 0.2, z = focus[2] + (r(4) - 0.5) * 6 + Math.cos(time * 0.25 + ph) * 0.3;
      s.push(x, y, z, 0.012 + r(5) * 0.02, 1, 0.92, 0.75, 0.35 + 0.3 * Math.sin(time + ph) ** 2, 1, 1, 0, 0);
    }
    // vapor de la tetera y de la piscina
    for (let i = 0; i < 7; i++) { const a = ((time * 0.35 + i / 7) % 1), p = L(HOME, -9.6 + Math.sin(i * 3 + time) * 0.04, 1.3 + a * 0.7, -6.45); s.push(p[0], p[1], p[2], 0.07 + a * 0.1, 1, 1, 1, 0.25 * (1 - a), 0, 0, i, 0); }
    for (let i = 0; i < 16; i++) { const a = ((time * 0.12 + i / 16) % 1), p = L(SPA, 3.5 + (i % 8) * 0.9, 0.45 + a * 1.2, -11 + (i % 3) * 2.4); s.push(p[0], p[1], p[2], 0.35 + a * 0.4, 1, 1, 1, 0.14 * (1 - a), 0, 0, i, 0); }
    void t;
    return s;
  }
}

const ROOM_LIGHTS: Light[] = [
  { p: L(HOME, -6.15, 1.7, -3.25), r: 5, c: [1.3, 0.85, 0.5] }, { p: L(OFFICE, 0, 26, -8), r: 13, c: [1.0, 1.1, 1.25] }, { p: L(GYM, 0, 5.4, -10), r: 15, c: [1.1, 1.1, 1.2] },
  { p: L(SPA, 2, 3.2, -7), r: 9, c: [1.4, 0.9, 0.5] }, { p: L(SPA, 6.5, 0.8, -8.5), r: 5, c: [0.2, 0.8, 0.85] }, { p: L(BANK, 0, 8.3, -10), r: 15, c: [1.5, 1.1, 0.65] },
  { p: L(HOME, 4.3, 6.5, -6.2), r: 4.5, c: [1.3, 1.1, 0.9] }, { p: L(HOME, -3.0, 5.4, -5.5), r: 6, c: [1.2, 0.8, 0.5] },
];

function mixCam(a: Cam, b: Cam, t: number): Cam {
  const m = (x: V3, y: V3): V3 => [lerp(x[0], y[0], t), lerp(x[1], y[1], t), lerp(x[2], y[2], t)];
  return { eye: m(a.eye, b.eye), at: m(a.at, b.at), lens: lerp(a.lens, b.lens, t), roll: lerp(a.roll, b.roll, t) };
}
