import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { per100, reliability } from '../core/format';
import { Food, FoodCategory } from '../core/models';
import { ICONS } from '../core/icons';
import { Icon } from '../shared/icon';
import { Prefs } from '../core/prefs';

@Component({
  selector: 'app-foods-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Alimentos</h1><a class="btn primary" routerLink="/alimentos/nuevo" aria-label="Crear alimento">Crear</a></div>
      <nav class="seg" aria-label="Alimentos y lista de la compra"><a routerLink="/alimentos" aria-current="page">Alimentos</a><a routerLink="/compra">Lista de la compra</a></nav>
      <input type="search" aria-label="Buscar" [value]="query()" (input)="onInput($event)" placeholder="Buscar un alimento" autocomplete="off" enterkeyhint="search" />
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (!query() && !category()) {
        <a class="quick wide solo" routerLink="/alimentos/nuevo" [queryParams]="{ foto: 1 }"><span aria-hidden="true">📸</span><span>Fotografiar una etiqueta<small>Relleno los valores por ti</small></span></a>
        <ul class="tiles">
          @for (c of categories(); track c.code) {
            <li><button type="button" class="tile" (click)="pick(c.code)" [attr.aria-label]="c.name + ', ' + c.count"><span class="icon" aria-hidden="true">{{ c.icon }}</span><strong>{{ c.name }}</strong></button></li>
          } @empty { @if (!error()) { @for (x of [1, 2, 3, 4, 5, 6]; track x) { <li class="skeleton skel-card"></li> } } }
        </ul>
      } @else {
        <button type="button" class="link back-link" (click)="back()"><app-icon [d]="icons.back" />Categorías</button>
        @if (category()) { <h2>{{ categoryLabel() }}</h2> }
        @if (loaded() && foods().length === 0) {
          <div class="empty">
            <p>@if (query()) { Ningún alimento coincide con «{{ query() }}». } @else { No hay alimentos en esta categoría. }</p>
            <a class="btn primary" routerLink="/alimentos/nuevo">Crearlo</a>
          </div>
        }
        <ul class="group">
          @for (f of foods(); track f.variantId) {
            <li><span class="blob" aria-hidden="true">{{ f.icon || '🍽️' }}</span>
              <a class="open" [routerLink]="['/alimentos', f.variantId]"><span>{{ f.displayName }}</span>
                <small>{{ !f.hasNutrients ? 'Sin datos: pon tus valores' : f.overridesCatalog ? 'Con tus valores' : rel(f).label }}</small></a>
              @if (f.hasNutrients && prefs.mode() !== 'SIMPLE') { <span class="side per">{{ kcal(f) }}<small>por 100 g</small></span> }</li>
          }
        </ul>
      }
    </section>
  `,
})
export class FoodsPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly prefs = inject(Prefs); protected readonly icons = ICONS;
  protected readonly query = signal('');
  protected readonly category = signal<string | null>(null);
  protected readonly categories = signal<FoodCategory[]>([]);
  protected readonly foods = signal<Food[]>([]);
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  private seq = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  async ngOnInit(): Promise<void> {
    try { this.categories.set(await this.api.foodCategories()); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected categoryLabel(): string {
    const c = this.categories().find((x) => x.code === this.category());
    return c ? `${c.icon} ${c.name}` : '';
  }

  protected onInput(ev: Event): void {
    this.query.set((ev.target as HTMLInputElement).value);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.load(), 200);
  }

  protected pick(code: string): void { this.category.set(code); void this.load(); }

  protected back(): void { this.seq++; this.category.set(null); this.query.set(''); this.foods.set([]); this.loaded.set(false); }

  private async load(): Promise<void> {
    if (!this.query() && !this.category()) { this.foods.set([]); this.loaded.set(false); return; }
    const n = ++this.seq;
    try {
      const found = await this.api.searchFoods(this.query(), this.category(), 200);
      if (n !== this.seq) return; // ya se busca otra cosa
      this.foods.set(found);
      this.loaded.set(true);
      this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected kcal(f: Food): string { return per100(f.per100, 'energyKcal', 'kcal'); }
  protected rel(f: Food) { return reliability(f.quality); }
}
