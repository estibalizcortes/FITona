export type SType = 'RUN' | 'STRENGTH' | 'BACHATA' | 'WALK' | 'CUSTOM';
export type SStatus = 'PLANNED' | 'DONE' | 'CANCELLED' | 'REST';
export interface SSet { exercise: string; setNo: number; reps: number | null; weightKg: number | null; durationSec: number | null }
export interface SSession { id: string; date: string; status: SStatus; type: SType; label: string | null; subtype: string | null; durationMin: number | null; distanceKm: number | null; paceSecPerKm: number | null; avgHr: number | null; rpe: number | null; feeling: string | null; techniques: string | null; note: string | null; routineId: string | null; routineName: string | null; sets: SSet[] | null }
export interface SItem { name: string; sets: number | null; reps: number | null; weightKg: number | null; durationSec: number | null; distanceKm: number | null; restSec: number | null; note: string | null }
export interface SRoutine { id: string; name: string; kind: 'STRENGTH' | 'RUN'; note: string | null; items: SItem[] }
export interface SRunPoint { date: string; distanceKm: number | null; durationMin: number; paceSecPerKm: number | null }
export interface SExPoint { date: string; maxWeightKg: number | null; volumeKg: number; sets: number }
export interface SStats { weekFrom: string; weekSessions: number; weekMinutes: number; weekKm: number; weekStrength: number; weekBachataHours: number; byType: { type: string; minutes: number }[]; runs: SRunPoint[]; longestRun: SRunPoint | null; fastestRun: SRunPoint | null; strength: Record<string, SExPoint[]>; nextPlanned: string | null }

export const TYPE_NAMES: Record<SType, string> = { RUN: 'Carrera', STRENGTH: 'Fuerza', BACHATA: 'Bachata', WALK: 'Caminata', CUSTOM: 'Otra' };
export const TYPE_ICONS: Record<SType, string> = { RUN: '🏃', STRENGTH: '🏋️', BACHATA: '💃', WALK: '🚶', CUSTOM: '⭐' };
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
export function durationText(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  return min >= 60 ? `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min` : `${min} min`;
}
