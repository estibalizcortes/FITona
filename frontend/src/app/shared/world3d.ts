/**
 * Ciudad 3D de FITona en Canvas 2D (perspectiva propia, sin librerías ni WebGL): funciona en cualquier móvil y pesa muy poco.
 * Orden de pintado por profundidad; los edificios no se solapan, así que no hace falta z-buffer.
 */
export interface Place { id: string; name: string; emoji: string; color: string; roof: 'gable' | 'dome' | 'flat' | 'tower' }
export interface World {
  walkTo(id: string): void;
  turn(dir: -1 | 1): void;
  destroy(): void;
  /** Avanza y pinta un fotograma (lo usa el bucle; expuesto para las pruebas). */
  step(dt: number): void;
}
export interface WorldOptions {
  places: Place[];
  /** Hoja de sprites de Fiona (3×3, 418 px por celda), la misma de la cinemática. */
  sprite: CanvasImageSource;
  onNear(id: string | null): void;
  onSeed(count: number, total: number): void;
  still?: boolean;
}

type V = [number, number, number];
const { sin, cos, atan2, hypot, PI, min, max, abs } = Math;
const FRAMES = [0, 1, 2, 3, 4, 5, 6, 8, 7, 2, 1];
const RING = 18, PITCH = 0.55, CAM_BACK = 15, CAM_UP = 11.5;
const LIGHT: V = [-0.4, 0.8, -0.45];

const add = (a: V, b: V): V => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V, b: V) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const lerp = (a: V, b: V, t: number): V => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Aclara (k>1) u oscurece (k<1) un color #rrggbb. */
export function shade(hex: string, k: number): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.round(max(0, min(255, k <= 1 ? v * k : v + (255 - v) * (k - 1))));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

/** Posición de cada edificio: en círculo alrededor de la plaza, empezando al norte y mirando al centro. */
export function ringPosition(i: number, n: number): { x: number; z: number; angle: number } {
  const a = (i / n) * 2 * PI;
  const x = sin(a) * RING, z = cos(a) * RING;
  return { x, z, angle: atan2(-x, -z) };
}

/** Ángulo equivalente a «to» más cercano a «from» (para no dar la vuelta larga). */
export function nearest(from: number, to: number): number {
  return to + Math.round((from - to) / (2 * PI)) * 2 * PI;
}

export function createWorld(canvas: HTMLCanvasElement, o: WorldOptions): World {
  const g = canvas.getContext('2d', { alpha: false })!;
  const houses = o.places.map((p, i) => ({ ...p, ...ringPosition(i, o.places.length), h: p.roof === 'tower' ? 5.4 : p.roof === 'flat' ? 4.4 : 3.6 }));
  type House = (typeof houses)[number];
  const door = (h: House) => ({ x: h.x + sin(h.angle) * 4.8, z: h.z + cos(h.angle) * 4.8 });
  const trees = Array.from({ length: 60 }, (_, i) => {
    const a = i * 2.39996, r = i % 4 === 0 ? 11 + (i % 3) : 24 + (i % 7) * 1.4;
    return { x: sin(a) * r, z: cos(a) * r, s: 0.8 + (i % 4) * 0.16 };
  }).filter((t) => houses.every((h) => hypot(t.x - h.x, t.z - h.z) > 6
    // Los árboles interiores no tapan los caminos ni las puertas.
    && (hypot(t.x, t.z) > RING || abs(nearest(h.angle + PI, atan2(t.x, t.z)) - h.angle - PI) > 0.24)));
  const flowers = Array.from({ length: 130 }, (_, i) => ({ x: sin(i * 7.13) * (7 + (i % 23)), z: cos(i * 3.77) * (6 + (i % 27)), c: ['#ff86d0', '#ffd23f', '#ffffff', '#ff7b6b', '#b48cff'][i % 5] }));
  const seeds = Array.from({ length: 12 }, (_, i) => ({ x: sin(i * 2.1 + 0.4) * (7.5 + (i % 4) * 2.2), z: cos(i * 2.1 + 0.4) * (7.5 + (i % 4) * 2.2), got: false }));

  const fiona = { x: 0, z: -7, y: 0, hop: 0, face: 1, moving: false };
  let yaw = 0, yawTo = 0, time = 0, splash = 0, near: string | null = null, got = 0;
  let target: { x: number; z: number } | null = null;
  let stickX = 0, stickY = 0;
  const keys = new Set<string>();

  // ---------- cámara ----------
  let W = 0, H = 0, F = 1, cam: V = [0, 0, 0], R: V = [1, 0, 0], U: V = [0, 1, 0], Fw: V = [0, 0, 1];
  const toCam = (p: V): V => { const v = sub(p, cam); return [dot(v, R), dot(v, U), dot(v, Fw)]; };
  const scr = (c: V): [number, number] => [W / 2 + (F * c[0]) / c[2], H / 2 - (F * c[1]) / c[2]];

  /** Polígono 3D con recorte contra el plano cercano. */
  function poly(pts: V[], fill: string, stroke?: string): void {
    const c = pts.map(toCam), out: V[] = [];
    for (let i = 0; i < c.length; i++) {
      const a = c[i], b = c[(i + 1) % c.length];
      if (a[2] >= 1) out.push(a);
      if (a[2] >= 1 !== b[2] >= 1) out.push(lerp(a, b, (1 - a[2]) / (b[2] - a[2])));
    }
    if (out.length < 3) return;
    g.beginPath();
    out.forEach((p, i) => { const [x, y] = scr(p); if (i) g.lineTo(x, y); else g.moveTo(x, y); });
    g.closePath();
    g.fillStyle = fill;
    g.fill();
    if (stroke) { g.strokeStyle = stroke; g.lineWidth = 1.5; g.stroke(); }
  }
  const disc = (x: number, z: number, r: number, y: number, fill: string, n = 24) =>
    poly(Array.from({ length: n }, (_, i): V => [x + sin((i / n) * 2 * PI) * r, y, z + cos((i / n) * 2 * PI) * r]), fill);
  /** Cara de un sólido: se pinta solo si mira a la cámara, sombreada según su orientación. */
  function face(pts: V[], color: string, inside: V): boolean {
    let n = cross(sub(pts[1], pts[0]), sub(pts[2], pts[0]));
    const len = hypot(...n) || 1;
    n = [n[0] / len, n[1] / len, n[2] / len];
    if (dot(n, sub(pts[0], inside)) < 0) n = [-n[0], -n[1], -n[2]];
    if (dot(n, sub(cam, pts[0])) <= 0) return false;
    poly(pts, shade(color, 0.8 + 0.34 * max(0, dot(n, LIGHT))), shade(color, 0.62));
    return true;
  }
  /** Punto en pantalla y escala (px por unidad) o null si queda detrás. */
  function at(p: V): { x: number; y: number; k: number } | null {
    const c = toCam(p);
    if (c[2] < 1.5) return null;
    const [x, y] = scr(c);
    return { x, y, k: F / c[2] };
  }
  const circle = (x: number, y: number, r: number, fill: string) => { g.beginPath(); g.arc(x, y, r, 0, 2 * PI); g.fillStyle = fill; g.fill(); };
  const font = (px: number) => `800 ${px}px ui-rounded, Nunito, system-ui, sans-serif`;
  function text(s: string, x: number, y: number, px: number, color = '#2d2a3e'): void {
    g.font = font(px);
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = color; g.fillText(s, x, y);
  }

  // ---------- objetos ----------
  function house(h: House): void {
    const s = sin(h.angle), c = cos(h.angle);
    const P = (lx: number, y: number, lz: number): V => [h.x + lx * c + lz * s, y, h.z - lx * s + lz * c];
    /** Caja alineada con la casa; devuelve sus cuatro lados (0 = fachada) y cuáles se ven. */
    const box = (hw: number, y0: number, y1: number, hd: number, color: string) => {
      const mid = P(0, (y0 + y1) / 2, 0);
      const sides: [V, V][] = [[P(-hw, 0, hd), P(hw, 0, hd)], [P(hw, 0, hd), P(hw, 0, -hd)], [P(hw, 0, -hd), P(-hw, 0, -hd)], [P(-hw, 0, -hd), P(-hw, 0, hd)]];
      const seen = sides.map(([a, b]) => face([[a[0], y0, a[2]], [b[0], y0, b[2]], [b[0], y1, b[2]], [a[0], y1, a[2]]], color, mid));
      face([P(-hw, y1, hd), P(hw, y1, hd), P(hw, y1, -hd), P(-hw, y1, -hd)], color, mid);
      return { sides, seen };
    };
    box(3.3, 0, 0.35, 2.9, '#f4e3c1');
    const { sides, seen } = box(3, 0.35, h.h, 2.6, h.color);
    const quad = (i: number, u0: number, u1: number, y0: number, y1: number, fill: string) => {
      const [a, b] = sides[i];
      const p = (u: number, y: number): V => { const q = lerp(a, b, u); return [q[0], y, q[2]]; };
      poly([p(u0, y0), p(u1, y0), p(u1, y1), p(u0, y1)], fill, '#ffffff');
    };
    for (let i = 0; i < 4; i++) {
      if (!seen[i]) continue;
      if (i !== 0) {
        for (let y = 1.3; y + 0.9 < h.h; y += 1.5) for (const u of [0.12, 0.42, 0.72]) quad(i, u, u + 0.18, y, y + 0.9, '#bfeaff');
        continue;
      }
      for (let y = 3.2; y + 0.9 < h.h; y += 1.4) for (const u of [0.1, 0.41, 0.72]) quad(0, u, u + 0.18, y, y + 0.9, '#bfeaff');
      quad(0, 0.39, 0.61, 0.35, 2.2, '#8a5a3b');
      for (const u of [0.08, 0.7]) quad(0, u, u + 0.22, 0.8, 1.9, '#bfeaff');
      for (let k = 0; k < 6; k++) quad(0, 0.05 + k * 0.15, 0.2 + k * 0.15, 2.35, 2.8, k % 2 ? '#ffffff' : shade(h.color, 0.8));
    }
    let top = h.h;
    if (h.roof === 'gable') {
      const apex = P(0, h.h + 2.2, 0), mid = P(0, h.h, 0);
      const e: V[] = [P(-3.4, h.h, 3), P(3.4, h.h, 3), P(3.4, h.h, -3), P(-3.4, h.h, -3)];
      for (let i = 0; i < 4; i++) face([e[i], e[(i + 1) % 4], apex], '#e8604c', mid);
      top += 2.2;
    } else if (h.roof === 'tower') {
      box(1.4, h.h, h.h + 2, 1.4, '#fff1d6');
      const q = at(P(0, h.h + 1, 1.5));
      if (q && dot([s, 0, c], sub(cam, P(0, h.h + 1, 1.5))) > 0) {
        circle(q.x, q.y, q.k * 0.65, '#ffffff');
        g.strokeStyle = '#2d2a3e'; g.lineWidth = q.k * 0.12;
        g.beginPath(); g.moveTo(q.x, q.y - q.k * 0.45); g.lineTo(q.x, q.y); g.lineTo(q.x + q.k * 0.32, q.y); g.stroke();
      }
      top += 2;
    } else if (h.roof === 'dome') {
      const q = at(P(0, h.h, 0));
      if (q) {
        g.beginPath(); g.ellipse(q.x, q.y, q.k * 2.3, q.k * 2.2, 0, PI, 2 * PI);
        g.fillStyle = shade(h.color, 1.35); g.fill(); g.strokeStyle = shade(h.color, 0.6); g.stroke();
        circle(q.x - q.k * 0.8, q.y - q.k * 1.2, q.k * 0.3, '#ffffffaa');
      }
      top += 2.2;
    } else {
      box(3.2, h.h, h.h + 0.4, 2.8, h.color);
      for (const lx of [-1.8, 1.8]) { const q = at(P(lx, h.h + 0.9, 0)); if (q) circle(q.x, q.y, q.k * 0.55, '#6cc04a'); }
      top += 0.6;
    }
    const sign = at([h.x, top + 1.5 + (o.still ? 0 : sin(time * 2 + h.x) * 0.15), h.z]);
    if (!sign) return;
    const r = max(13, sign.k * 1.05);
    circle(sign.x, sign.y, r, '#ffffff');
    g.lineWidth = 3; g.strokeStyle = shade(h.color, 0.8); g.stroke();
    text(h.emoji, sign.x, sign.y + 1, r * 1.1);
    const px = max(11, min(17, sign.k * 0.6));
    g.font = font(px);
    const w = g.measureText(h.name).width + px;
    g.fillStyle = near === h.id ? '#fff3b0' : '#ffffffee';
    g.beginPath(); g.roundRect(sign.x - w / 2, sign.y + r + 3, w, px * 1.6, px); g.fill();
    text(h.name, sign.x, sign.y + r + 3 + px * 0.82, px);
  }

  function tree(t: { x: number; z: number; s: number }): void {
    const b = at([t.x, 0, t.z]);
    if (!b) return;
    const k = b.k * t.s;
    g.fillStyle = '#9b6a43';
    g.fillRect(b.x - k * 0.18, b.y - k * 1.3, k * 0.36, k * 1.3);
    circle(b.x, b.y - k * 1.9, k * 0.95, '#4fae3e');
    circle(b.x - k * 0.35, b.y - k * 2.25, k * 0.7, '#6cc04a');
    circle(b.x - k * 0.55, b.y - k * 2.45, k * 0.25, '#a6e07c');
  }

  function fountain(): void {
    disc(0, 0, 3, 0.5, '#cfc6b8');
    disc(0, 0, 2.5, 0.55, '#5cc8f2');
    const c = at([0, 0.55, 0]), top = at([0, 2.4, 0]);
    if (!c || !top) return;
    g.fillStyle = '#e8e0d2';
    g.fillRect(c.x - c.k * 0.25, top.y, c.k * 0.5, c.y - top.y);
    const n = splash > 0 ? 46 : 18;
    for (let i = 0; i < n; i++) {
      const t = (time * 0.9 + i / n) % 1, a = i * 2.4, r = t * (splash > 0 ? 3.2 : 1.9);
      const q = at([sin(a) * r, 2.4 + t * (1 - t) * (splash > 0 ? 9 : 4) - t * 1.7, cos(a) * r]);
      if (q) circle(q.x, q.y, max(1.5, q.k * 0.12), '#d4f3ff');
    }
  }

  function seed(s: { x: number; z: number }): void {
    const q = at([s.x, 0.8 + sin(time * 3 + s.x) * 0.15, s.z]);
    if (!q) return;
    const w = q.k * 0.45 * (0.35 + 0.65 * abs(cos(time * 2.4 + s.z)));
    g.beginPath(); g.ellipse(q.x, q.y, w, q.k * 0.5, 0, 0, 2 * PI);
    g.fillStyle = '#ffc800'; g.fill(); g.strokeStyle = '#c98f00'; g.lineWidth = 2; g.stroke();
    circle(q.x - w * 0.3, q.y - q.k * 0.18, q.k * 0.09, '#ffffff');
  }

  function bird(): void {
    const shadow = at([fiona.x, 0.08, fiona.z]);
    if (shadow) { g.beginPath(); g.ellipse(shadow.x, shadow.y, shadow.k * 0.9, shadow.k * 0.32, 0, 0, 2 * PI); g.fillStyle = '#00000030'; g.fill(); }
    const q = at([fiona.x, 1.9 + fiona.y + (o.still ? 0 : sin(time * 4) * 0.18), fiona.z]);
    if (!q) return;
    const frame = o.still ? 3 : FRAMES[Math.floor(time * (fiona.moving ? 18 : 8)) % FRAMES.length];
    const size = q.k * 3.4;
    g.save();
    g.translate(q.x, q.y);
    g.scale(fiona.face, 1);
    g.drawImage(o.sprite, (frame % 3) * 418, Math.floor(frame / 3) * 418, 418, frame === 5 ? 438 : 418, -size / 2, -size / 2, size, size);
    g.restore();
    if (fiona.hop > 0) text('💛', q.x + size * 0.3, q.y - size * 0.45 - (1 - fiona.hop) * 20, size * 0.22);
  }

  // ---------- fotograma ----------
  function update(dt: number): void {
    time += dt;
    splash = max(0, splash - dt);
    fiona.hop = max(0, fiona.hop - dt);
    fiona.y = sin(fiona.hop * PI) * 1.2;
    yaw += (yawTo - yaw) * min(1, dt * 7);
    const k = (...names: string[]) => (names.some((n) => keys.has(n)) ? 1 : 0);
    let ix = stickX + k('ArrowRight', 'd') - k('ArrowLeft', 'a');
    let iz = -stickY + k('ArrowUp', 'w') - k('ArrowDown', 's');
    let dx = 0, dz = 0;
    if (ix || iz) {
      target = null;
      const len = max(1, hypot(ix, iz));
      ix /= len; iz /= len;
      dx = ix * cos(yaw) + iz * sin(yaw);
      dz = -ix * sin(yaw) + iz * cos(yaw);
    } else if (target) {
      const l = hypot(target.x - fiona.x, target.z - fiona.z);
      if (l < 0.3) target = null;
      else { const reach = min(1, l / (10 * dt || 1)); dx = ((target.x - fiona.x) / l) * reach; dz = ((target.z - fiona.z) / l) * reach; }
    }
    fiona.moving = !!(dx || dz);
    if (fiona.moving) {
      const sx = dx * cos(yaw) - dz * sin(yaw);
      if (abs(sx) > 0.2) fiona.face = sx > 0 ? 1 : -1;
      fiona.x += dx * 10 * dt;
      fiona.z += dz * 10 * dt;
      // Colisiones: fuera de los edificios y de la fuente (se desliza por el contorno), y dentro de la ciudad.
      for (const [cx, cz, r] of [...houses.map((h) => [h.x, h.z, 3.9]), [0, 0, 3.4]]) {
        const l = hypot(fiona.x - cx, fiona.z - cz);
        if (l < r) {
          const nx = l ? (fiona.x - cx) / l : 1, nz = l ? (fiona.z - cz) / l : 0;
          fiona.x = cx + nx * r; fiona.z = cz + nz * r;
          if (target) { const turn = nx * dz - nz * dx >= 0 ? 1 : -1; fiona.x += -nz * turn * 8 * dt; fiona.z += nx * turn * 8 * dt; }
        }
      }
      const out = hypot(fiona.x, fiona.z);
      if (out > 30) { fiona.x *= 30 / out; fiona.z *= 30 / out; }
    }
    for (const s of seeds) if (!s.got && hypot(s.x - fiona.x, s.z - fiona.z) < 1.3) { s.got = true; o.onSeed(++got, seeds.length); }
    const n = houses.find((h) => { const d = door(h); return hypot(d.x - fiona.x, d.z - fiona.z) < 3.2; })?.id ?? null;
    if (n !== near) { near = n; o.onNear(n); }
  }

  function draw(): void {
    const dpr = min(globalThis.devicePixelRatio || 1, 2);
    W = canvas.clientWidth; H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    F = max(W, H * 0.7) * 0.92;
    const s = sin(yaw), c = cos(yaw), sp = sin(PITCH), cp = cos(PITCH);
    cam = [fiona.x - s * CAM_BACK, CAM_UP, fiona.z - c * CAM_BACK];
    R = [c, 0, -s]; U = [s * sp, cp, c * sp]; Fw = [s * cp, -sp, c * cp];
    const horizon = H / 2 - F * (sp / cp);
    const sky = g.createLinearGradient(0, 0, 0, max(1, horizon + 40));
    sky.addColorStop(0, '#8fd6ff'); sky.addColorStop(1, '#fff1d9');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    const wrap = (v: number, m: number) => ((v % m) + m) % m;
    for (let i = 0; i < 5; i++) {
      const x = wrap(i * 197 - yaw * F + time * 6, W + 160) - 80, y = horizon * 0.35 + (i % 3) * 14;
      circle(x, y, 17, '#ffffffdd'); circle(x + 18, y - 7, 21, '#ffffffdd'); circle(x + 38, y, 15, '#ffffffdd');
    }
    for (let i = 0; i < 5; i++) circle(i * W * 0.36 - wrap(yaw * 90, W * 0.36), horizon + W * 0.2, W * 0.24, '#b9e59a');
    g.fillStyle = '#9edb76'; g.fillRect(0, max(0, horizon), W, H);
    disc(0, 0, 33, 0, '#a9e183', 48);
    disc(0, 0, RING + 1.2, 0.01, '#f3dfb4', 48);
    disc(0, 0, RING - 1.2, 0.02, '#a9e183', 48);
    for (const h of houses) {
      const d = door(h), nx = cos(h.angle) * 1.1, nz = -sin(h.angle) * 1.1;
      poly([[nx, 0.03, nz], [d.x + nx, 0.03, d.z + nz], [d.x - nx, 0.03, d.z - nz], [-nx, 0.03, -nz]], '#f3dfb4');
      disc(d.x, d.z, 1.4, 0.04, near === h.id ? '#ffe066' : shade(h.color, 1.4), 16);
    }
    disc(0, 0, 7, 0.05, '#f7e8c6');
    disc(0, 0, 5.4, 0.06, '#efd9a6');
    for (const f of flowers) { const q = at([f.x, 0.1, f.z]); if (q && q.y < H + 5) circle(q.x, q.y, max(1, q.k * 0.13), f.c); }
    const items: { x: number; z: number; paint: () => void }[] = [
      ...houses.map((h) => ({ x: h.x, z: h.z, paint: () => house(h) })),
      ...trees.map((t) => ({ x: t.x, z: t.z, paint: () => tree(t) })),
      ...seeds.filter((x) => !x.got).map((x) => ({ x: x.x, z: x.z, paint: () => seed(x) })),
      { x: 0, z: 0, paint: fountain },
      { x: fiona.x, z: fiona.z, paint: bird },
    ];
    const depth = (p: { x: number; z: number }) => (p.x - cam[0]) * s + (p.z - cam[2]) * c;
    items.filter((i) => depth(i) > 2).sort((a, b) => depth(b) - depth(a)).forEach((i) => i.paint());
  }

  // ---------- controles ----------
  let start: { x: number; y: number; id: number } | null = null, dragged = false;
  const down = (e: PointerEvent) => {
    if (start) return;
    const r = canvas.getBoundingClientRect();
    start = { x: e.clientX - r.left, y: e.clientY - r.top, id: e.pointerId };
    dragged = false;
    canvas.setPointerCapture?.(e.pointerId);
    canvas.focus({ preventScroll: true });
  };
  const move = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    const r = canvas.getBoundingClientRect();
    const dx = e.clientX - r.left - start.x, dy = e.clientY - r.top - start.y, l = hypot(dx, dy);
    if (l > 12) dragged = true;
    if (dragged) { const k = 1 / max(50, l); stickX = dx * k; stickY = dy * k; }
  };
  const up = (e: PointerEvent) => {
    if (!start || e.pointerId !== start.id) return;
    if (!dragged && e.type === 'pointerup') tap(start.x, start.y);
    start = null; stickX = stickY = 0;
  };
  function tap(x: number, y: number): void {
    const b = at([fiona.x, 1.9, fiona.z]);
    if (b && hypot(b.x - x, b.y - y) < b.k * 1.4) { fiona.hop = 1; return; }
    const f = at([0, 1.5, 0]);
    if (f && hypot(f.x - x, f.y - y) < f.k * 2.6) { splash = 2.5; return; }
    for (const h of houses) {
      const q = at([h.x, h.h * 0.8, h.z]);
      if (q && hypot(q.x - x, q.y - y) < q.k * 3.2) { target = door(h); return; }
    }
    // Rayo desde la cámara hasta el suelo.
    const xr = (x - W / 2) / F, yu = -(y - H / 2) / F;
    const d = add(add([R[0] * xr, 0, R[2] * xr], [U[0] * yu, U[1] * yu, U[2] * yu]), Fw);
    if (d[1] < -0.02) { const t = -cam[1] / d[1]; target = { x: cam[0] + d[0] * t, z: cam[2] + d[2] * t }; }
  }
  const key = (e: KeyboardEvent) => {
    const name = e.key.length === 1 ? e.key.toLowerCase() : e.key;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd'].includes(name)) return;
    e.preventDefault();
    if (e.type === 'keydown') keys.add(name); else keys.delete(name);
  };
  const blur = () => keys.clear();
  const events: [string, EventListener][] = [['pointerdown', down as EventListener], ['pointermove', move as EventListener], ['pointerup', up as EventListener],
    ['pointercancel', up as EventListener], ['keydown', key as EventListener], ['keyup', key as EventListener], ['blur', blur]];
  for (const [n, f] of events) canvas.addEventListener(n, f);

  let raf = 0, last = 0;
  const step = (dt: number) => { update(dt); draw(); };
  const loop = (t: number) => { step(min(0.05, last ? (t - last) / 1000 : 0.016)); last = t; raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);

  return {
    step,
    walkTo(id) {
      const h = houses.find((x) => x.id === id);
      if (h) { target = door(h); yawTo = nearest(yaw, atan2(h.x - fiona.x, h.z - fiona.z)); }
    },
    turn(dir) { yawTo += (dir * PI) / 4; },
    destroy() {
      cancelAnimationFrame(raf);
      for (const [n, f] of events) canvas.removeEventListener(n, f);
    },
  };
}
