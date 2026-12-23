export interface HDaily {
  date: string;
  general: number | null;
  mood: number | null;
  energy: number | null;
  stress: number | null;
  sleepQuality: number | null;
  note: string | null;
}
export interface HSymptom {
  id: string;
  date: string;
  time: string | null;
  name: string;
  intensity: number;
  durationMin: number | null;
  location: string | null;
  factors: string | null;
  note: string | null;
}
export interface HSymptomStat {
  name: string;
  days: number;
  entries: number;
  avgIntensity: number;
}
export interface HMed {
  id: string;
  name: string;
  dose: string | null;
  frequency: string | null;
  schedule: string | null;
  startDate: string | null;
  endDate: string | null;
  reason: string | null;
  active: boolean;
}
export interface HSlot {
  medId: string;
  name: string;
  dose: string | null;
  time: string;
  status: 'TAKEN' | 'MISSED' | 'PENDING' | 'NOT_RECORDED';
}
export interface HSleep {
  date: string;
  bed: string;
  wake: string;
  minutes: number;
  quality: number | null;
  awakenings: number | null;
  note: string | null;
}
export interface HMeasure {
  id: string;
  date: string;
  kind: string;
  label: string | null;
  value: number;
  value2: number | null;
  unit: string;
  note: string | null;
}
export interface HAppt {
  id: string;
  date: string;
  time: string | null;
  specialty: string;
  provider: string | null;
  reason: string | null;
  questions: string | null;
  result: string | null;
  nextReview: string | null;
  done: boolean;
}
export interface HRec {
  id: string;
  kind: string;
  title: string;
  detail: string | null;
  date: string | null;
}

/** Emoji por valor 1-5 guardado en BD (el orden del emoji es visual; el valor numérico no cambia, así que el histórico no se altera). */
export const GENERAL_EMOJI: [string, string][] = [
  ['😢', 'Muy mal'],
  ['🙁', 'Regular'],
  ['😐', 'Normal'],
  ['🙂', 'Bien'],
  ['😄', 'Muy bien'],
];
/** stress 1 = nada estresada (guardado así desde el origen) → se pinta como 🧘; 5 = mucho estrés → 😫. No se invierte el valor almacenado. */
export const STRESS_EMOJI: [string, string][] = [
  ['🧘', 'Con mucha calma'],
  ['😌', 'Con calma'],
  ['😐', 'Normal'],
  ['😟', 'Bastante estrés'],
  ['😫', 'Mucho estrés'],
];
export const SLEEP_QUALITY_EMOJI: [string, string][] = [
  ['😩', 'Muy mala'],
  ['😴', 'Mala'],
  ['😐', 'Normal'],
  ['🙂', 'Buena'],
  ['😁', 'Excelente'],
];
/** «lunes, 15 de diciembre» a partir de un ISO yyyy-MM-dd; mismo patrón que el resto de la app (diary-page, home-page). */
export function dayTitle(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  const t = new Date(y, m - 1, d).toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
  return t.charAt(0).toUpperCase() + t.slice(1);
}
export const SYMPTOM_PRESETS = [
  'Dolor de cabeza',
  'Congestión nasal',
  'Cansancio',
  'Dolor muscular',
  'Dolor abdominal',
  'Mareo',
  'Irritación',
];
export const MEASURE_KINDS: [string, string, string][] = [
  ['WEIGHT', 'Peso', 'kg'],
  ['TEMPERATURE', 'Temperatura', '°C'],
  ['HEART_RATE', 'Pulso', 'lpm'],
  ['BLOOD_PRESSURE', 'Tensión', 'mmHg'],
  ['CUSTOM', 'Otras', ''],
];
export const SLOT_TEXT: Record<string, string> = {
  TAKEN: 'Tomada',
  MISSED: 'No tomada',
  PENDING: 'Por tomar',
  NOT_RECORDED: 'Sin marcar',
};
export const REC_KINDS: [string, string][] = [
  ['DIAGNOSIS', 'Diagnóstico comunicado'],
  ['ALLERGY', 'Alergia'],
  ['HISTORY', 'Antecedente'],
  ['TREATMENT', 'Tratamiento'],
  ['REVIEW', 'Revisión'],
  ['TEST', 'Prueba'],
  ['NOTE', 'Nota'],
];

/** «7 h 30 min» a partir de minutos; vacío si no hay dato. */
export function hoursText(min: number | null | undefined): string {
  if (min === null || min === undefined) return '—';
  return `${Math.floor(min / 60)} h ${String(min % 60).padStart(2, '0')} min`;
}
/** Minutos entre acostarse y levantarse (cruza la medianoche); null si no son horas válidas o son iguales. */
export function sleepMinutes(bed: string, wake: string): number | null {
  const ok = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!ok.test(bed) || !ok.test(wake)) return null;
  const m = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const d = (((m(wake) - m(bed)) % 1440) + 1440) % 1440;
  return d === 0 ? null : d;
}

/** Hora habitual (mediana) de las últimas noches anotadas; null con menos de tres. Las horas antes del mediodía cuentan como madrugada. */
export function usualTime(times: string[]): string | null {
  if (times.length < 3) return null;
  const m = times.map((t) => { const x = Number(t.slice(0, 2)) * 60 + Number(t.slice(3)); return x < 720 ? x + 1440 : x; }).sort((a, b) => a - b)[Math.floor(times.length / 2)] % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}
/** Minutos medios de sueño; null sin noches anotadas. */
export function avgSleep(l: Pick<HSleep, 'minutes'>[]): number | null { return l.length ? Math.round(l.reduce((s, x) => s + x.minutes, 0) / l.length) : null; }
/** Noche dibujada de las 20:00 a las 12:00: comienzo y alto en %, recortados a esa franja; null si queda fuera (una siesta). */
export function nightBar(bed: string, wake: string): { top: number; height: number } | null {
  const at = (t: string): number => (Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) + 240) % 1440; // 0 = las 20:00
  const a = at(bed); const min = sleepMinutes(bed, wake);
  if (min === null || a >= 960) return null;
  return { top: (a / 960) * 100, height: ((Math.min(a + min, 960) - a) / 960) * 100 };
}
/** «9:00, 21:30» → ['09:00', '21:30'] ordenadas y sin repetir; null si alguna no es una hora. */
export function parseTimes(text: string): string[] | null {
  const l = text.split(/[,;\s]+/).filter(Boolean).map((t) => t.replace(/^(\d):/, '0$1:'));
  return l.every((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) ? [...new Set(l)].sort() : null;
}

/** Día del ciclo de una fecha: el 1 es el primer día del último periodo empezado hasta entonces. null: aún no hay ninguno. */
export function cycleDay(periods: readonly { start: string }[], date: string): number | null {
  const start = periods.map((p) => p.start).filter((s) => s <= date).sort().at(-1);
  return start ? Math.round((Date.parse(date) - Date.parse(start)) / 864e5) + 1 : null;
}
/** «19 – 25 ene 2026», para saber siempre de qué semana, mes y año se habla. */
export function weekLabel(from: string, to: string): string {
  return new Intl.DateTimeFormat('es-ES', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).formatRange(new Date(from), new Date(to));
}
export const FLOWS: readonly (readonly [string, string])[] = [['NONE', 'Sin sangrado'], ['SPOTTING', 'Manchado'], ['LIGHT', 'Poco'], ['MEDIUM', 'Medio'], ['HEAVY', 'Mucho']];
