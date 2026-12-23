import { ChangeDetectionStrategy, Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { ICONS } from '../core/icons';
import { ShopItem, ShopShare, ShopSwap, ShopUsual, Shopping } from '../core/models';
import { eur, parseMoney } from '../core/money';
import { bySection, listSummary, parsePasted } from '../core/shopping';
import { Ui } from '../core/ui';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';

const POLL_MS = 8000;

/** Lista de la compra por apartados, para usarla en el súper: propia o compartida en familia, con precios, cambios e ideas opcionales. */
@Component({
  selector: 'app-shopping-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, Icon, RouterLink, Sheet],
  template: `
    <app-hero heading="La compra" pose="cooking"><p>{{ summary() }}</p>@if (total(); as t) { <p class="small">Con precio apuntado: {{ eur(t) }}</p> }</app-hero>
    <section>
      <nav class="seg" aria-label="Alimentos y lista de la compra"><a routerLink="/alimentos">Alimentos</a><a routerLink="/compra" aria-current="page">Lista de la compra</a></nav>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> <button type="button" class="btn" (click)="load()">Reintentar</button> }
      <form class="shop-add" (submit)="$event.preventDefault(); addText(box)">
        <input #box type="text" aria-label="Añadir a la lista" placeholder="Añadir a la lista" maxlength="150" autocomplete="off" enterkeyhint="done" />
        <button class="btn primary" [disabled]="busy()">Añadir</button>
      </form>

      @if (data(); as d) {
        <div class="quick-grid tight">
          <button type="button" class="quick" (click)="pasted.set(''); sheet.set('pegar')"><span aria-hidden="true">💬</span><span>Pegar de WhatsApp</span></button>
          <button type="button" class="quick" (click)="openShare()"><span aria-hidden="true">👨‍👩‍👧</span><span>{{ d.share.members.length ? 'Lista en familia' : 'Compartir lista' }}@if (d.share.members.length) { <small>Con {{ names(d.share) }}</small> }</span></button>
        </div>

        @for (s of sections(); track s.name) {
          <div class="group-title"><h2>{{ s.icon }} {{ s.name }}</h2></div>
          <ul class="group">
            @for (i of s.items; track i.id) {
              <li class="task usual" [class.done]="i.checked">
                <button type="button" class="tick" role="checkbox" [attr.aria-checked]="i.checked" [attr.aria-label]="'Comprado: ' + i.name" (click)="toggle(i)"><app-icon [d]="icons.check" /></button>
                <button type="button" class="open" (click)="openItem(i)" [attr.aria-label]="'Abrir ' + i.name"><span>{{ i.name }}</span>@if (detail(i); as t) { <small>{{ t }}</small> }</button>
                @if (i.price !== null) { <span class="side">{{ eur(i.price) }}</span> }
                <button type="button" class="round" (click)="remove(i)" [attr.aria-label]="'Quitar ' + i.name + ' de la lista'"><app-icon [d]="icons.close" /></button>
                @if (!i.checked && d.swaps[i.name]; as w) {
                  @if (!inList().has(w.name)) {
                    <div class="swap"><p><strong>Mejor opción: {{ w.name.toLowerCase() }}</strong><small>{{ w.reason }}</small></p>
                      <button type="button" class="chip" [disabled]="busy()" (click)="swap(i.name, w)" [attr.aria-label]="'Cambiar por ' + w.name">Cambiar</button></div>
                  }
                }
              </li>
            }
          </ul>
        } @empty { <p class="muted">La lista está vacía. Escribe algo o añádelo desde lo que más usas.</p> }
        @if (d.items.length) {
          <div class="actions">
            <a class="btn" [href]="whatsapp()" target="_blank" rel="noopener">Enviar resumen por WhatsApp</a>
            @if (bought()) { <button type="button" class="btn" [disabled]="busy()" (click)="clear()">Quitar lo comprado</button> }
          </div>
        }

        @if (d.ideas; as n) {
          <article class="card ideas"><h2>Para tu objetivo de proteína</h2><p>{{ n.text }}</p>
            <div class="chips">@for (f of n.foods; track f.foodId) { @if (!inList().has(f.name)) { <button type="button" class="chip" [disabled]="busy()" (click)="add(f.foodId, f.name)" [attr.aria-label]="'Añadir ' + f.name">＋ {{ f.name }}</button> } }</div></article>
        }

        <h2>Lo que más usas</h2>
        @if (d.usual.length) {
          <p class="muted small">Según tu diario de las últimas cuatro semanas. Los cambios son ideas, no obligaciones.</p>
          @for (s of usual(); track s.name) {
            <div class="group-title"><h3>{{ s.icon }} {{ s.name }}</h3></div>
            <ul class="group">
              @for (u of s.items; track u.foodId) {
                <li class="usual"><span class="open"><span>{{ u.name }}</span><small>{{ u.days }} días</small></span>
                  @if (inList().has(u.name)) { <span class="chip-static">En la lista</span> }
                  @else { <button type="button" class="round" [disabled]="busy()" (click)="add(u.foodId, u.name)" [attr.aria-label]="'Añadir ' + u.name"><app-icon [d]="icons.plus" /></button> }
                  @if (u.swap && !inList().has(u.name) ? u.swap : null; as w) {
                    <div class="swap"><p><strong>Prueba con {{ w.name.toLowerCase() }}</strong><small>{{ w.reason }}</small></p>
                      @if (inList().has(w.name)) { <span class="chip-static">En la lista</span> }
                      @else { <button type="button" class="chip" [disabled]="busy()" (click)="swap(u.name, w)" [attr.aria-label]="'Cambiar por ' + w.name">Cambiar</button> }</div>
                  }</li>
              }
            </ul>
          }
          @if (d.loggedDays < 3) { <p class="muted small">Con tres días apuntados podré proponerte cambios.</p> }
          <p class="muted small">Referencias por día: 25 g de fibra (EFSA), grasa saturada por debajo del 10 % de la energía y menos de 5 g de sal (OMS). No sustituye el consejo de un profesional.</p>
        } @else { <p class="muted">Apunta lo que comes y aquí saldrá lo que repites, listo para añadir.</p> }
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>

    @switch (sheet()) {
      @case ('pegar') {
        <app-sheet heading="Pegar una lista" (closed)="sheet.set(null)">
          <p class="muted">Copia los mensajes del grupo y pégalos aquí. Quito fechas y nombres, y ves lo que se añade antes de guardarlo.</p>
          <label class="field"><span>Mensajes</span><textarea rows="6" maxlength="8000" [value]="pasted()" (input)="pasted.set($any($event.target).value)" placeholder="Leche, huevos&#10;Mermelada de melocotón"></textarea></label>
          @if (found().length) { <p><strong>Voy a añadir {{ found().length }}:</strong></p><ul class="plain">@for (n of found(); track n) { <li>{{ n }}</li> }</ul> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy() || !found().length" (click)="addPasted()">Añadir a la lista</button></div>
        </app-sheet>
      }
      @case ('producto') {
        @if (item(); as i) {
          <app-sheet [heading]="i.name" (closed)="sheet.set(null)">
            <label class="field"><span>Precio (€)</span><input type="text" inputmode="decimal" [value]="price()" (input)="price.set($any($event.target).value)" placeholder="1,95" /></label>
            <p class="muted small">Pon el que veas en la estantería: se guarda para la próxima vez que mires la lista.</p>
            <a class="btn" [href]="'https://soysuper.com/search?q=' + encode(i.name)" target="_blank" rel="noopener">Comparar precios en Soysuper</a>
            <p class="muted small">Se abre su web y busca «{{ i.name }}». FITona no lee precios de los supermercados.</p>
            <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="savePrice(i)">Guardar precio</button></div>
          </app-sheet>
        }
      }
      @case ('familia') {
        <app-sheet heading="Lista en familia" (closed)="sheet.set(null)">
          @if (shareError()) { <p class="error" role="alert">{{ shareError() }}</p> }
          @if (data()?.share; as s) {
            @if (s.members.length) {
              <p>Compartes la lista con <strong>{{ names(s) }}</strong>. Lo que añada o marque cualquiera lo veis todos en unos segundos.</p>
            } @else { <p>Todos veis la misma lista y lo que se va marcando. Cada persona entra con su propia cuenta de FITona. Solo se comparte la lista: nada de tu diario, tu salud ni lo demás.</p> }
            @if (s.owner) {
              @if (code(); as c) {
                <p class="code" aria-live="polite">{{ c }}</p><p class="muted small">Vale 48 horas y para varias personas. En su FITona: Comida, Alimentos, Lista de la compra, Compartir lista, «Tengo un código».</p>
                <a class="btn" [href]="'https://wa.me/?text=' + encode(inviteText(c))" target="_blank" rel="noopener">Enviar el código por WhatsApp</a>
              } @else { <button type="button" class="btn primary" [disabled]="busy()" (click)="invite()">{{ s.members.length ? 'Invitar a alguien más' : 'Crear un código para invitar' }}</button> }
            }
            @if (!s.members.length) {
              <form (submit)="$event.preventDefault(); join()"><label class="field"><span>Tengo un código</span><input type="text" maxlength="12" autocapitalize="characters" autocomplete="off" [value]="joinCode()" (input)="joinCode.set($any($event.target).value)" /></label>
                <button class="btn" [disabled]="busy() || joinCode().trim().length < 8">Entrar en esa lista</button></form>
              <p class="muted small">Al entrar verás la lista compartida. La tuya se guarda y vuelve si sales.</p>
            } @else { <button type="button" class="link danger" [disabled]="busy()" (click)="leave(s)">{{ s.owner ? 'Dejar de compartir' : 'Salir de esta lista' }}</button> }
            <p class="muted small">Te verán con el nombre que pongas en <a routerLink="/yo/perfil">Mi perfil</a>.</p>
          }
        </app-sheet>
      }
    }
  `,
})
export class ShoppingPage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly icons = ICONS; protected readonly eur = eur; protected readonly encode = encodeURIComponent;
  protected readonly data = signal<Shopping | null>(null);
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly sheet = signal<'pegar' | 'producto' | 'familia' | null>(null);
  protected readonly pasted = signal(''); protected readonly found = computed(() => parsePasted(this.pasted()));
  protected readonly item = signal<ShopItem | null>(null); protected readonly price = signal('');
  protected readonly code = signal(''); protected readonly joinCode = signal(''); protected readonly shareError = signal('');
  protected readonly sections = computed(() => bySection(this.data()?.items ?? []));
  protected readonly usual = computed(() => bySection<ShopUsual>(this.data()?.usual ?? []));
  protected readonly inList = computed(() => new Set(this.data()?.items.filter((i) => !i.checked).map((i) => i.name)));
  protected readonly bought = computed(() => this.data()?.items.some((i) => i.checked) ?? false);
  protected readonly total = computed(() => (this.data()?.items ?? []).reduce((n, i) => n + (i.price ?? 0), 0));
  protected readonly whatsapp = computed(() => 'https://wa.me/?text=' + encodeURIComponent(listSummary(this.data()?.items ?? [])));
  protected readonly summary = computed(() => {
    const items = this.data()?.items; const n = items?.filter((i) => !i.checked).length ?? 0;
    return !items ? 'Preparando tu lista' : n ? `${n} por comprar` : items.length ? 'Ya lo tienes todo' : 'Tu lista, por apartados';
  });
  /** Cambia con cada operación propia: una consulta periódica que salió antes ya no vale. */
  private turn = 0;

  constructor() {
    const t = setInterval(() => void this.poll(), POLL_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(t));
  }
  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    this.error.set('');
    const turn = this.turn;
    try { const d = await this.api.shopping(); if (turn === this.turn) this.data.set(d); } catch (e) { this.error.set(errorMessage(e)); }
  }
  /** Solo si hay alguien más en la lista y la pantalla está a la vista. */
  private async poll(): Promise<void> {
    if (this.busy() || document.visibilityState !== 'visible' || !this.data()?.share.members.length) return;
    const turn = this.turn;
    try { const items = await this.api.raw<ShopItem[]>('GET', '/shopping/items'); if (turn === this.turn) this.data.update((d) => d && { ...d, items }); } catch { /* el siguiente intento lo dirá */ }
  }

  protected names(s: ShopShare): string { return new Intl.ListFormat('es').format(s.members); }
  /** Quién la apuntó o la compró solo interesa cuando hay más gente en la lista. */
  protected detail(i: ShopItem): string {
    const who = (verb: string, mine: string, name: string | null) => (name && this.data()?.share.members.length ? (name === 'Tú' ? mine : `${verb} ${name}`) : null);
    return [i.note, who('Lo apuntó', 'Lo apuntaste tú', i.addedBy), i.checked && who('Lo compró', 'Lo compraste tú', i.checkedBy)].filter(Boolean).join('. ');
  }

  protected async addText(box: HTMLInputElement): Promise<void> {
    const name = box.value.trim();
    if (name && (await this.run(() => this.api.addShopping({ name })))) { box.value = ''; void this.load(); }
  }
  protected async addPasted(): Promise<void> {
    const names = this.found();
    if (await this.run(() => this.api.raw<ShopItem[]>('POST', '/shopping/items/batch', { names }))) { this.sheet.set(null); this.ui.ok('Añadido a la lista.'); void this.load(); }
  }
  protected async add(foodId: number, name: string): Promise<void> {
    if (await this.run(() => this.api.addShopping({ foodId }))) { this.ui.ok(`${name}: en la lista.`); void this.load(); }
  }

  /** Pone la alternativa y, si el original estaba pendiente en la lista, lo quita. */
  protected async swap(name: string, w: ShopSwap): Promise<void> {
    const old = this.data()?.items.find((i) => i.name === name && !i.checked);
    const done = await this.run(async () => {
      const items = await this.api.addShopping({ foodId: w.foodId, note: `En lugar de ${name.toLowerCase()}` });
      if (!old) return items;
      await this.api.removeShopping(old.id); return items.filter((i) => i.id !== old.id);
    });
    if (done) this.ui.ok(`${w.name}: en la lista.`);
  }

  protected toggle(i: ShopItem): void { void this.run(() => this.api.changeShopping(i.id, { checked: !i.checked })); }
  protected openItem(i: ShopItem): void { this.item.set(i); this.price.set(i.price === null ? '' : i.price.toFixed(2).replace('.', ',')); this.sheet.set('producto'); }
  protected async savePrice(i: ShopItem): Promise<void> {
    const text = this.price().trim(); const n = parseMoney(text);
    if (text && !(n >= 0.01 && n <= 9999.99)) { this.ui.error('Escribe un precio, por ejemplo 1,95.'); return; }
    if (await this.run(() => this.api.changeShopping(i.id, text ? { price: n } : { clearPrice: true }))) this.sheet.set(null);
  }

  protected async remove(i: ShopItem): Promise<void> {
    const left = (this.data()?.items ?? []).filter((x) => x.id !== i.id);
    if (await this.run(async () => { await this.api.removeShopping(i.id); return left; })) {
      this.ui.ok(`${i.name}: fuera de la lista.`, () => void this.run(() => this.api.addShopping({ name: i.name, note: i.note ?? undefined })));
    }
  }
  protected clear(): void { void this.run(() => this.api.clearShopping()); }

  // --- lista compartida ---
  protected openShare(): void { this.code.set(''); this.joinCode.set(''); this.shareError.set(''); this.sheet.set('familia'); }
  protected inviteText(c: string): string { return `Te paso mi lista de la compra de FITona. Código: ${c}\nEntra en ${location.origin}, y en Comida, Alimentos, Lista de la compra, Compartir lista, escribe el código. Vale 48 horas.`; }
  protected async invite(): Promise<void> { await this.sharing(async () => { this.code.set((await this.api.raw<{ code: string }>('POST', '/shopping/share')).code); }); }
  protected async join(): Promise<void> { await this.sharing(async () => { await this.api.raw('POST', '/shopping/share/join', { code: this.joinCode() }); this.turn++; await this.load(); this.sheet.set(null); this.ui.ok('Ya estás en la lista compartida.'); }); }
  protected async leave(s: ShopShare): Promise<void> {
    if (!await this.ui.confirm(s.owner ? '¿Dejar de compartir la lista? Los demás volverán a la suya y tú te quedas con esta.' : '¿Salir de esta lista? Volverás a tu lista personal.', s.owner ? 'Dejar de compartir' : 'Salir')) return;
    await this.sharing(async () => { await this.api.raw('DELETE', '/shopping/share'); this.turn++; await this.load(); this.sheet.set(null); });
  }
  private async sharing(work: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.shareError.set('');
    try { await work(); } catch (e) { this.shareError.set(errorMessage(e)); } finally { this.busy.set(false); }
  }

  /** Una operación cada vez: la respuesta es siempre la lista completa. */
  private async run(work: () => Promise<ShopItem[]>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true); this.turn++;
    try { const items = await work(); this.data.update((d) => d && { ...d, items }); return true; }
    catch (e) { this.ui.error(errorMessage(e)); return false; }
    finally { this.busy.set(false); }
  }
}
