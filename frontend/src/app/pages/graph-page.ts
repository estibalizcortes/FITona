import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { CalItem, GraphInput, Habit, Visit, addDays, buildGraph } from '../core/atlas';
import { todayIso } from '../core/format';
import { MODULE_COLORS, MODULE_ICONS } from '../core/global';
import { MODULES } from '../core/modules';
import { MGoal } from '../core/money';
import { WTask } from '../core/workspace';

/** Red de lo tuyo: módulos, proyectos, tareas, hábitos, objetivos, viajes y citas. Se puede arrastrar, acercar y filtrar. */
@Component({
  selector: 'app-graph-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <h1>Conexiones</h1>
      @if (partial()) { <p class="warn" role="alert">Parte de tus datos no se pudo cargar; la red está incompleta.</p> }
      <div class="chips scroll" role="group" aria-label="Mostrar u ocultar módulos">
        @for (m of modules; track m.id) { <button type="button" class="chip" [attr.aria-pressed]="!hidden().has(m.id)" (click)="toggle(m.id)">{{ icon(m.id) }} {{ m.name }}</button> }
      </div>
      <svg class="graph" [attr.viewBox]="box()" aria-label="Red de conexiones" (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up()" (pointercancel)="up()">
        @for (e of lines(); track e.key) { <line [attr.x1]="e.a.x" [attr.y1]="e.a.y" [attr.x2]="e.b.x" [attr.y2]="e.b.y" [class.hot]="e.hot" [class.dim]="!!sel() && !e.hot" /> }
        @for (n of graph().nodes; track n.id) {
          <g [class.dim]="!!sel() && !near().has(n.id)" (click)="select(n.id)" tabindex="0" role="button" [attr.aria-label]="n.kind + ': ' + n.label" (keydown.enter)="select(n.id)">
            <circle [attr.cx]="n.x" [attr.cy]="n.y" [attr.r]="n.kind === 'Módulo' || n.id === 'me' ? 28 : 14" [attr.fill]="color(n.module)" stroke="#fff" stroke-width="3" />
            @if (n.kind === 'Módulo' || n.id === 'me') { <text class="glyph" [attr.x]="n.x" [attr.y]="n.y + 8" font-size="24">{{ icon(n.module) }}</text> }
            @if (n.kind === 'Módulo' || n.id === 'me' || near().has(n.id) || zoom() >= 1.6) {
              <text [attr.x]="n.x" [attr.y]="n.y + (n.kind === 'Módulo' || n.id === 'me' ? 48 : 32)" font-size="17">{{ short(n.label) }}</text>
            }
          </g>
        }
      </svg>
      <div class="graph-tools">
          <span class="muted small grow">Toca un punto para ver con qué está conectado. Arrastra para moverte.</span>
          <button type="button" class="icon-btn" (click)="scale(1.3)" aria-label="Acercar">＋</button>
          <button type="button" class="icon-btn" (click)="scale(1 / 1.3)" aria-label="Alejar">－</button>
          <button type="button" class="icon-btn" (click)="reset()" aria-label="Centrar">⌖</button>
        </div>
      @if (chosen(); as n) {
        <article class="card" role="status">
          <h2>{{ n.label }}</h2>
          <p class="muted small">{{ n.kind }} con {{ near().size - 1 }} conexiones</p>
          <a class="btn primary" [routerLink]="n.route">Abrir</a>
        </article>
      }
    </section>
  `,
})
export class GraphPage {
  private readonly api = inject(Api);
  protected readonly modules = MODULES.filter((m) => m.available);
  private readonly data = signal<GraphInput>({ modules: [], tasks: [], habits: [], goals: [], visits: [], events: [] });
  protected readonly hidden = signal<Set<string>>(new Set());
  protected readonly graph = computed(() => {
    const g = buildGraph({ ...this.data(), modules: this.modules });
    const nodes = g.nodes.filter((n) => !this.hidden().has(n.module));
    const ids = new Set(nodes.map((n) => n.id));
    return { nodes, edges: g.edges.filter(([a, b]) => ids.has(a) && ids.has(b)) };
  });
  protected readonly sel = signal('');
  protected readonly chosen = computed(() => this.graph().nodes.find((n) => n.id === this.sel()) ?? null);
  protected readonly near = computed(() => {
    const s = this.chosen()?.id;
    return new Set(s ? [s, ...this.graph().edges.filter((e) => e.includes(s)).flat()] : []);
  });
  protected readonly lines = computed(() => {
    const at = new Map(this.graph().nodes.map((n) => [n.id, n]));
    return this.graph().edges.map(([a, b]) => ({ key: a + '>' + b, a: at.get(a)!, b: at.get(b)!, hot: a === this.sel() || b === this.sel() }));
  });
  protected readonly zoom = signal(1);
  private readonly pan = signal({ x: 0, y: 0 });
  /** Cuadrado que encuadra justo lo que hay en la red. */
  private readonly fit = computed(() => {
    const xs = this.graph().nodes.map((n) => n.x), ys = this.graph().nodes.map((n) => n.y);
    const [l, r, t, b] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    return { x: (l + r) / 2, y: (t + b) / 2, side: Math.max(r - l, b - t) + 140 };
  });
  protected readonly box = computed(() => { const f = this.fit(), s = f.side / this.zoom(), p = this.pan(); return `${f.x + p.x - s / 2} ${f.y + p.y - s / 2} ${s} ${s}`; });
  protected readonly partial = signal(false);
  private drag: { x: number; y: number } | null = null;

  constructor() { void this.load(); }

  protected color(m: string): string { return MODULE_COLORS[m] ?? '#aaa'; }
  protected icon(m: string): string { return MODULE_ICONS[m] ?? '🙂'; }
  protected short(t: string): string { return t.length > 18 ? t.slice(0, 17) + '…' : t; }
  protected select(id: string): void { this.sel.set(this.sel() === id ? '' : id); }
  protected toggle(m: string): void { this.hidden.update((h) => { const n = new Set(h); if (n.has(m)) n.delete(m); else n.add(m); return n; }); }
  protected scale(k: number): void { this.zoom.update((z) => Math.min(4, Math.max(0.6, z * k))); }
  protected reset(): void { this.zoom.set(1); this.pan.set({ x: 0, y: 0 }); this.sel.set(''); }
  protected down(e: PointerEvent): void { this.drag = { x: e.clientX, y: e.clientY }; }
  protected up(): void { this.drag = null; }
  protected move(e: PointerEvent): void {
    if (!this.drag) return;
    const svg = e.currentTarget as SVGSVGElement;
    const dx = e.clientX - this.drag.x, dy = e.clientY - this.drag.y;
    // Umbral: un toque normal sigue siendo un toque sobre el nodo.
    if (!svg.hasPointerCapture(e.pointerId)) { if (Math.hypot(dx, dy) < 8) return; svg.setPointerCapture(e.pointerId); }
    const unit = this.fit().side / this.zoom() / Math.min(svg.clientWidth, svg.clientHeight);
    this.pan.update((p) => ({ x: p.x - dx * unit, y: p.y - dy * unit }));
    this.drag = { x: e.clientX, y: e.clientY };
  }

  private async load(): Promise<void> {
    const today = todayIso();
    const results = await Promise.allSettled([
      this.api.raw<WTask[]>('GET', '/workspace/tasks', undefined, { scope: 'open' }),
      this.api.raw<Habit[]>('GET', '/habits'),
      this.api.raw<MGoal[]>('GET', '/money/goals'),
      this.api.raw<Visit[]>('GET', '/travel'),
      this.api.raw<CalItem[]>('GET', '/calendar', undefined, { from: today, to: addDays(today, 60) }),
    ] as const);
    const [tasks, habits, goals, visits, events] = results.map((r) => (r.status === 'fulfilled' ? r.value : [])) as [WTask[], Habit[], MGoal[], Visit[], CalItem[]];
    this.partial.set(results.some((r) => r.status === 'rejected'));
    this.data.set({ modules: [], tasks, habits, goals, visits, events });
  }
}
