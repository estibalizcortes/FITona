import {
  Component,
  ChangeDetectionStrategy,
  afterNextRender,
  ElementRef,
  viewChild,
  inject,
  signal,
  computed,
  NgZone,
  OnDestroy,
} from '@angular/core';
import { ServerStatus } from '../core/server-status';
import { Intro } from './state';
import { film, titles, lines } from './vuelo';
@Component({
  selector: 'app-intro',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'dialog',
    'aria-label': 'Un día con Fiona',
    '(document:keydown.escape)': 'close()',
  },
  template: `
    <canvas #screen aria-hidden="true"></canvas>
    <button class="fly" (click)="flap()" aria-label="Hacer que Fiona suba"></button>
    <header>
      <b>FITona</b><button (click)="close()">{{ ready() ? 'Entrar en FITona' : 'Saltar' }}</button>
    </header>
    @if (scene() >= 0) {
      <section>
        <h1>{{ titles[scene()] }}</h1>
        <p>{{ lines[scene()] }}</p>
      </section>
    }
    <footer>
      <span role="status">{{
        error()
          ? 'No se pudo cargar el vuelo'
          : failed()
            ? 'Sin conexión con el servidor'
            : ready()
              ? 'Todo listo'
              : 'Despertando el servidor…'
      }}</span>
      @if (failed()) {
        <button (click)="retry()">Reintentar</button>
      }
      @if (!error()) {
        <button (click)="toggle()">{{ paused() ? 'Reproducir' : 'Pausa' }}</button>
      }
    </footer>
    @if (scene() === 0) {
      <small>Toca para volar más alto</small>
    }
  `,
  styles: `
    :host {
      position: fixed;
      inset: 0;
      z-index: 3000;
      background: linear-gradient(#458fbc, #ffcd96);
      color: white;
      isolation: isolate;
      font-family: system-ui;
      overflow: hidden;
    }
    canvas,
    .fly,
    :host::after {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    :host::after {
      content: '';
      background: linear-gradient(
        #15213f77,
        transparent 23%,
        transparent 53%,
        #18203cb3 85%,
        #122140e0
      );
      pointer-events: none;
      z-index: 1;
    }
    button {
      color: white;
      background: #1f304ac9;
      border: 1px solid #fff7;
      border-radius: 30px;
      font: 600 14px system-ui;
      padding: 11px 17px;
      cursor: pointer;
    }
    .fly {
      background: transparent;
      border: 0;
      border-radius: 0;
      touch-action: manipulation;
    }
    header,
    footer,
    section,
    small {
      position: absolute;
      left: 5%;
      right: 5%;
      z-index: 2;
      text-shadow: 0 2px 8px #11203b88;
    }
    header,
    footer {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    header {
      top: max(18px, env(safe-area-inset-top));
      font-size: 22px;
      justify-content: space-between;
    }
    footer {
      bottom: max(15px, env(safe-area-inset-bottom));
      font-size: 13px;
    }
    span {
      margin-right: auto;
    }
    section,
    small {
      text-align: center;
      pointer-events: none;
    }
    section {
      bottom: max(19%, 100px);
      animation: appear 0.65s ease-out;
    }
    small {
      bottom: max(12%, 69px);
    }
    h1,
    p {
      margin: 0;
      color: white;
    }
    h1 {
      font:
        italic 600 clamp(32px, 6vmin, 68px)/1.2 Georgia,
        serif;
      letter-spacing: -0.03em;
    }
    p {
      font-size: clamp(15px, 2vmin, 23px);
      margin-top: 5px;
    }
    @keyframes appear {
      from {
        opacity: 0;
        transform: translateY(12px);
      }
    }
    @media (max-height: 500px) {
      section {
        bottom: 62px;
      }
      small {
        display: none;
      }
      h1 {
        font-size: 25px;
      }
      p {
        font-size: 14px;
      }
    }
    @media (prefers-reduced-motion: reduce) {
      section {
        animation: none;
      }
    }
  `,
})
export class IntroPage implements OnDestroy {
  readonly titles = titles;
  readonly lines = lines;
  private screen = viewChild.required<ElementRef<HTMLCanvasElement>>('screen');
  private intro = inject(Intro);
  private status = inject(ServerStatus);
  private zone = inject(NgZone);
  readonly scene = signal(-1);
  readonly paused = signal(matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly error = signal(false);
  readonly failed = computed(
    () =>
      ['timeout', 'offline', 'unreachable'].includes(this.status.notice() ?? '') ||
      (this.status.info()?.db === 'down' && this.status.notice() === 'db'),
  );
  readonly ready = computed(
    () => !!this.status.info() && this.status.info()?.db !== 'down' && !this.failed(),
  );
  private id = 0;
  private dead = false;
  private elapsed = 0;
  private last = 0;
  private touch = -10;
  private draw?: Awaited<ReturnType<typeof film>>;
  constructor() {
    afterNextRender(() =>
      this.zone.runOutsideAngular(async () => {
        try {
          this.draw = await film(this.screen().nativeElement);
          if (!this.dead) this.tick(performance.now());
        } catch {
          this.error.set(true);
        }
      }),
    );
  }
  private tick = (now: number) => {
    if (this.dead) return;
    if (this.last && !this.paused() && !document.hidden)
      this.elapsed += Math.min(0.1, (now - this.last) / 1000);
    this.last = now;
    const age = this.elapsed - this.touch;
    const next = this.draw!(this.elapsed, age * Math.exp(1 - age * 3) * 3);
    if (next !== this.scene()) this.scene.set(next);
    if (this.elapsed >= 106 && this.ready()) {
      this.zone.run(() => this.close());
      return;
    }
    if (!this.paused()) this.id = requestAnimationFrame(this.tick);
  };
  toggle() {
    this.paused.update((v) => !v);
    cancelAnimationFrame(this.id);
    this.last = 0;
    if (!this.paused() && this.draw)
      this.zone.runOutsideAngular(() => this.tick(performance.now()));
  }
  flap() {
    if (this.paused()) this.toggle();
    this.touch = this.elapsed;
  }
  retry() {
    this.status.retry();
  }
  close() {
    this.intro.close();
  }
  ngOnDestroy() {
    this.dead = true;
    cancelAnimationFrame(this.id);
  }
}
