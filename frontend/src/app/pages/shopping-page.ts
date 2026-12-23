import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { ICONS } from '../core/icons';
import { ShopItem, ShopUsual, Shopping } from '../core/models';
import { bySection } from '../core/shopping';
import { Ui } from '../core/ui';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';

/** Lista de la compra por apartados y, debajo, lo que la persona más usa según su diario con un cambio opcional. */
@Component({
  selector: 'app-shopping-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, Icon, RouterLink],
  template: `
    <app-hero heading="La compra" pose="cooking"><p>{{ summary() }}</p></app-hero>
    <section>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> <button type="button" class="btn" (click)="load()">Reintentar</button> }
      <form class="shop-add" (submit)="$event.preventDefault(); addText(box)">
        <input #box type="text" aria-label="Añadir a la lista" placeholder="Añadir a la lista" maxlength="150" autocomplete="off" enterkeyhint="done" />
        <button class="btn primary" [disabled]="busy()">Añadir</button>
      </form>

      @if (data(); as d) {
        @for (s of sections(); track s.name) {
          <div class="group-title"><h2>{{ s.icon }} {{ s.name }}</h2></div>
          <ul class="group">
            @for (i of s.items; track i.id) {
              <li class="task" [class.done]="i.checked">
                <button type="button" class="tick" role="checkbox" [attr.aria-checked]="i.checked" [attr.aria-label]="'Comprado: ' + i.name" (click)="toggle(i)"><app-icon [d]="icons.check" /></button>
                <span class="open"><span>{{ i.name }}</span>@if (i.note) { <small>{{ i.note }}</small> }</span>
                <button type="button" class="round" (click)="remove(i)" [attr.aria-label]="'Quitar ' + i.name + ' de la lista'"><app-icon [d]="icons.close" /></button>
              </li>
            }
          </ul>
        } @empty { <p class="muted">La lista está vacía. Escribe algo o añádelo desde lo que más usas.</p> }
        @if (bought()) { <button type="button" class="btn" [disabled]="busy()" (click)="clear()">Quitar lo comprado</button> }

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
                  @if (u.swap; as w) {
                    <div class="swap"><p><strong><span aria-hidden="true">→</span> Prueba con {{ w.name.toLowerCase() }}</strong><small>{{ w.reason }}</small></p>
                      @if (inList().has(w.name)) { <span class="chip-static">En la lista</span> }
                      @else { <button type="button" class="chip" [disabled]="busy()" (click)="swap(u)" [attr.aria-label]="'Cambiar por ' + w.name">Cambiar</button> }</div>
                  }</li>
              }
            </ul>
          }
          @if (d.loggedDays < 3) { <p class="muted small">Con tres días apuntados podré proponerte cambios.</p> }
          <p class="muted small">Referencias por día: 25 g de fibra (EFSA), grasa saturada por debajo del 10 % de la energía y menos de 5 g de sal (OMS). No sustituye el consejo de un profesional.</p>
        } @else { <p class="muted">Apunta lo que comes y aquí saldrá lo que repites, listo para añadir.</p> }
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }

      <a class="quick wide solo" routerLink="/alimentos"><span aria-hidden="true">🥕</span><span>Ver todos los alimentos<small>Busca, crea o pon tus valores</small></span></a>
    </section>
  `,
})
export class ShoppingPage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly icons = ICONS;
  protected readonly data = signal<Shopping | null>(null);
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly sections = computed(() => bySection(this.data()?.items ?? []));
  protected readonly usual = computed(() => bySection<ShopUsual>(this.data()?.usual ?? []));
  protected readonly inList = computed(() => new Set(this.data()?.items.filter((i) => !i.checked).map((i) => i.name)));
  protected readonly bought = computed(() => this.data()?.items.some((i) => i.checked) ?? false);
  protected readonly summary = computed(() => {
    const items = this.data()?.items; const n = items?.filter((i) => !i.checked).length ?? 0;
    return !items ? 'Preparando tu lista' : n ? `${n} por comprar` : items.length ? 'Ya lo tienes todo' : 'Tu lista, por apartados';
  });

  ngOnInit(): void { void this.load(); }

  protected async load(): Promise<void> {
    this.error.set('');
    try { this.data.set(await this.api.shopping()); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected async addText(box: HTMLInputElement): Promise<void> {
    const name = box.value.trim();
    if (name && (await this.run(() => this.api.addShopping({ name })))) box.value = '';
  }

  protected async add(foodId: number, name: string, note?: string): Promise<void> {
    if (await this.run(() => this.api.addShopping({ foodId, note }))) this.ui.ok(`${name}: en la lista.`);
  }

  /** Pone la alternativa y, si el original estaba pendiente en la lista, lo quita. */
  protected async swap(u: ShopUsual): Promise<void> {
    const w = u.swap!; const old = this.data()?.items.find((i) => i.name === u.name && !i.checked);
    const done = await this.run(async () => {
      const items = await this.api.addShopping({ foodId: w.foodId, note: `En lugar de ${u.name.toLowerCase()}` });
      if (!old) return items;
      await this.api.removeShopping(old.id); return items.filter((i) => i.id !== old.id);
    });
    if (done) this.ui.ok(`${w.name}: en la lista.`);
  }

  protected toggle(i: ShopItem): void { void this.run(() => this.api.checkShopping(i.id, !i.checked)); }

  protected async remove(i: ShopItem): Promise<void> {
    const left = (this.data()?.items ?? []).filter((x) => x.id !== i.id);
    if (await this.run(async () => { await this.api.removeShopping(i.id); return left; })) {
      this.ui.ok(`${i.name}: fuera de la lista.`, () => void this.run(() => this.api.addShopping({ name: i.name, note: i.note ?? undefined })));
    }
  }

  protected clear(): void { void this.run(() => this.api.clearShopping()); }

  /** Una operación cada vez: la respuesta es siempre la lista completa. */
  private async run(work: () => Promise<ShopItem[]>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try { const items = await work(); this.data.update((d) => d && { ...d, items }); return true; }
    catch (e) { this.ui.error(errorMessage(e)); return false; }
    finally { this.busy.set(false); }
  }
}
