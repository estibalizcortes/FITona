import { isoOf } from './format';

export type SType = 'RUN' | 'STRENGTH' | 'BACHATA' | 'WALK' | 'CUSTOM';
export type SStatus = 'PLANNED' | 'DONE' | 'CANCELLED' | 'REST';
export interface SSet { exercise: string; setNo: number; reps: number | null; weightKg: number | null; durationSec: number | null }
export interface SSession { id: string; date: string; status: SStatus; type: SType; label: string | null; subtype: string | null; durationMin: number | null; distanceKm: number | null; paceSecPerKm: number | null; avgHr: number | null; rpe: number | null; feeling: string | null; techniques: string | null; note: string | null; routineId: string | null; routineName: string | null; sets: SSet[] | null; maxHr: number | null; kcal: number | null; elevationM: number | null; steps: number | null }
export interface SItem { name: string; sets: number | null; reps: number | null; weightKg: number | null; durationSec: number | null; distanceKm: number | null; restSec: number | null; note: string | null }
export interface SRoutine { id: string; name: string; kind: 'STRENGTH' | 'RUN'; note: string | null; items: SItem[] }
export interface SRunPoint { date: string; distanceKm: number | null; durationMin: number; paceSecPerKm: number | null }
export interface SExPoint { date: string; maxWeightKg: number | null; volumeKg: number; sets: number }
export interface SStats { weekFrom: string; weekSessions: number; weekMinutes: number; weekKm: number; weekStrength: number; weekBachataHours: number; byType: { type: string; label: string | null; sessions: number; minutes: number; km: number }[]; runs: SRunPoint[]; longestRun: SRunPoint | null; fastestRun: SRunPoint | null; strength: Record<string, SExPoint[]>; nextPlanned: string | null;
  total: { since: string | null; sessions: number; minutes: number; km: number; kcal: number | null; elevationM: number | null; steps: number | null }; years: { year: number; sessions: number; minutes: number; km: number }[]; byDay: number[]; bests: { meters: number; seconds: number; date: string }[] }

export const TYPE_NAMES: Record<SType, string> = { RUN: 'Carrera', STRENGTH: 'Fuerza', BACHATA: 'Bachata', WALK: 'Caminata', CUSTOM: 'Otra' };
export const TYPE_ICONS: Record<SType, string> = { RUN: '🏃', STRENGTH: '🏋️', BACHATA: '💃', WALK: '🚶', CUSTOM: '⭐' };
const OWN_ICONS: [RegExp, string][] = [[/bici|cicl|spinning/i, '🚴'], [/nata|nadar|piscina/i, '🏊'], [/sender|monta|trek/i, '🥾'], [/kizomba|salsa|baile|zumba/i, '💃'], [/yoga|pilates|estir/i, '🧘'], [/p[aá]del|tenis/i, '🎾'], [/f[uú]tbol/i, '⚽'], [/entren|gim|gym|hiit/i, '💪']];
/** Dibujo de la actividad; las propias, por su nombre. */
export function iconOf(type: SType, label?: string | null): string { return (type === 'CUSTOM' && OWN_ICONS.find(([r]) => r.test(label ?? ''))?.[1]) || TYPE_ICONS[type]; }
export const STATUS_NAMES: Record<SStatus, string> = { PLANNED: 'Planificado', DONE: 'Realizado', CANCELLED: 'Cancelado', REST: 'Descanso' };
export const RUN_KINDS = ['Carrera continua', 'Series', 'Intervalos', 'Rodaje suave', 'Tirada larga', 'Competición', 'Recuperación'];
export const BACHATA_KINDS = ['Clase', 'Práctica', 'Social', 'Taller', 'Otros'];

/** 300 s/km → «5:00 /km»; vacío si no se puede calcular (no se inventa). */
export function paceText(sec: number | null | undefined): string {
  if (sec === null || sec === undefined || sec <= 0) return '—';
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')} /km`;
}
/** Ritmo en s/km a partir de minutos y km (null si falta alguno). */
export function paceFrom(minutes: number, km: number): number | null {
  return minutes > 0 && km > 0 ? Math.round((minutes * 60) / km) : null;
}
/** Ritmo medio de cada mes (tiempo total entre distancia total); con menos de tres meses, el de cada carrera. Aparta lo que va al doble del ritmo mediano (reloj olvidado en marcha), que aplastaría la gráfica. */
export function paceTrend(all: SRunPoint[]): { paces: number[]; at: string[]; monthly: boolean; skipped: number } {
  const timed = all.filter((r) => r.paceSecPerKm); const mid = timed.map((r) => r.paceSecPerKm!).sort((a, b) => a - b)[timed.length >> 1];
  const runs = timed.filter((r) => r.paceSecPerKm! <= mid * 2); const skipped = timed.length - runs.length;
  const m = new Map<string, [number, number]>();
  for (const r of runs) { const t = m.get(r.date.slice(0, 7)) ?? [0, 0]; m.set(r.date.slice(0, 7), [t[0] + r.durationMin, t[1] + r.distanceKm!]); }
  if (m.size < 3) return { paces: runs.map((r) => r.paceSecPerKm!), at: runs.map((r) => r.date), monthly: false, skipped };
  return { paces: [...m.values()].map(([min, km]) => paceFrom(min, km)!), at: [...m.keys()], monthly: true, skipped };
}
/** 1801 → «30:01»; 4049 → «1:07:29». */
export function clockText(sec: number): string {
  const p = (n: number) => String(n).padStart(2, '0'); const h = Math.floor(sec / 3600); const m = Math.floor(sec / 60) % 60;
  return h ? `${h}:${p(m)}:${p(sec % 60)}` : `${m}:${p(sec % 60)}`;
}
export function durationText(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
}

export interface TrackSummary { date: string; durationMin: number; distanceKm: number; format: 'GPX' | 'TCX' }

function haversineKm(a: [number, number], b: [number, number]): number {
  const R = 6371.0088; const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]); const dLon = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Resume un archivo GPX o TCX (distancia, duración y fecha) sin enviarlo a ningún sitio: se lee en el propio móvil.
 * Devuelve null si no hay datos suficientes (no se inventa nada). Los .FIT (binarios) no están soportados.
 */
export function parseTrack(xml: string): TrackSummary | null {
  const times = [...xml.matchAll(/<time>\s*([^<\s]+)\s*<\/time>|<Time>\s*([^<\s]+)\s*<\/Time>/g)].map((m) => Date.parse(m[1] ?? m[2])).filter((t) => Number.isFinite(t));
  if (times.length < 2) return null;
  const first = Math.min(...times); const last = Math.max(...times);
  const durationMin = Math.round((last - first) / 60000);
  let km = 0; let format: 'GPX' | 'TCX' = 'GPX';
  const pts = [...xml.matchAll(/<trkpt[^>]*?lat="(-?[\d.]+)"[^>]*?lon="(-?[\d.]+)"/g)].map((m) => [Number(m[1]), Number(m[2])] as [number, number]);
  if (pts.length >= 2) {
    for (let i = 1; i < pts.length; i++) km += haversineKm(pts[i - 1], pts[i]);
  } else {
    const dist = [...xml.matchAll(/<DistanceMeters>\s*([\d.]+)\s*<\/DistanceMeters>/g)].map((m) => Number(m[1]));
    if (dist.length === 0) return null;
    format = 'TCX'; km = Math.max(...dist) / 1000;
  }
  if (durationMin < 1 || km <= 0) return null;
  return { date: isoOf(new Date(first)), durationMin, distanceKm: Math.round(km * 100) / 100, format };
}

/** Cómo se llama un entrenamiento en las listas: lo más concreto que se sepa de él. */
export function sessionTitle(s: Pick<SSession, 'label' | 'type' | 'subtype' | 'routineName'>): string { return s.label ?? s.routineName ?? s.subtype ?? TYPE_NAMES[s.type]; }
/** Cuerpo de alta/cambio con todos los campos de una sesión guardada (para moverla de día o darla por hecha sin perder nada). */
export function sessionBody(s: SSession, over: Partial<SSession> = {}): Record<string, unknown> {
  const { id: _id, paceSecPerKm: _pace, routineName: _name, ...rest } = { ...s, ...over };
  return { ...rest, sets: rest.sets ?? [] };
}
