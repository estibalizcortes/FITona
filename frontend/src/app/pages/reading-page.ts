import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { count, dec, isoOf, shortDate } from '../core/format';
import { ICONS } from '../core/icons';
import { Book, Changes, CoverStep, Library, Order, ReadStatus, STATUSES, hue, matches, sorted, statsOf, statusName } from '../core/reading';
import { urlTab } from '../core/tabs';
import { Ui } from '../core/ui';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';

type Tab = 'biblioteca' | 'estadisticas';
const TABS = [['biblioteca', 'Biblioteca'], ['estadisticas', 'Estadísticas']] as const;
const STEP = 24;

/** Lectura: la biblioteca de Mistbook dentro de FITona. Se actualiza subiendo su exportación; siempre se enseña qué cambia antes de guardar. */
@Component({
  selector: 'app-reading-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Hero, Icon, Sheet],
  template: `
    <section>
      <app-hero heading="Lectura" pose="resting">
        @if (books().length) { <ul class="nums"><li><strong>{{ dec(books().length) }}</strong> en tu biblioteca</li><li><strong>{{ dec(stats().read) }}</strong> leídos</li></ul> }
        @else { <p>Tus libros, tus estrellas y tus reseñas, en un solo sitio.</p> }
      </app-hero>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (library(); as lib) {
        @if (lib.books.length) {
          <div class="seg" role="tablist">@for (t of tabs; track t[0]) { <button type="button" role="tab" [attr.aria-selected]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }</div>
          @if (tab() === 'biblioteca') {
            @if (lib.coversPending) {
              <div class="tip"><div><strong>{{ finding() ? 'Buscando portadas…' : 'Faltan portadas' }}</strong><br />
                @if (finding()) { <span role="status">Quedan {{ count(lib.coversPending, 'libro', 'libros') }}. Puedes seguir mirando.</span> }
                @else { Envío a Open Library el ISBN, el título y el autor de {{ count(lib.coversPending, 'libro', 'libros') }}. Nada más. }</div>
                <button type="button" class="btn" (click)="finding() ? finding.set(false) : findCovers()">{{ finding() ? 'Parar' : 'Buscar' }}</button></div>
            }
            <label class="field"><span>Buscar en tu biblioteca</span><input type="search" placeholder="Título, autor, saga o género" [value]="query()" (input)="query.set($any($event.target).value); limit.set(step)" /></label>
            <div class="chips scroll" role="group" aria-label="Filtrar por estado">
              <button type="button" class="chip" [attr.aria-pressed]="filter() === null" (click)="show(null)">Todos</button>
              @for (s of used(); track s.id) { <button type="button" class="chip" [attr.aria-pressed]="filter() === s.id" (click)="show(s.id)">{{ s.name }} ({{ s.n }})</button> }
            </div>
            <label class="field"><span>Ordenar por</span><select (change)="order.set($any($event.target).value)"><option value="title">Título</option><option value="author">Autor</option><option value="rating">Mis estrellas</option></select></label>
            <ul class="book-grid">
              @for (b of shown(); track b.id) {
                <li><button type="button" (click)="open.set(b)">
                  <span class="book-cover" [style.--h]="hue(b.title)">@if (covers()[b.id]; as c) { <img [src]="c" alt="" /> } @else { <span aria-hidden="true">{{ b.title }}</span> }</span>
                  <strong>{{ b.title }}</strong><small>{{ b.rating !== null ? '★ ' + dec(b.rating) : statusName(b.status) }}</small></button></li>
              }
            </ul>
            @if (!found().length) { <p class="muted" role="status">No hay ninguno así.</p> }
            @if (found().length > limit()) { <button type="button" class="btn" (click)="limit.set(limit() + step)">Ver más ({{ found().length - limit() }})</button> }
          } @else {
            @let s = stats();
            <article class="card"><h2>Lo que has leído</h2>
              <ul class="nums"><li><strong>{{ dec(s.read) }}</strong> libros</li>
                @if (s.withPages) { <li><strong>{{ dec(s.pages) }}</strong> páginas</li> }
                @if (s.average !== null) { <li><strong>★ {{ s.average.toLocaleString('es-ES', { maximumFractionDigits: 1 }) }}</strong> de media</li> }</ul>
              @if (s.withPages < s.read) { <p class="muted">Páginas de {{ dec(s.withPages) }} de los {{ dec(s.read) }}: del resto no consta el número.</p> }</article>
            @if (s.rated) {
              <article class="card"><h2>Tus estrellas</h2>
                <div class="bars low" role="img" [attr.aria-label]="starsText()">@for (x of s.stars; track x.star) { <span><em>{{ x.n || '' }}</em><i [style.height.%]="100 * x.n / maxStars()"></i><small>{{ x.star }} ★</small></span> }</div>
                <p class="muted">{{ count(s.rated, 'libro puntuado', 'libros puntuados') }}. Los cuartos de estrella cuentan en su estrella entera.</p></article>
            }
            <article class="card"><h2>Por año</h2>
              @if (s.years.length) { <ul class="nums">@for (y of s.years; track y.year) { <li><strong>{{ y.n }}</strong> en {{ y.year }}</li> }</ul> }
              @if (s.undated) { <p class="muted">{{ s.undated === 1 ? 'Un libro leído no tiene' : dec(s.undated) + ' libros leídos no tienen' }} fecha de fin en Mistbook, así que no sé de qué año son.</p> }</article>
            @if (s.authors.length) { <h2>Autores a los que vuelves</h2><ul class="group">@for (a of s.authors; track a.name) { <li><span class="open">{{ a.name }}</span><span class="side">{{ a.n }}</span></li> }</ul> }
            @if (s.genres.length) { <h2>Géneros que más lees</h2><ul class="group">@for (g of s.genres; track g.name) { <li><span class="open">{{ g.name }}</span><span class="side">{{ g.n }}</span></li> }</ul>
              @if (s.ungenred) { <p class="muted">{{ count(s.ungenred, 'libro leído no tiene', 'libros leídos no tienen') }} género en Mistbook.</p> } }
          }
          <h2>Mistbook</h2>
          <p class="muted">Última copia: {{ shortDate(day(lib.exportedAt!)) }}. Exporta de nuevo cuando quieras: solo entrará lo que haya cambiado.</p>
        } @else { <div class="empty"><app-fiona pose="greeting" [size]="140" /><p>En Mistbook, exporta tu biblioteca y guarda el archivo en tu iPhone. Después, elígelo aquí.</p></div> }
        <label class="pick small"><app-icon [d]="icons.file" /><span>{{ busy() ? 'Comparando…' : 'Actualizar desde Mistbook' }}</span><input type="file" accept=".json,application/json" aria-label="Elegir la exportación de Mistbook" [disabled]="busy()" (change)="pick($event)" /></label>
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>

    @if (preview(); as c) {
      <app-sheet heading="Qué va a cambiar" (closed)="preview.set(null)">
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <p>Copia de Mistbook del {{ shortDate(day(c.exportedAt)) }}. @if (!c.added.length && !c.changed.length) { <strong>Ya lo tienes todo: no hay nada que añadir.</strong> } @else { Todavía no he guardado nada. }</p>
        <ul class="nums"><li><strong>{{ dec(c.added.length) }}</strong> {{ c.added.length === 1 ? 'nuevo' : 'nuevos' }}</li><li><strong>{{ dec(c.changed.length) }}</strong> con cambios</li><li><strong>{{ dec(c.same) }}</strong> sin cambios</li></ul>
        @for (l of lists(c); track l.name) { <details [open]="l.items.length < 7"><summary>{{ l.name }} ({{ l.items.length }})</summary>@if (l.note) { <p class="muted">{{ l.note }}</p> }<ul>@for (t of l.items; track $index) { <li>{{ t }}</li> }</ul></details> }
        @if (c.added.length || c.changed.length) { <button sheet-foot type="button" class="btn primary" [disabled]="busy()" (click)="confirm()">{{ busy() ? 'Guardando…' : 'Guardar en FITona' }}</button> }
        @else { <button sheet-foot type="button" class="btn primary" (click)="preview.set(null)">Entendido</button> }
      </app-sheet>
    }

    @if (open(); as b) {
      <app-sheet [heading]="b.title" (closed)="open.set(null)">
        <div class="book-top"><span class="book-cover" [style.--h]="hue(b.title)">@if (covers()[b.id]; as c) { <img [src]="c" [alt]="'Portada de ' + b.title" /> } @else { <span aria-hidden="true">{{ b.title }}</span> }</span>
          <div><p><strong>{{ b.authors.join(', ') || 'Autor desconocido' }}</strong></p>
            <p>{{ statusName(b.status) }}{{ b.rating !== null ? ' · ★ ' + dec(b.rating) : '' }}</p>
            @if (b.series) { <p>{{ b.series }}{{ b.seriesNumber !== null ? ', n.º ' + dec(b.seriesNumber) : '' }}</p> }
            <p class="muted">{{ facts(b) }}</p></div></div>
        @if (b.review) { <h3>Tu reseña</h3>@if (b.spoilers) { <details><summary>Cuenta detalles de la trama</summary><p class="book-text">{{ b.review }}</p></details> } @else { <p class="book-text">{{ b.review }}</p> } }
        @if (b.synopsis) { <h3>Sinopsis</h3><p class="book-text">{{ b.synopsis }}</p> }
        @if (b.genres.length) { <h3>Géneros</h3><p>{{ b.genres.join(', ') }}</p> }
        @if (b.lists.length) { <h3>En tus listas</h3><p>{{ b.lists.join(', ') }}</p> }
        <button type="button" class="link danger" (click)="remove(b)">Quitar de FITona</button>
      </app-sheet>
    }
  `,
})
export class ReadingPage implements OnInit, OnDestroy {
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly icons = ICONS; protected readonly tabs = TABS; protected readonly step = STEP;
  protected readonly dec = dec; protected readonly count = count; protected readonly shortDate = shortDate; protected readonly hue = hue; protected readonly statusName = statusName;
  protected readonly day = (at: string): string => isoOf(new Date(at));
  protected readonly tab = urlTab<Tab>(this.tabParam, TABS);
  protected readonly library = signal<Library | null>(null); protected readonly error = signal(''); protected readonly busy = signal(false); protected readonly finding = signal(false);
  protected readonly query = signal(''); protected readonly filter = signal<ReadStatus | null>(null); protected readonly order = signal<Order>('title'); protected readonly limit = signal(STEP);
  protected readonly open = signal<Book | null>(null); protected readonly preview = signal<Changes | null>(null);
  /** Portadas ya traídas, por libro. */
  protected readonly covers = signal<Record<string, string>>({});
  private readonly asked = new Set<string>();
  private file: unknown = null;

  protected readonly books = computed(() => this.library()?.books ?? []);
  protected readonly stats = computed(() => statsOf(this.books()));
  protected readonly maxStars = computed(() => Math.max(1, ...this.stats().stars.map((s) => s.n)));
  protected readonly starsText = computed(() => this.stats().stars.map((s) => `${s.star} estrellas: ${s.n}`).join(', '));
  protected readonly used = computed(() => STATUSES.map((s) => ({ ...s, n: this.books().filter((b) => b.status === s.id).length })).filter((s) => s.n));
  protected readonly found = computed(() => {
    const f = this.filter(), q = this.query().trim();
    return sorted(this.books().filter((b) => (f === null || b.status === f) && (!q || matches(b, q))), this.order());
  });
  protected readonly shown = computed(() => this.found().slice(0, this.limit()));

  constructor() { effect(() => { const l = this.shown(); untracked(() => void this.loadCovers(l)); }); }
  async ngOnInit(): Promise<void> { try { await this.load(); } catch (e) { this.error.set(errorMessage(e)); } }
  ngOnDestroy(): void { this.finding.set(false); }

  protected show(s: ReadStatus | null): void { this.filter.set(s); this.limit.set(STEP); }
  private async load(): Promise<void> { this.library.set(await this.api.raw<Library>('GET', '/reading')); }

  /** Solo las de los libros a la vista, de 24 en 24. Si fallan se queda el dibujo con el título. */
  private async loadCovers(list: Book[]): Promise<void> {
    const ids = list.filter((b) => b.cover && !this.asked.has(b.id)).map((b) => b.id);
    ids.forEach((i) => this.asked.add(i));
    for (let i = 0; i < ids.length; i += STEP) {
      const some = ids.slice(i, i + STEP);
      try { const c = await this.api.raw<Record<string, string>>('GET', '/reading/covers?' + some.map((x) => 'id=' + x).join('&')); this.covers.update((m) => ({ ...m, ...c })); }
      catch { some.forEach((x) => this.asked.delete(x)); return; }
    }
  }

  protected async findCovers(): Promise<void> {
    this.finding.set(true); this.error.set('');
    try {
      while (this.finding()) {
        const s = await this.api.raw<CoverStep>('POST', '/reading/covers/find', {});
        if (s.found) await this.load(); else this.library.update((l) => l && { ...l, coversPending: s.pending });
        if (s.down) { this.error.set('Open Library no responde ahora. Guardo las que ya he encontrado; prueba más tarde con el resto.'); break; }
        if (!s.pending) { this.ui.ok('Portadas buscadas'); break; }
      }
    } catch (e) { this.error.set(errorMessage(e)); }
    this.finding.set(false);
  }

  protected async pick(e: Event): Promise<void> {
    const el = e.target as HTMLInputElement, f = el.files?.[0];
    if (!f) return;
    this.busy.set(true); this.error.set('');
    try {
      if (f.size > 5_000_000) throw { error: { detail: 'El archivo pasa de 5 MB: no parece una exportación de Mistbook.' } };
      try { this.file = JSON.parse(await f.text()); } catch { throw { error: { detail: 'No puedo leer ese archivo. Elige el .json que exporta Mistbook.' } }; }
      this.preview.set(await this.api.raw<Changes>('POST', '/reading/import', this.file));
    } catch (x) { this.error.set(errorMessage(x)); }
    el.value = ''; this.busy.set(false);
  }
  protected async confirm(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try {
      const c = await this.api.raw<Changes>('POST', '/reading/import?confirm=true', this.file);
      // Un libro puede haber cambiado de edición y, con ella, de portada.
      this.asked.clear(); this.covers.set({});
      await this.load(); this.preview.set(null); this.file = null;
      this.ui.ok(`Biblioteca al día: ${count(c.added.length, 'libro nuevo', 'libros nuevos')} y ${c.changed.length} con cambios`);
    } catch (e) { this.error.set(errorMessage(e)); }
    this.busy.set(false);
  }
  protected async remove(b: Book): Promise<void> {
    if (!(await this.ui.confirm(`¿Quitar «${b.title}» de FITona? Si sigue en Mistbook, volverá la próxima vez que actualices.`, 'Quitar'))) return;
    try { await this.api.raw('DELETE', `/reading/books/${b.id}`); this.open.set(null); await this.load(); } catch (e) { this.ui.error(errorMessage(e)); }
  }

  protected lists(c: Changes): { name: string; items: string[]; note?: string }[] {
    return [{ name: 'Nuevos', items: c.added }, { name: 'Con cambios', items: c.changed }, { name: 'Ya no están en Mistbook', items: c.missing, note: 'Los conservo aquí. Puedes quitarlos desde su ficha.' },
      { name: 'Dos veces en Mistbook', items: c.repeated, note: 'Mismo título y autor. Pueden ser tomos o ediciones distintas, así que los dejo como están.' }].filter((l) => l.items.length);
  }
  protected facts(b: Book): string {
    return [b.pages && `${dec(b.pages)} páginas`, b.year, b.publisher, b.status === 'READING' && b.percent && `Vas por el ${b.percent} %`, b.started && `Empezado el ${shortDate(b.started)}`, b.finished && `Terminado el ${shortDate(b.finished)}`,
      b.readSeconds && b.readSeconds >= 60 && `${dec(Math.round(b.readSeconds / 60))} min anotados`].filter(Boolean).join(' · ');
  }
}
