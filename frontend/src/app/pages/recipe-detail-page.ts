import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { count, parseQty, showQty, SLOT_NAMES, slotForNow, todayIso, unitLabel } from '../core/format';
import { Recipe, Unit } from '../core/models';
import { ICONS } from '../core/icons';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';
import { TotalsView } from '../shared/totals-view';

@Component({
  selector: 'app-recipe-detail-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, Sheet, TotalsView],
  template: `
    <section>
      <a class="link back-link" routerLink="/recetas"><app-icon [d]="icons.back" />Recetas</a>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (recipe(); as r) {
        <h1>{{ r.title }}</h1>
        <p class="muted">Salen {{ count(r.servings, 'ración', 'raciones') }}.</p>
        @if (r.completeness !== 'COMPLETE') { <p class="warn" role="status">Hay ingredientes sin datos nutricionales: los valores son un mínimo, no el total real.</p> }
        <div class="tip"><div><strong>Por ración</strong><app-totals [totals]="r.perServing" /></div></div>

        <h2>Ingredientes</h2>
        <ul class="group ingredients">
          @for (i of r.ingredients; track $index) {
            <li><div class="open"><span>{{ i.name }}</span>@if (i.note) { <small>{{ i.note }}</small> }</div>@if (i.quantity !== null) { <span class="side per">{{ show(i.quantity) }} {{ unitName(i.unitCode, i.quantity) }}@if (i.grams !== null && i.unitCode !== 'G') { <small>≈ {{ i.grams }} g</small> }</span> }</li>
          }
        </ul>
        @if (r.steps.length > 0) { <h2>Pasos</h2><ol class="cook">@for (s of r.steps; track s.number) { <li>{{ s.instruction }}</li> }</ol> }

        <button type="button" class="btn primary big" (click)="open.set(true)">Apuntar que la he comido</button>
        <div class="actions">
          <a class="btn" [routerLink]="['/recetas', r.id, 'editar']">Editar</a>
          <a class="btn" [routerLink]="['/recetas', r.id, 'editar']" [queryParams]="{ copiar: 1 }">Hacer otra versión</a>
          <button type="button" class="link danger" (click)="remove()">Borrar receta</button>
        </div>
        @if (open()) {
          <app-sheet [heading]="r.title" (closed)="open.set(false)">
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <div class="field"><span>Raciones</span><div class="chips" role="group" aria-label="Raciones habituales">@for (q of ['½', '1', '1 ½', '2']; track q) { <button type="button" class="chip" [attr.aria-pressed]="servings() === q" (click)="servings.set(q)">{{ q }}</button> }</div>
              <input type="text" inputmode="decimal" aria-label="Raciones" [value]="servings()" (input)="servings.set($any($event.target).value)" /></div>
            <div class="field"><span>Comida</span><div class="chips" role="group" aria-label="Comida">@for (s of slots; track s[0]) { <button type="button" class="chip" [attr.aria-pressed]="s[0] === slot()" (click)="slot.set(s[0])">{{ s[1] }}</button> }</div></div>
            <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
            <div sheet-foot><button type="button" class="btn primary" (click)="log()" [disabled]="saving()">Registrar</button></div>
          </app-sheet>
        }
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>
  `,
})
export class RecipeDetailPage implements OnInit {
  protected readonly count = count; protected readonly icons = ICONS; protected readonly open = signal(false);
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  private readonly router = inject(Router);
  protected readonly recipe = signal<Recipe | null>(null);
  protected readonly error = signal('');
  protected readonly servings = signal('1');
  protected readonly date = signal(todayIso());
  protected readonly slot = signal(slotForNow());
  protected readonly slots = Object.entries(SLOT_NAMES).filter(([k]) => k !== 'OTHER');
  protected readonly saving = signal(false);
  private units = signal<Unit[]>([]);

  async ngOnInit(): Promise<void> {
    try { this.units.set((await this.api.reference()).units); this.recipe.set(await this.api.recipe(this.id())); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected show(q: number | null): string { return q === null ? '' : showQty(q); }
  protected unitName(code: string | null, qty: number | null): string { return unitLabel(this.units(), code, qty); }

  protected async log(): Promise<void> {
    const s = parseQty(this.servings());
    if (!Number.isFinite(s) || s <= 0) { this.error.set('Indica las raciones (mayor que 0).'); return; }
    this.saving.set(true); this.error.set('');
    try {
      await this.api.createEntry({ date: this.date() || todayIso(), mealSlot: this.slot(), items: [{ recipeId: this.id(), servings: s }] });
      await this.router.navigate(['/hoy'], { queryParams: { date: this.date() } });
      this.ui.ok('Apuntada en tu diario.');
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }

  protected async remove(): Promise<void> {
    if (!await this.ui.confirm('¿Borrar esta receta? Los registros del diario ya guardados no cambian.')) return;
    try { await this.api.deleteRecipe(this.id()); await this.router.navigate(['/recetas']); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
