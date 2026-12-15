import { Geo, M4, Mesh, RX, RY, RZ, S, T, Uniform, V3, apply, ball, chain, clamp, hex, instanced, lerp, mul, ramp } from './gl';

/** Postura completa de Fiona. Todo son números para poder fundir cualquier postura con cualquier otra. */
export interface Pose {
  x: number; y: number; z: number; yaw: number; pitch: number; roll: number; size: number;
  /** Cabeza: giro, cabeceo y ladeo. */
  hy: number; hp: number; hr: number;
  /** Alas: despliegue (0 plegadas – 1 abiertas), elevación, batido y retraso de la punta. Cola: apertura. */
  open: number; raise: number; flap: number; bend: number; tail: number;
  /** Saludo con un ala: cuánto y a qué altura. */
  wave: number; waveA: number;
  /** Ojos: párpado (0 cerrado – 1 abierto), sonrisa, mirada y pupila. Pico: apertura. */
  lid: number; happy: number; gx: number; gy: number; pupil: number; jaw: number;
  /** Estirar/encoger y recoger las patas. */
  sq: number; tuck: number;
}
export const REST: Pose = {
  x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, size: 1, hy: 0, hp: 0, hr: 0, open: 0, raise: 0, flap: 0, bend: 0, tail: 0.1, wave: 0, waveA: 0,
  lid: 0.9, happy: 0, gx: 0, gy: 0, pupil: 0.3, jaw: 0, sq: 1, tuck: 0,
};
export function blend(a: Pose, b: Pose, t: number): Pose {
  const o = { ...b };
  for (const k in o) o[k as keyof Pose] = lerp(a[k as keyof Pose], b[k as keyof Pose], t);
  return o;
}

export interface Part { mesh: Mesh; m: M4; u: Record<string, Uniform> }

const MAX = 240, FLOATS = 22;
const C = {
  green: hex('#3f9440'), greenLight: hex('#6fb54e'), deep: hex('#256b45'), blue: hex('#2f7fd6'), bronze: hex('#8f7d30'), gold: hex('#cdb55c'),
  teal: hex('#1f6f78'), red: hex('#e0413b'), slate: hex('#4a6285'), slateLight: hex('#7391ba'), dark: hex('#33426a'), dark2: hex('#5069a0'), orange: hex('#f09a68'),
};

/** Fiona en 3D: una Pionus senilis con los colores y proporciones de `shared/fiona.ts`. Plumas, alas y cola son instancias de una sola pluma. */
export class Fiona3D {
  readonly feather: Mesh;
  readonly buffer: WebGLBuffer;
  readonly data = new Float32Array(MAX * FLOATS);
  count = 0;
  parts: Part[] = [];
  /** Centro de la cabeza en el mundo (encuadres y toques). */
  head: V3 = [0, 1.3, 0];
  private readonly body: Mesh;
  private readonly skull: Mesh;
  private readonly eye: Mesh;
  private readonly beakTop: Mesh;
  private readonly beakLow: Mesh;
  private readonly foot: Mesh;

  constructor(private readonly gl: WebGL2RenderingContext) {
    const id = S(1), white: V3 = [1, 1, 1];
    this.feather = new Geo().add((u, v) => {
      const w = 0.17 * Math.pow(Math.min(1, v * 4 + 0.02), 0.6) * Math.sqrt(Math.max(0, 1 - Math.pow(v, 5))), x = (u - 0.5) * 2 * w;
      return [x, -v, 0.1 * v * v - 1.6 * x * x];
    }, id, white, 6, 12).build(gl);
    this.buffer = instanced(gl, this.feather, [4, 4, 4, 4, 3, 3], MAX);
    const sphere = ball();
    this.body = new Geo().add((u, v) => { const p = sphere(u, v), k = 1 - 0.13 * p[1] * p[1] * Math.sign(p[1]) - 0.06 * p[1]; return [p[0] * k, p[1], p[2] * k]; }, id, white, 48, 36).build(gl);
    this.skull = new Geo().add(sphere, id, white, 48, 36).build(gl);
    this.eye = new Geo().add((u, v) => [Math.cos(u * 6.2832) * v, Math.sin(u * 6.2832) * v, 0.5 * Math.pow(1 - v * v, 0.75)], id, white, 40, 16).build(gl);

    // Pico: gancho que avanza y se curva hacia abajo. Cera rosada con los orificios nasales.
    const hook = (len: number, drop: number, bend: number, wide: number) => (u: number, v: number): V3 => {
      const a = v * bend, r = Math.pow(1 - v, 0.62) * 0.985 + 0.015, th = u * 6.2832;
      const ny = Math.cos(a) * Math.sin(th) * r * 0.21, nz = Math.sin(a) * Math.sin(th) * r * 0.21;
      return [Math.cos(th) * r * wide, -drop * (1 - Math.cos(a)) + ny, len * Math.sin(a) + nz];
    };
    const horn = (p: V3): V3 => { const t = clamp(-p[1] * 2.3 + 0.05); return [lerp(0.80, 0.62, t), lerp(0.78, 0.50, t), lerp(0.42, 0.11, t)]; };
    this.beakTop = new Geo().add(hook(0.34, 0.27, 2.15, 0.29), id, horn, 24, 22)
      .add(sphere, chain(T(0, 0.17, -0.02), RX(0.5), S(0.25, 0.1, 0.16)), hex('#e6a196'), 20, 12)
      .add(sphere, chain(T(0.1, 0.2, 0.12), S(0.034, 0.028, 0.022)), hex('#6f3532'), 10, 8)
      .add(sphere, chain(T(-0.1, 0.2, 0.12), S(0.034, 0.028, 0.022)), hex('#6f3532'), 10, 8).build(gl);
    this.beakLow = new Geo().add(hook(0.22, 0.2, 1.5, 0.19), id, hex('#d8bd4c'), 18, 12)
      .add(sphere, chain(T(0, 0.06, 0.06), S(0.12, 0.05, 0.13)), hex('#c85f62'), 12, 8).build(gl);

    const foot = new Geo().add(sphere, chain(T(0, 0.05, 0), S(0.17, 0.2, 0.18)), C.orange, 14, 10);
    for (const a of [-0.45, 0, 0.45, Math.PI]) {
      foot.add(sphere, chain(RY(a), T(0, -0.08, 0.2), S(0.085, 0.07, 0.2)), C.orange, 12, 8);
      foot.add(sphere, chain(RY(a), T(0, -0.1, 0.4), RX(0.5), S(0.04, 0.04, 0.09)), hex('#3b3744'), 8, 6);
    }
    this.foot = foot.build(gl);
  }

  private put(m: M4, a: V3, b: V3): void {
    if (this.count >= MAX) return;
    const at = this.count++ * FLOATS;
    this.data.set(m, at); this.data.set(a, at + 16); this.data.set(b, at + 19);
  }

  private wing(root: M4, side: number, p: Pose): void {
    const greet = side < 0 ? p.wave : 0, o = Math.max(p.open, greet * 0.9), raise = lerp(p.raise, p.waveA, greet);
    const base = chain(root, S(side, 1, 1), T(lerp(0.93, 0.74, o), lerp(0.5, 0.42, o), lerp(0.34, -0.12, o)), RY(lerp(1.22, 0.05, o) + p.flap * o), RZ(raise * o + lerp(0.12, 0, o)), RX(lerp(-0.1, 0, o)));
    // Punto del brazo y giro local según s (0 hombro – 1 punta); la punta se retrasa con `bend`.
    const arm = (s: number, up: number, z: number): M4 => {
      const x = lerp(0.62 * s, 1.95 * s, o), y = lerp(0.1 * Math.sin(s * 3.1), 0.34 * Math.sin(s * 2.5), o) + up;
      return mul(T(x, y, z - p.bend * s * s * 0.7 * o), RY(p.bend * s * 0.85 * o));
    };
    const row = (n: number, from: number, to: number, len: (s: number) => number, width: number, up: number, z: number, a: V3, b: V3) => {
      for (let i = 0; i < n; i++) {
        const s = lerp(from, to, i / (n - 1)), k = (i / n) * 0.05 * (1 - o * 0.6);
        const angle = lerp(0.02 + 0.2 * s, 0.06 + Math.pow(s, 1.7) * 1.35, o);
        this.put(chain(base, arm(s, up, z + k * Math.sign(z || 1)), RZ(angle), RY(0.16), S(width * lerp(0.82, 1.15, o), len(s), 1)), a, b);
      }
    };
    const flight = (s: number) => (1.02 + 0.5 * ramp(s, 0.2, 0.85) - 0.16 * ramp(s, 0.88, 1)) * lerp(0.93, 1, o);
    row(16, 0, 1, flight, 1.12, 0, 0, C.deep, C.blue);
    for (const z of [0.05, -0.05]) {
      row(12, 0, 0.98, (s) => flight(s) * 0.62, 1.15, 0.03, z, C.green, C.greenLight);
      row(10, 0, 0.9, (s) => flight(s) * 0.38, 1.15, 0.05, z * 1.9, C.bronze, C.gold);
      row(8, 0, 0.82, (s) => flight(s) * 0.22, 1.1, 0.07, z * 2.6, C.bronze, C.gold);
    }
  }

  update(p: Pose, sunrise: number): void {
    this.count = 0;
    const w = 1 / Math.sqrt(p.sq);
    const root = chain(T(p.x, p.y, p.z), RY(p.yaw), RZ(p.roll), RX(p.pitch), S(p.size * w, p.size * p.sq, p.size * w));
    const head = chain(root, T(0, 0.74, 0.02), RY(p.hy), RX(p.hp), RZ(p.hr), T(0, 0.52, 0.06));
    this.head = apply(head, [0, 0, 0]);

    for (const side of [1, -1]) this.wing(root, side, p);
    for (let i = 0; i < 9; i++) {
      const f = i / 4 - 1;
      this.put(chain(root, T(f * 0.12, -0.66, -0.52 - Math.abs(f) * 0.03 - i * 0.002), RX(0.5 - p.tuck * 0.35), RZ(f * lerp(0.1, 0.62, p.tail)), S(1.15, 1.32 - Math.abs(f) * 0.16, 1)), C.deep, C.teal);
    }
    for (let i = 0; i < 6; i++) {
      const f = i / 2.5 - 1;
      this.put(chain(root, T(f * 0.16, -0.76, -0.4), RX(0.36 - p.tuck * 0.3), RZ(f * lerp(0.16, 0.55, p.tail)), S(1.2, 0.72, 1)), C.red, C.red);
    }
    // Gola de plumón: une cabeza y cuerpo; y un penacho suave en la nuca.
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * 6.2832;
      this.put(chain(root, T(Math.sin(a) * 0.5, 0.78, Math.cos(a) * 0.46 + 0.02), RY(a), RX(-0.62), RZ((i % 2) * 0.1 - 0.05), S(1.25, 0.4 + (i % 3) * 0.04, 1)), Math.cos(a) > 0.4 ? C.slate : C.dark, Math.cos(a) > 0.4 ? C.slateLight : C.dark2);
    }
    for (let i = 0; i < 7; i++) {
      const f = i / 3 - 1;
      this.put(chain(head, RY(Math.PI + f * 0.75), T(0, 0.34 - Math.abs(f) * 0.16, 0.78), RX(-0.34), S(1.25, 0.48, 1)), C.dark, C.dark2);
    }

    const plain = { uMat: 0, uSpec: 0.35 };
    const eyeU = { uMat: 4, uP: [p.lid, p.gx, p.gy, p.pupil], uQ: [p.happy, sunrise, 0, 0] };
    const eye = (s: number) => chain(head, RY(s * 0.62), RX(-0.02), T(0, 0.03, 0.775), S(0.365));
    const leg = (s: number) => chain(root, T(s * 0.36, -0.98 + p.tuck * 0.12, 0.2 - p.tuck * 0.3), RX(p.tuck * 1.3), RY(s * 0.2));
    this.parts = [
      { mesh: this.body, m: mul(root, S(0.97, 1.03, 0.9)), u: { uMat: 2 } },
      { mesh: this.skull, m: mul(head, S(0.92, 0.89, 0.88)), u: { uMat: 1 } },
      { mesh: this.eye, m: eye(1), u: eyeU },
      { mesh: this.eye, m: eye(-1), u: eyeU },
      { mesh: this.beakTop, m: chain(head, T(0, -0.24, 0.8), RX(-p.jaw * 0.12), S(1.12)), u: plain },
      { mesh: this.beakLow, m: chain(head, T(0, -0.37, 0.76), RX(p.jaw * 0.75 + 0.1), S(1.1)), u: plain },
      { mesh: this.foot, m: leg(1), u: plain },
      { mesh: this.foot, m: leg(-1), u: plain },
    ];
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.data, 0, this.count * FLOATS);
  }
}
