import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { COUNTRIES, ProvinceMap, Visit, countryName, mapPoint, provinceMap, provinceName, spainStats, travelStats, visitDates, visitTitle } from '../core/atlas';
import { PROVINCES } from '../core/spain-map';
import { OTHER_LAND, SHAPES } from '../core/world-map';
import { SpainMapView } from '../shared/spain-map-view';

/** Encuadres del mapa: oeste, norte, este y sur. */
const REGIONS = ([['Mundo', -180, 83, 180, -57], ['Europa', -25, 71, 45, 34], ['Asia', 26, 56, 150, -12], ['África', -26, 39, 60, -36],
  ['América del Norte', -135, 62, -50, 6], ['América del Sur', -95, 14, -25, -56], ['Oceanía', 108, 14, 180, -48]] as const).map(([name, w, n, e, s]) => {
  const [x, y] = mapPoint(w, n), [x2, y2] = mapPoint(e, s);
  return { name, box: `${x} ${y} ${x2 - x} ${y2 - y}` };
});
const DOTS = COUNTRIES.filter((c) => !SHAPES[c.code]).map((c) => { const [x, y] = mapPoint(c.lon, c.lat); return { ...c, x, y }; });

type When = 'none' | 'day' | 'range';
const WHEN: { id: When; name: string }[] = [{ id: 'none', name: 'No me acuerdo' }, { id: 'day', name: 'Un día' }, { id: 'range', name: 'Varios días' }];

/** Mapa del mundo y de España (provincias y pueblos), viajes hechos o deseados, historial y progreso. */
@Component({
  selector: 'app-travel-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SpainMapView],
  template: `
    <section>
      <h1>Viajes</h1>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="chips two" role="group" aria-label="Qué mapa ver">
        <button type="button" class="chip" [attr.aria-pressed]="!spain()" (click)="show(false)">🌍 Mundo</button>
        <button type="button" class="chip" [attr.aria-pressed]="spain()" (click)="show(true)">🏘️ España</button>
      </div>
      @if (spain()) {
        <div class="stats three">
          <article class="card stat"><span aria-hidden="true">🗺️</span><strong>{{ es().provinces }}</strong><span class="muted small">{{ es().provinces === 1 ? 'provincia' : 'provincias' }}</span></article>
          <article class="card stat"><span aria-hidden="true">🏘️</span><strong>{{ es().towns }}</strong><span class="muted small">{{ es().towns === 1 ? 'pueblo o ciudad' : 'pueblos y ciudades' }}</span></article>
          <article class="card stat"><span aria-hidden="true">⭐</span><strong>{{ es().wishes }}</strong><span class="muted small">quiero ir</span></article>
        </div>
        <article class="card map-card">
          <div class="map-head">
            @if (prov()) { <button type="button" class="btn small" (click)="pickProvince('')">‹ Toda España</button> }
            <h2>{{ prov() ? provinceName(prov()) : 'Toca una provincia' }}</h2>
          </div>
          <app-spain-map-view [map]="prov() ? towns() : null" [stats]="es()" [selected]="prov() ? place() : ''" (pick)="prov() ? pickTown($event) : pickProvince($event)" />
          <p class="legend small"><span class="visited">He estado</span><span class="wish">Quiero ir</span></p>
          @if (prov() && towns(); as map) {
            <p class="muted small map-note">Los más habitados. Tienes los {{ map.towns.length }} en el mapa y en la lista.</p>
            <div class="chips scroll" role="group" aria-label="Los más habitados">
              @for (t of topTowns(); track t.id) { <button type="button" class="chip" [attr.aria-pressed]="place() === t.id" (click)="pickTown(t.id)">{{ t.name }}</button> }
            </div>
          }
          @if (!prov() && unplaced()) { <p class="muted small map-note">{{ unplaced() === 1 ? 'Un viaje no tiene' : unplaced() + ' viajes no tienen' }} provincia: pulsa ✏️ en la lista para que salga en el mapa.</p> }
          <p class="muted credit">Límites © Instituto Geográfico Nacional · Población: GeoNames (CC BY 4.0)</p>
        </article>
      } @else {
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
      }
      <article class="card" id="trip-form">
        <h2>{{ editing() ? 'Editar viaje' : 'Añadir un viaje' }}</h2>
        @if (saved()) { <p class="saved" role="status">✔ {{ saved() }}</p> }
        @if (!spain()) {
          <label class="field"><span>País</span>
            <select (change)="pick($any($event.target).value)">
              <option value="" [selected]="!code()">Toca el mapa o elige aquí…</option>
              @for (c of countries; track c.code) { <option [value]="c.code" [selected]="c.code === code()">{{ c.name }}</option> }
            </select></label>
        }
        @if (country() === 'ES') {
          <label class="field"><span>Provincia{{ spain() ? '' : ' (opcional)' }}</span>
            <select (change)="pickProvince($any($event.target).value)">
              <option value="" [selected]="!prov()">{{ spain() ? 'Toca el mapa o elige aquí…' : 'Elige una…' }}</option>
              @for (p of provinces; track p.code) { <option [value]="p.code" [selected]="p.code === prov()">{{ p.name }}</option> }
            </select></label>
        }
        @if (ready()) {
          @if (prov()) {
            <label class="field"><span>Pueblo o ciudad (opcional)</span>
              <input type="text" maxlength="80" list="towns" autocomplete="off" placeholder="Escribe para buscar" [value]="city()" (input)="city.set($any($event.target).value)" />
              <datalist id="towns">@for (t of towns()?.towns ?? []; track t.id) { <option [value]="t.name"></option> }</datalist>
              @if (city().trim() && towns() && !place()) { <small class="muted">Se guardará con ese nombre; no sale en la lista de municipios, así que pintará solo la provincia.</small> }</label>
          } @else {
            <label class="field"><span>Ciudad (opcional)</span><input type="text" maxlength="80" [value]="city()" (input)="city.set($any($event.target).value)" /></label>
          }
          <div class="field" role="group" aria-labelledby="when-label"><span id="when-label">¿Cuándo?</span>
            <div class="chips">@for (w of whens; track w.id) { <button type="button" class="chip" [attr.aria-pressed]="when() === w.id" (click)="when.set(w.id)">{{ w.name }}</button> }</div></div>
          @if (when() !== 'none') {
            <div class="row">
              <label class="field"><span>{{ when() === 'day' ? 'Día' : 'Desde' }}</span><input type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
              @if (when() === 'range') { <label class="field"><span>Hasta</span><input type="date" [min]="date()" [value]="end()" (change)="end.set($any($event.target).value)" /></label> }
            </div>
            @if (dateError()) { <p [class]="date() ? 'error' : 'muted small'">{{ dateError() }}</p> }
          }
          <label class="field"><span>Descripción (opcional)</span>
            <textarea rows="4" maxlength="2000" placeholder="Qué hiciste, qué viste, qué te quedó por ver para la próxima vez…" [value]="note()" (input)="note.set($any($event.target).value)"></textarea></label>
          <div class="actions">
            <button type="button" class="btn primary" [disabled]="busy() || !!dateError()" (click)="save(false)">✔ He estado</button>
            <button type="button" class="btn" [disabled]="busy() || !!dateError()" (click)="save(true)">⭐ Quiero ir</button>
            @if (editing()) { <button type="button" class="btn" (click)="clear()">Cancelar</button> }
          </div>
        }
      </article>
      @for (l of lists(); track l.title) {
        <article class="card">
          <h2>{{ l.title }}</h2>
          <ul class="items trips">
            @for (v of l.visits; track v.id) {
              <li>
                <span class="grow"><strong>{{ title(v) }}</strong>
                  @if (dates(v)) { <span class="muted small">{{ dates(v) }}</span> }
                  @if (v.note) { <span class="small note">{{ v.note }}</span> }</span>
                <button type="button" class="icon-btn plain" (click)="edit(v)" [attr.aria-label]="'Editar ' + title(v)">✏️</button>
                <button type="button" class="icon-btn plain" (click)="remove(v)" [attr.aria-label]="'Borrar ' + title(v)">🗑</button>
              </li>
            }
          </ul>
        </article>
      } @empty { @if (loaded()) { <p class="card muted">Aún no hay viajes{{ prov() ? ' en ' + provinceName(prov()) : spain() ? ' por España' : '' }}. Toca el mapa para añadir el primero.</p> } }
      @if (spain()) {
        @if (es().regions.length) {
          <article class="card">
            <h2>Pueblos por comunidad</h2>
            @for (c of es().regions; track c.name) {
              <div class="progress-row"><span>{{ c.name }}</span><span class="muted">{{ c.visited }} de {{ c.total }}</span><progress [max]="c.total" [value]="c.visited" [attr.aria-label]="c.name"></progress></div>
            }
          </article>
        }
      } @else {
      <article class="card">
        <h2>Por continente</h2>
        @for (c of stats().byContinent; track c.id) {
          <div class="progress-row"><span>{{ c.name }}</span><span class="muted">{{ c.visited }} de {{ c.total }}</span><progress [max]="c.total" [value]="c.visited" [attr.aria-label]="c.name"></progress></div>
        }
      </article>
      }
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
  // Pestaña España: provincia abierta y sus municipios
  protected readonly spain = signal(false);
  protected readonly provinces = PROVINCES;
  protected readonly es = computed(() => spainStats(this.visits()));
  protected readonly unplaced = computed(() => this.visits().filter((v) => v.country === 'ES' && !v.place).length);
  protected readonly prov = signal('');
  protected readonly towns = signal<ProvinceMap | null>(null);
  protected readonly topTowns = computed(() => { const m = this.towns(); return m ? m.top.map((id) => m.towns.find((t) => t.id === id)!) : []; });
  // Formulario
  protected readonly editing = signal('');
  protected readonly code = signal(''); protected readonly city = signal(''); protected readonly note = signal('');
  protected readonly whens = WHEN;
  protected readonly when = signal<When>('none'); protected readonly date = signal(''); protected readonly end = signal('');
  protected readonly country = computed(() => (this.spain() ? 'ES' : this.code()));
  protected readonly ready = computed(() => (this.spain() ? !!this.prov() || !!this.editing() : !!this.code()));
  /** Código INE del municipio escrito, si está en la lista. */
  protected readonly place = computed(() => { const c = this.city().trim().toLocaleLowerCase('es'); return (c && this.towns()?.towns.find((t) => t.name.toLocaleLowerCase('es') === c)?.id) || ''; });
  protected readonly dateError = computed(() => {
    if (this.when() === 'none') return '';
    if (!this.date()) return this.when() === 'day' ? 'Elige el día o marca «No me acuerdo».' : 'Elige las fechas o marca «No me acuerdo».';
    return this.when() === 'range' && this.end() && this.end() < this.date() ? 'La vuelta no puede ser anterior a la ida.' : '';
  });
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly saved = signal(''); protected readonly loaded = signal(false);
  protected readonly lists = computed(() => {
    const own = this.visits().filter((v) => !this.spain() || (v.country === 'ES' && (!this.prov() || !!v.place?.startsWith(this.prov()))));
    return [{ title: 'Mis viajes', visits: own.filter((v) => !v.wish) }, { title: 'Quiero ir', visits: own.filter((v) => v.wish) }].filter((l) => l.visits.length);
  });
  protected readonly title = visitTitle; protected readonly dates = visitDates; protected readonly provinceName = provinceName;

  constructor() { void this.run(() => this.load()); }

  protected show(spain: boolean): void { this.clear(); this.pickProvince(''); this.spain.set(spain); this.saved.set(''); }
  protected pick(code: string): void { if (code !== 'ES') this.pickProvince(''); this.code.set(code); this.saved.set(''); }
  protected pickProvince(code: string): void { this.city.set(''); this.saved.set(''); void this.openProvince(code); }
  protected pickTown(id: string): void {
    this.city.set(this.towns()?.towns.find((t) => t.id === id)?.name ?? ''); this.saved.set('');
    this.toForm();
  }
  protected edit(v: Visit): void {
    this.spain.set(v.country === 'ES'); this.editing.set(v.id); this.code.set(v.country);
    this.city.set(v.city ?? ''); this.note.set(v.note ?? ''); this.date.set(v.date ?? ''); this.end.set(v.endDate ?? '');
    this.when.set(!v.date ? 'none' : v.endDate ? 'range' : 'day'); this.saved.set('');
    void this.openProvince(v.place?.slice(0, 2) ?? '');
    this.toForm();
  }
  protected clear(): void {
    for (const s of [this.editing, this.code, this.city, this.note, this.date, this.end]) s.set('');
    this.when.set('none');
  }
  protected async save(wish: boolean): Promise<void> {
    await this.run(async () => {
      const text = (s: string) => s.trim() || null, when = this.when(), id = this.editing();
      const body = {
        country: this.country(), city: text(this.city()), note: text(this.note()), wish, place: this.country() === 'ES' ? this.place() || text(this.prov()) : null,
        date: when === 'none' ? null : this.date(), endDate: when === 'range' ? text(this.end()) : null,
      };
      const v = await this.api.raw<Visit>(id ? 'PUT' : 'POST', id ? `/travel/${id}` : '/travel', body);
      this.clear();
      this.saved.set(`${visitTitle(v)}: ${id ? 'cambios guardados' : wish ? 'en tu lista de deseos' : 'añadido a tus viajes'}`);
      if (!this.spain()) void this.openProvince('');
      await this.load();
    });
  }
  protected async remove(v: Visit): Promise<void> {
    if (!confirm(`¿Borrar ${visitTitle(v)} de tus viajes?`)) return;
    await this.run(async () => { await this.api.raw('DELETE', `/travel/${v.id}`); if (this.editing() === v.id) this.clear(); await this.load(); });
  }
  private async openProvince(code: string): Promise<void> {
    if (code === this.prov() && (this.towns() || !code)) return;
    this.prov.set(code); this.towns.set(null); this.error.set('');
    if (!code) return;
    try { const m = await provinceMap(code); if (this.prov() === code) this.towns.set(m); }
    catch { if (this.prov() === code) this.error.set('No se han podido cargar los pueblos. Comprueba la conexión y vuelve a elegir la provincia.'); }
  }
  private toForm(): void { setTimeout(() => document.getElementById('trip-form')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); }
  private async load(): Promise<void> { this.visits.set(await this.api.raw<Visit[]>('GET', '/travel')); this.loaded.set(true); }
  private async run(f: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
}
