import { V3, add, clamp, hex, lerp, mix3, norm, pulse, ramp, rnd } from './gl';
import { Pose, REST, blend } from './fiona-3d';

/**
 * Guion de la intro: un único plano secuencia. Todo fotograma es función pura del estado (acto, tiempo, toques), así que se puede
 * congelar, saltar o comprobar en cualquier instante. No toca el DOM ni WebGL.
 */
export type Beat = 'night' | 'snooze' | 'wake' | 'flight' | 'storm' | 'clear' | 'worlds' | 'finale' | 'leave' | 'done';

interface Look {
  zen: V3; hor: V3; low: V3; sunD: V3; glow: V3; key: V3; keyC: V3; amb: V3; gnd: V3; cl: V3; cs: V3;
  night: number; fog: number; cirrus: number; bloom: number; dof: number; vig: number; shafts: number;
}
/** `shift`: cuánto se aparta a Fiona del centro para dejar sitio al texto. */
interface Cam { p: V3; t: V3; roll: number; shift: number }
export interface Island { x: number; y: number; z: number; size: number; live: number }
export interface Frame {
  cam: Cam; pose: Pose; look: Look; speed: number; flash: number; fade: number; islands: Island[]; sunrise: number; time: number;
  /** Lotes de 12 números: posición, tamaño, color, opacidad, tipo, aditivo, giro, extra (ver SPRITE_VS). */
  sprites: number[];
}
export const enum Kind { Puff, Glow, Spark, Word, Down, Ring, Bubble }

export const WORDS = ['−350 kcal', 'Racha perdida', 'Te has pasado', 'Día 0', 'Otra vez no', 'Compénsalo', 'Deberías…', 'Mal día'];
const STORM_Z = 190, WORLD_Z = 178;
const FLIGHT = 14.5, CLEAR = 4.8, LEAVE = 1.05;
/** Duración del fundido desde el fotograma anterior al entrar en cada acto (cámara, Fiona, luz): nunca hay cortes. */
const FADES: Record<Beat, V3> = {
  night: [0.01, 0.01, 0.01], snooze: [0.6, 0.2, 0.5], wake: [1.4, 0.5, 0.5], flight: [0.9, 0.35, 2.5], storm: [2.4, 1.6, 2.2], clear: [2.2, 0.4, 1.2],
  worlds: [2.2, 1.9, 2.5], finale: [2.6, 2.2, 2.6], leave: [0.8, 0.5, 0.6], done: [0.01, 0.01, 0.01],
};

const k = (c: V3, m: number): V3 => [c[0] * m, c[1] * m, c[2] * m];
/** Color que, tras el mapeo tonal del sombreador, se ve exactamente como el hexadecimal. */
const flat = (h: string): V3 => hex(h).map((v) => v / (1.2 - 0.2 * v)) as V3;
const LOOKS = {
  night: {
    zen: hex('#0a0f33'), hor: hex('#333a82'), low: hex('#141a44'), sunD: norm([-0.1, 0.2, -1]), glow: [0.16, 0.22, 0.46], key: norm([-0.55, 0.6, 0.6]), keyC: [0.5, 0.6, 1.05],
    amb: [0.15, 0.19, 0.42], gnd: [0.06, 0.06, 0.15], cl: hex('#8593d6'), cs: hex('#1c2358'), night: 1, fog: 0.006, cirrus: 0, bloom: 0.55, dof: 0.9, vig: 0.5, shafts: 0,
  },
  dawn: {
    zen: hex('#4f74cf'), hor: hex('#ffb59c'), low: hex('#d48fb4'), sunD: norm([0.35, 0.14, 0.93]), glow: [0.6, 0.27, 0.12], key: norm([0.5, 0.42, 0.76]), keyC: [1.5, 1.05, 0.76],
    amb: k(hex('#a9b4f0'), 0.62), gnd: k(hex('#e59a96'), 0.45), cl: hex('#ffc9b8'), cs: hex('#7d6cb8'), night: 0, fog: 0.005, cirrus: 0.9, bloom: 0.25, dof: 0.55, vig: 0.4, shafts: 0.3,
  },
  morning: {
    zen: hex('#2d7bd8'), hor: hex('#ffd9a6'), low: hex('#a8cdec'), sunD: norm([0.22, 0.17, 0.96]), glow: [0.62, 0.36, 0.14], key: norm([0.4, 0.62, 0.68]), keyC: [1.6, 1.4, 1.12],
    amb: k(hex('#a5ccff'), 0.72), gnd: k(hex('#ffe0c0'), 0.42), cl: hex('#fbeee2'), cs: hex('#6f95d8'), night: 0, fog: 0.004, cirrus: 0.8, bloom: 0.22, dof: 0.12, vig: 0.28, shafts: 0.3,
  },
  storm: {
    zen: hex('#10142a'), hor: hex('#3a4168'), low: hex('#191d35'), sunD: norm([0.2, 0.45, -0.87]), glow: [0.1, 0.12, 0.2], key: norm([0.3, 0.7, 0.64]), keyC: [0.62, 0.68, 0.9],
    amb: k(hex('#6f7aa3'), 0.6), gnd: k(hex('#3a4160'), 0.5), cl: hex('#8a93ba'), cs: hex('#0e1228'), night: 0, fog: 0.006, cirrus: 0, bloom: 0.4, dof: 0.2, vig: 0.55, shafts: 0,
  },
  gold: {
    zen: hex('#4a8fe6'), hor: hex('#ffd2a0'), low: hex('#f5b8b4'), sunD: norm([0.16, 0.4, -0.9]), glow: [0.4, 0.24, 0.1], key: norm([0.42, 0.66, 0.62]), keyC: [1.5, 1.28, 1.0],
    amb: k(hex('#b7ccff'), 0.7), gnd: k(hex('#ffcfb0'), 0.5), cl: hex('#fbe6dc'), cs: hex('#9c8ad2'), night: 0, fog: 0.003, cirrus: 0.8, bloom: 0.2, dof: 0, vig: 0.22, shafts: 0.22,
  },
  cream: {
    zen: flat('#fff7e8'), hor: flat('#fff7e8'), low: flat('#fff7e8'), sunD: norm([0.16, 0.4, -0.9]), glow: [0, 0, 0], key: norm([0.42, 0.66, 0.62]), keyC: [1.5, 1.38, 1.2],
    amb: k(hex('#dfe6ff'), 0.72), gnd: k(hex('#ffe6c8'), 0.6), cl: flat('#fffdf8'), cs: flat('#f3dfc4'), night: 0, fog: 0.005, cirrus: 0, bloom: 0, dof: 0, vig: 0, shafts: 0,
  },
} satisfies Record<string, Look>;

function mixLook(a: Look, b: Look, t: number): Look {
  const o = { ...b } as Record<string, number | V3>, f = a as unknown as Record<string, number | V3>;
  for (const key in o) { const x = f[key], y = o[key]; o[key] = typeof y === 'number' ? lerp(x as number, y, t) : mix3(x as V3, y, t); }
  const out = o as unknown as Look;
  out.sunD = norm(out.sunD); out.key = norm(out.key);
  return out;
}

/** Colores de módulo (los mismos de styles.scss), para destellos y pompas. */
const TINTS: V3[] = ['#8dd64c', '#56bceb', '#f58eb3', '#ffd25e', '#ffad76', '#5ed1b1'].map(hex);
const FEATHERS: V3[] = ['#6fb54e', '#7391ba', '#fbfaf6', '#cdb55c', '#4a6285'].map(hex);

/** Nubes fijas del recorrido: grupos a los lados, un banco que se atraviesa y el fondo de las islas. */
const CLOUDS: number[][] = [];
{
  const cluster = (x: number, y: number, z: number, n: number, spread: number, seed: number) => {
    for (let i = 0; i < n; i++) {
      const r = (j: number) => rnd(seed * 31 + i * 7 + j) - 0.5;
      CLOUDS.push([x + r(1) * spread * 2, y + r(2) * spread * 0.55, z + r(3) * spread, spread * (0.42 + rnd(seed + i * 3) * 0.5)]);
    }
  };
  for (let i = 0; i < 17; i++) cluster((i % 2 ? 1 : -1) * (9 + rnd(i) * 22), -7 + rnd(i + 50) * 13, 22 + i * 9.5, 6, 5 + rnd(i + 9) * 5, i);
  for (let i = 0; i < 3; i++) cluster((i - 1) * 4, 1 + (i % 2) * 2, 35 + i * 1.5, 4, 4, 70 + i);
  for (let i = 0; i < 7; i++) cluster((i - 3) * 13, -13 + (i % 3) * 11, WORLD_Z - 24 - (i % 2) * 12, 6, 9, 90 + i);
  for (let i = 0; i < 4; i++) cluster((i - 1.5) * 15, -6 - i, -38 - i * 3, 6, 8, 120 + i);
}

/** Islas de paso durante el vuelo (decorado). */
const WAY: Island[] = [[-13, -5, 62], [12, -3, 84], [-10, 3, 108], [15, -6, 128], [-15, -2, 148]].map(([x, y, z], i) => ({ x, y, z, size: 1.05 + (i % 2) * 0.35, live: 0 }));

export class Film {
  beat: Beat = 'night';
  /** Segundos en el acto actual y en total. */
  t = 0;
  time = 0;
  /** Golpes de ala contra la tormenta (3 la deshacen). */
  hits = 0;
  /** Isla visitada (-1: vista general) y conjunto de las ya visitadas. */
  island = -1;
  readonly visited = new Set<number>();
  aspect = 0.46;
  private hitAt = -9;
  private spinAt = -9;
  private tapAt = -9;
  private from: { cam: Cam; pose: Pose; look: Look } | null = null;
  private last: { cam: Cam; pose: Pose; look: Look } | null = null;

  step(dt: number): void {
    this.t += dt; this.time += dt;
    if (this.beat === 'flight' && this.t > FLIGHT) this.go('storm');
    else if (this.beat === 'clear' && this.t > CLEAR) this.go('worlds');
    else if (this.beat === 'leave' && this.t > LEAVE) this.beat = 'done';
  }

  /** ¿Espera el acto actual un toque para avanzar? (decide cuándo se muestra la indicación) */
  get ready(): boolean {
    switch (this.beat) {
      case 'night': return this.t > 3;
      case 'snooze': return this.t > 1.8;
      case 'wake': return this.t > 8;
      case 'flight': return this.t > 4.4 && this.t < 11.5;
      case 'storm': return this.t > 2.6;
      case 'worlds': return this.t > 1;
      case 'finale': return this.t > 2.6;
      default: return false;
    }
  }

  /** Toque o clic en la escena. Devuelve si ha tenido efecto en la historia. */
  tap(): boolean {
    this.tapAt = this.time;
    if (!this.ready) return false;
    switch (this.beat) {
      case 'night': this.go('snooze'); return true;
      case 'snooze': this.go('wake'); return true;
      case 'wake': this.go('flight'); return true;
      case 'flight': if (this.t - this.spinAt < 1.3) return false; this.spinAt = this.t; return true;
      case 'storm':
        if (this.t - this.hitAt < 0.45) return false;
        this.hits++; this.hitAt = this.t;
        if (this.hits >= 3) this.go('clear');
        return true;
      case 'worlds': if (this.island < 0) return false; this.visit(-1); return true;
      default: return false;
    }
  }

  visit(i: number): void {
    if (this.beat !== 'worlds' || i === this.island) return;
    this.island = i;
    if (i >= 0) this.visited.add(i);
    this.go('worlds');
  }

  go(beat: Beat): void {
    if (this.last) { const { cam, pose, look } = this.last; this.from = { cam, pose: { ...pose, yaw: pose.yaw % 6.2832, roll: pose.roll % 6.2832 }, look }; }
    if (beat === 'night') { this.hits = 0; this.island = -1; this.visited.clear(); this.from = null; this.time = 0; }
    this.hitAt = beat === 'clear' ? 0 : -9; this.spinAt = -9;
    this.beat = beat; this.t = 0;
  }

  /** Toque en el modo sin movimiento: cada toque pasa a la imagen siguiente (en la vista de islas solo vuelve atrás). */
  tapStill(): void {
    const next: Partial<Record<Beat, Beat>> = { night: 'snooze', snooze: 'wake', wake: 'flight', flight: 'storm', storm: 'clear', clear: 'worlds' };
    const to = next[this.beat];
    if (to) this.go(to); else if (this.beat === 'worlds' && this.island >= 0) this.visit(-1);
    this.settle();
  }

  /** Frase que acompaña al instante actual ('' si no hay). */
  get caption(): string {
    const { beat, t } = this, when = (a: number, b: number, s: string) => (t > a && t < b ? s : '');
    switch (beat) {
      case 'night': return when(2.2, 1e9, 'Shhh… Fiona está durmiendo.');
      case 'snooze': return when(0.5, 1e9, 'Cinco minutitos más…');
      case 'wake': return when(4.9, 1e9, 'Buenos días. Soy Fiona.');
      case 'flight': return when(3.1, 7, 'Comer, moverte, trabajar, descansar.') || when(7.9, 11.7, 'Todo cabe en el mismo vuelo.');
      case 'storm': return this.hits ? (this.hits === 1 ? 'Otra vez. Más fuerte.' : 'Una más.') : when(0.5, 2.6, 'Pero hay días que pesan.') || when(2.8, 1e9, 'Las cifras, las rachas, la culpa.');
      case 'clear': return when(0.5, 2.6, 'Aquí no hay culpa.') || when(2.8, 1e9, 'Solo un día nuevo.');
      case 'worlds': return this.island < 0 && t > 0.9 ? 'Elige por dónde empezar.' : '';
      default: return '';
    }
  }

  /** Qué consigue un toque ahora mismo. */
  get prompt(): string {
    return { night: 'Tócala para despertarla', snooze: 'Insiste un poco', wake: 'Toca para volar con ella', flight: 'Toca para hacer una pirueta', storm: 'Toca para batir las alas', clear: '', worlds: this.island < 0 ? '' : 'Toca el cielo para ver todos', finale: '', leave: '', done: '' }[this.beat];
  }

  /** Modo sin movimiento: coloca el acto en su imagen más representativa. */
  settle(): void {
    this.from = null;
    this.t = { night: 7, snooze: 2.6, wake: 9, flight: 9.8, storm: 3.4, clear: 3.6, worlds: 4, finale: 5, leave: 0, done: 0 }[this.beat];
    this.time = 20; this.hitAt = -9;
  }

  islandAt(i: number): V3 {
    const wide = this.aspect > 1;
    return wide ? [((i % 3) - 1) * 11.5, i < 3 ? 7 : -4.2, WORLD_Z + (i % 2) * 1.5] : [(i % 2 ? 1 : -1) * 4.7, 12.6 - Math.floor(i / 2) * 9.1 - (i % 2) * 1.3, WORLD_Z + (i % 3) * 1.2];
  }

  frame(): Frame {
    const { beat, t } = this;
    const pose = this.pose(), cam = this.cam(pose), look = this.look();
    const [fc, fp, fl] = FADES[beat];
    const f = this.from;
    if (f) {
      const ec = ramp(t, 0, fc), ep = ramp(t, 0, fp);
      if (ec < 1) { cam.p = mix3(f.cam.p, cam.p, ec); cam.t = mix3(f.cam.t, cam.t, ec); cam.roll = lerp(f.cam.roll, cam.roll, ec); cam.shift = lerp(f.cam.shift, cam.shift, ec); }
      if (ep < 1) {
        const to = { ...pose }, start = { ...f.pose };
        while (start.yaw - to.yaw > Math.PI) start.yaw -= 6.2832;
        while (start.yaw - to.yaw < -Math.PI) start.yaw += 6.2832;
        Object.assign(pose, blend(start, to, ep));
        if (beat === 'worlds' || beat === 'finale') this.travel(pose, start, to, ep);
      }
      Object.assign(look, mixLook(f.look, look, ramp(t, 0, fl)));
    }
    this.last = { cam: { ...cam }, pose: { ...pose }, look };

    const hit = this.t - this.hitAt, macro = beat === 'wake' ? pulse(t, 0.1, 0.7, 0.8, 1.5) : 0;
    const speed = beat === 'flight' ? pulse(t, 0.7, 1.3, 2.6, 4.5) * 0.2 + 0.035 + pulse(t - this.spinAt, 0, 0.2, 0.5, 1.1) * 0.1
      : beat === 'leave' ? ramp(t, 0, 0.6) * 0.35 : macro * 0.12 + (beat === 'storm' || beat === 'clear' ? pulse(hit, 0, 0.08, 0.15, 0.7) * 0.22 : 0);
    const flash = (beat === 'clear' ? pulse(t, 0, 0.2, 0.3, 1.6) * 0.45 : 0) + (beat === 'flight' ? pulse(t, 4.4, 5.1, 5.2, 6.1) * 0.22 : 0)
      + (beat === 'storm' ? pulse(hit, 0, 0.05, 0.08, 0.4) * 0.22 + (Math.sin(t * 2.3) > 0.985 ? 0.12 : 0) : 0);
    const islands = this.islands();
    const near = (z: number) => Math.abs(z - cam.p[2]) < 130;
    return {
      cam, pose, look, speed, flash, fade: beat === 'leave' ? ramp(t, 0.25, 0.85) : beat === 'done' ? 1 : 0, islands,
      sunrise: beat === 'wake' ? ramp(t, 2.4, 3.6) : beat === 'night' || beat === 'snooze' ? 0.25 : 1, time: this.time, sprites: this.sprites(pose, islands, near),
    };
  }

  // ---------- Fiona ----------

  private pose(): Pose {
    const { beat, t, time } = this;
    const p: Pose = { ...REST };
    const blink = 1 - pulse((time % 3.9) / 3.9, 0, 0.018, 0.022, 0.045);
    const breath = Math.sin(time * 2.1);
    p.sq = 1 + breath * 0.012; p.hp = breath * 0.015;
    const asleep = () => { p.lid = 0; p.hp = 0.2 + Math.sin(time * 1.15) * 0.03; p.hr = 0.16; p.sq = 1 + Math.sin(time * 1.15) * 0.022; };
    switch (beat) {
      case 'night': asleep(); break;
      case 'snooze': {
        asleep();
        const peek = pulse(t, 0.08, 0.3, 1.3, 1.8);
        p.lid = peek * 0.36; p.hp = lerp(p.hp, 0.02, peek); p.hr = lerp(p.hr, -0.1, peek);
        p.hy = Math.sin(t * 13) * 0.2 * pulse(t, 1.5, 1.7, 2.1, 2.6); p.sq += pulse(t, 0, 0.12, 0.2, 0.6) * 0.07;
        break;
      }
      case 'wake': {
        const up = ramp(t, 1.2, 3), st = pulse(t, 5.2, 6.1, 7, 7.9);
        p.lid = Math.max(pulse(t, 1.5, 1.95, 2.2, 2.4) * 0.45, ramp(t, 2.75, 3.15)) * (t > 8 ? blink : 1 - pulse(t, 3.9, 3.97, 4, 4.1));
        p.pupil = lerp(0.46, 0.25, ramp(t, 2.9, 3.6)); p.gx = pulse(t, 3.3, 3.4, 3.75, 3.85) * -0.8 + pulse(t, 4.15, 4.25, 4.7, 4.9) * 0.6;
        p.hp = lerp(0.2, 0, up) - st * 0.22; p.hr = lerp(0.16, 0, up) + pulse(t, 8, 8.4, 9.6, 10) * 0.16;
        p.open = st; p.raise = st * 0.62; p.sq = 1 + st * 0.09 - pulse(t, 4.9, 5.1, 5.15, 5.4) * 0.08; p.tail = 0.1 + st * 0.9;
        p.jaw = pulse(t, 5.5, 5.95, 6.5, 7.1); p.happy = Math.max(p.jaw, pulse(t, 8, 8.2, 9.3, 9.6)); if (p.jaw > 0.4) p.lid = 1 - p.jaw;
        else if (p.happy > 0.05) p.lid *= 1 - p.happy;
        break;
      }
      case 'flight': return this.flight(t);
      case 'storm': {
        const hit = t - this.hitAt, blow = pulse(hit, 0, 0.12, 0.35, 1.1), fear = ramp(t, 1.4, 2.6) * (1 - this.hits * 0.3) * (1 - blow);
        this.hover(p, time, 0.55 - fear * 0.3);
        p.y = 1 + Math.sin(time * 2.4) * 0.12; p.z = STORM_Z;
        p.open = lerp(0.92, 0.42, fear); p.raise = lerp(0.12, -0.2, fear) ; p.hp = lerp(-0.2, 0.16, fear); p.lid = lerp(0.95, 0.62, fear) * blink; p.gy = fear * 0.7; p.gx = Math.sin(t * 1.7) * 0.6 * fear;
        p.pupil = lerp(0.28, 0.4, fear); p.sq = 1 - fear * 0.06 + Math.sin(t * 38) * 0.006 * fear;
        if (blow > 0) { p.open = lerp(p.open, 1, blow); p.flap = lerp(p.flap, -1.0 + Math.cos(hit * 9) * 0.35, blow); p.bend = blow * 0.4; p.jaw = blow; p.hp -= blow * 0.15; }
        break;
      }
      case 'clear': {
        const blow = pulse(t, 0, 0.15, 0.5, 1.3);
        this.hover(p, time, 0.5);
        p.z = STORM_Z; p.y = 1 + ramp(t, 0.3, 2) * 1.2; p.flap = lerp(p.flap, -1.05, blow); p.yaw = ramp(t, 0.7, 2.1) * 6.2832 * (t < 2.1 ? 1 : 0);
        p.happy = ramp(t, 0.2, 0.6); p.lid = 1 - p.happy; p.jaw = pulse(t, 0, 0.1, 1, 1.5);
        break;
      }
      case 'worlds': {
        if (this.island < 0) return this.circle(t + 1.5);
        const [x, y, z] = this.islandAt(this.island), hop = Math.abs(Math.sin(time * 3.2)) * pulse(t, 1.9, 2.2, 4.4, 5);
        p.x = x - 1.5; p.y = y + 1.2 + hop * 0.35; p.z = z + 1.1; p.yaw = 0.3; p.happy = pulse(t, 1.9, 2.1, 4.4, 4.7); p.lid = blink * (1 - p.happy); p.sq += hop * 0.05;
        p.hy = Math.sin(time * 0.7) * 0.3 * ramp(t, 4.6, 5.4) + 0.12; p.gx = 0.3; p.open = hop * 0.4; p.raise = hop * 0.5; p.jaw = pulse(t, 2, 2.2, 3.2, 3.6);
        break;
      }
      case 'finale': case 'leave': case 'done': {
        const w = beat === 'finale' ? pulse(t, 2.7, 3.2, 7.5, 8.2) : 0;
        p.z = STORM_Z; p.y = 0.9 + Math.sin(time * 1.3) * 0.05; p.wave = w; p.waveA = 0.95 + Math.sin(t * 8.5) * 0.3; p.hr = w * -0.14; p.happy = pulse(t, 2.7, 3, 5.6, 5.9); p.lid = blink * (1 - p.happy); p.jaw = pulse(t, 2.8, 3, 4.4, 4.8);
        if (beat !== 'finale') {
          const g = ramp(t, 0.12, 0.9); p.open = ramp(t, 0.05, 0.4); p.raise = 0.3; p.flap = -Math.sin(t * 9) * 0.6 * p.open; p.sq = 1 - pulse(t, 0, 0.12, 0.15, 0.3) * 0.16; p.z += g * 9; p.y += g * 0.4; p.pitch = g * 0.5; p.hp = -g * 0.45; p.tuck = g; p.happy = 1; p.lid = 0;
        }
        break;
      }
    }
    return p;
  }

  private hover(p: Pose, time: number, pitch: number): void {
    const w = time * 7.2;
    p.pitch = pitch; p.hp = -pitch * 0.8; p.open = 1; p.raise = 0.12; p.flap = Math.sin(w) * 0.62; p.bend = -Math.cos(w) * 0.55; p.tuck = 0.8; p.tail = 0.6;
  }

  private path(t: number): V3 {
    const s = Math.max(0, t - 0.75);
    return [Math.sin(s * 0.62) * 3.2 * ramp(s, 1, 5) * (1 - ramp(t, FLIGHT - 3, FLIGHT)), 3.4 * ramp(s, 0, 1.5) + Math.sin(s * 0.9) * 1.1 * ramp(s, 1, 4) - 1.4 * ramp(t, 9, FLIGHT), (13 * s * s) / (s + 1.2)];
  }

  private flight(t: number): Pose {
    const p: Pose = { ...REST }, go = ramp(t, 0.72, 1.75), [x, y, z] = this.path(t), ahead = this.path(t + 0.1);
    const crouch = pulse(t, 0, 0.5, 0.62, 0.85), glide = Math.max(pulse(t, 5.6, 6.4, 7.6, 8.4), pulse(t, 10.6, 11.2, 12, 12.6)), w = 7.6 * t;
    const spin = t - this.spinAt, turning = spin < 1.15;
    Object.assign(p, { x, y, z });
    p.sq = 1 - crouch * 0.2 + pulse(t, 0.7, 0.85, 1, 1.5) * 0.14;
    p.open = ramp(t, 0.15, 0.8); p.raise = lerp(0.75 * ramp(t, 0.15, 0.7), 0.06, go); p.tuck = go; p.tail = lerp(0.2, 0.75, go);
    p.pitch = go * 1.2 - (ahead[1] - y) * 0.7 * go; p.hp = -go * 0.98; p.yaw = Math.atan2(ahead[0] - x, Math.max(0.4, ahead[2] - z)) * go;
    p.roll = -(ahead[0] - x) * 1.5 * go + (turning ? ramp(spin, 0, 1.15) * 6.2832 : 0);
    p.flap = Math.sin(w) * lerp(0.68, 0.06, glide) * ramp(t, 0.6, 0.9) + 0.06; p.bend = -Math.cos(w) * lerp(0.6, 0.05, glide) * go;
    if (turning) { const f = pulse(spin, 0, 0.2, 0.8, 1.15); p.open = lerp(1, 0.55, f); }
    p.happy = Math.max(turning ? 1 : 0, pulse(t, 8.6, 8.9, 11, 11.4)); p.lid = (1 - p.happy) * (1 - pulse((t % 3.1) / 3.1, 0, 0.02, 0.025, 0.05)) * 0.95;
    p.jaw = turning ? pulse(spin, 0, 0.15, 0.9, 1.15) : pulse(t, 8.7, 8.9, 9.8, 10.2) * 0.8;
    return p;
  }

  /** Vuelo en bucle alrededor de las islas en la vista general. */
  private circle(t: number): Pose {
    const wide = this.aspect > 1, at = (s: number): V3 => [Math.sin(s * 0.62) * (wide ? 12 : 5.4), (wide ? 1.6 : 1.4) + Math.sin(s * 0.93 + 0.6) * (wide ? 4.6 : 8), WORLD_Z + 5.5 + Math.cos(s * 0.62) * 3];
    const p: Pose = { ...REST }, a = at(t), b = at(t + 0.1), vx = b[0] - a[0], vz = b[2] - a[2];
    this.hover(p, this.time * 0.9, 1.0 - clamp((b[1] - a[1]) * 1.1, -0.5, 0.6));
    [p.x, p.y, p.z] = a; p.yaw = Math.atan2(vx, vz + 0.12); p.roll = -Math.cos(t * 0.62) * 0.12; p.tuck = 1;
    return p;
  }

  /** Trayecto entre dos posturas: aletea, se inclina y describe un arco en vez de deslizarse. */
  private travel(p: Pose, a: Pose, b: Pose, e: number): void {
    const d = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), f = pulse(e, 0, 0.12, 0.72, 1) * clamp(d / 3), w = this.time * 8;
    p.y += Math.sin(e * Math.PI) * Math.min(2, d * 0.16);
    p.open = lerp(p.open, 1, f); p.flap = lerp(p.flap, Math.sin(w) * 0.7, f); p.bend = lerp(p.bend, -Math.cos(w) * 0.6, f); p.tuck = Math.max(p.tuck, f); p.tail = lerp(p.tail, 0.8, f);
    p.yaw += clamp((b.x - a.x) * 0.1, -0.9, 0.9) * f; p.pitch = lerp(p.pitch, 0.5, f); p.hp = lerp(p.hp, -0.4, f);
  }

  // ---------- Cámara ----------

  private cam(p: Pose): Cam {
    const { beat, t, time } = this, wide = this.aspect > 1;
    const sway: V3 = [Math.sin(time * 0.31) * 0.14, Math.sin(time * 0.43 + 1) * 0.09, 0];
    const orbit = (c: V3, az: number, h: number, d: number): V3 => [c[0] + Math.sin(az) * d, c[1] + h, c[2] + Math.cos(az) * d];
    const at = (pos: V3, target: V3, shift = 1, roll = 0): Cam => ({ p: add(pos, sway), t: target, roll, shift });
    const body: V3 = [p.x, p.y + 0.45, p.z];
    switch (beat) {
      case 'night': case 'snooze': {
        const e = beat === 'snooze' ? 1 : ramp(t, 0.2, 6.2), d = beat === 'snooze' ? 7.2 : 9.4 - Math.min(1.2, Math.max(0, t - 6) * 0.05);
        return at([lerp(-3.2, -0.5, e), lerp(7.5, 0.7, e), lerp(17, d, e)], [lerp(-6.5, 0, e), lerp(13, 0.5, e), lerp(-12, 0, e)], e, lerp(0.1, 0, e));
      }
      case 'wake': {
        const e = ramp(t, 4, 6.4), eye: V3 = [0.46, 1.27, 0.72], dir: V3 = [0.56, 0.02, 0.83], d = lerp(2.5, 1.75, ramp(t, 1, 4));
        return at(mix3(add(eye, k(dir, d)), orbit([0, 0.45, 0], lerp(0.62, -0.12, ramp(t, 4, 9)), 0.35, 8.8), e), mix3(eye, [0, 0.62, 0], e), lerp(0.25, 1, e), (1 - e) * 0.07);
      }
      case 'flight': {
        const [lx, ly, lz] = this.path(t - 0.12 * pulse(t, 2.2, 4.2, 7.4, 9.5)), c: V3 = [lx * 0.8, ly + 0.45, lz + 0.5 * ramp(t, 7.4, 10)];
        const az = Math.PI * ramp(t, 0.9, 4.2) + (Math.PI - 0.5) * ramp(t, 7.4, 10.8), behind = pulse(t, 2.2, 4.2, 7.4, 10);
        return at(orbit(c, az, lerp(0.3, 2.3, behind), lerp(8.6, 11.5, ramp(t, 1.5, 4)) - pulse(t, 0.8, 1.5, 2, 3.4) * 1.6), [c[0], c[1] + behind * 0.4, c[2] + behind * 2.2], 1, Math.sin(az) * 0.1 - p.roll % 3 * 0.02);
      }
      case 'storm': {
        const hit = t - this.hitAt, shake = 0.05 * ramp(t, 1, 2.5) + pulse(hit, 0, 0.04, 0.1, 0.7) * 0.3;
        const c = at(orbit([0, 1.3, STORM_Z], -0.5 + t * 0.02, -0.3, 8.8 + pulse(hit, 0, 0.1, 0.2, 0.9) * 1.4), body, 1, Math.sin(t * 0.8) * 0.03);
        c.p = add(c.p, [Math.sin(time * 31) * shake, Math.sin(time * 37 + 2) * shake, 0]);
        return c;
      }
      case 'clear': return at(orbit([0, 1.6, STORM_Z], lerp(-0.45, -0.12, ramp(t, 0, CLEAR)), 0.3, lerp(8.8, 12.5, ramp(t, 0.3, CLEAR + 1))), body, 1);
      case 'worlds': {
        if (this.island < 0) return at([Math.sin(time * 0.2) * 1.6, wide ? 1.5 : 1.2, WORLD_Z + (wide ? 37 : 41)], [0, 1.2, WORLD_Z], wide ? 0 : 0.5);
        const c = this.islandAt(this.island), a = 0.1 + Math.sin(time * 0.25) * 0.16;
        return at(orbit(c, a, 2.6, wide ? 13.5 : 14), add(c, [0, 1.1, 0]), 1);
      }
      default: return at(orbit([0, 1.35, STORM_Z], 0.02, 0.2, 10.2), [0, 1.35, STORM_Z], wide ? 1 : 0.9);
    }
  }

  // ---------- Luz ----------

  private look(): Look {
    const { beat, t } = this;
    switch (beat) {
      case 'night': case 'snooze': return { ...LOOKS.night, dof: 0.55 };
      case 'wake': { const l = mixLook(LOOKS.night, LOOKS.dawn, ramp(t, 2.3, 5)); l.dof = lerp(1, 0.4, ramp(t, 4.5, 6.5)) * ramp(t, 0.2, 1); return l; }
      case 'flight': return mixLook(LOOKS.morning, LOOKS.storm, ramp(t, 11.6, FLIGHT) * 0.75);
      case 'storm': { const l = mixLook(LOOKS.storm, LOOKS.gold, this.hits * 0.13); l.vig = 0.55 - this.hits * 0.1; return l; }
      case 'clear': return { ...LOOKS.gold, shafts: 1.1 - ramp(t, 1, CLEAR) * 0.88 };
      case 'worlds': return { ...LOOKS.gold };
      default: return { ...LOOKS.cream };
    }
  }

  // ---------- Decorado ----------

  private islands(): Island[] {
    const { beat, t, time } = this;
    if (beat === 'flight') return WAY.map((w, i) => ({ ...w, y: w.y + Math.sin(time * 0.7 + i) * 0.25 }));
    if (beat !== 'clear' && beat !== 'worlds' && beat !== 'finale') return [];
    return Array.from({ length: 6 }, (_, i) => {
      const [x, y, z] = this.islandAt(i);
      const born = beat === 'clear' ? ramp(t, 0.5 + i * 0.22, 1.7 + i * 0.22) : 1, gone = beat === 'finale' ? ramp(t, 0, 1.9) : 0;
      const on = this.island === i && beat === 'worlds' ? ramp(t, 1.1, 2.2) : 0, other = this.island >= 0 && this.island !== i && beat === 'worlds' ? ramp(t, 0.2, 1.4) : 0;
      return { x: x * (1 + gone * 1.4 + other * 0.5), y: y + (y - (this.island >= 0 ? this.islandAt(this.island)[1] : y)) * other * 0.7 + Math.sin(time * 0.8 + i * 1.7) * 0.22 * (1 - on) - (1 - born) * 7, z: z - gone * 30 - other * 34, size: (0.2 + 0.8 * born) * (1 - gone * 0.98) * (1 - other * 0.15) * (1 + pulse(t, 1.6, 1.85, 1.9, 2.4) * 0.05 * on), live: on };
    });
  }

  private sprites(p: Pose, islands: Island[], near: (z: number) => boolean): number[] {
    const { beat, t, time } = this, out: number[] = [];
    const put = (pos: V3, size: number, c: V3, a: number, kind: Kind, additive = 0, rot = 0, extra = 0) => { if (a > 0.004) out.push(...pos, size, ...c, a, kind, additive, rot, extra); };
    const white: V3 = [1, 1, 1], gold: V3 = [1, 0.78, 0.36];
    const cream = beat === 'finale' ? 1 - ramp(t, 0.6, 2.4) : beat === 'leave' || beat === 'done' ? 0 : 1;
    if (beat !== 'storm' || t < 3) for (const c of CLOUDS) if (near(c[2])) put([c[0] + Math.sin(time * 0.1 + c[2]) * 0.6, c[1], c[2]], c[3], white, 0.82 * cream, Kind.Puff);

    // Plumón: estallidos (estirón, despegue, golpes de ala, aterrizajes) y caída suave final.
    const burst = (at: V3, t0: number, n: number, power: number, seed: number) => {
      if (t0 < 0 || t0 > 5) return;
      for (let i = 0; i < n; i++) {
        const a = rnd(seed + i) * 6.2832, e = rnd(seed + i + 40) * 2 - 0.7, v = power * (0.4 + rnd(seed + i + 80)), m = 1 - Math.exp(-t0 * 1.9);
        put([at[0] + Math.cos(a) * v * m + Math.sin(t0 * 2 + i) * 0.2, at[1] + e * v * 0.7 * m - t0 * t0 * 0.12 - t0 * 0.12, at[2] + Math.sin(a) * v * m], 0.13 + rnd(i + seed) * 0.15, FEATHERS[i % 5], pulse(t0, 0, 0.1, 2.6, 4.6) * 0.95, Kind.Down, 0, a + t0 * (1 + rnd(i)) * 1.4, t0 * 3 + i);
      }
    };
    const body: V3 = [p.x, p.y + 0.4, p.z];

    if (beat === 'night' || beat === 'snooze' || beat === 'wake') {
      const dim = beat === 'wake' ? 1 - ramp(t, 2.6, 4.6) : 1;
      for (let i = 0; i < 34; i++) {
        const s = i * 1.37, pos: V3 = [(rnd(i) - 0.5) * 11 + Math.sin(time * 0.33 + s) * 0.9, (rnd(i + 60) - 0.42) * 7.5 + Math.sin(time * 0.47 + s * 2) * 0.6, (rnd(i + 90) - 0.55) * 9 + Math.cos(time * 0.29 + s) * 0.7];
        put(pos, 0.15 + rnd(i + 7) * 0.13, [1, 0.82, 0.32], dim * clamp(0.5 + 0.6 * Math.sin(time * (0.9 + rnd(i)) + s * 3)), Kind.Glow, 1);
      }
      if (beat === 'snooze') burst(body, t, 7, 1.5, 11);
      if (beat === 'wake') burst(body, t - 5.6, 34, 3.2, 23);
    }
    if (beat === 'flight') {
      burst([0, 0.2, 0], t - 0.8, 26, 3.4, 51);
      // Estela dorada que sigue el recorrido exacto de las puntas de las alas.
      for (let i = 1; i < 34; i++) {
        const age = i * 0.035, q = this.path(t - age), side = i % 2 ? 1 : -1;
        if (t - age > 1) put([q[0] + side * (1.9 + rnd(i) * 0.3), q[1] + 0.3 + Math.sin((t - age) * 7.6) * side * 0.15, q[2] - 0.6], 0.1 + 0.1 * (1 - i / 34), gold, (1 - i / 34) * 0.65, i % 5 ? Kind.Glow : Kind.Spark, 1, i);
      }
      const spin = t - this.spinAt;
      if (spin < 2.5) for (let i = 0; i < 40; i++) {
        const a = (i / 40) * 12.566, q = this.path(this.spinAt + (i / 40) * 1.15);
        if (spin > (i / 40) * 1.15) put([q[0] + Math.cos(a) * 1.9, q[1] + 0.4 + Math.sin(a) * 1.9, q[2] + spin * 3], 0.2 + rnd(i) * 0.16, TINTS[i % 6], (1 - spin / 2.5) * 0.95, i % 3 ? Kind.Spark : Kind.Glow, 1, a);
      }
      // Jirones de nube que pasan rozando la cámara: dan la sensación de velocidad.
      for (let i = 0; i < 12; i++) { const z = ((i * 9.1 + 400 - p.z * 0.35) % 34) - 12; put([p.x + (i % 2 ? 1 : -1) * (4.5 + rnd(i) * 5), p.y - 3 + rnd(i + 5) * 7, p.z + z], 2.4 + rnd(i + 8) * 2, white, 0.3 * ramp(t, 3, 5) * (1 - ramp(t, 12, 14)) * pulse(z, -12, -8, 17, 22), Kind.Puff); }
    }

    // Tormenta: muro de nubes negras y palabras que pesan; cada golpe de ala aparta un tercio.
    const closing = beat === 'flight' ? ramp(t, FLIGHT - 3.4, FLIGHT) : 1;
    if ((beat === 'flight' && t > FLIGHT - 3.4) || beat === 'storm' || (beat === 'clear' && t < 2.2)) {
      const blown = beat === 'clear' ? t : t - this.hitAt, level = this.hits - 1 + (this.hits ? ramp(blown, 0, 0.7) : 1), c: V3 = beat === 'flight' ? [p.x, p.y, p.z] : [0, 1, STORM_Z];
      for (let i = 0; i < 64; i++) {
        const a = rnd(i) * 6.2832, up = (rnd(i + 33) - 0.5) * 17, shell = 8.5 + rnd(i + 66) * 9 + (1 - closing) * 26 + level * 3.4 + (beat === 'clear' ? ramp(t, 0, 1.6) * 42 : 0);
        const ang = a + time * 0.05 * (i % 2 ? 1 : -1);
        put([c[0] + Math.sin(ang) * shell, c[1] + up * (1 + level * 0.12), c[2] - Math.abs(Math.cos(ang)) * shell * 0.9 - 1.5 + (i % 6 ? 0 : shell * 0.9)], 4.2 + rnd(i + 99) * 3, k([0.8, 0.84, 1.05], 0.1 + rnd(i + 130) ** 1.6), (0.95 - level * 0.16) * closing * (beat === 'clear' ? 1 - ramp(t, 0.1, 1.7) : 1), Kind.Puff, 0, i);
      }
      if (beat !== 'flight') for (let i = 0; i < WORDS.length; i++) {
        const out1 = i % 3 < this.hits - 1 ? 1 : i % 3 === this.hits - 1 ? ramp(blown, 0, 0.9) : 0, a = i * 2.4 + t * 0.11, r = this.aspect > 1 ? 4.3 : 1.75, side = Math.sin(a);
        const drop = beat === 'storm' ? ramp(t, 0.7 + i * 0.2, 1.9 + i * 0.2) : 1;
        put([c[0] + side * r * (1 + out1 * 3.5), c[1] + 0.6 + ((i % 4) - 1.4) * 1.35 + (1 - drop) * 6 + out1 * (rnd(i) * 6 - 1) + Math.sin(time + i) * 0.1, c[2] + Math.cos(a) * 1.5 + 0.3 + out1 * 3], (this.aspect > 1 ? 0.36 : 0.29) + (i % 3) * 0.07 + out1 * 0.25, [0.62, 0.66, 0.82], drop * (1 - out1) * (Math.cos(a) < 0 ? 0.6 : 0.95), Kind.Word, 0, Math.sin(i * 5) * 0.14 + out1 * (i % 2 ? 2 : -2), i);
      }
      if (beat !== 'flight' && this.hits && blown < 1.4) {
        for (let i = 0; i < 2; i++) put(body, 0.6 + ramp(blown - i * 0.12, 0, 1.1) * 11, [0.9, 0.95, 1], pulse(blown - i * 0.12, 0, 0.06, 0.2, 1) * 0.7, Kind.Ring, 1);
        burst(body, blown, 16, 4, 200 + this.hits * 20);
      }
      if (beat === 'storm') for (let i = 0; i < 46; i++) { const y = ((rnd(i) * 14 + 100 - time * 9) % 14) - 6; put([(rnd(i + 20) - 0.5) * 12, 1 + y, STORM_Z + (rnd(i + 40) - 0.5) * 8], 0.05, [0.6, 0.7, 1], 0.5 * (1 - this.hits * 0.3) * ramp(t, 0.5, 2), Kind.Glow, 1); }
    }
    if (beat === 'clear') {
      burst(body, t, 40, 6.5, 300);
      for (let i = 0; i < 46; i++) { const a = i * 2.399, r = Math.sqrt(i) * 1.1 * ramp(t, 0, 1.8); put([Math.cos(a) * r, 1.4 + Math.sin(a) * r, STORM_Z + (rnd(i) - 0.5) * 4], 0.16 + rnd(i) * 0.22, TINTS[i % 6], pulse(t, 0.05, 0.4, 1.6, 3.4) * (0.5 + 0.5 * Math.sin(time * 9 + i)), Kind.Spark, 1, i + t); }
    }
    if (beat === 'worlds') {
      islands.forEach((s, i) => {
        for (let j = 0; j < 7; j++) { const a = j * 0.9 + time * (0.25 + s.live * 0.5); put([s.x + Math.cos(a) * 3.5, s.y + 0.4 + ((j * 0.83 + time * 0.35) % 4.2), s.z + Math.sin(a) * 2.6], 0.15 + s.live * 0.05, TINTS[i], Math.sin((((j * 0.83 + time * 0.35) % 4.2) / 4.2) * Math.PI) * (0.35 + s.live * 0.55), j % 2 ? Kind.Spark : Kind.Glow, 1, a); }
        if (i === 0) for (let j = 0; j < 4; j++) { const u = (time * 0.4 + j / 4) % 1; put([s.x + 0.9 + Math.sin(u * 5 + j) * 0.18, s.y + 2.5 + u * 2.2, s.z - 0.2], 0.35 + u * 0.7, white, Math.sin(u * 3.14) * (0.25 + s.live * 0.4), Kind.Puff); }
        if (i === 5) for (let j = 0; j < 9; j++) { const u = (time * 0.17 + j / 9) % 1; put([s.x + 0.6 + Math.sin(u * 6 + j * 2) * 1.5, s.y + 1 + u * 4.4, s.z + Math.cos(j * 3) * 1.4], 0.16 + rnd(j) * 0.26, [0.75, 0.95, 1], Math.sin(u * 3.14) * (0.5 + s.live * 0.5), Kind.Bubble); }
      });
      if (this.island >= 0) { const s = islands[this.island]; burst([s.x - 1.5, s.y + 1, s.z + 1], t - 1.75, 12, 1.9, 400); for (let i = 0; i < 26; i++) { const a = i * 2.399, u = ramp(t, 1.7, 3) * (1 + rnd(i)); put([s.x + Math.cos(a) * 1.9 * u, s.y + 0.6 + u * 1.6 + Math.sin(a) * u, s.z + Math.sin(a) * 1.6 * u], 0.24, TINTS[this.island], pulse(t, 1.7, 1.9, 2.4, 3.6), Kind.Spark, 1, a); } }
    }
    if (beat === 'finale' || beat === 'leave') {
      const on = ramp(t, 1.4, 2.6);
      for (let i = 0; i < 9; i++) put([(i - 4) * 0.62, -0.75 - Math.abs(i - 4) * 0.06 + Math.sin(time + i) * 0.04, STORM_Z + (i % 3) * 0.35 - 0.5], 1.25 - Math.abs(i - 4) * 0.13, white, (beat === 'leave' ? 1 : on) * 0.95, Kind.Puff);
      for (let i = 0; i < 26; i++) { const y = 7.5 - ((rnd(i) * 12 + t * (0.55 + rnd(i + 4) * 0.5)) % 12); put([(rnd(i + 9) - 0.5) * (this.aspect > 1 ? 20 : 8) + Math.sin(time * 0.8 + i) * 0.5, y, STORM_Z - 2.5 + rnd(i + 12) * 4], 0.13 + rnd(i + 2) * 0.13, i % 2 ? TINTS[(i >> 1) % 6] : FEATHERS[(i >> 1) % 5], (beat === 'leave' ? 1 - ramp(t, 0, 0.5) : ramp(t, 1.6, 3)) * 0.9, Kind.Down, 0, time * 0.7 + i, time * 1.6 + i); }
    }
    const tap = time - this.tapAt;
    if (tap < 0.9 && beat !== 'storm') for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.2832 + 0.3, r = 1.5 + ramp(tap, 0, 0.8) * 1.1; put([p.x + Math.cos(a) * r, p.y + 0.6 + Math.sin(a) * r, p.z + 0.4], 0.16, TINTS[i % 6], pulse(tap, 0, 0.1, 0.3, 0.9) * 0.8, Kind.Spark, 1, a); }
    return out;
  }
}
