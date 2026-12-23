import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { COUNTRIES, LAND, Visit, countryName, travelStats } from '../core/atlas';

const REGIONS: [string, string][] = [['Mundo', '0 5 360 145'], ['Europa', '164 16 64 44'], ['Asia', '205 20 130 85'], ['África', '155 50 85 80'],
  ['América del Norte', '10 10 125 85'], ['América del Sur', '85 75 75 75'], ['Oceanía', '285 85 75 55']];

/** Mapa del mundo ilustrado, países y ciudades visitados o deseados, historial y progreso. */
@Component({
  selector: 'app-travel-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section>
      <h1>Viajes</h1>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="stats">
        <article class="card stat"><span class="muted small">Países visitados</span><strong>{{ stats().visited.size }} de {{ countries.length }}</strong><span class="muted small">{{ stats().percent }} % del mundo</span></article>
        <article class="card stat"><span class="muted small">Ciudades</span><strong>{{ stats().cities }}</strong></article>
        <article class="card stat"><span class="muted small">Quiero ir</span><strong>{{ stats().wished.size }}</strong></article>
      </div>
      <div class="chips" aria-label="Acercar el mapa">
        @for (r of regions; track r[0]) { <button type="button" class="chip" [attr.aria-pressed]="view() === r[1]" (click)="view.set(r[1])">{{ r[0] }}</button> }
      </div>
      <svg class="worldmap" [attr.viewBox]="view()" role="img" aria-label="Mapa: naranja visitado, amarillo quiero ir. Elige país tocando un punto o en la lista.">
        @for (l of land; track $index) { <polygon [attr.points]="l" /> }
        @for (c of countries; track c.code) {
          <circle [attr.cx]="c.lon + 180" [attr.cy]="90 - c.lat" [attr.r]="radius()" [class.visited]="stats().visited.has(c.code)" [class.wish]="stats().wished.has(c.code)" [class.sel]="code() === c.code" (click)="pick(c.code)"><title>{{ c.name }}</title></circle>
        }
      </svg>
      <label class="field"><span>País</span>
        <select (change)="pick($any($event.target).value)">
          <option value="">Elige un país…</option>
          @for (c of countries; track c.code) { <option [value]="c.code" [selected]="c.code === code()">{{ c.name }}</option> }
        </select></label>
      @if (code()) {
        <article class="card">
          <h2>{{ name(code()) }}</h2>
          <div class="row">
            <label class="field"><span>Ciudad (opcional)</span><input type="text" maxlength="80" [value]="city()" (input)="city.set($any($event.target).value)" /></label>
            <label class="field"><span>Fecha (opcional)</span><input type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
          </div>
          <label class="field"><span>Recuerdo o nota</span><input type="text" maxlength="500" [value]="note()" (input)="note.set($any($event.target).value)" /></label>
          <div class="actions">
            <button type="button" class="btn primary" [disabled]="busy()" (click)="save(false)">✔ He estado</button>
            <button type="button" class="btn" [disabled]="busy()" (click)="save(true)">⭐ Quiero ir</button>
          </div>
        </article>
      }
      <article class="card">
        <h2>Progreso por continente</h2>
        @for (c of stats().byContinent; track c.id) {
          <div class="progress-row"><span>{{ c.name }}</span><progress [max]="c.total" [value]="c.visited" [attr.aria-label]="c.name"></progress><span>{{ c.visited }}/{{ c.total }}</span></div>
        }
      </article>
      <article class="card">
        <h2>Historial</h2>
        <ul class="items">
          @for (v of visits(); track v.id) {
            <li class="between">
              <span><strong>{{ v.wish ? '⭐' : '📍' }} {{ v.city ? v.city + ', ' : '' }}{{ name(v.country) }}</strong><br />
                <span class="muted small">{{ v.date ?? (v.wish ? 'Pendiente' : 'Sin fecha') }}{{ v.note ? ' · ' + v.note : '' }}</span></span>
              <button type="button" class="icon-btn" (click)="remove(v)" [attr.aria-label]="'Borrar ' + name(v.country)">🗑</button>
            </li>
          } @empty { <li class="muted">Aún no hay viajes. Elige un país en el mapa.</li> }
        </ul>
      </article>
    </section>
  `,
})
export class TravelPage {
  private readonly api = inject(Api);
  protected readonly countries = COUNTRIES;
  protected readonly regions = REGIONS;
  protected readonly land = LAND.map((l) => l.split(' ').map((p) => { const [lon, lat] = p.split(',').map(Number); return `${lon + 180},${90 - lat}`; }).join(' '));
  protected readonly view = signal(REGIONS[0][1]);
  protected readonly radius = computed(() => Number(this.view().split(' ')[2]) / 140);
  protected readonly visits = signal<Visit[]>([]);
  protected readonly stats = computed(() => travelStats(this.visits()));
  protected readonly code = signal(''); protected readonly city = signal(''); protected readonly date = signal(''); protected readonly note = signal('');
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly name = countryName;

  constructor() { void this.run(() => this.load()); }

  protected pick(code: string): void { this.code.set(code); }
  protected async save(wish: boolean): Promise<void> {
    await this.run(async () => {
      await this.api.raw('POST', '/travel', { country: this.code(), city: this.city().trim() || null, date: this.date() || null, note: this.note().trim() || null, wish });
      this.city.set(''); this.date.set(''); this.note.set('');
      await this.load();
    });
  }
  protected async remove(v: Visit): Promise<void> {
    if (!confirm(`¿Borrar ${v.city ?? countryName(v.country)} de tus viajes?`)) return;
    await this.run(async () => { await this.api.raw('DELETE', `/travel/${v.id}`); await this.load(); });
  }
  private async load(): Promise<void> { this.visits.set(await this.api.raw<Visit[]>('GET', '/travel')); }
  private async run(f: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
}
