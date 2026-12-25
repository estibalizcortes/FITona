import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { shortDate } from '../core/format';
import { ICONS } from '../core/icons';
import { Install } from '../core/install';
import { eur, parseMoney } from '../core/money';
import { Values } from '../core/photo';
import { Push } from '../core/push';
import { Ui } from '../core/ui';
import { Wish, WishProposal, byWeek, linkOf, wishChart, wishNote, wishStats } from '../core/wishes';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { PhotoSheet } from '../shared/photo-sheet';
import { Sheet } from '../shared/sheet';

const EMPTY = { url: '', title: '', variant: '', price: '', target: '' };
const DUE_MS = 44 * 3_600_000;

/** Deseos: lo que se quiere comprar, cuánto cuesta cada semana y a qué precio avisar. */
@Component({
  selector: 'app-wishes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Hero, Icon, PhotoSheet, Sheet],
  template: `
    <section>
      <app-hero heading="Deseos" pose="saving"><p>Guarda lo que quieres comprar. Miro el precio cada dos días y te aviso cuando llegue al tuyo.</p></app-hero>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <div class="actions"><button type="button" class="btn primary" (click)="add()"><app-icon [d]="icons.plus" /> Añadir un deseo</button></div>

      @if (pushKey(); as key) {
        @if (push.on()) { <p class="between"><span class="muted">Avisos activados en este dispositivo.</span> <button type="button" class="link" [disabled]="busy()" (click)="pushOff()">Quitar</button></p> }
        @else {
          <div class="tip"><div><strong>Avisos en este dispositivo</strong><br />
            @if (push.denied()) { Los has bloqueado. Para recibirlos, permite las notificaciones de FITona en los ajustes del teléfono o del navegador. }
            @else if (push.supported) { Te llega una notificación cuando un deseo alcanza tu precio. <button type="button" class="btn" [disabled]="busy()" (click)="pushOn(key)">Activar avisos</button> }
            @else if (install.ios && !install.standalone()) { En el iPhone solo funcionan con la app instalada: en Safari, pulsa Compartir, elige «Añadir a pantalla de inicio» y abre FITona desde ahí. }
            @else { Este navegador no los admite. Verás los precios al entrar aquí. }</div></div>
        }
      } @else if (pushKey() === null) { <p class="muted small">Los avisos no están configurados en este servidor. Verás los precios al entrar aquí.</p> }

      @if (cards(); as list) {
        @for (c of list; track c.w.id) {
          <article class="card wish" [attr.aria-label]="c.w.title">
            <h2>{{ c.w.title }}</h2>
            <p class="muted">{{ c.w.variant ? c.w.variant + ' · ' : '' }}Avisar a {{ eur(c.w.target) }}</p>
            @if (c.stats; as s) {
              <p class="wish-now"><strong>{{ eur(s.now) }}</strong> @if (s.reached) { <span class="chip-static">Ha llegado a tu precio</span> } @if (c.w.inStock === false) { <span class="chip-static">Agotado</span> }</p>
              @if (s.phrase) { <p>{{ s.phrase }}</p> }
              <svg viewBox="0 0 300 130" class="trend wish-chart" role="img" [attr.aria-label]="'Precio más bajo de cada semana. Ahora ' + eur(s.now) + ', mínimo ' + eur(s.min) + ', máximo ' + eur(s.max) + '. Las cifras están debajo.'"
                (pointermove)="point(c, $event)" (pointerdown)="point(c, $event)" (pointerleave)="picked.set(null)">
                @for (t of c.chart!.ticks; track t.y) { <line x1="46" x2="292" [attr.y1]="t.y" [attr.y2]="t.y" class="grid" /> <text x="40" [attr.y]="t.y + 4" text-anchor="end">{{ t.label }}</text> }
                <line x1="46" x2="292" [attr.y1]="c.chart!.targetY" [attr.y2]="c.chart!.targetY" class="target" />
                @if (c.chart!.dots.length > 1) { <polyline fill="none" stroke-width="2.5" [attr.points]="c.chart!.line" /> }
                @if (c.picked; as d) { <line [attr.x1]="d.x" [attr.x2]="d.x" y1="10" y2="118" class="grid" /> <circle [attr.cx]="d.x" [attr.cy]="d.y" r="5" /> }
                @else { @let last = c.chart!.dots.at(-1)!; <circle [attr.cx]="last.x" [attr.cy]="last.y" r="5" /> }
              </svg>
              <p class="key">@if (c.picked; as d) { <strong>{{ eur(d.price) }}</strong>, semana del {{ shortDate(d.date) }} } @else { El precio más bajo de cada semana. Línea de rayas: tu precio, {{ eur(c.w.target) }} }</p>
              <dl class="wish-range"><div><dt>Mínimo</dt><dd>{{ eur(s.min) }}</dd></div><div><dt>Máximo</dt><dd>{{ eur(s.max) }}</dd></div><div><dt>Lo sigues desde</dt><dd>{{ shortDate(c.w.prices[0].date) }}</dd></div></dl>
              <details><summary>Ver las cifras</summary><ul class="cats">@for (d of c.weeks; track d.date) { <li><span>Semana del {{ shortDate(d.date) }}</span><strong>{{ eur(d.price) }}</strong></li> }</ul></details>
            } @else { <p>Todavía no hay ningún precio.</p> }
            @if (c.note) { <p class="warn">{{ c.note }}</p> }
            @if (c.w.checkedAt) { <p class="muted small">Última consulta: {{ shortDate(c.w.checkedAt.slice(0, 10)) }}</p> }
            <div class="actions">
              @if (c.w.url) { <a class="btn" [href]="c.w.url" target="_blank" rel="noopener noreferrer">Ver en la tienda</a> }
              <button type="button" class="btn" (click)="openPrice(c.w)">Apuntar precio</button>
              <button type="button" class="round" (click)="edit(c.w)" [attr.aria-label]="'Editar ' + c.w.title"><app-icon [d]="icons.pen" /></button>
              <button type="button" class="round" (click)="remove(c.w)" [attr.aria-label]="'Borrar ' + c.w.title"><app-icon [d]="icons.trash" /></button>
            </div>
          </article>
        } @empty { <div class="empty"><app-fiona pose="thinking" [size]="140" /><p>Aún no has guardado nada. Copia el enlace del producto en la tienda y pégalo aquí.</p></div> }
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>

    @switch (sheet()) {
      @case ('form') {
        <app-sheet [heading]="editing() ? 'Editar deseo' : 'Nuevo deseo'" (closed)="sheet.set(null)">
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <label class="field"><span>Enlace del producto</span><input type="text" inputmode="url" autocapitalize="off" autocomplete="off" maxlength="2500" placeholder="https://…" [value]="form().url" (change)="set('url', link($any($event.target).value)); read()" /></label>
          @if (reading()) { <p class="muted" role="status">Mirando la tienda…</p> } @else if (readNote()) { <p class="tip" role="status">{{ readNote() }}</p> }
          @if (!editing()) { <button type="button" class="link" (click)="sheet.set('photo')">Rellenar con una captura</button> }
          <label class="field"><span>Producto</span><input type="text" maxlength="160" [value]="form().title" (input)="set('title', $any($event.target).value)" /></label>
          <label class="field"><span>Talla o modelo (opcional)</span><input type="text" maxlength="40" [value]="form().variant" (input)="set('variant', $any($event.target).value)" (change)="read()" /></label>
          @if (variants().length) { <div class="chips" role="group" aria-label="Tallas que ofrece la tienda">@for (v of variants(); track v) { <button type="button" class="chip" [attr.aria-pressed]="v === form().variant" (click)="set('variant', v); read()">{{ v }}</button> }</div> }
          <div class="row">
            @if (!editing()) { <label class="field"><span>Precio ahora (€)</span><input type="text" inputmode="decimal" maxlength="12" placeholder="Si lo sabes" [value]="form().price" (input)="set('price', $any($event.target).value)" /></label> }
            <label class="field"><span>Avísame a (€)</span><input type="text" inputmode="decimal" maxlength="12" [value]="form().target" (input)="set('target', $any($event.target).value)" /></label>
          </div>
          <button sheet-foot type="button" class="btn primary" [disabled]="busy() || reading()" (click)="save()">{{ busy() ? 'Guardando…' : 'Guardar' }}</button>
        </app-sheet>
      }
      @case ('photo') { <app-photo-sheet kind="WISH" [save]="usePhoto" (closed)="sheet.set('form')" /> }
      @case ('price') {
        <app-sheet heading="Precio de hoy" (closed)="sheet.set(null)">
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <p class="muted">{{ editing()?.title }}</p>
          <label class="field"><span>Precio (€)</span><input type="text" inputmode="decimal" maxlength="12" [value]="form().price" (input)="set('price', $any($event.target).value)" /></label>
          <button sheet-foot type="button" class="btn primary" [disabled]="busy()" (click)="savePrice()">Guardar</button>
        </app-sheet>
      }
    }
  `,
})
export class WishesPage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly push = inject(Push); protected readonly install = inject(Install);
  protected readonly icons = ICONS; protected readonly eur = eur; protected readonly shortDate = shortDate; protected readonly link = linkOf;
  private readonly wishes = signal<Wish[] | null>(null);
  /** undefined mientras no se sabe; null si el servidor no tiene avisos. */
  protected readonly pushKey = signal<string | null | undefined>(undefined);
  protected readonly picked = signal<{ id: string; i: number } | null>(null);
  protected readonly sheet = signal<'form' | 'photo' | 'price' | null>(null); protected readonly editing = signal<Wish | null>(null);
  protected readonly form = signal({ ...EMPTY }); protected readonly variants = signal<string[]>([]); protected readonly readNote = signal('');
  protected readonly reading = signal(false); protected readonly busy = signal(false); protected readonly error = signal(''); protected readonly formError = signal('');
  private lastRead = '';

  private readonly base = computed(() => this.wishes()?.map((w) => {
    const weeks = byWeek(w.prices);
    return { w, weeks, stats: wishStats(w), chart: weeks.length ? wishChart(weeks, w.target) : null, note: wishNote(w) };
  }) ?? null);
  protected readonly cards = computed(() => { const p = this.picked(); return this.base()?.map((c) => ({ ...c, picked: p?.id === c.w.id ? c.chart?.dots[p.i] : undefined })) ?? null; });

  async ngOnInit(): Promise<void> {
    await this.load();
    void this.checkDue();
    try {
      this.pushKey.set((await this.api.raw<{ publicKey: string | null }>('GET', '/wishes/push')).publicKey);
      if (this.pushKey()) await this.push.restore(this.pushKey()!);
    } catch { /* Los avisos son un extra: si fallan, los precios se siguen viendo. */ }
  }
  private async load(): Promise<void> {
    try { this.wishes.set(await this.api.raw<Wish[]>('GET', '/wishes')); this.error.set(''); } catch (e) { this.error.set(errorMessage(e)); }
  }
  /** Por si la tarea programada no ha pasado: al entrar se miran los que tocan, sin hacer esperar a la pantalla. */
  private async checkDue(): Promise<void> {
    if (!this.wishes()?.some((w) => w.url && (!w.checkedAt || Date.now() - Date.parse(w.checkedAt) > DUE_MS))) return;
    try { await this.api.raw('POST', '/wishes/check'); await this.load(); } catch { /* Se intentará en la siguiente visita; la ficha dice cuándo fue la última consulta. */ }
  }

  protected point(c: { w: Wish; chart: ReturnType<typeof wishChart> | null }, e: PointerEvent): void {
    const box = (e.currentTarget as Element).getBoundingClientRect(), x = ((e.clientX - box.left) / box.width) * 300;
    const near = (i: number): number => Math.abs(c.chart!.dots[i].x - x);
    this.picked.set({ id: c.w.id, i: c.chart!.dots.reduce((best, _, i) => (near(i) < near(best) ? i : best), 0) });
  }

  protected set(k: keyof typeof EMPTY, v: string): void { this.form.update((f) => ({ ...f, [k]: v })); }
  protected add(): void { this.open(null, { ...EMPTY }, 'form'); }
  protected edit(w: Wish): void { this.open(w, { ...EMPTY, url: w.url ?? '', title: w.title, variant: w.variant ?? '', target: String(w.target).replace('.', ',') }, 'form'); }
  protected openPrice(w: Wish): void { this.open(w, { ...EMPTY }, 'price'); }
  private open(w: Wish | null, f: typeof EMPTY, s: 'form' | 'price'): void {
    this.editing.set(w); this.form.set(f); this.variants.set([]); this.readNote.set(''); this.formError.set(''); this.lastRead = f.url + '|' + f.variant; this.sheet.set(s);
  }

  /** Propone nombre, tallas y precio. Lo ya escrito no se toca, salvo el precio, que depende de la talla. */
  protected async read(): Promise<void> {
    const { url, variant } = this.form(), key = url + '|' + variant;
    if (!url || key === this.lastRead) return;
    this.lastRead = key; this.reading.set(true); this.readNote.set(''); this.formError.set('');
    try {
      const r = await this.api.raw<WishProposal>('POST', '/wishes/read', { url, variant });
      if (key !== this.lastRead) return;
      if (r.variants.length) this.variants.set(r.variants);
      if (!this.form().title && r.title) this.set('title', r.title);
      if (r.price !== null) this.set('price', String(r.price).replace('.', ','));
      this.readNote.set(r.price === null ? wishNote({ url, variant, status: r.status as Wish['status'] })
        : `${r.status === 'GENERAL' ? wishNote({ url, variant, status: 'GENERAL' }) + ' ' : ''}Precio en la tienda: ${eur(r.price)}.${r.inStock === false ? ' Ahora está agotado.' : ''}`);
    } catch (e) { this.formError.set(errorMessage(e)); } finally { this.reading.set(false); }
  }
  protected readonly usePhoto = async (v: Values): Promise<void> => {
    this.form.update((f) => ({ ...f, title: v['title']?.trim() || f.title, variant: v['variant']?.trim() || f.variant, price: v['price']?.trim() || f.price }));
  };

  private money(v: string, what: string): number | null {
    const n = parseMoney(v);
    if (n > 0 && n < 1e8) return n;
    this.formError.set(`${what}: escribe un número, por ejemplo 89 o 89,95.`);
    return null;
  }
  protected async save(): Promise<void> {
    const f = this.form(), w = this.editing();
    this.formError.set('');
    if (!f.title.trim()) { this.formError.set('Falta el nombre del producto.'); return; }
    const target = this.money(f.target, 'Avísame a'), price = f.price.trim() ? this.money(f.price, 'Precio ahora') : undefined;
    if (target === null || price === null) return;
    await this.send(() => this.api.raw(w ? 'PUT' : 'POST', w ? `/wishes/${w.id}` : '/wishes', { title: f.title, url: f.url, variant: f.variant, target, price }));
  }
  protected async savePrice(): Promise<void> {
    this.formError.set('');
    const price = this.money(this.form().price, 'Precio');
    if (price !== null) await this.send(() => this.api.raw('POST', `/wishes/${this.editing()!.id}/prices`, { price }));
  }
  private async send(call: () => Promise<unknown>): Promise<void> {
    this.busy.set(true);
    try { await call(); this.sheet.set(null); this.ui.ok('Guardado'); await this.load(); void this.checkDue(); }
    catch (e) { this.formError.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async remove(w: Wish): Promise<void> {
    if (!(await this.ui.confirm(`¿Borrar «${w.title}»? También se borra su historial de precios.`))) return;
    try { await this.api.raw('DELETE', `/wishes/${w.id}`); this.ui.ok('Borrado'); await this.load(); } catch (e) { this.ui.error(errorMessage(e)); }
  }

  protected pushOn(key: string): Promise<void> {
    return this.togglePush(() => this.push.enable(key), 'Avisos activados. Te he enviado uno de prueba.');
  }
  protected pushOff(): Promise<void> { return this.togglePush(() => this.push.disable(), 'Ya no recibirás avisos en este dispositivo.'); }
  private async togglePush(change: () => Promise<void>, done: string): Promise<void> {
    this.busy.set(true);
    try { await change(); this.ui.ok(done); }
    catch (e) { if (!this.push.denied()) this.ui.error(e instanceof DOMException ? 'No se han podido activar los avisos en este dispositivo.' : errorMessage(e)); }
    finally { this.busy.set(false); }
  }
}
