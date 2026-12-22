import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, input } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { urlTab } from '../core/tabs';
import {
  CARE_CATEGORIES, CCal, CDay, CLog, CProduct, CRoutine, CSkin, CStats, STATUS_NAMES, moveStep, paoDate, statusSymbol, statusText,
} from '../core/care';
import { shiftDate, shortDate, todayIso } from '../core/format';
import { dayTitle } from '../core/health';
import { monthLabel, monthNow, parseMoney, shiftMonth } from '../core/money';

type Tab = 'hoy' | 'rutinas' | 'productos' | 'calendario' | 'reponer';
type Period = 'AM' | 'PM';

/** Cuidado personal: lo que usaste hoy (mañana y noche por separado), tus rutinas y tu inventario de productos. */
@Component({
  selector: 'app-care-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="care">
      <h1>Cuidado personal</h1>
      <div class="chips" role="tablist">
        @for (t of tabs; track t[0]) { <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === t[0]" [class.on]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (ok()) { <p class="ok" role="status">{{ ok() }}</p> }

      @switch (tab()) {
        @case ('hoy') {
          <div class="datebar">
            <button type="button" class="icon-btn" (click)="goDay(-1)" aria-label="Día anterior">‹</button>
            <div class="date"><strong>{{ dayTitle(date()) }}</strong><input type="date" aria-label="Fecha" [value]="date()" (change)="setDate($any($event.target).value)" /></div>
            <button type="button" class="icon-btn" (click)="goDay(1)" aria-label="Día siguiente">›</button>
          </div>
          @for (p of periods; track p[0]) {
            <article class="card">
              <h2>{{ p[1] }} <span class="muted small">{{ statusText(logOf(p[0])?.status) }}</span></h2>
              <label class="field"><span>Rutina</span>
                <select [attr.aria-label]="'Rutina de ' + p[1].toLowerCase()" (change)="pickRoutine(p[0], $any($event.target).value)">
                  <option value="">Sin rutina (elijo los productos)</option>
                  @for (r of routinesFor(p[0]); track r.id) { <option [value]="r.id" [selected]="r.id === sel()[p[0]].routine">{{ r.name }}</option> }
                </select></label>
              @for (pr of productsFor(p[0]); track pr.id) {
                <label class="check"><input type="checkbox" [attr.aria-label]="p[1] + ': ' + pr.name" [checked]="sel()[p[0]].products.includes(pr.id)" (change)="toggleProduct(p[0], pr.id)" /> <span>{{ pr.name }}</span></label>
              } @empty { <p class="muted small">Añade productos en la pestaña Productos para poder marcarlos aquí.</p> }
              <label class="field"><span>Observaciones</span><input type="text" maxlength="500" [attr.aria-label]="'Observaciones de ' + p[1].toLowerCase()" [value]="sel()[p[0]].note" (input)="setNote(p[0], $any($event.target).value)" /></label>
              <div class="actions">
                <button type="button" class="btn primary" [disabled]="busy()" (click)="saveLog(p[0], false)">Guardar {{ p[1].toLowerCase() }}</button>
                <button type="button" class="btn" [disabled]="busy()" (click)="saveLog(p[0], true)">Hoy no he realizado la rutina</button>
                @if (logOf(p[0])) { <button type="button" class="link danger" [disabled]="busy()" (click)="removeLog(p[0])">Borrar registro</button> }
              </div>
            </article>
          }
          <article class="card">
            <h2>Mi piel hoy <span class="muted small">(opcional, 1 = nada · 5 = mucho)</span></h2>
            @for (f of skinFields; track f[0]) {
              <label class="field"><span>{{ f[1] }}</span>
                <select [attr.aria-label]="f[1]" (change)="setSkin(f[0], $any($event.target).value)">
                  <option value="" [selected]="!skinVal(f[0])">Sin indicar</option>
                  @for (n of [1,2,3,4,5]; track n) { <option [value]="n" [selected]="skinVal(f[0]) === n">{{ n }}</option> }
                </select></label>
            }
            <label class="field"><span>Observaciones de la piel</span><input type="text" maxlength="500" aria-label="Observaciones de la piel" [value]="skinNote()" (input)="skinNote.set($any($event.target).value)" /></label>
            <button type="button" class="btn" [disabled]="busy()" (click)="saveSkin()">Guardar mi piel</button>
            <p class="muted small">FITona solo muestra coincidencias entre lo que usaste y cómo estaba tu piel; no afirma que un producto cause nada.</p>
          </article>
        }
        @case ('rutinas') {
          @for (r of routines(); track r.id) {
            <article class="card">
              <div class="between"><h2>{{ r.name }} <span class="muted small">({{ periodName(r.period) }}{{ r.active ? '' : ', desactivada' }})</span></h2>
                <span><button type="button" class="link" (click)="editRoutine(r)">Editar</button> <button type="button" class="link danger" (click)="delRoutine(r)">Borrar</button></span></div>
              <ol>@for (s of r.steps; track s.productId) { <li [class.muted]="!s.active">{{ s.productName }}{{ s.active ? '' : ' (desactivado)' }}</li> } @empty { <li class="muted">Sin pasos</li> }</ol>
            </article>
          } @empty { <p class="muted">Crea tu rutina de mañana y la de noche.</p> }
          <article class="card">
            <h2>{{ rId() ? 'Editar rutina' : 'Nueva rutina' }}</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre de la rutina" [value]="rName()" (input)="rName.set($any($event.target).value)" placeholder="Mañana, Noche, Piel sensible, Viaje…" /></label>
            <label class="field"><span>Momento</span>
              <select aria-label="Momento de la rutina" (change)="rPeriod.set($any($event.target).value)">
                <option value="AM" [selected]="rPeriod() === 'AM'">Mañana</option><option value="PM" [selected]="rPeriod() === 'PM'">Noche</option><option value="ANY" [selected]="rPeriod() === 'ANY'">Cualquiera (alternativa)</option></select></label>
            <h3>Pasos (en orden)</h3>
            @for (s of rSteps(); track s.productId; let i = $index) {
              <div class="between"><label class="check"><input type="checkbox" [checked]="s.active" (change)="toggleStep(i)" [attr.aria-label]="'Activar ' + s.productName" /> <span>{{ i + 1 }}. {{ s.productName }}</span></label>
                <span><button type="button" class="icon-btn" [disabled]="i === 0" (click)="rSteps.set(move(rSteps(), i, -1))" [attr.aria-label]="'Subir ' + s.productName">↑</button>
                  <button type="button" class="icon-btn" [disabled]="i === rSteps().length - 1" (click)="rSteps.set(move(rSteps(), i, 1))" [attr.aria-label]="'Bajar ' + s.productName">↓</button>
                  <button type="button" class="link danger" (click)="rSteps.set(removeAt(rSteps(), i))" [attr.aria-label]="'Quitar ' + s.productName">Quitar</button></span></div>
            }
            <label class="field"><span>Añadir producto</span>
              <select aria-label="Añadir producto a la rutina" (change)="addStep($any($event.target).value); $any($event.target).value = ''">
                <option value="">Elige…</option>@for (p of activeProducts(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></label>
            <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="saveRoutine()">Guardar rutina</button>
              @if (rId()) { <button type="button" class="btn" (click)="resetRoutine()">Cancelar</button> }</div>
          </article>
        }
        @case ('productos') {
          <div class="row">
            <label class="field"><span>Buscar</span><input type="search" aria-label="Buscar productos" [value]="q()" (input)="q.set($any($event.target).value)" /></label>
            <label class="field"><span>Ver</span><select aria-label="Ver productos" (change)="state.set($any($event.target).value); loadProducts()">
              <option value="active">Activos</option><option value="retired">Retirados</option><option value="all">Todos</option></select></label>
          </div>
          <ul class="items">
            @for (p of shownProducts(); track p.id) {
              <li class="between"><div><strong>{{ p.favorite ? '★ ' : '' }}{{ p.name }}</strong> <span class="muted small">{{ p.brand }} · {{ p.category }} · {{ statusName(p.status) }}</span>
                  @if (p.rating) { <div class="small">Valoración: {{ p.rating }}/5</div> }
                  @if (pao(p); as d) { <div class="small muted">Caducidad estimada por PAO: {{ d }} (orientativa)</div> }
                  @if (p.expiresOn) { <div class="small muted">Caducidad indicada: {{ shortDate(p.expiresOn) }}</div> }
                  @if (stats()[p.id]; as st) { <div class="small">{{ st.uses }} usos · último: {{ st.lastUsed ?? '—' }} · rutinas: {{ st.routines.join(', ') || '—' }}</div> }</div>
                <span><button type="button" class="link" (click)="showStats(p)">Uso</button> <button type="button" class="link" (click)="editProduct(p)">Editar</button></span></li>
            } @empty { <li class="muted">No hay productos con este filtro.</li> }
          </ul>
          <article class="card">
            <h2>{{ pId() ? 'Editar producto' : 'Nuevo producto' }}</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="120" aria-label="Nombre del producto" [value]="pName()" (input)="pName.set($any($event.target).value)" /></label>
            <div class="row">
              <label class="field"><span>Marca (opcional)</span><input type="text" maxlength="80" aria-label="Marca" [value]="pBrand()" (input)="pBrand.set($any($event.target).value)" /></label>
              <label class="field"><span>Categoría</span><input type="text" list="care-cats" maxlength="40" aria-label="Categoría del producto" [value]="pCat()" (input)="pCat.set($any($event.target).value)" />
                <datalist id="care-cats">@for (c of categories; track c) { <option [value]="c"></option> }</datalist></label>
            </div>
            <div class="row">
              <label class="field"><span>Estado</span><select aria-label="Estado del producto" (change)="pStatus.set($any($event.target).value)">
                @for (s of statusKeys; track s) { <option [value]="s" [selected]="pStatus() === s">{{ statusName(s) }}</option> }</select></label>
              <label class="field"><span>Valoración</span><select aria-label="Valoración" (change)="pRating.set($any($event.target).value)">
                <option value="">Sin valorar</option>@for (n of [1,2,3,4,5]; track n) { <option [value]="n" [selected]="pRating() === '' + n">{{ n }}</option> }</select></label>
            </div>
            <div class="row">
              <label class="field"><span>Apertura</span><input type="date" aria-label="Fecha de apertura" [value]="pOpened()" (change)="pOpened.set($any($event.target).value)" /></label>
              <label class="field"><span>PAO (meses)</span><input type="text" inputmode="numeric" aria-label="PAO en meses" [value]="pPao()" (input)="pPao.set($any($event.target).value)" /></label>
            </div>
            <div class="row">
              <label class="field"><span>Caducidad indicada</span><input type="date" aria-label="Caducidad indicada" [value]="pExpires()" (change)="pExpires.set($any($event.target).value)" /></label>
              <label class="field"><span>Precio (€, opcional)</span><input type="text" inputmode="decimal" aria-label="Precio" [value]="pPrice()" (input)="pPrice.set($any($event.target).value)" /></label>
            </div>
            <label class="field"><span>Notas</span><input type="text" maxlength="500" aria-label="Notas del producto" [value]="pNote()" (input)="pNote.set($any($event.target).value)" /></label>
            @if (pStatus() === 'RETIRED') { <label class="field"><span>Motivo de la retirada (opcional)</span><input type="text" maxlength="200" aria-label="Motivo de la retirada" [value]="pReason()" (input)="pReason.set($any($event.target).value)" /></label> }
            <label class="check"><input type="checkbox" [checked]="pFav()" (change)="pFav.set($any($event.target).checked)" /> <span>Favorito</span></label>
            <label class="check"><input type="checkbox" [checked]="pReorder()" (change)="pReorder.set($any($event.target).checked)" /> <span>Necesito reponerlo</span></label>
            <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="saveProduct()">{{ pId() ? 'Guardar cambios' : 'Añadir producto' }}</button>
              @if (pId()) { <button type="button" class="btn" (click)="resetProduct()">Cancelar</button> }</div>
          </article>
        }
        @case ('calendario') {
          <div class="datebar">
            <button type="button" class="icon-btn" (click)="goMonth(-1)" aria-label="Mes anterior">‹</button>
            <div class="date"><strong>{{ monthLabel(month()) }}</strong><input type="month" aria-label="Mes" [value]="month()" (change)="setMonth($any($event.target).value)" /></div>
            <button type="button" class="icon-btn" (click)="goMonth(1)" aria-label="Mes siguiente">›</button>
          </div>
          <p class="muted small">M = mañana · N = noche. ✓ completa · ◐ parcial · ✕ no realizada · · sin registrar (no es incumplimiento) · ● piel anotada.</p>
          <div class="cal">
            @for (c of cal(); track c.date) {
              <button type="button" class="cal-day" [attr.aria-label]="c.date + ': mañana ' + statusText(c.am) + ', noche ' + statusText(c.pm)" (click)="openDay(c.date)">
                <b>{{ c.date.slice(8) }}</b><span>M {{ sym(c.am) }}</span><span>N {{ sym(c.pm) }}</span>@if (c.skin) { <span>●</span> }
              </button>
            }
          </div>
        }
        @case ('reponer') {
          <article class="card">
            <h2>Lista de reposición</h2>
            <ul class="items">
              @for (p of reorderList(); track p.id) {
                <li class="between"><div><strong>{{ p.name }}</strong> <span class="muted small">{{ statusName(p.status) }}{{ p.price ? ' · ' + p.price + ' €' : '' }}</span></div>
                  <span>@if (p.price) { <button type="button" class="btn" [disabled]="busy()" (click)="expense(p)">Registrar gasto</button> }
                    <button type="button" class="link" [disabled]="busy()" (click)="restocked(p)">Ya lo he repuesto</button></span></li>
              } @empty { <li class="muted">Nada que reponer. Marca «Necesito reponerlo» en un producto.</li> }
            </ul>
            <p class="muted small">«Registrar gasto» crea un gasto en Economía solo cuando lo confirmas; no se compra nada automáticamente.</p>
          </article>
        }
      }
    </section>
  `,
})
export class CarePage implements OnInit {
  protected readonly shortDate = shortDate; protected readonly dayTitle = dayTitle;
  private readonly api = inject(Api);
  protected readonly statusText = statusText;
  protected readonly monthLabel = monthLabel;
  protected readonly categories = CARE_CATEGORIES;
  protected readonly statusKeys = Object.keys(STATUS_NAMES);
  protected readonly tabs: [Tab, string][] = [['hoy', 'Hoy'], ['rutinas', 'Rutinas'], ['productos', 'Productos'], ['calendario', 'Calendario'], ['reponer', 'Reponer']];
  protected readonly periods: [Period, string][] = [['AM', 'Mañana'], ['PM', 'Noche']];
  protected readonly skinFields: [keyof CSkin, string][] = [['dryness', 'Sequedad'], ['sensitivity', 'Sensibilidad'], ['irritation', 'Irritación'], ['oiliness', 'Grasa'], ['overall', 'Sensación general']];

  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs);
  protected readonly date = signal(todayIso());
  protected readonly error = signal(''); protected readonly ok = signal(''); protected readonly busy = signal(false);
  protected readonly day = signal<CDay | null>(null);
  protected readonly products = signal<CProduct[]>([]); protected readonly allProducts = signal<CProduct[]>([]);
  protected readonly routines = signal<CRoutine[]>([]);
  protected readonly stats = signal<Record<string, CStats>>({});
  protected readonly cal = signal<CCal[]>([]); protected readonly month = signal(monthNow());
  protected readonly sel = signal<Record<Period, { routine: string; products: string[]; note: string }>>({ AM: { routine: '', products: [], note: '' }, PM: { routine: '', products: [], note: '' } });
  protected readonly skin = signal<Record<string, number | null>>({}); protected readonly skinNote = signal('');
  protected readonly q = signal(''); protected readonly state = signal('active');
  protected readonly pId = signal<string | null>(null);
  protected readonly pName = signal(''); protected readonly pBrand = signal(''); protected readonly pCat = signal('Hidratante'); protected readonly pStatus = signal('IN_USE');
  protected readonly pRating = signal(''); protected readonly pOpened = signal(''); protected readonly pPao = signal(''); protected readonly pExpires = signal('');
  protected readonly pPrice = signal(''); protected readonly pNote = signal(''); protected readonly pReason = signal(''); protected readonly pFav = signal(false); protected readonly pReorder = signal(false);
  protected readonly rId = signal<string | null>(null); protected readonly rName = signal(''); protected readonly rPeriod = signal<'AM' | 'PM' | 'ANY'>('AM');
  protected readonly rSteps = signal<{ productId: string; productName: string; active: boolean }[]>([]);

  protected readonly activeProducts = computed(() => this.allProducts().filter((p) => p.status !== 'RETIRED'));
  protected readonly shownProducts = computed(() => {
    const t = this.q().trim().toLowerCase();
    return this.products().filter((p) => !t || p.name.toLowerCase().includes(t) || (p.brand ?? '').toLowerCase().includes(t));
  });
  protected readonly reorderList = computed(() => this.allProducts().filter((p) => p.status !== 'RETIRED' && (p.reorder || p.status === 'LOW' || p.status === 'EMPTY')));

  protected statusName(s: string): string { return STATUS_NAMES[s] ?? s; }
  protected periodName(p: string): string { return p === 'AM' ? 'mañana' : p === 'PM' ? 'noche' : 'alternativa'; }
  protected sym(s: string | null): string { return statusSymbol(s); }
  protected pao(p: CProduct): string | null { return paoDate(p.openedOn, p.paoMonths); }
  protected move<T>(a: T[], i: number, d: -1 | 1): T[] { return moveStep(a, i, d); }
  protected removeAt<T>(a: T[], i: number): T[] { return a.filter((_, x) => x !== i); }
  protected logOf(p: Period): CLog | null { return (p === 'AM' ? this.day()?.am : this.day()?.pm) ?? null; }
  protected routinesFor(p: Period): CRoutine[] { return this.routines().filter((r) => r.active && (r.period === p || r.period === 'ANY')); }
  protected productsFor(p: Period): CProduct[] {
    const chosen = this.routines().find((r) => r.id === this.sel()[p].routine);
    const ids = new Set(chosen?.steps.filter((s) => s.active).map((s) => s.productId));
    const order = chosen ? chosen.steps.map((s) => s.productId) : [];
    return [...this.activeProducts()].sort((a, b) => (ids.has(b.id) ? 1 : 0) - (ids.has(a.id) ? 1 : 0) || order.indexOf(a.id) - order.indexOf(b.id));
  }


  async ngOnInit(): Promise<void> {
    await this.loadAll(); }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.ok.set('');
    try { await f(); if (done) this.ok.set(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected async loadAll(): Promise<void> {
    try {
      const [p, all, r] = await Promise.all([this.api.care<CProduct[]>('GET', '/products', undefined, { state: this.state() }), this.api.care<CProduct[]>('GET', '/products', undefined, { state: 'all' }), this.api.care<CRoutine[]>('GET', '/routines')]);
      this.products.set(p); this.allProducts.set(all); this.routines.set(r);
      await Promise.all([this.loadDay(), this.loadCal()]);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected async loadProducts(): Promise<void> {
    try { this.products.set(await this.api.care<CProduct[]>('GET', '/products', undefined, { state: this.state() })); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected async loadDay(): Promise<void> {
    const d = await this.api.care<CDay>('GET', '/day', undefined, { date: this.date() });
    this.day.set(d);
    const s: Record<Period, { routine: string; products: string[]; note: string }> = { AM: { routine: '', products: [], note: '' }, PM: { routine: '', products: [], note: '' } };
    for (const l of [d.am, d.pm]) if (l) s[l.period] = { routine: l.routineId ?? '', products: [...l.productIds], note: l.note ?? '' };
    this.sel.set(s);
    this.skin.set({ dryness: d.skin?.dryness ?? null, sensitivity: d.skin?.sensitivity ?? null, irritation: d.skin?.irritation ?? null, oiliness: d.skin?.oiliness ?? null, overall: d.skin?.overall ?? null });
    this.skinNote.set(d.skin?.note ?? '');
  }
  protected async loadCal(): Promise<void> { this.cal.set(await this.api.care<CCal[]>('GET', '/calendar', undefined, { month: this.month() })); }

  protected goDay(d: number): void { this.date.set(shiftDate(this.date(), d)); void this.loadDay(); }
  protected setDate(v: string): void { if (v) { this.date.set(v); void this.loadDay(); } }
  protected goMonth(d: number): void { this.month.set(shiftMonth(this.month(), d)); void this.loadCal(); }
  protected setMonth(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) { this.month.set(v); void this.loadCal(); } }
  protected openDay(d: string): void { this.date.set(d); this.tab.set('hoy'); void this.loadDay(); }

  protected pickRoutine(p: Period, id: string): void { this.sel.update((s) => ({ ...s, [p]: { ...s[p], routine: id } })); }
  protected toggleProduct(p: Period, id: string): void {
    this.sel.update((s) => ({ ...s, [p]: { ...s[p], products: s[p].products.includes(id) ? s[p].products.filter((x) => x !== id) : [...s[p].products, id] } }));
  }
  protected setNote(p: Period, v: string): void { this.sel.update((s) => ({ ...s, [p]: { ...s[p], note: v } })); }
  protected async saveLog(p: Period, skipped: boolean): Promise<void> {
    const s = this.sel()[p];
    await this.run(async () => {
      await this.api.care('PUT', '/log', { date: this.date(), period: p, routineId: s.routine || null, productIds: skipped ? [] : s.products, skipped, note: s.note || null });
      await Promise.all([this.loadDay(), this.loadCal()]);
    }, skipped ? 'Anotado: hoy no has realizado la rutina.' : 'Registro guardado.');
  }
  protected async removeLog(p: Period): Promise<void> {
    if (!confirm('¿Borrar este registro?')) return;
    await this.run(async () => { await this.api.care('DELETE', '/log', undefined, { date: this.date(), period: p }); await Promise.all([this.loadDay(), this.loadCal()]); }, 'Registro borrado.');
  }

  protected skinVal(k: keyof CSkin): number | null { return this.skin()[k as string] ?? null; }
  protected setSkin(k: keyof CSkin, v: string): void { this.skin.update((s) => ({ ...s, [k as string]: v === '' ? null : Number(v) })); }
  protected async saveSkin(): Promise<void> {
    const s = this.skin();
    await this.run(async () => { await this.api.care('PUT', '/skin', { date: this.date(), dryness: s['dryness'], sensitivity: s['sensitivity'], irritation: s['irritation'], oiliness: s['oiliness'], overall: s['overall'], note: this.skinNote() || null }); await this.loadCal(); }, 'Piel guardada.');
  }

  protected resetProduct(): void {
    this.pId.set(null); this.pName.set(''); this.pBrand.set(''); this.pStatus.set('IN_USE'); this.pRating.set(''); this.pOpened.set(''); this.pPao.set(''); this.pExpires.set('');
    this.pPrice.set(''); this.pNote.set(''); this.pReason.set(''); this.pFav.set(false); this.pReorder.set(false);
  }
  protected editProduct(p: CProduct): void {
    this.pId.set(p.id); this.pName.set(p.name); this.pBrand.set(p.brand ?? ''); this.pCat.set(p.category); this.pStatus.set(p.status); this.pRating.set(p.rating ? String(p.rating) : '');
    this.pOpened.set(p.openedOn ?? ''); this.pPao.set(p.paoMonths ? String(p.paoMonths) : ''); this.pExpires.set(p.expiresOn ?? ''); this.pPrice.set(p.price !== null ? String(p.price).replace('.', ',') : '');
    this.pNote.set(p.note ?? ''); this.pReason.set(p.retiredReason ?? ''); this.pFav.set(p.favorite); this.pReorder.set(p.reorder); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }
  private productBody(p?: CProduct): Record<string, unknown> {
    const price = this.pPrice().trim() === '' ? null : parseMoney(this.pPrice());
    return {
      name: p?.name ?? this.pName().trim(), brand: (p ? p.brand : this.pBrand().trim()) || null, category: p?.category ?? (this.pCat().trim() || 'Otros'), status: p?.status ?? this.pStatus(),
      favorite: p?.favorite ?? this.pFav(), reorder: p?.reorder ?? this.pReorder(), price: p ? p.price : price, boughtOn: p ? p.boughtOn : null, openedOn: p ? p.openedOn : this.pOpened() || null,
      paoMonths: p ? p.paoMonths : this.pPao().trim() ? Number(this.pPao()) : null, expiresOn: p ? p.expiresOn : this.pExpires() || null, rating: p ? p.rating : this.pRating() ? Number(this.pRating()) : null,
      note: (p ? p.note : this.pNote().trim()) || null, retiredReason: (p ? p.retiredReason : this.pReason().trim()) || null,
    };
  }
  protected async saveProduct(): Promise<void> {
    const price = this.pPrice().trim() === '' ? null : parseMoney(this.pPrice());
    if (!this.pName().trim()) { this.error.set('Escribe el nombre del producto.'); return; }
    if (price !== null && Number.isNaN(price)) { this.error.set('El precio no es válido.'); return; }
    if (this.pPao().trim() && !/^\d{1,3}$/.test(this.pPao().trim())) { this.error.set('El PAO son meses (número entero).'); return; }
    await this.run(async () => {
      if (this.pId()) await this.api.care('PUT', `/products/${this.pId()}`, this.productBody()); else await this.api.care('POST', '/products', this.productBody());
      this.resetProduct(); await this.loadAll();
    }, 'Producto guardado.');
  }
  protected async showStats(p: CProduct): Promise<void> {
    try { const st = await this.api.care<CStats>('GET', `/products/${p.id}/stats`); this.stats.update((s) => ({ ...s, [p.id]: st })); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected async restocked(p: CProduct): Promise<void> {
    await this.run(async () => { await this.api.care('PUT', `/products/${p.id}`, { ...this.productBody(p), reorder: false, status: p.status === 'EMPTY' || p.status === 'LOW' ? 'AVAILABLE' : p.status }); await this.loadAll(); }, 'Marcado como repuesto.');
  }
  protected async expense(p: CProduct): Promise<void> {
    if (!confirm(`¿Registrar un gasto de ${p.price} € por «${p.name}» en Economía?`)) return;
    await this.run(async () => { await this.api.money('POST', '/tx', { date: todayIso(), kind: 'EXPENSE', amount: p.price, category: 'Cuidado personal', title: p.name, note: null, accountId: null, toAccountId: null, fixed: false }); }, 'Gasto registrado en Economía.');
  }

  protected resetRoutine(): void { this.rId.set(null); this.rName.set(''); this.rPeriod.set('AM'); this.rSteps.set([]); }
  protected editRoutine(r: CRoutine): void {
    this.rId.set(r.id); this.rName.set(r.name); this.rPeriod.set(r.period); this.rSteps.set(r.steps.map((s) => ({ productId: s.productId, productName: s.productName, active: s.active })));
    window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' });
  }
  protected addStep(id: string): void {
    const p = this.allProducts().find((x) => x.id === id);
    if (p && !this.rSteps().some((s) => s.productId === id)) this.rSteps.update((s) => [...s, { productId: p.id, productName: p.name, active: true }]);
  }
  protected toggleStep(i: number): void { this.rSteps.update((s) => s.map((x, idx) => (idx === i ? { ...x, active: !x.active } : x))); }
  protected async saveRoutine(): Promise<void> {
    if (!this.rName().trim()) { this.error.set('Pon un nombre a la rutina.'); return; }
    const body = { name: this.rName().trim(), period: this.rPeriod(), active: true, steps: this.rSteps().map((s) => ({ productId: s.productId, active: s.active, note: null })) };
    await this.run(async () => { if (this.rId()) await this.api.care('PUT', `/routines/${this.rId()}`, body); else await this.api.care('POST', '/routines', body); this.resetRoutine(); await this.loadAll(); }, 'Rutina guardada.');
  }
  protected async delRoutine(r: CRoutine): Promise<void> {
    if (!confirm(`¿Borrar la rutina «${r.name}»? Lo que registraste con ella se conserva.`)) return;
    await this.run(async () => { await this.api.care('DELETE', `/routines/${r.id}`); await this.loadAll(); }, 'Rutina borrada.');
  }
}
