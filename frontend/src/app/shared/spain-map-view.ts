import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { ProvinceMap, spainStats } from '../core/atlas';
import { PROVINCES } from '../core/spain-map';

interface Area { id: string; name: string; at: [number, number]; d: string }

/** Mapa de España por provincias o, con `map`, los municipios de una provincia. */
@Component({
  selector: 'app-spain-map-view',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <svg class="worldmap spain" [attr.viewBox]="view().box" role="img" [attr.aria-label]="map() ? 'Mapa de los pueblos de la provincia. Toca uno o escríbelo debajo.' : 'Mapa de España por provincias. Toca una o elígela en la lista.'">
      @if (!map()) { <rect class="inset" x="25" y="1570" width="810" height="420" rx="30" /> }
      @for (a of areas(); track a.id) {
        <path [attr.d]="a.d" [class.visited]="stats().visited.has(a.id)" [class.near]="inside()" [class.wish]="stats().wished.has(a.id)" [class.sel]="a.id === selected()" (click)="pick.emit(a.id)"><title>{{ a.name }}</title></path>
      }
      @for (a of dots(); track a.id) {
        <circle [attr.cx]="a.at[0]" [attr.cy]="a.at[1]" r="24" [class.visited]="stats().visited.has(a.id)" [class.wish]="stats().wished.has(a.id)" [class.sel]="a.id === selected()" (click)="pick.emit(a.id)"><title>{{ a.name }}</title></circle>
      }
      @if (chosen(); as c) { <path class="outline" [attr.d]="c.d" /> }
      @for (l of labels(); track l.id) { <text [attr.x]="l.x" [attr.y]="l.y" [attr.font-size]="view().font">{{ l.name }}</text> }
    </svg>
  `,
})
export class SpainMapView {
  readonly map = input<ProvinceMap | null>(null);
  readonly stats = input.required<ReturnType<typeof spainStats>>();
  readonly selected = input('');
  readonly pick = output<string>();

  private readonly provinces: Area[] = PROVINCES.map((p) => ({ id: p.code, name: p.name, at: [p.x, p.y], d: p.d }));
  protected readonly areas = computed<Area[]>(() => this.map()?.towns ?? this.provinces);
  /** Provincia abierta en la que ya se ha estado: se tiñe entera, y más fuerte los pueblos marcados. */
  protected readonly inside = computed(() => { const t = this.map()?.towns[0]; return !!t && this.stats().visited.has(t.id.slice(0, 2)); });
  /** Encima de todo: los vecinos taparían parte del borde. */
  protected readonly chosen = computed(() => this.areas().find((a) => a.id === this.selected()));
  /** Ceuta y Melilla no se verían a esta escala. */
  protected readonly dots = computed(() => (this.map() ? [] : this.provinces.filter((p) => p.id > '50')));
  protected readonly view = computed(() => {
    const [w, h] = this.map()?.size ?? [2780, 2000], pad = this.map() ? Math.max(w, h) * 0.03 : 0;
    return { box: `${-pad} ${-pad} ${w + 2 * pad} ${h + 2 * pad}`, w, font: Math.max(w / 27, h / 32) };
  });
  /** Nombres que caben sin pisarse: primero el elegido, luego los tuyos y por último los más habitados. */
  protected readonly labels = computed(() => {
    const { w, font } = this.view(), { visited, wished } = this.stats(), top = this.map()?.top ?? [];
    const rank = (a: Area) => (a.id === this.selected() ? 0 : visited.has(a.id) ? 1 : wished.has(a.id) ? 2 : top.includes(a.id) ? 3 + top.indexOf(a.id) : 99);
    const placed: { id: string; name: string; x: number; y: number; half: number }[] = [];
    for (const a of this.areas().filter((x) => rank(x) < 99).sort((x, y) => rank(x) - rank(y))) {
      const half = a.name.length * font * 0.29, x = Math.min(Math.max(a.at[0], half), Math.max(half, w - half)), y = a.at[1] + font * 0.35;
      if (placed.every((p) => Math.abs(p.x - x) > p.half + half || Math.abs(p.y - y) > font * 1.1)) placed.push({ id: a.id, name: a.name, x, y, half });
    }
    return placed;
  });
}
