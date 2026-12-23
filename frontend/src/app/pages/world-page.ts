import { ChangeDetectionStrategy, Component, DestroyRef, ElementRef, afterNextRender, inject, signal, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { todayIso } from '../core/format';
import { MODULE_COLORS, MODULE_ICONS, Overview, summaryLine } from '../core/global';
import { MODULES } from '../core/modules';
import { eur } from '../core/money';
import { Place, World, createWorld } from '../shared/world3d';

const ROOFS: Record<string, Place['roof']> = { food: 'gable', work: 'tower', health: 'flat', money: 'dome', sport: 'flat', care: 'dome', travel: 'gable' };
type Spot = Place & { route: string; hint: string };

/** Ciudad 3D: cada módulo es un edificio y Fiona vuela entre ellos. La tarjeta del edificio muestra datos reales de hoy. */
@Component({
  selector: 'app-world-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <div class="between head"><h1>El mundo de Fiona</h1></div>
      @if (failed()) { <p class="error" role="alert">No se pudo cargar el mundo. Puedes entrar desde Inicio.</p> }
      <div class="stage">
        <canvas #view tabindex="0" aria-label="Ciudad de FITona. Arrastra para mover a Fiona o usa las flechas. Toca un edificio para volar hasta él."></canvas>
        <div class="hud">
          <span class="seeds" role="status">🌻 {{ seeds() }}/12</span>
          <span class="grow"></span>
          <button type="button" class="icon-btn" (click)="turn(-1)" aria-label="Girar a la izquierda">⟲</button>
          <button type="button" class="icon-btn" (click)="turn(1)" aria-label="Girar a la derecha">⟳</button>
        </div>
        @if (near(); as p) {
          <div class="card near" role="status">
            <strong>{{ p.emoji }} {{ p.name }}</strong>
            <span class="muted small">{{ summary()[p.id] ?? p.hint }}</span>
            <a class="btn primary" [routerLink]="p.route">Entrar</a>
          </div>
        } @else {
          <p class="hint">Arrastra para volar o toca un edificio</p>
        }
      </div>
      <nav class="chips scroll" aria-label="Volar hasta un edificio">
        @for (p of places; track p.id) { <button type="button" class="chip" (click)="go(p.id)">{{ p.emoji }} {{ p.name }}</button> }
      </nav>
    </section>
  `,
})
export class WorldPage {
  private readonly api = inject(Api);
  private readonly view = viewChild.required<ElementRef<HTMLCanvasElement>>('view');
  private world: World | null = null;
  private alive = true;
  protected readonly seeds = signal(0);
  protected readonly near = signal<Spot | null>(null);
  protected readonly summary = signal<Record<string, string>>({});
  protected readonly failed = signal(false);
  protected readonly places: Spot[] = [
    ...MODULES.filter((m) => m.available).map((m): Spot => ({ id: m.id, name: m.id === 'care' ? 'Cuidado' : m.name, emoji: MODULE_ICONS[m.id], color: MODULE_COLORS[m.id], roof: ROOFS[m.id] ?? 'gable', route: m.home, hint: m.description })),
    { id: 'agenda', name: 'Agenda', emoji: '🗓️', color: '#ff8f80', roof: 'tower', route: '/agenda', hint: 'Tu semana, tareas y hábitos' },
    { id: 'graph', name: 'Conexiones', emoji: '🕸️', color: '#8f9bff', roof: 'dome', route: '/conexiones', hint: 'Cómo se relaciona lo tuyo' },
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => { this.alive = false; this.world?.destroy(); });
    afterNextRender(() => void this.start());
    void this.load();
  }

  protected go(id: string): void { this.world?.walkTo(id); }
  protected turn(d: -1 | 1): void { this.world?.turn(d); }

  private async start(): Promise<void> {
    try {
      const sprite = new Image();
      sprite.src = 'vuelo/fiona.webp';
      await sprite.decode();
      if (!this.alive) return;
      this.world = createWorld(this.view().nativeElement, {
        places: this.places, sprite,
        onNear: (id) => this.near.set(this.places.find((p) => p.id === id) ?? null),
        onSeed: (n) => this.seeds.set(n),
        still: globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
      });
    } catch { this.failed.set(true); }
  }

  private async load(): Promise<void> {
    try {
      const o = await this.api.raw<Overview>('GET', '/overview', undefined, { date: todayIso() });
      this.summary.set(Object.fromEntries(this.places.map((p) => [p.id, summaryLine(p.id, o, eur)]).filter(([, v]) => v)));
    } catch { /* sin resumen: se muestra la descripción del edificio */ }
  }
}
