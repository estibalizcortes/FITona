import { ChangeDetectionStrategy, Component, computed, input, linkedSignal } from '@angular/core';

/** Marcas redondas para el eje: en base 60 para minutos y ritmos, decimal para lo demás. */
export function ticks(min: number, max: number, sixty: boolean): number[] {
  const rough = Math.max(max - min, 1e-6) / 3; const p = 10 ** Math.floor(Math.log10(rough));
  const step = (sixty ? [5, 10, 15, 30, 60, 120, 180, 300, 600, 1200, 3000, 6000] : [p, 2 * p, 5 * p, 10 * p]).find((s) => s >= rough) ?? rough;
  const from = Math.floor(min / step + 1e-9); const to = Math.max(Math.ceil(max / step - 1e-9), from + 1);
  return Array.from({ length: to - from + 1 }, (_, i) => Number(((from + i) * step).toFixed(6)));
}
/** Curva que pasa por todos los puntos sin inventar picos entre ellos (cúbica monótona). */
export function curve(p: [number, number][]): string {
  const slope = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => { const a = slope[i - 1]; const b = slope[i]; return a === undefined ? b ?? 0 : b === undefined ? a : a * b <= 0 ? 0 : (2 * a * b) / (a + b); });
  const n = (x: number): string => x.toFixed(2);
  return p.map(([x, y], i) => { if (!i) return `M${n(x)},${n(y)}`; const [a, b] = p[i - 1]; const h = (x - a) / 3; return `C${n(a + h)},${n(b + m[i - 1] * h)} ${n(x - h)},${n(y - m[i] * h)} ${n(x)},${n(y)}`; }).join('');
}

/** Línea de evolución. Se toca o se arrastra (o se usan las flechas) para leer cada punto; lo que no se sabe deja un hueco. */
@Component({
  selector: 'app-line',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="plot" role="slider" tabindex="0" [attr.aria-label]="name()" aria-valuemin="0" [attr.aria-valuemax]="values().length - 1" [attr.aria-valuenow]="shown()" [attr.aria-valuetext]="say(shown())"
      (pointerdown)="point($event)" (pointermove)="point($event)" (pointerleave)="at.set(null)" (blur)="at.set(null)" (keydown.arrowleft)="step($event, -1)" (keydown.arrowright)="step($event, 1)">
      @for (t of axis(); track t) { <span class="grid" [style.bottom.%]="y(t)"><small>{{ format()(t) }}</small></span> }
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        @for (s of parts(); track $index) { <path class="area" [attr.d]="s.area" /><path class="line" [attr.d]="s.line" /> }
      </svg>
      @for (i of alone(); track i) { <i class="dot small" [style.left.%]="x(i)" [style.bottom.%]="y(values()[i]!)"></i> }
      @if (at() !== null) { <span class="cross" [style.left.%]="x(shown())"></span> }
      @if (values()[shown()]; as v) { <i class="dot" [style.left.%]="x(shown())" [style.bottom.%]="y(v)"></i> }
      @if (at() !== null) { <span class="tag" [style.left.%]="x(shown())" [style.translate]="-x(shown()) + '% 0'"><strong>{{ values()[shown()] === null ? 'Sin dato' : format()(values()[shown()]!) }}</strong>{{ labels()[shown()] }}</span> }
    </div>
    <div class="ends" aria-hidden="true">@for (e of ends(); track $index) { <small>{{ e }}</small> }</div>
  `,
})
export class LineChart {
  readonly name = input.required<string>();
  readonly values = input.required<(number | null)[]>();
  readonly labels = input.required<string[]>();
  readonly format = input.required<(n: number) => string>();
  /** Cantidades: el eje parte de cero. Ritmos, pulso o sueño: se ajusta a los datos. */
  readonly zero = input(true);
  readonly sixty = input(false);
  protected readonly at = linkedSignal<unknown, number | null>({ source: this.values, computation: () => null });
  protected readonly shown = computed(() => this.at() ?? this.values().reduce<number>((l, v, i) => (v === null ? l : i), -1));
  protected readonly axis = computed(() => { const k = this.values().filter((v) => v !== null); const min = Math.min(...k); const max = Math.max(...k); return this.zero() ? ticks(0, max || 1, this.sixty()) : ticks(min, max === min ? min + 1 : max, this.sixty()); });
  protected x(i: number): number { return this.values().length < 2 ? 50 : (i / (this.values().length - 1)) * 100; }
  protected y(v: number): number { const a = this.axis(); return ((v - a[0]) / (a.at(-1)! - a[0])) * 100; }
  private readonly runs = computed(() => { const out: number[][] = [[]]; this.values().forEach((v, i) => { if (v === null) out.push([]); else out.at(-1)!.push(i); }); return out.filter((r) => r.length); });
  protected readonly alone = computed(() => this.runs().filter((r) => r.length === 1).map((r) => r[0]));
  protected readonly parts = computed(() => this.runs().filter((r) => r.length > 1).map((r) => {
    const line = curve(r.map((i) => [this.x(i), 100 - this.y(this.values()[i]!)])); return { line, area: `${line}L${this.x(r.at(-1)!)},100L${this.x(r[0])},100Z` };
  }));
  protected readonly ends = computed(() => { const l = this.labels(); return l.length < 3 ? l : [l[0], l[(l.length - 1) >> 1], l.at(-1)!]; });
  protected say(i: number): string { const v = this.values()[i]; return i < 0 ? 'Sin datos' : `${this.labels()[i]}: ${v === null ? 'sin dato' : this.format()(v)}`; }
  protected point(e: PointerEvent): void {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); const n = this.values().length - 1;
    this.at.set(Math.max(0, Math.min(n, Math.round(((e.clientX - r.left) / r.width) * n))));
  }
  protected step(e: Event, by: number): void { e.preventDefault(); this.at.set(Math.max(0, Math.min(this.values().length - 1, this.shown() + by))); }
}
