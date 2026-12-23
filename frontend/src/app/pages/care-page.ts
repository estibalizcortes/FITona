import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { CARE_CATEGORIES, CCal, CDay, CLog, CProduct, CRoutine, CSkin, CStats, STATUS_NAMES, careIcon, defaultRoutine, endOf, moveStep, statusText } from '../core/care';
import { count, shiftDate, shortDate, todayIso } from '../core/format';
import { dayTitle } from '../core/health';
import { ICONS } from '../core/icons';
import { listOf, mondayOf } from '../core/insights';
import { eur, monthNow, parseMoney } from '../core/money';
import { Values, numOf } from '../core/photo';
import { urlSheet, urlTab } from '../core/tabs';
import { Ui } from '../core/ui';
import { Choices } from '../shared/choices';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { MonthGrid } from '../shared/month-grid';
import { PhotoSheet } from '../shared/photo-sheet';
import { Sheet } from '../shared/sheet';

type Tab = 'hoy' | 'rutinas' | 'productos' | 'calendario' | 'reponer';
type Period = 'AM' | 'PM';
type SheetId = 'elige' | 'foto' | 'producto' | 'rutina';
interface Sel { routine: string; products: string[]; note: string; skipped: boolean }
const EMPTY: Sel = { routine: '', products: [], note: '', skipped: false };

/** Cuidado personal: marcar lo de la mañana y la noche con un toque, tus productos y tus rutinas. Todo se guarda al tocarlo. */
@Component({
  selector: 'app-care-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Choices, Fiona, Hero, Icon, MonthGrid, PhotoSheet, Sheet],
  template: `
    @if (error() && !sheet()) { <p class="error" role="alert">{{ error() }}</p> }
    @switch (tab()) {
      @case ('hoy') {
        <app-hero [heading]="date() === today ? 'Tu cuidado' : dayTitle(date())" pose="care"><p>{{ headline() }}</p></app-hero>
        <div class="vials" role="group" aria-label="Esta semana">
          @for (d of week(); track d.iso) {
            <button type="button" [class.sel]="d.iso === date()" [disabled]="d.iso > today" (click)="setDate(d.iso)" [attr.aria-pressed]="d.iso === date()" [attr.aria-label]="d.num + ': mañana ' + statusText(d.am) + ', noche ' + statusText(d.pm)">
              <span>{{ d.letter }}</span><i><b [class.on]="d.am === 'DONE'" [class.half]="d.am === 'PARTIAL'"></b><b class="night" [class.on]="d.pm === 'DONE'" [class.half]="d.pm === 'PARTIAL'"></b></i><small>{{ d.num }}</small></button>
          }
        </div>
        @if (!day() && !error()) { <div class="skeleton" aria-label="Cargando"></div> }
        @else if (!activeProducts().length) {
          <div class="empty"><p>Añade tus productos y aquí solo tendrás que marcar lo que uses. Con una foto del envase se rellena la ficha.</p><button type="button" class="btn primary" (click)="sheet.set('foto')">Fotografiar un producto</button><button type="button" class="link" (click)="newProduct()">Escribirlo</button></div>
        } @else {
          @for (p of periods; track p[0]) {
            <article class="card moment" [class.night]="p[0] === 'PM'">
              <div class="between"><h2>{{ p[0] === 'AM' ? '☀️' : '🌙' }} {{ p[1] }}</h2><span class="state" role="status">{{ statusText(logOf(p[0])?.status) }}</span></div>
              @if (routinesFor(p[0]).length > 1) { <div class="chips" role="group" [attr.aria-label]="'Rutina de ' + p[1].toLowerCase()">@for (r of routinesFor(p[0]); track r.id) { <button type="button" class="chip" [attr.aria-pressed]="sel()[p[0]].routine === r.id" (click)="pickRoutine(p[0], r.id)">{{ r.name }}</button> }</div> }
              <ul class="steps-list">
                @for (pr of stepsFor(p[0]); track pr.id) {
                  <li><button type="button" class="tick" role="checkbox" [attr.aria-checked]="sel()[p[0]].products.includes(pr.id)" [attr.aria-label]="p[1] + ': ' + pr.name" (click)="toggleProduct(p[0], pr.id)"><app-icon [d]="icons.check" /></button><span (click)="toggleProduct(p[0], pr.id)">{{ pr.name }}</span></li>
                }
              </ul>
              @if (!stepsFor(p[0]).length) { <p class="muted">Marca lo que uses o <button type="button" class="link inline" (click)="newRoutine(p[0])">crea una rutina</button> para tenerlo ya preparado.</p> }
              @if (pending(p[0]); as n) { <button type="button" class="btn primary big" (click)="markAll(p[0])" [attr.aria-label]="'Marcar toda la rutina de ' + p[1].toLowerCase()">{{ logOf(p[0]) ? 'Marcar lo que falta' : 'Hecha, como siempre' }}</button> }
              <details><summary>{{ stepsFor(p[0]).length ? 'Otros productos y nota' : 'Productos y nota' }}</summary>
                <div class="chips">@for (pr of othersFor(p[0]); track pr.id) { <button type="button" class="chip" [attr.aria-pressed]="sel()[p[0]].products.includes(pr.id)" (click)="toggleProduct(p[0], pr.id)">{{ pr.name }}</button> }</div>
                <label class="field"><span>Nota</span><input type="text" maxlength="500" [attr.aria-label]="'Observaciones de ' + p[1].toLowerCase()" [value]="sel()[p[0]].note" (change)="setNote(p[0], $any($event.target).value)" /></label>
                <div class="between">@if (!sel()[p[0]].skipped) { <button type="button" class="link" (click)="skip(p[0])" [attr.aria-label]="'No he hecho la rutina de ' + p[1].toLowerCase()">Hoy no la he hecho</button> }
                  @if (logOf(p[0])) { <button type="button" class="link danger" (click)="removeLog(p[0])" [attr.aria-label]="'Borrar lo anotado de ' + p[1].toLowerCase()">Dejar sin anotar</button> }</div>
              </details>
            </article>
          }
          <details class="card skin" [open]="skinOpen()"><summary>¿Cómo está tu piel?</summary>
            <p class="muted">Opcional. 1 es nada y 5, mucho. Toca otra vez para quitarlo.</p>
            @for (f of skinFields; track f[0]) {
              <div class="rate"><span>{{ f[1] }}</span><div role="group" [attr.aria-label]="f[1]">@for (n of [1, 2, 3, 4, 5]; track n) { <button type="button" [attr.aria-pressed]="skinVal(f[0]) === n" [attr.aria-label]="f[1] + ': ' + n + ' de 5'" (click)="setSkin(f[0], n)">{{ n }}</button> }</div></div>
            }
            <label class="field"><span>Nota</span><input type="text" maxlength="500" aria-label="Observaciones de la piel" [value]="skinNote()" (change)="skinNote.set($any($event.target).value); saveSkin()" /></label>
          </details>
        }
      }
      @case ('calendario') {
        <h1>Calendario</h1>
        <app-month [month]="month()" (monthChange)="setMonth($event)" [marks]="marks()" [selected]="date()" [describe]="describe" (chosen)="setDate($event)" />
        <p class="key">☀️ mañana, 🌙 noche. Un día vacío es solo un día sin apuntar.</p>
        <div class="between"><h2>{{ dayTitle(date()) }}</h2><button type="button" class="btn" (click)="tab.set('hoy')">Abrir</button></div>
        <ul class="group">@for (p of periods; track p[0]) { <li><span class="blob" aria-hidden="true">{{ p[0] === 'AM' ? '☀️' : '🌙' }}</span><span class="open">{{ statusText(logOf(p[0])?.status) }}<small>{{ names(logOf(p[0])) }}</small></span></li> }</ul>
      }
      @case ('rutinas') {
        <div class="between head"><h1>Rutinas</h1>@if (routines().length) { <button type="button" class="btn" (click)="newRoutine('AM')">Nueva</button> }</div>
        @for (r of routines(); track r.id) {
          <button type="button" class="card routine-card" (click)="editRoutine(r)" [attr.aria-label]="'Editar ' + r.name"><strong>{{ r.period === 'AM' ? '☀️' : r.period === 'PM' ? '🌙' : '✨' }} {{ r.name }}</strong>
            <span class="chain">@for (s of r.steps; track s.productId) { <span [class.off]="!s.active">{{ s.productName }}</span> } @empty { <span>Sin pasos</span> }</span></button>
        } @empty { @if (day()) { <div class="empty"><app-fiona pose="care" [size]="120" /><p>Una rutina es la lista de productos en su orden. Luego la marcas entera de un toque.</p><button type="button" class="btn primary" (click)="newRoutine('AM')">Crear la de mañana</button><button type="button" class="btn" (click)="newRoutine('PM')">Crear la de noche</button></div> } }
      }
      @default {
        <h1>Productos</h1>
        @if (reorderList().length) {
          <h2>Por reponer</h2>
          <ul class="group">@for (p of reorderList(); track p.id) {
            <li><span class="blob" aria-hidden="true">{{ emoji(p.category) }}</span><button type="button" class="open" (click)="editProduct(p)">{{ p.name }}<small>{{ statusName(p.status) }}{{ p.price ? ', ' + eur(p.price) : '' }}</small></button><button type="button" class="btn" [disabled]="busy()" (click)="restocked(p)" [attr.aria-label]="'Ya tengo ' + p.name">Ya lo tengo</button></li> }</ul>
        }
        @if (ending().length) { <div class="tip"><span>{{ endingText() }}</span></div> }
        @if (products().length > 7) { <label class="field"><span class="sr-only">Buscar</span><input type="search" aria-label="Buscar productos" placeholder="Buscar" [value]="q()" (input)="q.set($any($event.target).value)" /></label> }
        <div class="seg" role="group" aria-label="Ver productos"><button type="button" [attr.aria-pressed]="state() === 'active'" (click)="setState('active')">Los que tengo</button><button type="button" [attr.aria-pressed]="state() === 'retired'" (click)="setState('retired')">Retirados</button></div>
        <ul class="shelf">
          @for (p of shownProducts(); track p.id) {
            <li><button type="button" (click)="editProduct(p)"><span aria-hidden="true">{{ emoji(p.category) }}</span><strong>{{ p.name }}{{ p.favorite ? ' ★' : '' }}</strong><small>{{ p.brand ?? p.category }}</small>@if (p.status !== 'IN_USE') { <em>{{ statusName(p.status) }}</em> }</button></li>
          }
        </ul>
        @if (day() && !shownProducts().length) { <div class="empty"><p>{{ q() ? 'Ningún producto coincide.' : state() === 'retired' ? 'No has retirado ninguno.' : 'Aún no hay productos.' }}</p></div> }
        @if (state() === 'active') { <button type="button" class="btn primary big" (click)="sheet.set('elige')">Añadir producto</button> }
      }
    }

    @switch (sheet()) {
      @case ('elige') {
        <app-sheet heading="Nuevo producto" (closed)="close()"><div class="quick-grid">
          <button type="button" class="quick wide" (click)="sheet.set('foto')"><span aria-hidden="true">📸</span><span>Fotografiar el envase<small>Por delante y por detrás</small></span></button>
          <button type="button" class="quick" (click)="newProduct()"><span aria-hidden="true">✏️</span><span>Escribirlo</span></button>
          <button type="button" class="quick" (click)="newRoutine('AM')"><span aria-hidden="true">✨</span><span>Crear rutina</span></button></div></app-sheet>
      }
      @case ('foto') { <app-photo-sheet kind="CARE" [save]="savePhoto" [warn]="repeated" (saved)="loadAll()" (closed)="close()" /> }
      @case ('producto') {
        <app-sheet [heading]="pId() ? 'Producto' : 'Nuevo producto'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          @if (stats(); as st) { <p class="muted">{{ st.uses ? 'Usado ' + count(st.uses, 'vez', 'veces') + ', la última ' + shortDate(st.lastUsed!) + '.' : 'Aún no lo has marcado ningún día.' }}{{ st.routines.length ? ' Está en ' + st.routines.join(', ') + '.' : '' }}</p> }
          <label class="field"><span>Nombre</span><input type="text" maxlength="120" aria-label="Nombre del producto" [value]="pName()" (input)="pName.set($any($event.target).value)" /></label>
          <app-choices label="Categoría del producto" [options]="categories" [value]="pCat()" [first]="9" (picked)="pCat.set($event)" />
          <details [open]="!!pId()"><summary>Más detalles</summary>
            <label class="field"><span>Marca</span><input type="text" maxlength="80" aria-label="Marca" [value]="pBrand()" (input)="pBrand.set($any($event.target).value)" /></label>
            <div class="field"><span>Estado</span><div class="chips" role="group" aria-label="Estado del producto">@for (s of statusKeys; track s) { <button type="button" class="chip" [attr.aria-pressed]="pStatus() === s" (click)="pStatus.set(s)">{{ statusName(s) }}</button> }</div></div>
            @if (pStatus() === 'RETIRED') { <label class="field"><span>¿Por qué lo retiras?</span><input type="text" maxlength="200" aria-label="Motivo de la retirada" [value]="pReason()" (input)="pReason.set($any($event.target).value)" /></label> }
            <div class="row">
              <label class="field"><span>Lo abrí el</span><input type="date" aria-label="Fecha de apertura" [value]="pOpened()" (change)="pOpened.set($any($event.target).value)" /></label>
              <label class="field"><span>Dura abierto (meses)</span><input type="text" inputmode="numeric" aria-label="PAO en meses" placeholder="El número del envase" [value]="pPao()" (input)="pPao.set($any($event.target).value)" /></label>
              <label class="field"><span>Caducidad impresa</span><input type="date" aria-label="Caducidad indicada" [value]="pExpires()" (change)="pExpires.set($any($event.target).value)" /></label>
              <label class="field"><span>Precio (€)</span><input type="text" inputmode="decimal" aria-label="Precio" [value]="pPrice()" (input)="pPrice.set($any($event.target).value)" /></label>
            </div>
            <div class="rate"><span>Valoración</span><div role="group" aria-label="Valoración">@for (n of [1, 2, 3, 4, 5]; track n) { <button type="button" [attr.aria-pressed]="pRating() === '' + n" [attr.aria-label]="'Valoración: ' + n + ' de 5'" (click)="pRating.set(pRating() === '' + n ? '' : '' + n)">{{ n }}</button> }</div></div>
            <label class="field"><span>Notas</span><input type="text" maxlength="500" aria-label="Notas del producto" [value]="pNote()" (input)="pNote.set($any($event.target).value)" /></label>
            <label class="check"><input type="checkbox" [checked]="pFav()" (change)="pFav.set($any($event.target).checked)" /> <span>Favorito</span></label>
            <label class="check"><input type="checkbox" [checked]="pReorder()" (change)="pReorder.set($any($event.target).checked)" /> <span>Necesito reponerlo</span></label>
          </details>
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveProduct()">{{ pId() ? 'Guardar cambios' : 'Guardar producto' }}</button></div>
        </app-sheet>
      }
      @case ('rutina') {
        <app-sheet [heading]="rId() ? 'Editar rutina' : 'Nueva rutina'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <div class="seg" role="group" aria-label="Momento de la rutina">@for (p of routinePeriods; track p[0]) { <button type="button" [attr.aria-pressed]="rPeriod() === p[0]" (click)="setPeriod(p[0])">{{ p[1] }}</button> }</div>
          <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre de la rutina" [value]="rName()" (input)="rName.set($any($event.target).value)" /></label>
          @if (rSteps().length) {
            <h3>En este orden</h3>
            <ol class="group">@for (s of rSteps(); track s.productId; let i = $index) {
              <li><span class="open" [class.muted]="!s.active">{{ i + 1 }}. {{ s.productName }}@if (!s.active) { <small>En pausa</small> }</span>
                <button type="button" class="round" [disabled]="i === 0" (click)="rSteps.set(move(rSteps(), i, -1))" [attr.aria-label]="'Subir ' + s.productName">↑</button>
                <button type="button" class="round" (click)="rSteps.set(removeAt(rSteps(), i))" [attr.aria-label]="'Quitar ' + s.productName"><app-icon [d]="icons.close" /></button></li> }</ol>
          }
          @if (toAdd().length) { <div class="field"><span>Toca para añadir</span><div class="chips">@for (p of toAdd(); track p.id) { <button type="button" class="chip" (click)="addStep(p.id)" [attr.aria-label]="'Añadir ' + p.name">{{ p.name }}</button> }</div></div> }
          @else if (!rSteps().length) { <p class="muted">Añade antes algún producto.</p> }
          @if (rId()) { <button type="button" class="link danger" (click)="delRoutine()">Borrar rutina</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveRoutine()">Guardar rutina</button></div>
        </app-sheet>
      }
    }
  `,
})
export class CarePage implements OnInit {
  protected readonly shortDate = shortDate; protected readonly dayTitle = dayTitle; protected readonly statusText = statusText; protected readonly emoji = careIcon; protected readonly eur = eur; protected readonly count = count;
  protected readonly icons = ICONS; protected readonly today = todayIso();
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly categories = CARE_CATEGORIES;
  protected readonly statusKeys = Object.keys(STATUS_NAMES);
  private readonly tabs: [Tab, string][] = [['hoy', ''], ['rutinas', ''], ['productos', ''], ['calendario', ''], ['reponer', '']];
  protected readonly periods: [Period, string][] = [['AM', 'Mañana'], ['PM', 'Noche']];
  protected readonly routinePeriods: ['AM' | 'PM' | 'ANY', string][] = [['AM', 'Mañana'], ['PM', 'Noche'], ['ANY', 'Cualquiera']];
  protected readonly skinFields: [keyof CSkin, string][] = [['dryness', 'Sequedad'], ['sensitivity', 'Sensibilidad'], ['irritation', 'Irritación'], ['oiliness', 'Grasa'], ['overall', 'Me siento bien']];

  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly sheet = urlSheet<SheetId>(this.sheetParam);
  protected readonly date = signal(this.today);
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly day = signal<CDay | null>(null);
  protected readonly products = signal<CProduct[]>([]);
  protected readonly routines = signal<CRoutine[]>([]);
  protected readonly stats = signal<CStats | null>(null);
  protected readonly month = signal(monthNow()); private readonly cal = signal<Record<string, CCal>>({});
  protected readonly sel = signal<Record<Period, Sel>>({ AM: EMPTY, PM: EMPTY });
  private readonly skin = signal<Record<string, number | null>>({}); protected readonly skinNote = signal(''); protected readonly skinOpen = signal(false);
  protected readonly q = signal(''); protected readonly state = signal<'active' | 'retired'>('active');
  protected readonly pId = signal<string | null>(null); private readonly pBought = signal<string | null>(null);
  protected readonly pName = signal(''); protected readonly pBrand = signal(''); protected readonly pCat = signal(''); protected readonly pStatus = signal('IN_USE');
  protected readonly pRating = signal(''); protected readonly pOpened = signal(''); protected readonly pPao = signal(''); protected readonly pExpires = signal('');
  protected readonly pPrice = signal(''); protected readonly pNote = signal(''); protected readonly pReason = signal(''); protected readonly pFav = signal(false); protected readonly pReorder = signal(false);
  protected readonly rId = signal<string | null>(null); protected readonly rName = signal(''); protected readonly rPeriod = signal<'AM' | 'PM' | 'ANY'>('AM');
  protected readonly rSteps = signal<{ productId: string; productName: string; active: boolean }[]>([]);

  protected readonly activeProducts = computed(() => this.products().filter((p) => p.status !== 'RETIRED'));
  protected readonly shownProducts = computed(() => {
    const t = this.q().trim().toLowerCase(); const old = this.state() === 'retired';
    return this.products().filter((p) => (p.status === 'RETIRED') === old && (!t || p.name.toLowerCase().includes(t) || (p.brand ?? '').toLowerCase().includes(t)));
  });
  protected readonly reorderList = computed(() => this.activeProducts().filter((p) => p.reorder || p.status === 'LOW' || p.status === 'EMPTY'));
  protected readonly ending = computed(() => this.activeProducts().map((p) => ({ p, d: endOf(p) })).filter((x): x is { p: CProduct; d: string } => !!x.d && x.d <= shiftDate(this.today, 30)).sort((a, b) => a.d.localeCompare(b.d)));
  protected readonly endingText = computed(() => { const l = this.ending(); return listOf(l.slice(0, 3).map((x) => `«${x.p.name}» ${x.d < this.today ? 'pasó de' : 'llega a'} su fecha ${/^(hoy|ayer|mañana)$/.test(shortDate(x.d)) ? '' : 'el '}${shortDate(x.d)}`)) + '. Son fechas orientativas: manda lo que diga el envase.'; });
  protected readonly week = computed(() => Array.from({ length: 7 }, (_, i) => { const iso = shiftDate(mondayOf(this.date()), i); const c = this.cal()[iso]; return { iso, letter: 'LMXJVSD'[i], num: Number(iso.slice(8)), am: c?.am ?? null, pm: c?.pm ?? null }; }));
  protected readonly marks = computed(() => Object.fromEntries(Object.values(this.cal()).map((c) => [c.date, [c.am === 'DONE' || c.am === 'PARTIAL' ? '☀️' : '', c.pm === 'DONE' || c.pm === 'PARTIAL' ? '🌙' : ''].filter(Boolean)])));
  protected readonly describe = (iso: string): string => `mañana ${statusText(this.cal()[iso]?.am)}, noche ${statusText(this.cal()[iso]?.pm)}`;
  protected readonly toAdd = computed(() => this.activeProducts().filter((p) => !this.rSteps().some((s) => s.productId === p.id)));
  protected readonly headline = computed(() => {
    const d = this.day(); if (!d) return '';
    const done = [d.am && d.am.status !== 'SKIPPED' ? 'la mañana' : '', d.pm && d.pm.status !== 'SKIPPED' ? 'la noche' : ''].filter(Boolean);
    return done.length ? `Tienes apuntada ${listOf(done)}.` : this.date() === this.today ? 'Un toque por la mañana y otro por la noche.' : 'Nada apuntado este día.';
  });

  protected statusName(s: string): string { return STATUS_NAMES[s] ?? s; }
  protected move<T>(a: T[], i: number, d: -1 | 1): T[] { return moveStep(a, i, d); }
  protected removeAt<T>(a: T[], i: number): T[] { return a.filter((_, x) => x !== i); }
  protected logOf(p: Period): CLog | null { return (p === 'AM' ? this.day()?.am : this.day()?.pm) ?? null; }
  protected names(l: CLog | null): string { return l ? [l.productNames.join(', '), l.note ?? ''].filter(Boolean).join('. ') : ''; }
  protected routinesFor(p: Period): CRoutine[] { return this.routines().filter((r) => (r.active && (r.period === p || r.period === 'ANY')) || r.id === this.sel()[p].routine); }
  private stepIds(p: Period): string[] { return this.routines().find((r) => r.id === this.sel()[p].routine)?.steps.filter((s) => s.active).map((s) => s.productId) ?? []; }
  /** Los pasos de la rutina en su orden, y además lo que ya esté marcado ese día (aunque se haya retirado después). */
  protected stepsFor(p: Period): CProduct[] {
    const ids = this.stepIds(p); const all = this.products();
    return [...ids.map((id) => all.find((x) => x.id === id)).filter((x): x is CProduct => !!x && (x.status !== 'RETIRED' || this.sel()[p].products.includes(x.id))), ...all.filter((x) => !ids.includes(x.id) && this.sel()[p].products.includes(x.id))];
  }
  protected othersFor(p: Period): CProduct[] { const s = new Set(this.stepsFor(p).map((x) => x.id)); return this.activeProducts().filter((x) => !s.has(x.id)); }
  protected pending(p: Period): number { return this.stepsFor(p).filter((x) => !this.sel()[p].products.includes(x.id)).length; }

  async ngOnInit(): Promise<void> { await this.loadAll(); }

  private async run(f: () => Promise<unknown>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); if (done) this.ui.ok(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const [p, r] = await Promise.all([this.api.care<CProduct[]>('GET', '/products', undefined, { state: 'all' }), this.api.care<CRoutine[]>('GET', '/routines')]);
      this.products.set(p); this.routines.set(r);
      await Promise.all([this.loadDay(), this.loadCal(this.month())]);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  private async loadDay(): Promise<void> {
    const date = this.date();
    const d = await this.api.care<CDay>('GET', '/day', undefined, { date });
    if (date !== this.date()) return;
    this.day.set(d);
    const of = (p: Period, l: CLog | null): Sel => (l ? { routine: l.routineId ?? '', products: [...l.productIds], note: l.note ?? '', skipped: l.status === 'SKIPPED' } : { ...EMPTY, routine: defaultRoutine(this.routines(), p)?.id ?? '' });
    this.sel.set({ AM: of('AM', d.am), PM: of('PM', d.pm) });
    const s = d.skin; this.skinOpen.set(!!s);
    this.skin.set({ dryness: s?.dryness ?? null, sensitivity: s?.sensitivity ?? null, irritation: s?.irritation ?? null, oiliness: s?.oiliness ?? null, overall: s?.overall ?? null });
    this.skinNote.set(s?.note ?? '');
  }
  private async loadCal(month: string): Promise<void> {
    const l = await this.api.care<CCal[]>('GET', '/calendar', undefined, { month });
    this.cal.update((c) => ({ ...c, ...Object.fromEntries(l.map((x) => [x.date, x])) }));
  }
  private readonly fail = (e: unknown): void => this.error.set(errorMessage(e));
  protected setDate(d: string): void {
    this.date.set(d); this.loadDay().catch(this.fail);
    for (const m of new Set([mondayOf(d).slice(0, 7), shiftDate(mondayOf(d), 6).slice(0, 7)])) if (!this.cal()[m + '-01']) this.loadCal(m).catch(this.fail);
  }
  protected setMonth(m: string): void { this.month.set(m); this.loadCal(m).catch(this.fail); }

  // --- marcar: cada toque se guarda; los envíos van en fila para que el último toque sea el que quede ---
  private queue: Promise<unknown> = Promise.resolve();
  private seq = 0;
  private change(p: Period, over: Partial<Sel>): void {
    this.sel.update((s) => ({ ...s, [p]: { ...s[p], ...over } }));
    const s = this.sel()[p]; const date = this.date(); const n = ++this.seq;
    this.queue = this.queue.then(async () => {
      this.error.set('');
      try {
        if (s.products.length || s.skipped) await this.api.care('PUT', '/log', { date, period: p, routineId: s.routine || null, productIds: s.skipped ? [] : s.products, skipped: s.skipped, note: s.note || null });
        else if (this.logOf(p)) await this.api.care('DELETE', '/log', undefined, { date, period: p });
        if (n === this.seq) await Promise.all([this.loadDay(), this.loadCal(date.slice(0, 7))]);
      } catch (e) { this.ui.error(errorMessage(e)); await this.loadDay().catch(this.fail); }
    });
  }
  protected pickRoutine(p: Period, id: string): void { const s = this.sel()[p]; if (s.products.length) this.change(p, { routine: id }); else this.sel.update((x) => ({ ...x, [p]: { ...x[p], routine: id } })); }
  protected toggleProduct(p: Period, id: string): void { const l = this.sel()[p].products; this.change(p, { skipped: false, products: l.includes(id) ? l.filter((x) => x !== id) : [...l, id] }); }
  protected markAll(p: Period): void { const before = this.sel()[p]; this.change(p, { skipped: false, products: this.stepsFor(p).map((x) => x.id) }); this.ui.ok(p === 'AM' ? 'Mañana apuntada.' : 'Noche apuntada.', () => this.change(p, before)); }
  protected skip(p: Period): void { this.change(p, { skipped: true, products: [] }); }
  protected removeLog(p: Period): void { this.change(p, { skipped: false, products: [], note: '' }); }
  /** Una nota suelta no es un registro: se guarda junto a lo que se haya marcado. */
  protected setNote(p: Period, note: string): void { if (this.logOf(p)) this.change(p, { note }); else this.sel.update((s) => ({ ...s, [p]: { ...s[p], note } })); }

  protected skinVal(k: keyof CSkin): number | null { return this.skin()[k as string] ?? null; }
  protected setSkin(k: keyof CSkin, v: number): void { this.skin.update((s) => ({ ...s, [k as string]: s[k as string] === v ? null : v })); this.saveSkin(); }
  protected saveSkin(): void {
    const body = { date: this.date(), ...this.skin(), note: this.skinNote().trim() || null };
    this.queue = this.queue.then(() => this.api.care('PUT', '/skin', body)).catch((e) => this.ui.error(errorMessage(e)));
  }

  // --- productos ---
  protected close(): void { this.error.set(''); this.sheet.set(null); }
  protected setState(s: 'active' | 'retired'): void { this.state.set(s); }
  protected newProduct(): void {
    this.pId.set(null); this.stats.set(null); this.pBought.set(null); this.pName.set(''); this.pBrand.set(''); this.pCat.set(''); this.pStatus.set('IN_USE'); this.pRating.set(''); this.pOpened.set(''); this.pPao.set(''); this.pExpires.set('');
    this.pPrice.set(''); this.pNote.set(''); this.pReason.set(''); this.pFav.set(false); this.pReorder.set(false); this.error.set(''); this.sheet.set('producto');
  }
  protected editProduct(p: CProduct): void {
    this.newProduct();
    this.pId.set(p.id); this.pBought.set(p.boughtOn); this.pName.set(p.name); this.pBrand.set(p.brand ?? ''); this.pCat.set(p.category); this.pStatus.set(p.status); this.pRating.set(p.rating ? String(p.rating) : '');
    this.pOpened.set(p.openedOn ?? ''); this.pPao.set(p.paoMonths ? String(p.paoMonths) : ''); this.pExpires.set(p.expiresOn ?? ''); this.pPrice.set(p.price !== null ? String(p.price).replace('.', ',') : '');
    this.pNote.set(p.note ?? ''); this.pReason.set(p.retiredReason ?? ''); this.pFav.set(p.favorite); this.pReorder.set(p.reorder);
    // Complemento: la ficha sirve igual sin las veces de uso.
    this.api.care<CStats>('GET', `/products/${p.id}/stats`).then((s) => { if (this.pId() === p.id) this.stats.set(s); }, () => undefined);
  }
  private body(p: CProduct, over: Partial<CProduct>): Record<string, unknown> { const { id: _id, ...rest } = { ...p, ...over }; return rest; }
  protected async saveProduct(): Promise<void> {
    const price = this.pPrice().trim() === '' ? null : parseMoney(this.pPrice());
    if (!this.pName().trim()) { this.error.set('Escribe el nombre del producto.'); return; }
    if (price !== null && Number.isNaN(price)) { this.error.set('El precio no es válido.'); return; }
    if (this.pPao().trim() && !/^\d{1,3}$/.test(this.pPao().trim())) { this.error.set('Los meses van en un número entero.'); return; }
    const body = {
      name: this.pName().trim(), brand: this.pBrand().trim() || null, category: this.pCat().trim() || 'Otros', status: this.pStatus(), favorite: this.pFav(), reorder: this.pReorder(), price, boughtOn: this.pBought(), openedOn: this.pOpened() || null,
      paoMonths: this.pPao().trim() ? Number(this.pPao()) : null, expiresOn: this.pExpires() || null, rating: this.pRating() ? Number(this.pRating()) : null, note: this.pNote().trim() || null, retiredReason: this.pReason().trim() || null,
    };
    const id = this.pId();
    await this.run(async () => { await (id ? this.api.care('PUT', `/products/${id}`, body) : this.api.care('POST', '/products', body)); this.sheet.set(null); await this.loadAll(); }, 'Producto guardado.');
  }
  protected async restocked(p: CProduct): Promise<void> {
    await this.run(async () => { await this.api.care('PUT', `/products/${p.id}`, this.body(p, { reorder: false, status: p.status === 'EMPTY' || p.status === 'LOW' ? 'AVAILABLE' : p.status, openedOn: null, expiresOn: null, boughtOn: this.today })); await this.loadAll(); }, 'Repuesto.');
    if (p.price && !this.error() && await this.ui.confirm(`¿Apuntar ${eur(p.price)} en Economía? Se guardará como gasto de «${p.name}».`, 'Apuntar', false))
      await this.run(() => this.api.money('POST', '/tx', { date: this.today, kind: 'EXPENSE', amount: p.price, category: 'Cuidado personal', title: p.name, note: null, accountId: null, toAccountId: null, fixed: false }), 'Gasto apuntado en Economía.');
  }
  protected readonly repeated = (v: Values): string => (this.products().some((p) => p.name.trim().toLowerCase() === (v['name'] ?? '').trim().toLowerCase() && !!v['name']) ? 'Ya tienes un producto con este nombre. Márcalo solo si es otro.' : '');
  protected readonly savePhoto = (v: Values): Promise<unknown> => this.api.care('POST', '/products', {
    name: v['name'].trim(), brand: v['brand'].trim() || null, category: v['category'] || 'Otros', status: 'IN_USE', favorite: false, reorder: false, price: null, boughtOn: null, openedOn: null, paoMonths: numOf(v['paoMonths']), expiresOn: v['expiresOn'] || null, rating: null,
    note: v['size'].trim() ? `Cantidad: ${v['size'].trim()}` : null, retiredReason: null });

  // --- rutinas ---
  protected newRoutine(p: Period): void { this.rId.set(null); this.rSteps.set([]); this.rPeriod.set(p); this.rName.set(p === 'AM' ? 'Mañana' : 'Noche'); this.error.set(''); this.sheet.set('rutina'); }
  /** El nombre propuesto acompaña al momento mientras no se haya escrito otro. */
  protected setPeriod(p: 'AM' | 'PM' | 'ANY'): void { if (['Mañana', 'Noche', ''].includes(this.rName())) this.rName.set(p === 'AM' ? 'Mañana' : p === 'PM' ? 'Noche' : ''); this.rPeriod.set(p); }
  protected editRoutine(r: CRoutine): void {
    this.rId.set(r.id); this.rName.set(r.name); this.rPeriod.set(r.period); this.rSteps.set(r.steps.map((s) => ({ productId: s.productId, productName: s.productName, active: s.active }))); this.error.set(''); this.sheet.set('rutina');
  }
  protected addStep(id: string): void { const p = this.products().find((x) => x.id === id); if (p) this.rSteps.update((s) => [...s, { productId: p.id, productName: p.name, active: true }]); }
  protected async saveRoutine(): Promise<void> {
    if (!this.rName().trim()) { this.error.set('Pon un nombre a la rutina.'); return; }
    if (!this.rSteps().length) { this.error.set('Añade al menos un producto.'); return; }
    const id = this.rId();
    const body = { name: this.rName().trim(), period: this.rPeriod(), active: this.routines().find((r) => r.id === id)?.active ?? true, steps: this.rSteps().map((s) => ({ productId: s.productId, active: s.active, note: null })) };
    await this.run(async () => { await (id ? this.api.care('PUT', `/routines/${id}`, body) : this.api.care('POST', '/routines', body)); this.sheet.set(null); await this.loadAll(); }, 'Rutina guardada.');
  }
  protected async delRoutine(): Promise<void> {
    const id = this.rId();
    if (!id || !await this.ui.confirm(`¿Borrar la rutina «${this.rName()}»? Lo que registraste con ella se conserva.`)) return;
    await this.run(async () => { await this.api.care('DELETE', `/routines/${id}`); this.sheet.set(null); await this.loadAll(); }, 'Rutina borrada.');
  }
}
