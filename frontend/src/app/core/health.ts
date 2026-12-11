export interface HDaily { date: string; general: number | null; mood: number | null; energy: number | null; stress: number | null; sleepQuality: number | null; note: string | null }
export interface HSymptom { id: string; date: string; time: string | null; name: string; intensity: number; durationMin: number | null; location: string | null; factors: string | null; note: string | null }
export interface HSymptomStat { name: string; days: number; entries: number; avgIntensity: number }
export interface HMed { id: string; name: string; dose: string | null; frequency: string | null; schedule: string | null; startDate: string | null; endDate: string | null; reason: string | null; active: boolean }
export interface HSlot { medId: string; name: string; dose: string | null; time: string; status: 'TAKEN' | 'MISSED' | 'PENDING' | 'NOT_RECORDED' }
export interface HSleep { date: string; bed: string; wake: string; minutes: number; quality: number | null; awakenings: number | null; note: string | null }
export interface HMeasure { id: string; date: string; kind: string; label: string | null; value: number; value2: number | null; unit: string; note: string | null }
export interface HAppt { id: string; date: string; time: string | null; specialty: string; provider: string | null; reason: string | null; questions: string | null; result: string | null; nextReview: string | null; done: boolean }
export interface HRec { id: string; kind: string; title: string; detail: string | null; date: string | null }

export const SCALE_FIELDS: [keyof HDaily, string, string[]][] = [
  ['general', 'Estado general', ['Mal', 'Regular', 'Normal', 'Bien', 'Muy bien']], ['mood', 'Estado de ánimo', ['Muy bajo', 'Bajo', 'Normal', 'Bueno', 'Muy bueno']],
  ['energy', 'Energía', ['Muy baja', 'Baja', 'Normal', 'Buena', 'Mucha']], ['stress', 'Estrés', ['Nada', 'Poco', 'Algo', 'Bastante', 'Mucho']],
  ['sleepQuality', 'Calidad del sueño', ['Mala', 'Regular', 'Normal', 'Buena', 'Muy buena']],
];
export const SYMPTOM_PRESETS = ['Dolor de cabeza', 'Congestión nasal', 'Cansancio', 'Dolor muscular', 'Dolor abdominal', 'Mareo', 'Irritación'];
export const MEASURE_KINDS: [string, string, string][] = [['WEIGHT', 'Peso', 'kg'], ['TEMPERATURE', 'Temperatura', '°C'], ['HEART_RATE', 'Frecuencia cardíaca', 'lpm'], ['BLOOD_PRESSURE', 'Tensión arterial', 'mmHg'], ['CUSTOM', 'Otra', '']];
export const SLOT_TEXT: Record<string, string> = { TAKEN: '✓ Realizada', MISSED: '✕ No realizada', PENDING: '· Pendiente', NOT_RECORDED: '– No registrada' };
export const REC_KINDS: [string, string][] = [['DIAGNOSIS', 'Diagnóstico comunicado'], ['ALLERGY', 'Alergia'], ['HISTORY', 'Antecedente'], ['TREATMENT', 'Tratamiento'], ['REVIEW', 'Revisión'], ['TEST', 'Prueba'], ['NOTE', 'Nota']];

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
