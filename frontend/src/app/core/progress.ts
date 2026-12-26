import { shiftDate } from './format';
import { SSession, SType, TYPE_NAMES, iconOf } from './sport';

/** Cómo va el entrenamiento ahora. Todo se calcula con lo apuntado: lo que no se sabe es null, nunca 0. */
export interface Night { date: string; minutes: number; quality: number | null }
export interface Pulse { date: string; value: number }
export interface Span { sessions: number; days: number; minutes: number; km: number; climb: number | null; steps: number | null; kcal: number | null; hr: number | null; maxHr: number | null }

export const DAYS = 30;
const sumOf = (l: (number | null)[]): number | null => { const k = l.filter((x) => x !== null); return k.length ? k.reduce((a, b) => a + b, 0) : null; };
const mean = (l: number[]): number | null => (l.length ? Math.round(l.reduce((a, b) => a + b, 0) / l.length) : null);
const done = (all: SSession[], from: string, to: string): SSession[] => all.filter((s) => s.status === 'DONE' && s.date >= from && s.date <= to);
export function activity(s: Pick<SSession, 'type' | 'label'>): string { return s.type === 'CUSTOM' ? s.label ?? TYPE_NAMES.CUSTOM : TYPE_NAMES[s.type]; }

export function span(l: SSession[]): Span {
  const hr = l.filter((s) => s.avgHr && s.durationMin); const time = hr.reduce((t, s) => t + s.durationMin!, 0); const max = l.flatMap((s) => s.maxHr ?? []);
  return {
    sessions: l.length, days: new Set(l.map((s) => s.date)).size, minutes: sumOf(l.map((s) => s.durationMin)) ?? 0, km: Math.round((sumOf(l.map((s) => s.distanceKm)) ?? 0) * 100) / 100,
    climb: sumOf(l.map((s) => s.elevationM)), steps: sumOf(l.map((s) => s.steps)), kcal: sumOf(l.map((s) => s.kcal)),
    hr: time ? Math.round(hr.reduce((t, s) => t + s.avgHr! * s.durationMin!, 0) / time) : null, maxHr: max.length ? Math.max(...max) : null,
  };
}
/** Los últimos 30 días (hoy incluido) y los 30 anteriores. */
export function monthPair(all: SSession[], today: string): { now: Span; before: Span } {
  return { now: span(done(all, shiftDate(today, 1 - DAYS), today)), before: span(done(all, shiftDate(today, 1 - 2 * DAYS), shiftDate(today, -DAYS))) };
}

export type Turn = 'up' | 'down' | 'same';
/** Solo se dice que algo sube o baja con al menos un 20 % de diferencia y un mínimo que se note. */
export function turn(now: number, before: number, least: number): Turn {
  const d = now - before;
  return Math.abs(d) < least || Math.abs(d) < before * 0.2 ? 'same' : d > 0 ? 'up' : 'down';
}
export interface Mover { name: string; icon: string; now: number; before: number; turn: Turn }
/** Minutos por actividad este mes y el anterior. */
export function movers(all: SSession[], today: string): Mover[] {
  const m = new Map<string, Mover>(); const cut = shiftDate(today, -DAYS);
  for (const s of done(all, shiftDate(today, 1 - 2 * DAYS), today)) {
    const name = activity(s); const x = m.get(name) ?? { name, icon: iconOf(s.type, s.label), now: 0, before: 0, turn: 'same' as Turn };
    if (s.date > cut) x.now += s.durationMin ?? 0; else x.before += s.durationMin ?? 0;
    m.set(name, x);
  }
  // Sin ninguna duración apuntada no se sabe si sube o baja: no se dice nada.
  return [...m.values()].filter((x) => x.now + x.before).map((x) => ({ ...x, turn: turn(x.now, x.before, 20) })).sort((a, b) => b.now + b.before - a.now - a.before);
}

export interface Metric { id: string; name: string; unit: 'min' | 'km' | 'km/h' | 'pasos' | 'm' | 'ppm'; rate: boolean; values: (number | null)[]; before: number | null }
/**
 * Cómo ha ido cada medida: cada punto resume los 30 días anteriores, así una semana floja no parece una caída y el último coincide
 * con «Tu último mes». {@code before} es el valor de hace 30 días. Solo salen las medidas con algún dato.
 */
export function metrics(all: SSession[], nights: Night[], pulse: Pulse[], today: string, days = 91): { dates: string[]; list: Metric[] } {
  const step = days > 200 ? 14 : 7; const dates = Array.from({ length: Math.floor(days / step) + 1 }, (_, i, n = Math.floor(days / step)) => shiftDate(today, -step * (n - i)));
  const window = <T extends { date: string }>(l: T[], to: string): T[] => l.filter((x) => x.date <= to && x.date > shiftDate(to, -DAYS));
  const hechas = all.filter((s) => s.status === 'DONE'); const at = [...dates, shiftDate(today, -DAYS)]; const spans = at.map((d) => window(hechas, d));
  const make = (id: string, name: string, unit: Metric['unit'], rate: boolean, f: (l: SSession[], to: string) => number | null): Metric => { const v = at.map((d, i) => f(spans[i], d)); return { id, name, unit, rate, values: v.slice(0, -1), before: v.at(-1)! }; };
  const list: Metric[] = [
    make('time', 'Tiempo', 'min', false, (l) => span(l).minutes),
    ...[...new Set(spans.flat().map(activity))].map((name) => make('a:' + name, name, 'min', false, (l) => span(l.filter((s) => activity(s) === name)).minutes)),
    make('km', 'Kilómetros', 'km', false, (l) => span(l).km),
    make('steps', 'Pasos', 'pasos', false, (l) => span(l).steps),
    make('climb', 'Desnivel', 'm', false, (l) => span(l).climb),
    make('speed', 'Velocidad corriendo', 'km/h', true, (l) => { const r = span(l.filter(credible)); return r.minutes ? Math.round((r.km / r.minutes) * 600) / 10 : null; }),
    make('hr', 'Pulso entrenando', 'ppm', true, (l) => span(l).hr),
    make('rest', 'Pulso medido', 'ppm', true, (_, d) => mean(window(pulse, d).map((p) => p.value))),
    make('sleep', 'Sueño', 'min', true, (_, d) => mean(window(nights, d).map((x) => x.minutes))),
  ];
  return { dates, list: list.filter((m) => m.values.some((v) => v)) };
}

export const LEVELS = ['Más suave', 'Manteniendo', 'Subiendo', 'Muy rápido'];
/** {@code level}: posición en LEVELS; null si aún no hay con qué comparar. */
export interface Load { week: number; usual: number; name: string; text: string; level: number | null }
/** Minutos de los últimos 7 días frente a la media semanal de los 28 anteriores. */
export function load(all: SSession[], today: string): Load {
  const week = span(done(all, shiftDate(today, -6), today)).minutes; const usual = Math.round(span(done(all, shiftDate(today, -34), shiftDate(today, -7))).minutes / 4);
  const [name, text] = !week && !usual ? ['En pausa', 'No hay entrenamientos apuntados en las últimas cinco semanas.']
    : !usual ? ['Retomando', 'Vuelves a moverte después de unas semanas sin apuntar nada.']
    : week > usual * 1.5 && week - usual >= 60 ? ['Subiendo muy rápido', 'Esta semana llevas bastante más de lo que venías haciendo.']
    : week > usual * 1.1 ? ['Subiendo', 'Haces algo más de lo habitual.']
    : week >= usual * 0.8 ? ['Manteniendo', 'Vas a tu ritmo de siempre.'] : ['Más suave', 'Haces menos de lo que venías haciendo.'];
  return { week, usual, name, text, level: usual ? ['Más suave', 'Manteniendo', 'Subiendo', 'Subiendo muy rápido'].indexOf(name) : null };
}

/** Oxígeno (ml/kg/min) que pide correr a {@code v} metros por minuto y parte del máximo que se aguanta {@code t} minutos. Fórmulas de Daniels y Gilbert (1979). */
const cost = (v: number): number => -4.6 + 0.182258 * v + 0.000104 * v * v;
const share = (t: number): number => 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
export function vdot(km: number, minutes: number): number { return cost((km * 1000) / minutes) / share(minutes); }
export function raceMinutes(v: number, km: number): number {
  let lo = km * 2; let hi = km * 30;
  for (let i = 0; i < 50; i++) { const t = (lo + hi) / 2; if (vdot(km, t) > v) lo = t; else hi = t; }
  return hi;
}
export interface Race { km: number; name: string; seconds: number; far: boolean }
export interface Shape { vo2: number; before: number | null; from: { date: string; km: number; minutes: number }; old: boolean; threshold: number; races: Race[] }
/** Un ritmo por debajo de 2:50 /km se descarta: es un error del GPS. */
const credible = (s: SSession): boolean => s.type === 'RUN' && !!s.distanceKm && !!s.durationMin && s.durationMin / s.distanceKm >= 17 / 6;
/** Mejor esfuerzo entre las carreras de 3 km o más del periodo. */
function best(all: SSession[], from: string, to: string): { v: number; s: SSession } | null {
  return done(all, from, to).filter((s) => credible(s) && s.distanceKm! >= 3)
    .map((s) => ({ v: vdot(s.distanceKm!, s.durationMin!), s })).sort((a, b) => b.v - a.v)[0] ?? null;
}
/** VO₂ máx., umbral y marcas estimadas con tus carreras de los últimos 90 días o, si no hay, del último año (y se avisa). */
export function shape(all: SSession[], today: string): Shape | null {
  const recent = best(all, shiftDate(today, -89), today); const b = recent ?? best(all, shiftDate(today, -364), today);
  if (!b) return null;
  const longest = Math.max(...done(all, shiftDate(today, -89), today).filter(credible).map((s) => s.distanceKm!), 0);
  const c = 0.88 * b.v + 4.6; const pace = 60000 / ((-0.182258 + Math.sqrt(0.182258 ** 2 + 4 * 0.000104 * c)) / (2 * 0.000104));
  return {
    vo2: Math.round(b.v * 10) / 10, before: recent ? round1(best(all, shiftDate(today, -179), shiftDate(today, -90))?.v) : null, from: { date: b.s.date, km: b.s.distanceKm!, minutes: b.s.durationMin! }, old: !recent, threshold: Math.round(pace),
    races: ([[5, '5 km'], [10, '10 km'], [21.0975, 'Media maratón'], [42.195, 'Maratón']] as const).map(([km, name]) => ({ km, name, seconds: Math.round(raceMinutes(b.v, km) * 60), far: longest < km * 0.6 })),
  };
}
const round1 = (n: number | undefined): number | null => (n === undefined ? null : Math.round(n * 10) / 10);

export interface Advice { icon: string; title: string; why: string }
const AEROBIC: SType[] = ['WALK', 'BACHATA', 'CUSTOM'];
/**
 * Qué convendría hacer más y qué menos, con lo de las últimas cuatro semanas. Referencias: OMS 2020 (150 minutos de actividad moderada a la semana,
 * contando doble la intensa, y fuerza dos días o más) y siete horas de sueño en adultos (AASM/SRS 2015).
 */
export function advice(all: SSession[], nights: Night[], today: string): { more: Advice[]; less: Advice[] } {
  const more: Advice[] = []; const less: Advice[] = [];
  const l = done(all, shiftDate(today, -27), today); if (!done(all, shiftDate(today, -364), today).length) return { more, less };
  const strength = new Set(l.filter((s) => s.type === 'STRENGTH').map((s) => s.date)).size;
  const aerobic = Math.round((span(l.filter((s) => AEROBIC.includes(s.type))).minutes + 2 * span(l.filter((s) => s.type === 'RUN')).minutes) / 4);
  const runs = done(all, shiftDate(today, -364), today).filter((s) => s.type === 'RUN'); const runDays = new Set(l.filter((s) => s.type === 'RUN').map((s) => s.date)).size;
  const times = (n: number, w: string): string => (n ? `${n} ${n === 1 ? 'día' : 'días'} de ${w}` : `cero días de ${w}`);
  if (strength < 8) more.push({ icon: '🏋️', title: 'Fuerza', why: `${runDays >= 6 ? 'Corres a menudo y la fuerza lo complementa. ' : ''}En cuatro semanas llevas ${times(strength, 'fuerza')}; la OMS aconseja dos por semana.` });
  if (aerobic < 150) more.push({ icon: '🚶', title: 'Caminar, bailar o correr', why: `Sales a unos ${aerobic} minutos por semana (correr cuenta doble); la OMS aconseja al menos 150.` });
  if (runs.length >= 5 && !l.some((s) => s.type === 'RUN')) more.push({ icon: '🏃', title: 'Volver a correr, suave', why: 'Llevas más de cuatro semanas sin una carrera apuntada. Empieza por distancias más cortas que las de antes.' });
  const sleep = nights.filter((n) => n.date > shiftDate(today, -28)); const slept = mean(sleep.map((n) => n.minutes));
  if (sleep.length >= 5 && slept !== null && slept < 420) more.push({ icon: '😴', title: 'Dormir', why: `De media, ${Math.floor(slept / 60)} h ${String(slept % 60).padStart(2, '0')} min en las noches apuntadas; a los adultos se les aconsejan siete horas o más.` });
  const now = load(all, today); if (now.name === 'Subiendo muy rápido') less.push({ icon: '📈', title: 'Volumen de golpe', why: `Esta semana van ${now.week} minutos y venías de unos ${now.usual}. Repartir la subida en varias semanas da tiempo a adaptarse.` });
  if (span(done(all, shiftDate(today, -6), today)).days === 7) less.push({ icon: '🛋️', title: 'Días seguidos', why: 'Has entrenado los siete últimos días. Un día de descanso también es parte del plan.' });
  return { more, less };
}
