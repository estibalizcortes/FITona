import { ChangeDetectionStrategy, Component, ElementRef, NgZone, OnDestroy, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { Fiona, FionaPose } from '../shared/fiona';
import { CAMERA_PATH, LOOK_PATH, SCENE_COUNT, V3, catmull, sceneAt, sceneProgress, smoother, textAlpha } from './camera';
import { Intro } from './state';

interface Scene { title: string; sub: string; pose: FionaPose; top: string; bottom: string; props: string[]; }

const SCENES: Scene[] = [
  { title: '¡Hola! Soy Fiona', sub: 'Te enseño FITona en un minuto. Toca para seguirme.', pose: 'greeting', top: '#ffd36e', bottom: '#ff9ec7', props: ['☀️', '☁️', '🌈', '🎈', '🌸', '⭐'] },
  { title: 'Comer rico, sin agobios', sub: 'Registra lo que comes, planifica y haz la compra a tu ritmo.', pose: 'cooking', top: '#ffe08a', bottom: '#ff9a76', props: ['🥑', '🍳', '🍅', '🥕', '🍓', '🥖', '🧀'] },
  { title: 'Tu trabajo, en orden', sub: 'Tareas, reuniones y notas en un solo sitio.', pose: 'working', top: '#8fd3ff', bottom: '#8d8bff', props: ['💻', '📅', '✅', '📎', '☕', '💡', '📝'] },
  { title: 'Escucha a tu cuerpo', sub: 'Síntomas, sueño y medicación, sin juicios.', pose: 'resting', top: '#ff8fa3', bottom: '#ffc8a2', props: ['❤️', '💊', '🩺', '😴', '🌙', '💧', '🫶'] },
  { title: 'Muévete como te apetezca', sub: 'Correr, fuerza o bachata: todo suma.', pose: 'sport', top: '#7be8b0', bottom: '#2ec4b6', props: ['👟', '🏃', '🏋️', '💃', '🥇', '⚡', '🎶'] },
  { title: 'Cuentas claras', sub: 'Gastos e ingresos sin hojas de cálculo.', pose: 'saving', top: '#b6f08a', bottom: '#ffd23f', props: ['💶', '🪙', '🐷', '📈', '💳', '🧾', '✨'] },
  { title: 'Un ratito para ti', sub: 'Rutinas de cuidado personal, sin presión.', pose: 'care', top: '#d9a7ff', bottom: '#8ee3ef', props: ['🧴', '🛁', '🌿', '🕯️', '🧖', '🫧', '🌷'] },
  { title: 'Todo listo', sub: 'Sin rachas ni culpas. Solo tú y Fiona.', pose: 'celebrating', top: '#ffb36b', bottom: '#ff6fa5', props: ['🎉', '🎊', '🦜', '💚', '🌟', '🥳', '🎈'] },
];
const CONFETTI = ['#ff4d8d', '#ffd23f', '#3ddc97', '#4cc9f0', '#9b5de5', '#ffffff'];

const hex = (c: string): V3 => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const rgb = (c: V3, a = 1): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
const norm = (v: V3): V3 => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

interface Prop { p: V3; s: number; sprite: HTMLCanvasElement | null; emoji: string; ph: number; }
interface Dot { p: V3; s: number; c: string; ph: number; }

/**
 * Introducción cinematográfica de FITona: ocho escenas gobernadas por una única variable de progreso (0..1).
 * Cámara 3D propia sobre canvas 2D (sin Three.js): posición y mirada siguen dos curvas Catmull-Rom.
 * Cada toque avanza una escena con una transición (zoom + iris centrado en Fiona); nada de scroll.
 */
@Component({
  selector: 'app-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona],
  host: { role: 'dialog', 'aria-label': 'Introducción de FITona', '(pointerup)': 'tap()', '(document:keydown)': 'key($event)' },
  template: `
    <canvas #cv aria-hidden="true"></canvas>
    <div class="iris" #iris aria-hidden="true"></div>
    <div class="fiona" #fiona><app-fiona [pose]="scenes[scene()].pose" [size]="fsize()" label="Fiona, la mascota de FITona" /></div>
    <div class="texts" aria-live="polite">
      @for (s of scenes; track s.title; let i = $index) {
        <div class="t" [class.cur]="i === scene()" [attr.aria-hidden]="i === scene() ? null : 'true'"><h1>{{ s.title }}</h1><p>{{ s.sub }}</p></div>
      }
    </div>
    <div class="hint" #hint>{{ scene() === last ? 'Toca para entrar a FITona' : 'Toca para continuar' }}</div>
    <div class="prog" role="progressbar" aria-label="Progreso de la introducción" aria-valuemin="1" [attr.aria-valuemax]="scenes.length" [attr.aria-valuenow]="scene() + 1">
      <i #fill></i>@for (s of scenes; track s.title) { <b></b> }
    </div>
    <button type="button" class="leave" (pointerup)="$event.stopPropagation()" (click)="skip()">Saltar</button>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 2000; overflow: hidden; touch-action: manipulation; user-select: none; -webkit-user-select: none; -webkit-tap-highlight-color: transparent; cursor: pointer; background: #ffd36e; font-family: var(--font, system-ui, sans-serif); color: #2d2a3e; }
    canvas, .iris { position: absolute; inset: 0; width: 100%; height: 100%; }
    .iris { pointer-events: none; }
    .fiona { position: absolute; left: 50%; top: 61%; translate: -50% -50%; will-change: transform; transform-origin: 50% 30%; pointer-events: none; filter: drop-shadow(0 14px 18px rgba(45, 42, 62, .22)); }
    .texts { position: absolute; inset: 0; pointer-events: none; }
    .t { position: absolute; left: 0; right: 0; top: max(11%, calc(env(safe-area-inset-top) + 64px)); padding: 0 24px; text-align: center; opacity: 0; will-change: opacity, transform; }
    h1 { margin: 0 0 8px; font-size: clamp(1.9rem, 7.4vw, 3.2rem); line-height: 1.05; font-weight: 900; letter-spacing: -.02em; text-shadow: 0 2px 0 rgba(255, 255, 255, .85), 0 0 22px rgba(255, 255, 255, .7); }
    p { margin: 0 auto; max-width: 26ch; font-size: clamp(1rem, 3.6vw, 1.25rem); font-weight: 700; text-shadow: 0 0 14px rgba(255, 255, 255, .9); }
    .hint { position: absolute; left: 0; right: 0; bottom: calc(env(safe-area-inset-bottom) + 46px); text-align: center; font-weight: 800; font-size: 1rem; background: none; pointer-events: none; text-shadow: 0 0 12px #fff; animation: pulse 1.6s ease-in-out infinite; }
    .prog { position: absolute; left: 24px; right: 24px; bottom: calc(env(safe-area-inset-bottom) + 22px); height: 8px; border-radius: 8px; background: rgba(255, 255, 255, .55); display: flex; justify-content: space-between; align-items: center; pointer-events: none; }
    .prog i { position: absolute; left: 0; top: 0; bottom: 0; width: 0; border-radius: 8px; background: #2d2a3e; }
    .prog b { position: relative; width: 12px; height: 12px; border-radius: 50%; background: #fff; border: 2px solid #2d2a3e; box-sizing: border-box; }
    .leave { position: absolute; right: 14px; top: calc(env(safe-area-inset-top) + 12px); min-width: 44px; min-height: 44px; padding: 0 18px; border: 2px solid #2d2a3e; border-radius: 24px; background: rgba(255, 255, 255, .85); color: #2d2a3e; font-size: .95rem; font-weight: 800; font-family: inherit; width: auto; left: auto; box-shadow: none; cursor: pointer; }
    .leave:focus-visible { outline: 3px solid #2d2a3e; outline-offset: 2px; }
    @keyframes pulse { 50% { opacity: .45; transform: translateY(-3px); } }
    @media (prefers-reduced-motion: reduce) { .hint { animation: none; } }
  `,
})
export class IntroPage implements OnDestroy {
  protected readonly scenes = SCENES;
  protected readonly last = SCENE_COUNT - 1;
  protected readonly scene = signal(0);
  protected readonly fsize = signal(240);

  private readonly intro = inject(Intro);
  private readonly zone = inject(NgZone);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly irisEl = viewChild.required<ElementRef<HTMLElement>>('iris');
  private readonly fionaEl = viewChild.required<ElementRef<HTMLElement>>('fiona');
  private readonly hintEl = viewChild.required<ElementRef<HTMLElement>>('hint');
  private readonly fillEl = viewChild.required<ElementRef<HTMLElement>>('fill');

  /** Variable maestra: progreso del recorrido, 0..1. */
  private p = 0;
  private pulse = 0;
  private anim: { from: number; to: number; start: number; dur: number } | null = null;
  private exit: { start: number; dur: number } | null = null;
  private raf = 0;
  private w = 0;
  private h = 0;
  private dpr = 1;
  private ctx!: CanvasRenderingContext2D;
  private props: Prop[] = [];
  private dots: Dot[] = [];
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  private readonly onResize = () => { this.resize(); this.kick(); };

  constructor() {
    afterNextRender(() => {
      this.ctx = this.cv().nativeElement.getContext('2d')!;
      this.build();
      this.resize();
      addEventListener('resize', this.onResize);
      this.zone.runOutsideAngular(() => this.kick());
    });
  }

  ngOnDestroy(): void { cancelAnimationFrame(this.raf); removeEventListener('resize', this.onResize); }

  protected tap(): void {
    if (this.anim || this.exit) return;
    const i = sceneAt(this.p);
    if (i < this.last) this.go(sceneProgress(i + 1));
    else this.enter();
  }

  protected key(e: KeyboardEvent): void {
    if (e.key === 'Escape') this.skip();
    else if (['Enter', ' ', 'ArrowRight'].includes(e.key) && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.tap(); }
  }

  protected skip(): void {
    if (this.exit) return;
    this.exit = { start: performance.now(), dur: 350 };
    this.kick();
  }

  private go(to: number): void { this.anim = { from: this.p, to, start: performance.now(), dur: this.reduced ? 250 : 1500 }; this.kick(); }
  private enter(): void { this.exit = { start: performance.now(), dur: this.reduced ? 300 : 1700 }; this.kick(); }

  /** Props 3D (emojis) y confeti repartidos a lo largo del recorrido. Determinista, para que la película sea siempre la misma. */
  private build(): void {
    let s = 20260101;
    const rnd = () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const sprites = new Map<string, HTMLCanvasElement>();
    const sprite = (e: string) => {
      let c = sprites.get(e);
      if (!c) {
        c = document.createElement('canvas'); c.width = c.height = 96;
        const x = c.getContext('2d')!; x.font = '72px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(e, 48, 52);
        sprites.set(e, c);
      }
      return c;
    };
    SCENES.forEach((sc, i) => {
      const cam = CAMERA_PATH[i];
      for (let k = 0; k < 11; k++) {
        const side = k % 2 ? 1 : -1;
        const emoji = sc.props[k % sc.props.length];
        this.props.push({ p: [cam[0] + side * (2.2 + rnd() * 5), cam[1] + (rnd() - 0.35) * 6, i * 18 + 3 + rnd() * 15], s: 0.9 + rnd() * 1.1, sprite: sprite(emoji), emoji, ph: rnd() * 6.28 });
      }
    });
    for (let k = 0; k < 140; k++) this.dots.push({ p: [(rnd() - 0.5) * 22, (rnd() - 0.5) * 12, rnd() * 18 * (SCENE_COUNT - 1) + 4], s: 0.07 + rnd() * 0.12, c: CONFETTI[k % CONFETTI.length], ph: rnd() * 6.28 });
  }

  private resize(): void {
    const c = this.cv().nativeElement;
    this.dpr = Math.min(devicePixelRatio || 1, 2);
    this.w = this.host.clientWidth; this.h = this.host.clientHeight;
    c.width = Math.round(this.w * this.dpr); c.height = Math.round(this.h * this.dpr);
    const fs = Math.round(Math.min(this.w * 0.62, this.h * 0.32, 320));
    if (fs !== this.fsize()) this.zone.run(() => this.fsize.set(fs));
  }

  /** Arranca el bucle; con movimiento reducido solo corre mientras hay una transición. */
  private kick(): void { if (!this.raf) this.raf = requestAnimationFrame((t) => this.frame(t)); }

  private frame(now: number): void {
    this.raf = 0;
    const a = this.anim;
    let frac = 0;
    if (a) {
      frac = Math.min((now - a.start) / a.dur, 1);
      this.p = a.from + (a.to - a.from) * smoother(frac);
      this.pulse = this.reduced ? 0 : Math.sin(Math.PI * frac);
      if (frac >= 1) { this.anim = null; this.pulse = 0; this.p = a.to; }
    }
    const i = sceneAt(this.p);
    if (i !== this.scene()) this.zone.run(() => this.scene.set(i));
    const x = this.exit ? Math.min((now - this.exit.start) / this.exit.dur, 1) : 0;
    this.draw(this.reduced ? 0 : now / 1000, x);
    if (this.exit && x >= 1) { this.zone.run(() => this.intro.close()); return; }
    if (!this.reduced || this.anim || this.exit) this.kick();
  }

  private draw(t: number, x: number): void {
    const { ctx, w, h, p } = this;
    const k = p * (SCENE_COUNT - 1);
    const i0 = Math.min(Math.floor(k), SCENE_COUNT - 2);
    const f = k - i0;
    const a = SCENES[i0], b = SCENES[i0 + 1];
    const top = mix(hex(a.top), hex(b.top), f), bot = mix(hex(a.bottom), hex(b.bottom), f);
    const sway = t ? 1 : 0;

    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, rgb(top)); g.addColorStop(1, rgb(bot));
    ctx.fillStyle = g; ctx.fillRect(0, 0, w, h);
    // manchas de luz que derivan con el progreso: refuerzan la sensación de profundidad
    for (let j = 0; j < 6; j++) {
      const bx = w * (0.5 + 0.45 * Math.sin(t * 0.15 + j * 2.1 + p * 5)), by = h * (0.5 + 0.4 * Math.cos(t * 0.12 + j * 1.7 - p * 4)), r = Math.max(w, h) * (0.28 + 0.06 * j);
      const rg = ctx.createRadialGradient(bx, by, 0, bx, by, r);
      rg.addColorStop(0, 'rgba(255,255,255,.28)'); rg.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    }

    // cámara: posición y mirada desde sus dos curvas, más una leve deriva ambiental mientras se espera
    const pos = catmull(CAMERA_PATH, p), look = catmull(LOOK_PATH, p);
    pos[0] += Math.sin(t * 0.7) * 0.25 * sway; pos[1] += Math.cos(t * 0.9) * 0.15 * sway;
    const fwd = norm([look[0] - pos[0], look[1] - pos[1], look[2] - pos[2]]);
    const right = norm(cross(fwd, [0, 1, 0]));
    const up = cross(right, fwd);
    const roll = Math.sin(t * 0.5) * 0.02 * sway + this.pulse * 0.08, cr = Math.cos(roll), sr = Math.sin(roll);
    const focal = Math.max(w, h) * 0.78 * (1 + this.pulse * 0.25);
    const proj = (q: V3): [number, number, number] => {
      const d: V3 = [q[0] - pos[0], q[1] - pos[1], q[2] - pos[2]];
      const cx = dot(d, right), cy = dot(d, up), z = dot(d, fwd);
      return [w / 2 + (cx * cr - cy * sr) / z * focal, h * 0.45 - (cx * sr + cy * cr) / z * focal, z];
    };

    type Item = { z: number; draw: () => void };
    const items: Item[] = [];
    for (const o of this.props) {
      const [sx, sy, z] = proj([o.p[0], o.p[1] + Math.sin(t * 1.3 + o.ph) * 0.25 * sway, o.p[2]]);
      if (z < 2 || z > 46) continue;
      const size = o.s * focal / z, al = Math.min(1, (46 - z) / 14, (z - 2) / 2.5);
      if (sx < -size || sx > w + size || sy < -size || sy > h + size) continue;
      items.push({ z, draw: () => { ctx.globalAlpha = al; ctx.save(); ctx.translate(sx, sy); ctx.rotate(Math.sin(t + o.ph) * 0.25 + roll); ctx.drawImage(o.sprite!, -size / 2, -size / 2, size, size); ctx.restore(); } });
    }
    for (const d of this.dots) {
      const [sx, sy, z] = proj([d.p[0] + Math.sin(t * 0.8 + d.ph) * 0.3 * sway, d.p[1] + Math.cos(t * 0.6 + d.ph) * 0.3 * sway, d.p[2]]);
      if (z < 1.5 || z > 40) continue;
      const r = d.s * focal / z;
      items.push({ z, draw: () => { ctx.globalAlpha = Math.min(1, (40 - z) / 12) * 0.9; ctx.fillStyle = d.c; ctx.beginPath(); ctx.arc(sx, sy, Math.max(r, 1), 0, 6.283); ctx.fill(); } });
    }
    items.sort((m, n) => n.z - m.z).forEach((it) => it.draw());
    ctx.globalAlpha = 1;
    if (this.pulse > 0.02) { // líneas de velocidad desde el centro: el "zoom" de la transición
      ctx.strokeStyle = `rgba(255,255,255,${this.pulse * 0.5})`; ctx.lineWidth = 3; ctx.beginPath();
      for (let j = 0; j < 28; j++) { const ang = j * 0.2244 + p * 3, r0 = Math.max(w, h) * (0.18 + 0.1 * ((j * 7) % 5) / 5), r1 = r0 + Math.max(w, h) * 0.35 * this.pulse; ctx.moveTo(w / 2 + Math.cos(ang) * r0, h * 0.61 + Math.sin(ang) * r0); ctx.lineTo(w / 2 + Math.cos(ang) * r1, h * 0.61 + Math.sin(ang) * r1); }
      ctx.stroke();
    }

    // DOM sincronizado con el progreso: textos, Fiona (match cut con iris), indicador y salida
    this.host.querySelectorAll<HTMLElement>('.t').forEach((el, j) => {
      const al = textAlpha(p, j) * (1 - Math.min(1, x * 3));
      el.style.opacity = String(al); el.style.transform = `translateY(${(1 - al) * 18}px) scale(${0.94 + 0.06 * al})`;
    });
    const nextTop = hex(SCENES[Math.min(i0 + (f > 0.5 ? 1 : 0), SCENE_COUNT - 1)].bottom);
    const irisEl = this.irisEl().nativeElement;
    const rad = Math.max(w, h) * (1.1 - 0.85 * this.pulse);
    irisEl.style.background = this.pulse > 0.02 ? `radial-gradient(circle at 50% 61%, transparent ${rad}px, ${rgb(nextTop, 0.9)} ${rad * 1.35 + 20}px)` : 'none';
    const bob = Math.sin(t * 2) * 6 * sway;
    const zoom = x ? 1 + 21 * x * x * x : 1 - 0.3 * this.pulse;
    this.fionaEl().nativeElement.style.transform = `translateY(${bob}px) rotate(${Math.sin(t * 1.3) * 2 * sway + this.pulse * 8}deg) scale(${zoom})`;
    this.fillEl().nativeElement.style.width = `${p * 100}%`;
    this.hintEl().nativeElement.style.opacity = this.anim || this.exit ? '0' : '';
    this.host.style.opacity = String(1 - Math.min(1, Math.max(0, (x - 0.55) / 0.45)));
  }
}
