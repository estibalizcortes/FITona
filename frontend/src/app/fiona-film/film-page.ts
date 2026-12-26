import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  OnDestroy,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
  viewChildren,
} from '@angular/core';
import { Intro } from '../intro/state';
import { MODULES, ModuleId } from '../core/modules';
import { Fiona, FionaPose } from '../shared/fiona';
import { Beat, Film } from './film';
import { Stage } from './stage';

const LINES: Record<ModuleId, string> = {
  food: 'Tu diario, tus recetas y el plan del día.',
  work: 'Tareas, reuniones y notas, cada cosa en su sitio.',
  health: 'Cómo te encuentras, medicación y citas.',
  money: 'Gastos, ingresos y presupuestos, sin sustos.',
  sport: 'Carreras, fuerza y bachata, a tu ritmo.',
  care: 'Rutinas y productos para cuidarte.',
  travel: 'Los sitios donde has estado y los que te esperan.',
  wishes: 'Lo que quieres comprar, a tu precio.',
  ideas: 'Los vídeos que te gustan, convertidos en fichas.',
  reading: 'Tus libros, con tus estrellas y tus reseñas.',
};
/** Gestos de la Fiona en SVG para los equipos sin WebGL2. */
const POSES: Record<Beat, FionaPose> = {
  night: 'resting',
  snooze: 'waking',
  wake: 'greeting',
  flight: 'celebrating',
  storm: 'thinking',
  clear: 'celebrating',
  worlds: 'greeting',
  finale: 'greeting',
  leave: 'greeting',
  done: 'greeting',
};

/** Intro cinematográfica: pone en marcha el guion (`Film`), lo pinta (`Stage`) y añade encima textos y botones reales, accesibles por teclado. */
@Component({
  selector: 'app-film-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona],
  template: `
    <dialog
      #dlg
      tabindex="-1"
      autofocus
      (keydown)="key($event)"
      aria-label="Introducción de FITona"
      (cancel)="$event.preventDefault(); exit()"
      [class.flat]="flat()"
      [class.light]="beat() === 'finale' || beat() === 'leave'"
      [attr.data-beat]="beat()"
    >
      <canvas #cv [class.on]="on()" aria-hidden="true"></canvas>
      @if (flat()) {
        <app-fiona class="svg" [pose]="pose()" [size]="260" />
      }
      @if (beat() !== 'finale' && beat() !== 'leave') {
        <button
          type="button"
          class="touch"
          [attr.aria-label]="prompt() || 'Continuar'"
          (click)="tap()"
        ></button>
      }
      <div class="scrim" aria-hidden="true"></div>

      @if (beat() === 'worlds') {
        <div class="tags" [class.away]="island() >= 0">
          @for (m of modules; track m.id; let i = $index) {
            <button
              type="button"
              #tag
              class="tag"
              [class.seen]="seen()[i]"
              [attr.aria-label]="'Visitar ' + m.name"
              (click)="visit(i)"
            >
              {{ m.name }}
            </button>
          }
        </div>
      }

      <div class="copy">
        @for (c of caption() ? [caption()] : []; track c) {
          <p class="line" aria-hidden="true">
            @for (w of c.split(' '); track $index) {
              <span [style.animation-delay.ms]="$index * 85">{{ w }}</span>{{ ' ' }}
            }
          </p>
        }
        @if (beat() === 'worlds' && island() >= 0) {
          @for (m of [modules[island()]]; track m.id) {
            <div class="world">
              <h2>{{ m.name }}</h2>
              <p>{{ lines[m.id] }}</p>
            </div>
          }
        }
        @if (beat() === 'finale' && late()) {
          <div class="end">
            <h1>FITona</h1>
            <p>Come, muévete, descansa. Sin culpa.</p>
            <button type="button" class="go" (click)="leave()">Entrar en FITona</button>
            <button type="button" class="again" (click)="replay()">Ver otra vez</button>
          </div>
        }
        @if (prompt() && beat() !== 'finale') {
          <p class="prompt" [class.show]="ready()" aria-hidden="true"><i></i>{{ prompt() }}</p>
        }
        @if (beat() === 'worlds' && ready()) {
          <button type="button" class="next" (click)="finish()">Seguir volando</button>
        }
      </div>
      <p class="sr-only" aria-live="polite">{{ spoken() }}</p>
      @if (beat() !== 'finale' && beat() !== 'leave') {
        <button type="button" class="out" (click)="exit()">Saltar intro</button>
      }
    </dialog>
  `,
  styles: `
    :host {
      animation: none !important;
    }
    dialog {
      position: fixed;
      inset: 0;
      width: 100%;
      height: 100%;
      max-width: none;
      max-height: none;
      margin: 0;
      padding: 0;
      border: 0;
      overflow: hidden;
      background: #0d1238;
      color: #fff;
      touch-action: manipulation;
      user-select: none;
      -webkit-user-select: none;
      -webkit-touch-callout: none;
      --side: calc(1.5rem + env(safe-area-inset-left));
    }
    canvas {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      opacity: 0;
      transition: opacity 1.4s ease-out;
    }
    canvas.on {
      opacity: 1;
    }
    button {
      font: inherit;
      color: inherit;
      cursor: pointer;
    }
    button:focus-visible {
      outline: 3px solid #fff;
      outline-offset: 3px;
      border-radius: 999px;
    }
    .light button:focus-visible {
      outline-color: var(--brand-deep);
    }
    .touch {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      background: none;
    }
    .touch:focus-visible {
      outline-offset: -8px;
      border-radius: 28px;
    }
    .scrim {
      position: absolute;
      inset: 45% 0 0;
      pointer-events: none;
      background: linear-gradient(transparent, #0b0f2e99);
      transition: opacity 1s;
    }
    .light .scrim {
      opacity: 0;
    }
    .copy {
      position: absolute;
      left: var(--side);
      right: var(--side);
      bottom: calc(2rem + env(safe-area-inset-bottom));
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 1.1rem;
      pointer-events: none;
    }
    .copy button {
      pointer-events: auto;
    }
    .line,
    .world h2 {
      margin: 0;
      font-size: clamp(2.3rem, 10.4vw, 4.6rem);
      line-height: 1.02;
      font-weight: 800;
      letter-spacing: -0.03em;
      text-wrap: balance;
      max-width: 11em;
      text-shadow: 0 2px 22px #0b0f2e80;
    }
    .line span {
      display: inline-block;
      animation: rise 0.8s cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }
    [data-beat='worlds'] .line {
      font-size: 1.45rem;
      letter-spacing: -0.015em;
      max-width: none;
    }
    dialog:focus {
      outline: none;
    }
    .world {
      animation: rise 0.8s 0.9s cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }
    .world p {
      margin: 0.6rem 0 0;
      font-size: 1.2rem;
      font-weight: 600;
      max-width: 24em;
      text-shadow: 0 1px 12px #0b0f2e99;
    }
    .prompt {
      margin: 0;
      display: flex;
      align-items: center;
      gap: 0.7rem;
      min-height: 3.25rem;
      font-size: 1.05rem;
      font-weight: 700;
      opacity: 0;
      transition: opacity 0.6s;
      text-shadow: 0 1px 10px #0b0f2eb0;
    }
    .prompt.show {
      opacity: 1;
    }
    .prompt i {
      width: 1.1rem;
      height: 1.1rem;
      border-radius: 50%;
      background: #fff;
      box-shadow: 0 0 0 0 #fff;
      animation: call 1.8s infinite;
    }
    .out,
    .next,
    .tag,
    .again {
      border: 0;
      border-radius: 999px;
      font-weight: 800;
      min-height: 2.9rem;
      padding: 0 1.15rem;
    }
    .out {
      position: absolute;
      top: calc(0.9rem + env(safe-area-inset-top));
      right: calc(1rem + env(safe-area-inset-right));
      background: #0b0f2e66;
      font-size: 0.95rem;
    }
    .next,
    .go {
      background: var(--brand);
      color: var(--text);
      box-shadow: 0 5px 0 var(--brand-edge);
      min-height: 3.5rem;
      padding: 0 1.7rem;
      font-size: 1.1rem;
      border: 0;
      border-radius: 20px;
      font-weight: 800;
      transition:
        transform 0.08s,
        box-shadow 0.08s;
    }
    .next:active,
    .go:active {
      transform: translateY(5px);
      box-shadow: none;
    }
    .tags {
      position: absolute;
      inset: 0;
      pointer-events: none;
      transition: opacity 0.5s 1.3s;
      animation: appear 0.8s 0.9s backwards;
    }
    .tags.away {
      opacity: 0;
      visibility: hidden;
      transition-delay: 0s;
    }
    .tag {
      position: absolute;
      left: 0;
      top: 0;
      pointer-events: auto;
      background: #fffdf8;
      color: var(--text);
      box-shadow: 0 4px 14px #0b0f2e40;
      white-space: nowrap;
    }
    .tag.seen {
      background: var(--brand);
    }
    /* Toda la isla se puede tocar, no solo su nombre. */
    .tag::before {
      content: '';
      position: absolute;
      left: 50%;
      bottom: 0;
      width: min(40vw, 13rem);
      height: min(40vw, 12rem);
      transform: translateX(-50%);
    }
    .end {
      align-self: center;
      text-align: center;
      color: var(--text);
      display: grid;
      justify-items: center;
      animation: rise 1s cubic-bezier(0.16, 1, 0.3, 1) backwards;
    }
    .end h1 {
      margin: 0;
      font-size: clamp(4.6rem, min(23vw, 26vh), 9rem);
      line-height: 0.9;
      letter-spacing: -0.05em;
      color: var(--brand-deep);
    }
    .end p {
      margin: 0.9rem 0 1.6rem;
      font-size: 1.2rem;
      font-weight: 600;
    }
    .end .go {
      min-width: 16rem;
    }
    .again {
      margin-top: 0.8rem;
      background: none;
      color: var(--muted);
    }
    .flat {
      background: linear-gradient(#1b2260, #6a5bb0);
    }
    .flat[data-beat='wake'],
    .flat[data-beat='flight'],
    .flat[data-beat='clear'],
    .flat[data-beat='worlds'] {
      background: linear-gradient(#4f8fe0, #f3a58c);
    }
    .flat[data-beat='storm'] {
      background: linear-gradient(#22273e, #4d5474);
    }
    .flat.light {
      background: var(--bg);
    }
    .svg {
      position: absolute;
      left: 50%;
      top: 30%;
      transform: translate(-50%, -50%);
      pointer-events: none;
    }
    .flat .tags {
      inset: auto var(--side) calc(11rem + env(safe-area-inset-bottom));
      display: flex;
      flex-wrap: wrap;
      gap: 0.6rem;
    }
    .flat .tag {
      position: static;
    }
    .flat .tag::before {
      content: none;
    }
    @media (min-aspect-ratio: 1/1) {
      dialog {
        --side: calc(4.5vw + env(safe-area-inset-left));
      }
      .copy {
        bottom: calc(6vh + env(safe-area-inset-bottom));
      }
      .line,
      .world h2 {
        font-size: clamp(2.2rem, min(5.4vw, 11vh), 5.4rem);
        max-width: 8em;
      }
      .scrim {
        inset: 0 45% 0 0;
        background: linear-gradient(to left, transparent, #0b0f2e73);
      }
      [data-beat='worlds'] .line {
        position: fixed;
        top: calc(1rem + env(safe-area-inset-top));
        left: var(--side);
        font-size: clamp(1.4rem, 2.6vw, 2.4rem);
      }
      .end {
        align-self: flex-start;
        justify-items: start;
        text-align: left;
      }
    }
    /* iPhone apaisado: el botón sube para no tapar las islas de abajo. */
    @media (min-aspect-ratio: 1/1) and (max-height: 500px) {
      .next {
        position: fixed;
        top: calc(3.4rem + env(safe-area-inset-top));
        left: var(--side);
        min-height: 2.75rem;
        padding: 0 1.1rem;
        font-size: 1rem;
      }
    }
    @keyframes rise {
      from {
        opacity: 0;
        transform: translateY(0.55em);
      }
    }
    @keyframes appear {
      from {
        opacity: 0;
      }
    }
    @keyframes call {
      70%,
      to {
        box-shadow: 0 0 0 0.9rem #fff0;
      }
    }
  `,
})
export class FilmPage implements OnDestroy {
  private readonly intro = inject(Intro);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly cv = viewChild.required<ElementRef<HTMLCanvasElement>>('cv');
  private readonly tagEls = viewChildren<ElementRef<HTMLElement>>('tag');
  private readonly film = new Film();
  private stage: Stage | null = null;
  private raf = 0;
  private before = 0;
  private closed = false;
  /** Con «reducir movimiento» no hay bucle: cada toque muestra una imagen fija de la historia. */
  private readonly still = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /** Solo hay seis islas modeladas (`sets.ts`): los módulos sin isla, como Viajes, no salen en la película. */
  protected readonly modules = MODULES.slice(0, 6);
  protected readonly lines = LINES;
  protected readonly on = signal(false);
  protected readonly flat = signal(false);
  protected readonly beat = signal<Beat>('night');
  protected readonly caption = signal('');
  protected readonly prompt = signal('');
  protected readonly ready = signal(false);
  protected readonly late = signal(false);
  protected readonly island = signal(-1);
  protected readonly seen = signal<boolean[]>([]);
  protected readonly pose = computed<FionaPose>(() =>
    this.beat() === 'worlds' && this.island() >= 0
      ? MODULES[this.island()].pose
      : POSES[this.beat()],
  );
  protected readonly spoken = computed(() => {
    const m = this.beat() === 'worlds' && this.island() >= 0 ? MODULES[this.island()] : null;
    return m
      ? `${m.name}. ${LINES[m.id]}`
      : this.beat() === 'finale'
        ? 'FITona. Come, muévete, descansa. Sin culpa.'
        : `${this.caption()} ${this.ready() ? this.prompt() : ''}`;
  });

  constructor() {
    afterNextRender(() => {
      this.dlg().nativeElement.showModal();
      this.dlg().nativeElement.focus();
      // Se deja pintar el cielo de fondo antes de preparar la escena (compilar y modelar ocupa unas décimas).
      requestAnimationFrame(() => setTimeout(() => this.open()));
    });
  }

  private open(): void {
    if (this.closed) return;
    const cv = this.cv().nativeElement;
    try {
      this.stage = new Stage(cv);
      cv.addEventListener('webglcontextlost', () => {
        if (!this.closed) {
          this.stage = null;
          this.flat.set(true);
        }
      });
    } catch {
      this.flat.set(true);
    }
    this.on.set(true);
    if (this.still) {
      this.film.settle();
      this.paintStill();
      addEventListener('resize', this.paint);
    } else this.loop(performance.now());
  }

  private readonly loop = (now: number): void => {
    const ms = this.before ? now - this.before : 16;
    this.before = now;
    this.film.step(Math.min(ms, 100) / 1000);
    this.paint();
    if (this.film.beat === 'done') {
      this.exit();
      return;
    }
    this.stage?.pace(ms);
    this.raf = requestAnimationFrame(this.loop);
  };

  private readonly paint = (): void => {
    const { film, stage } = this;
    if (stage) {
      film.aspect = stage.aspect;
      stage.render(film.frame());
      this.tagEls().forEach((el, i) => {
        const [x, y, z] = film.islandAt(i),
          p = stage.project([x, y - 3.4, z]);
        el.nativeElement.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`;
      });
    }
    this.beat.set(film.beat);
    this.caption.set(film.caption);
    this.ready.set(this.still || film.ready);
    // La indicación anterior se desvanece con su texto; la nueva entra cuando ya se puede tocar.
    if (this.ready() || !film.prompt)
      this.prompt.set(
        this.still && film.beat !== 'worlds' && film.beat !== 'finale'
          ? 'Toca para continuar'
          : film.prompt,
      );
    this.island.set(film.island);
    this.late.set(film.beat === 'finale' && film.t > 2);
    if (this.seen().filter(Boolean).length !== film.visited.size)
      this.seen.set(this.modules.map((_, i) => film.visited.has(i)));
  };

  /** Se repite al fotograma siguiente: las etiquetas de las islas no existen hasta que Angular actualiza la plantilla. */
  private paintStill(): void {
    this.paint();
    requestAnimationFrame(() => {
      if (!this.closed) this.paint();
    });
  }
  private after(): void {
    if (this.still) {
      this.film.settle();
      this.paintStill();
    }
  }
  /** Al abrir, el foco está en el propio diálogo: Intro y Espacio equivalen a un toque. */
  protected key(e: KeyboardEvent): void {
    if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) {
      e.preventDefault();
      this.tap();
    }
  }
  protected tap(): void {
    if (this.still) {
      this.film.tapStill();
      this.paintStill();
    } else this.film.tap();
  }
  protected visit(i: number): void {
    this.film.visit(i);
    this.after();
  }
  protected finish(): void {
    this.film.go('finale');
    this.after();
  }
  protected replay(): void {
    this.film.go('night');
    this.after();
  }
  protected leave(): void {
    if (this.still) this.exit();
    else this.film.go('leave');
  }
  protected exit(): void {
    if (!this.closed) {
      this.closed = true;
      this.intro.close();
    }
  }

  ngOnDestroy(): void {
    this.closed = true;
    cancelAnimationFrame(this.raf);
    removeEventListener('resize', this.paint);
    this.dlg().nativeElement.close();
    this.stage?.dispose();
  }
}
