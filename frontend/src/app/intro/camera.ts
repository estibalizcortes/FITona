/** Matemáticas de la cámara de la intro: curvas Catmull-Rom (posición y mirada) y mapeo progreso → escena. Sin dependencias. */
export type V3 = [number, number, number];

export const SCENE_COUNT = 8;

const cr = (a: number, b: number, c: number, d: number, t: number): number =>
  0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);

/** Catmull-Rom uniforme que pasa por todos los puntos; `p` en 0..1 recorre la curva entera (extremos duplicados). */
export function catmull(pts: V3[], p: number): V3 {
  const n = pts.length - 1;
  const x = Math.min(Math.max(p, 0), 1) * n;
  const i = Math.min(Math.floor(x), n - 1);
  const t = x - i;
  const at = (k: number) => pts[Math.min(Math.max(k, 0), n)];
  const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
  return [cr(a[0], b[0], c[0], d[0], t), cr(a[1], b[1], c[1], d[1], t), cr(a[2], b[2], c[2], d[2], t)];
}

/** Progreso (0..1) en el que está centrada la escena `i`. */
export const sceneProgress = (i: number): number => i / (SCENE_COUNT - 1);

/** Escena más cercana a un progreso. */
export const sceneAt = (p: number): number => Math.min(SCENE_COUNT - 1, Math.max(0, Math.round(p * (SCENE_COUNT - 1))));

/** Opacidad del texto de la escena `i`: 1 cerca de su centro, 0 al alejarse; sincronizada con el progreso. */
export function textAlpha(p: number, i: number): number {
  const d = Math.abs(p * (SCENE_COUNT - 1) - i);
  return Math.min(1, Math.max(0, 1 - (d - 0.12) / 0.4));
}

export const smoother = (t: number): number => { const x = Math.min(Math.max(t, 0), 1); return x * x * x * (x * (x * 6 - 15) + 10); };

/** Trayectoria de la cámara (una posición por escena) y de la mirada (hacia dónde apunta en cada escena). */
export const CAMERA_PATH: V3[] = Array.from({ length: SCENE_COUNT }, (_, i): V3 => [Math.sin(i * 1.2) * 3.5, 0.8 * Math.cos(i * 0.9), i * 18]);
export const LOOK_PATH: V3[] = CAMERA_PATH.map((c, i): V3 => [c[0] + Math.cos(i * 1.6) * 5, c[1] + Math.sin(i * 1.1) * 1.4, c[2] + 14]);
