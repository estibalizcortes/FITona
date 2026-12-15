/** Utilidades mínimas de WebGL2 para la intro: matrices, geometría paramétrica y programas. Sin dependencias: unos pocos kB en lugar de una librería 3D. */
export type V3 = [number, number, number];
export type M4 = Float32Array<ArrayBuffer>;

export const clamp = (x: number, a = 0, b = 1): number => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mix3 = (a: V3, b: V3, t: number): V3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
/** Rampa suave entre a y b (derivadas nulas en los extremos). */
export const ramp = (x: number, a: number, b: number): number => { const t = clamp((x - a) / (b - a)); return t * t * t * (t * (6 * t - 15) + 10); };
/** Sube de 0 a 1 entre a y b, y vuelve a 0 entre c y d. */
export const pulse = (x: number, a: number, b: number, c: number, d: number): number => ramp(x, a, b) * (1 - ramp(x, c, d));
/** Pseudoaleatorio determinista: la misma semilla da siempre el mismo decorado. */
export const rnd = (n: number): number => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const norm = (a: V3): V3 => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
/** Color #rrggbb a lineal (la iluminación se calcula en lineal). */
export const hex = (h: string): V3 => [1, 3, 5].map((i) => Math.pow(parseInt(h.slice(i, i + 2), 16) / 255, 2.2)) as V3;

/** Las matrices salen de un anillo reutilizable: sin basura por fotograma. No guardar una entre fotogramas (usar `keep`). */
const POOL: M4[] = Array.from({ length: 4096 }, () => new Float32Array(16));
let poolAt = 0;
const next = (): M4 => POOL[(poolAt = (poolAt + 1) & 4095)];
export const keep = (m: M4): M4 => new Float32Array(m);

export function mul(a: M4, b: M4): M4 {
  const o = next();
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) {
    o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  }
  return o;
}
export const chain = (...ms: M4[]): M4 => ms.reduce(mul);
function mat(...v: number[]): M4 { const o = next(); o.set(v); return o; }
export const T = (x: number, y: number, z: number): M4 => mat(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1);
export const S = (x: number, y = x, z = x): M4 => mat(x, 0, 0, 0, 0, y, 0, 0, 0, 0, z, 0, 0, 0, 0, 1);
export const RX = (a: number): M4 => { const c = Math.cos(a), s = Math.sin(a); return mat(1, 0, 0, 0, 0, c, s, 0, 0, -s, c, 0, 0, 0, 0, 1); };
export const RY = (a: number): M4 => { const c = Math.cos(a), s = Math.sin(a); return mat(c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, 0, 0, 0, 1); };
export const RZ = (a: number): M4 => { const c = Math.cos(a), s = Math.sin(a); return mat(c, s, 0, 0, -s, c, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1); };
export const apply = (m: M4, p: V3): V3 => [0, 1, 2].map((i) => m[i] * p[0] + m[4 + i] * p[1] + m[8 + i] * p[2] + m[12 + i]) as V3;
export function perspective(tanY: number, aspect: number, near: number, far: number): M4 {
  return mat(1 / (tanY * aspect), 0, 0, 0, 0, 1 / tanY, 0, 0, 0, 0, (far + near) / (near - far), -1, 0, 0, (2 * far * near) / (near - far), 0);
}
export const ortho = (r: number, near: number, far: number): M4 => mat(1 / r, 0, 0, 0, 0, 1 / r, 0, 0, 0, 0, 2 / (near - far), 0, 0, 0, (far + near) / (near - far), 1);
/** Vista y ejes de la cámara (derecha, arriba, adelante). */
export function lookAt(eye: V3, at: V3, roll = 0): { view: M4; r: V3; u: V3; f: V3 } {
  const f = norm(sub(at, eye));
  let r = norm(cross(f, Math.abs(f[1]) > 0.999 ? [0, 0, 1] : [0, 1, 0]));
  let u = cross(r, f);
  const c = Math.cos(roll), s = Math.sin(roll);
  [r, u] = [[0, 1, 2].map((i) => r[i] * c + u[i] * s) as V3, [0, 1, 2].map((i) => u[i] * c - r[i] * s) as V3];
  return { view: mat(r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1), r, u, f };
}

// ---------- Geometría ----------

export type Surf = (u: number, v: number) => V3;
const P = Math.PI;
const spow = (x: number, e: number): number => Math.sign(x) * Math.pow(Math.abs(x), e);
/** Esfera (e = 1) o caja redondeada (e < 1). */
export const ball = (e = 1): Surf => (u, v) => {
  const a = u * 2 * P, b = v * P;
  return [spow(Math.sin(b), e) * spow(Math.cos(a), e), spow(Math.cos(b), e), spow(Math.sin(b), e) * spow(Math.sin(a), e)];
};
/** Sólido de revolución a partir de un perfil [radio, altura]. */
export const lathe = (...pts: [number, number][]): Surf => (u, v) => {
  const x = v * (pts.length - 1), i = Math.min(pts.length - 2, Math.floor(x)), t = x - i;
  const r = lerp(pts[i][0], pts[i + 1][0], t), y = lerp(pts[i][1], pts[i + 1][1], t);
  return [Math.cos(u * 2 * P) * r, y, Math.sin(u * 2 * P) * r];
};
export const torus = (R: number, r: number, arc = 1): Surf => (u, v) => {
  const a = u * 2 * P * arc, b = v * 2 * P;
  return [(R + r * Math.cos(b)) * Math.cos(a), (R + r * Math.cos(b)) * Math.sin(a), r * Math.sin(b)];
};
/** Tubo que sigue una curva, con radio variable. */
export const tube = (path: (t: number) => V3, radius: (t: number) => number): Surf => (u, v) => {
  const c = path(v), d = norm(sub(path(v + 0.01), path(v - 0.01)));
  const x = norm(cross(d, [0.02, 0.1, 1])), y = cross(x, d), a = u * 2 * P, r = radius(v);
  return [0, 1, 2].map((i) => c[i] + (x[i] * Math.cos(a) + y[i] * Math.sin(a)) * r) as V3;
};

const STRIDE = 11;
/** Acumula superficies con color por vértice en una sola malla (un decorado entero = una llamada de dibujo). */
export class Geo {
  private readonly v: number[] = [];
  private readonly idx: number[] = [];

  add(f: Surf, m: M4, color: V3 | ((p: V3) => V3), nu = 20, nv = 14): this {
    const base = this.v.length / STRIDE, e = 1e-3;
    const pts: V3[] = [], ns: V3[] = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const u = i / nu, v = j / nv, cu = clamp(u, e, 1 - e), cv = clamp(v, e, 1 - e);
      const at = (a: number, b: number) => apply(m, f(a, b));
      pts.push(at(u, v));
      ns.push(norm(cross(sub(at(cu + e, cv), at(cu - e, cv)), sub(at(cu, cv + e), at(cu, cv - e)))));
    }
    // Orientación: hacia fuera respecto al centro de la pieza.
    const mid = pts.reduce<V3>((a, p) => add(a, [p[0] / pts.length, p[1] / pts.length, p[2] / pts.length]), [0, 0, 0]);
    const sign = pts.reduce((s, p, i) => s + dot(sub(p, mid), ns[i]), 0) < 0 ? -1 : 1;
    pts.forEach((p, i) => {
      const c = typeof color === 'function' ? color(p) : color;
      this.v.push(...p, ...(ns[i].map((x) => x * sign) as V3), (i % (nu + 1)) / nu, Math.floor(i / (nu + 1)) / nv, ...c);
    });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, b = a + nu + 1;
      this.idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
    return this;
  }

  build(gl: WebGL2RenderingContext): Mesh {
    const vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(this.v), gl.STATIC_DRAW);
    [3, 3, 2, 3].reduce((off, n, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, n, gl.FLOAT, false, STRIDE * 4, off * 4);
      return off + n;
    }, 0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(this.idx), gl.STATIC_DRAW);
    gl.bindVertexArray(null);
    return { vao, count: this.idx.length };
  }
}
export interface Mesh { vao: WebGLVertexArrayObject; count: number }

/** Añade a una malla atributos por instancia (a partir de la posición 4) y devuelve su búfer dinámico. */
export function instanced(gl: WebGL2RenderingContext, mesh: Mesh, sizes: number[], max: number): WebGLBuffer {
  const buf = gl.createBuffer()!, stride = sizes.reduce((a, b) => a + b, 0);
  gl.bindVertexArray(mesh.vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, buf);
  gl.bufferData(gl.ARRAY_BUFFER, max * stride * 4, gl.DYNAMIC_DRAW);
  sizes.reduce((off, n, i) => {
    gl.enableVertexAttribArray(4 + i);
    gl.vertexAttribPointer(4 + i, n, gl.FLOAT, false, stride * 4, off * 4);
    gl.vertexAttribDivisor(4 + i, 1);
    return off + n;
  }, 0);
  gl.bindVertexArray(null);
  return buf;
}

export type Uniform = number | readonly number[] | Float32Array;
export class Program {
  private readonly p: WebGLProgram;
  private readonly loc = new Map<string, WebGLUniformLocation | null>();

  constructor(private readonly gl: WebGL2RenderingContext, vs: string, fs: string, defines = '') {
    this.p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, `#version 300 es\nprecision highp float;\nprecision highp sampler2DShadow;\n${defines}\n${src}`);
      gl.compileShader(s);
      gl.attachShader(this.p, s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(s) ?? 'shader');
    }
    gl.linkProgram(this.p);
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(this.p) ?? 'link');
  }

  use(u: Record<string, Uniform> = {}): this { this.gl.useProgram(this.p); return this.set(u); }

  /** Los samplers empiezan por «t» y reciben la unidad de textura. */
  set(u: Record<string, Uniform>): this {
    const gl = this.gl;
    for (const k in u) {
      let l = this.loc.get(k);
      if (l === undefined) this.loc.set(k, (l = gl.getUniformLocation(this.p, k)));
      if (!l) continue;
      const v = u[k];
      if (typeof v === 'number') { if (k.startsWith('t')) gl.uniform1i(l, v); else gl.uniform1f(l, v); }
      else if (v.length === 16) gl.uniformMatrix4fv(l, false, v);
      else if (v.length === 4) gl.uniform4fv(l, v);
      else if (v.length === 3) gl.uniform3fv(l, v);
      else gl.uniform2fv(l, v);
    }
    return this;
  }
}

// ---------- Texturas generadas (nada que descargar) ----------

/** Ruido fractal en mosaico, 0–1. */
function tileNoise(n: number, oct: number): Float32Array {
  const out = new Float32Array(n * n);
  let amp = 0.5, total = 0;
  for (let o = 0, f = 4; o < oct; o++, f *= 2, amp /= 2) {
    total += amp;
    const grid = Float32Array.from({ length: f * f }, (_, i) => rnd(i + o * 977));
    const h = (x: number, y: number) => grid[(x % f) + (y % f) * f];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const fx = (x / n) * f, fy = (y / n) * f, ix = Math.floor(fx), iy = Math.floor(fy);
      const sx = ramp(fx - ix, 0, 1), sy = ramp(fy - iy, 0, 1);
      out[y * n + x] += amp * lerp(lerp(h(ix, iy), h(ix + 1, iy), sx), lerp(h(ix, iy + 1), h(ix + 1, iy + 1), sx), sy);
    }
  }
  return out.map((v) => v / total);
}

function texture(gl: WebGL2RenderingContext, n: number, data: Uint8Array<ArrayBuffer>, repeat: boolean): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, n, n, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  const w = repeat ? gl.REPEAT : gl.CLAMP_TO_EDGE;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, w);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, w);
  return t;
}

/** `noise`: pendiente (RG) y altura (B). `puff`: copo de nube con normales (RG) y densidad (A). */
export function cloudTextures(gl: WebGL2RenderingContext): { noise: WebGLTexture; puff: WebGLTexture } {
  const n = 256, h = tileNoise(n, 5), a = new Uint8Array(n * n * 4), b = new Uint8Array(n * n * 4);
  const at = (x: number, y: number) => h[((y + n) % n) * n + ((x + n) % n)];
  const body = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const r = Math.hypot(x / n - 0.5, y / n - 0.5) * 2, i = y * n + x;
    body[i] = clamp(1 - r) * 0.9 + (h[i] - 0.5) * 1.5 * clamp(1.6 - r * 1.6);
  }
  const bd = (x: number, y: number) => body[clamp(y, 0, n - 1) * n + clamp(x, 0, n - 1)];
  const byte = (v: number) => clamp(128 + v * 127, 0, 255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, r = Math.hypot(x / n - 0.5, y / n - 0.5) * 2;
    a.set([byte((at(x + 2, y) - at(x - 2, y)) * 5), byte((at(x, y + 2) - at(x, y - 2)) * 5), h[i] * 255, 255], i * 4);
    const nx = (bd(x - 4, y) - bd(x + 4, y)) * 2.2 + (x / n - 0.5) * 0.7, ny = (bd(x, y - 4) - bd(x, y + 4)) * 2.2 + (y / n - 0.5) * 0.7;
    b.set([byte(nx), byte(ny), 255, ramp(body[i], 0.06, 0.62) * ramp(1 - r, 0, 0.35) * 255], i * 4);
  }
  return { noise: texture(gl, n, a, true), puff: texture(gl, n, b, false) };
}
