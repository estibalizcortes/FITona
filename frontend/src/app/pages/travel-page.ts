import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { COUNTRIES, Visit, countryName, mapPoint, travelStats } from '../core/atlas';
import { shortDate } from '../core/format';
import { OTHER_LAND, SHAPES } from '../core/world-map';

/** Encuadres del mapa: oeste, norte, este y sur. */
const REGIONS = ([['Mundo', -180, 83, 180, -57], ['Europa', -25, 71, 45, 34], ['Asia', 26, 56, 150, -12], ['África', -26, 39, 60, -36],
  ['América del Norte', -135, 62, -50, 6], ['América del Sur', -95, 14, -25, -56], ['Oceanía', 108, 14, 180, -48]] as const).map(([name, w, n, e, s]) => {
  const [x, y] = mapPoint(w, n), [x2, y2] = mapPoint(e, s);
  return { name, box: `${x} ${y} ${x2 - x} ${y2 - y}` };
});
const DOTS = COUNTRIES.filter((c) => !SHAPES[c.code]).map((c) => { const [x, y] = mapPoint(c.lon, c.lat); return { ...c, x, y }; });

/** Mapa del mundo ilustrado, países y ciudades visitados o deseados, historial y progreso. */
@Component({
  selector: 'app-travel-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section>
      <h1>Viajes</h1>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="stats three">
        <article class="card stat"><span aria-hidden="true">🌍</span><strong>{{ stats().visited.size }}</strong><span class="muted small">{{ stats().visited.size === 1 ? 'país' : 'países' }}</span></article>
        <article class="card stat"><span aria-hidden="true">🏙️</span><strong>{{ stats().cities }}</strong><span class="muted small">{{ stats().cities === 1 ? 'ciudad' : 'ciudades' }}</span></article>
        <article class="card stat"><span aria-hidden="true">⭐</span><strong>{{ stats().wished.size }}</strong><span class="muted small">quiero ir</span></article>
      </div>
      <article class="card map-card">
        <svg class="worldmap" [attr.viewBox]="view()" role="img" aria-label="Mapa de tus viajes. Toca un país o elígelo en la lista.">
          <path class="land" [attr.d]="otherLand" />
          @for (c of shapes; track c.code) {
            <path [attr.d]="c.d" [class.visited]="stats().visited.has(c.code)" [class.wish]="stats().wished.has(c.code)" [class.sel]="code() === c.code" (click)="pick(c.code)"><title>{{ c.name }}</title></path>
          }
          @for (c of dots(); track c.code) {
            <circle [attr.cx]="c.x" [attr.cy]="c.y" [attr.r]="radius()" [class.visited]="stats().visited.has(c.code)" [class.wish]="stats().wished.has(c.code)" [class.sel]="code() === c.code" (click)="pick(c.code)"><title>{{ c.name }}</title></circle>
          }
        </svg>
        <p class="legend small"><span class="visited">He estado</span><span class="wish">Quiero ir</span><span class="grow"></span><span class="muted">{{ stats().percent.toLocaleString('es-ES') }} % del mundo</span></p>
        <div class="chips scroll" role="group" aria-label="Acercar el mapa">
          @for (r of regions; track r.name) { <button type="button" class="chip" [attr.aria-pressed]="view() === r.box" (click)="view.set(r.box)">{{ r.name }}</button> }
        </div>
      </article>
      <article class="card">
        <h2>Añadir un viaje</h2>
        @if (saved()) { <p class="saved" role="status">✔ {{ saved() }}</p> }
        <label class="field"><span>País</span>
          <select (change)="pick($any($event.target).value)">
            <option value="" [selected]="!code()">Toca el mapa o elige aquí…</option>
            @for (c of countries; track c.code) { <option [value]="c.code" [selected]="c.code === code()">{{ c.name }}</option> }
          </select></label>
        @if (code()) {
          <div class="row">
            <label class="field"><span>Ciudad (opcional)</span><input type="text" maxlength="80" [value]="city()" (input)="city.set($any($event.target).value)" /></label>
            <label class="field"><span>Fecha (opcional)</span><input type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
          </div>
          <label class="field"><span>Recuerdo o nota (opcional)</span><input type="text" maxlength="500" [value]="note()" (input)="note.set($any($event.target).value)" /></label>
          <div class="actions">
            <button type="button" class="btn primary" [disabled]="busy()" (click)="save(false)">✔ He estado</button>
            <button type="button" class="btn" [disabled]="busy()" (click)="save(true)">⭐ Quiero ir</button>
          </div>
        }
      </article>
      @for (l of lists(); track l.title) {
        <article class="card">
          <h2>{{ l.title }}</h2>
          <ul class="items trips">
            @for (v of l.visits; track v.id) {
              <li>
                <span class="grow"><strong>{{ v.city ? v.city + ', ' : '' }}{{ name(v.country) }}</strong>
                  @if (v.date || v.note) { <span class="muted small">{{ v.date ? day(v.date) : '' }}{{ v.date && v.note ? ' · ' : '' }}{{ v.note }}</span> }</span>
                <button type="button" class="icon-btn plain" (click)="remove(v)" [attr.aria-label]="'Borrar ' + name(v.country)">🗑</button>
              </li>
            }
          </ul>
        </article>
      } @empty { @if (loaded()) { <p class="card muted">Aún no hay viajes. Toca un país en el mapa para añadir el primero.</p> } }
      <article class="card">
        <h2>Por continente</h2>
        @for (c of stats().byContinent; track c.id) {
          <div class="progress-row"><span>{{ c.name }}</span><span class="muted">{{ c.visited }} de {{ c.total }}</span><progress [max]="c.total" [value]="c.visited" [attr.aria-label]="c.name"></progress></div>
        }
      </article>
    </section>
  `,
})
export class TravelPage {
  private readonly api = inject(Api);
  protected readonly countries = COUNTRIES;
  protected readonly regions = REGIONS;
  protected readonly shapes = COUNTRIES.filter((c) => SHAPES[c.code]).map((c) => ({ ...c, d: SHAPES[c.code] }));
  protected readonly otherLand = OTHER_LAND;
  protected readonly view = signal(REGIONS[0].box);
  protected readonly radius = computed(() => Number(this.view().split(' ')[2]) / 90);
  /** Países demasiado pequeños para tener silueta: en el mapamundi solo se marcan los tuyos. */
  protected readonly dots = computed(() => (this.view() === REGIONS[0].box ? DOTS.filter((c) => c.code === this.code() || this.stats().visited.has(c.code) || this.stats().wished.has(c.code)) : DOTS));
  protected readonly visits = signal<Visit[]>([]);
  protected readonly stats = computed(() => travelStats(this.visits()));
  protected readonly code = signal(''); protected readonly city = signal(''); protected readonly date = signal(''); protected readonly note = signal('');
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly saved = signal(''); protected readonly loaded = signal(false);
  protected readonly lists = computed(() => [{ title: 'Mis viajes', visits: this.visits().filter((v) => !v.wish) }, { title: 'Quiero ir', visits: this.visits().filter((v) => v.wish) }].filter((l) => l.visits.length));
  protected readonly name = countryName; protected readonly day = shortDate;

  constructor() { void this.run(() => this.load()); }

  protected pick(code: string): void { this.code.set(code); this.saved.set(''); }
  protected async save(wish: boolean): Promise<void> {
    await this.run(async () => {
      await this.api.raw('POST', '/travel', { country: this.code(), city: this.city().trim() || null, date: this.date() || null, note: this.note().trim() || null, wish });
      this.saved.set(`${countryName(this.code())}, ${wish ? 'en tu lista de deseos' : 'añadido a tus viajes'}`);
      this.code.set(''); this.city.set(''); this.date.set(''); this.note.set('');
      await this.load();
    });
  }
  protected async remove(v: Visit): Promise<void> {
    if (!confirm(`¿Borrar ${v.city ?? countryName(v.country)} de tus viajes?`)) return;
    await this.run(async () => { await this.api.raw('DELETE', `/travel/${v.id}`); await this.load(); });
  }
  private async load(): Promise<void> { this.visits.set(await this.api.raw<Visit[]>('GET', '/travel')); this.loaded.set(true); }
  private async run(f: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
}
