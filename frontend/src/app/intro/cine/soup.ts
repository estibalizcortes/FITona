import { Mesh, V3 } from '../../fiona-film/gl';

/**
 * Constructor de geometría con normales planas o suaves, sin dependencias. Cada vértice lleva (posición, normal, uv, color) como el resto del motor.
 * El material viaja en el uv: x = -1000 e y = código de material; para fachadas (código 7) el uv son metros a lo largo del muro y altura.
 */
export type Face = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
export type Over = Partial<Record<Face, { m?: number; c?: V3 }>>;
export const FACADE = 7;

interface Frame { x: number; y: number; z: number; yaw: number; c: number; s: number }

export class Soup {
  private readonly v: number[] = [];
  private readonly idx: number[] = [];
  private f: Frame = { x: 0, y: 0, z: 0, yaw: 0, c: 1, s: 0 };
  private readonly stack: Frame[] = [];

  /** Todo lo que se añada dentro se coloca en el mundo con este origen y giro (+z local → (sin, 0, cos)). */
  at(x: number, z: number, yaw: number, fn: () => void, y = 0): void {
    const o = this.tp([x, y, z]);
    this.stack.push(this.f);
    const a = this.f.yaw + yaw;
    this.f = { x: o[0], y: o[1], z: o[2], yaw: a, c: Math.cos(a), s: Math.sin(a) };
    fn();
    this.f = this.stack.pop()!;
  }

  private tp(l: V3): V3 { const f = this.f; return [f.x + f.c * l[0] + f.s * l[2], f.y + l[1], f.z - f.s * l[0] + f.c * l[2]]; }
  private tn(n: V3): V3 { const f = this.f; return [f.c * n[0] + f.s * n[2], n[1], -f.s * n[0] + f.c * n[2]]; }

  private quad(p: V3[], n: V3, col: V3, uv: [number, number][]): void {
    const base = this.v.length / 11, w = this.tn(n);
    p.forEach((q, i) => this.v.push(...this.tp(q), ...w, uv[i][0], uv[i][1], ...col));
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** Caja alineada con los ejes locales. `over` cambia material o color por cara (p. ej. la cara exterior de un muro). */
  box(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: V3, mat = 0, over: Over = {}): void {
    if (x1 - x0 < 1e-4 || y1 - y0 < 1e-4 || z1 - z0 < 1e-4) return;
    const Y0 = y0 + this.f.y, Y1 = y1 + this.f.y;
    const faces: [Face, V3[], V3, [number, number][]][] = [
      ['px', [[x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0]], [1, 0, 0], [[z0, Y0], [z1, Y0], [z1, Y1], [z0, Y1]]],
      ['nx', [[x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1]], [-1, 0, 0], [[z1, Y0], [z0, Y0], [z0, Y1], [z1, Y1]]],
      ['py', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, 1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]]],
      ['ny', [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], [0, -1, 0], [[0, 0], [0, 0], [0, 0], [0, 0]]],
      ['pz', [[x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1]], [0, 0, 1], [[x1, Y0], [x0, Y0], [x0, Y1], [x1, Y1]]],
      ['nz', [[x0, y0, z0], [x1, y0, z0], [x1, y1, z0], [x0, y1, z0]], [0, 0, -1], [[x0, Y0], [x1, Y0], [x1, Y1], [x0, Y1]]],
    ];
    for (const [name, p, n, uv] of faces) {
      const o = over[name], m = o?.m ?? mat, side = name !== 'py' && name !== 'ny';
      this.quad(p, n, o?.c ?? col, m === FACADE && side ? uv : uv.map(() => [-1000, m === FACADE ? 0 : m] as [number, number]));
    }
  }

  /** Cavidad: las caras miran hacia dentro (conductos). `open` lista las caras que se dejan sin cerrar. */
  cavity(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, col: V3, mat: number, open: Face[]): void {
    const F: [Face, V3[], V3][] = [
      ['nx', [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], [1, 0, 0]], ['px', [[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], [-1, 0, 0]],
      ['ny', [[x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0]], [0, 1, 0]], ['py', [[x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], [0, -1, 0]],
      ['nz', [[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], [0, 0, 1]], ['pz', [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], [0, 0, -1]],
    ];
    for (const [name, p, n] of F) if (!open.includes(name)) this.quad(p, n, col, p.map(() => [-1000, mat] as [number, number]));
  }

  /** Cilindro o cono entre dos puntos locales, con tapas. */
  tube(a: V3, b: V3, ra: number, rb: number, col: V3 | ((n: V3) => V3), mat = 0, seg = 12): void {
    const d: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], L = Math.hypot(...d) || 1, k: V3 = [d[0] / L, d[1] / L, d[2] / L];
    const t: V3 = Math.abs(k[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
    let u: V3 = [k[1] * t[2] - k[2] * t[1], k[2] * t[0] - k[0] * t[2], k[0] * t[1] - k[1] * t[0]];
    const ul = Math.hypot(...u); u = [u[0] / ul, u[1] / ul, u[2] / ul];
    const w: V3 = [k[1] * u[2] - k[2] * u[1], k[2] * u[0] - k[0] * u[2], k[0] * u[1] - k[1] * u[0]];
    const slope = (ra - rb) / L, base = this.v.length / 11, uvm = [-1000, mat];
    for (let i = 0; i <= seg; i++) {
      const th = (i / seg) * 6.2832, c = Math.cos(th), s = Math.sin(th);
      const r: V3 = [u[0] * c + w[0] * s, u[1] * c + w[1] * s, u[2] * c + w[2] * s];
      const n = this.tn(norm([r[0] + k[0] * slope, r[1] + k[1] * slope, r[2] + k[2] * slope])), cc = typeof col === 'function' ? col(r) : col;
      for (const [p, rad] of [[a, ra], [b, rb]] as const) this.v.push(...this.tp([p[0] + r[0] * rad, p[1] + r[1] * rad, p[2] + r[2] * rad]), ...n, uvm[0], uvm[1], ...cc);
    }
    for (let i = 0; i < seg; i++) { const q = base + i * 2; this.idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
    const cc = typeof col === 'function' ? col(k) : col;
    for (const [p, rad, sg] of [[a, ra, -1], [b, rb, 1]] as const) {
      if (rad <= 0) continue;
      const c0 = this.v.length / 11, n = this.tn([k[0] * sg, k[1] * sg, k[2] * sg]);
      this.v.push(...this.tp(p), ...n, uvm[0], uvm[1], ...cc);
      for (let i = 0; i <= seg; i++) {
        const th = (i / seg) * 6.2832, c = Math.cos(th), s = Math.sin(th);
        this.v.push(...this.tp([p[0] + (u[0] * c + w[0] * s) * rad, p[1] + (u[1] * c + w[1] * s) * rad, p[2] + (u[2] * c + w[2] * s) * rad]), ...n, uvm[0], uvm[1], ...cc);
      }
      for (let i = 0; i < seg; i++) this.idx.push(c0, c0 + 1 + i, c0 + 2 + i);
    }
  }

  /** Cilindro vertical. */
  cyl(x: number, y0: number, z: number, r: number, h: number, col: V3, mat = 0, seg = 12, r2 = r): void { this.tube([x, y0, z], [x, y0 + h, z], r, r2, col, mat, seg); }

  /** Elipsoide con normales suaves; `col` puede variar con la normal (follaje). */
  ball(x: number, y: number, z: number, rx: number, ry: number, rz: number, col: V3 | ((n: V3) => V3), mat = 0, nu = 10, nv = 6): void {
    const base = this.v.length / 11;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const th = (i / nu) * 6.2832, ph = (j / nv) * Math.PI, n: V3 = [Math.sin(ph) * Math.cos(th), Math.cos(ph), Math.sin(ph) * Math.sin(th)];
      const nn = this.tn(norm([n[0] / rx, n[1] / ry, n[2] / rz]));
      this.v.push(...this.tp([x + n[0] * rx, y + n[1] * ry, z + n[2] * rz]), ...nn, -1000, mat, ...(typeof col === 'function' ? col(n) : col));
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + nu + 1; this.idx.push(a, b, a + 1, a + 1, b, b + 1); }
  }

  build(gl: WebGL2RenderingContext): Mesh {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW);
    [3, 3, 2, 3].reduce((off, n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, 44, off * 4); return off + n; }, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: this.idx.length };
  }
}

const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
