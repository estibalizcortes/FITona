import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { SLOT_NAMES, parseQty } from '../core/format';
import { Editable, ItemRequest } from '../core/models';

/** Corregir una comida ya guardada: cambiar fecha, franja o cantidades, o quitar elementos. El servidor recalcula los nutrientes. */
@Component({
  selector: 'app-edit-entry-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <h1>Editar comida</h1>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (meal(); as m) {
        <div class="row">
          <label class="field"><span>Comida</span>
            <select aria-label="Comida" (change)="slot.set($any($event.target).value)">
              @for (s of slots; track s[0]) { <option [value]="s[0]" [selected]="s[0] === slot()">{{ s[1] }}</option> }
            </select></label>
          <label class="field"><span>Fecha</span>
            <input type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
        </div>
        <ul class="items">
          @for (it of m.items; track $index) {
            @if (!removed().has($index)) {
              <li class="between">
                <div>
                  <strong>{{ it.name }}</strong>
                  @if (it.kind === 'FOOD') {
                    <label class="field"><span>Cantidad ({{ it.unitCode }})</span>
                      <input type="text" inputmode="decimal" [attr.aria-label]="'Cantidad de ' + it.name" [value]="qty()[$index]" (input)="setQty($index, $any($event.target).value)" /></label>
                  } @else if (it.kind === 'RECIPE') {
                    <label class="field"><span>Raciones</span>
                      <input type="text" inputmode="decimal" [attr.aria-label]="'Raciones de ' + it.name" [value]="qty()[$index]" (input)="setQty($index, $any($event.target).value)" /></label>
                  } @else { <span class="muted small"> · sin cifras</span> }
                </div>
                <button type="button" class="link danger" (click)="remove($index)" [attr.aria-label]="'Quitar ' + it.name">Quitar</button>
              </li>
            }
          }
        </ul>
        <div class="actions">
          <button type="button" class="btn primary big" [disabled]="saving()" (click)="save()">{{ saving() ? 'Guardando…' : 'Guardar cambios' }}</button>
          <a class="btn" routerLink="/hoy" [queryParams]="{ date: m.date }">Cancelar</a>
        </div>
      } @else if (!error()) { <p class="muted">Cargando…</p> }
    </section>
  `,
})
export class EditEntryPage implements OnInit {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  protected readonly slots = Object.entries(SLOT_NAMES);
  protected readonly meal = signal<Editable | null>(null);
  protected readonly slot = signal('');
  protected readonly date = signal('');
  protected readonly qty = signal<string[]>([]);
  protected readonly removed = signal<Set<number>>(new Set());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    try {
      const m = await this.api.editableMeal(this.id());
      this.slot.set(m.mealSlot); this.date.set(m.date);
      this.qty.set(m.items.map((i) => String(i.kind === 'RECIPE' ? i.servings ?? '' : i.quantity ?? '')));
      this.meal.set(m);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected setQty(i: number, v: string): void { this.qty.update((q) => q.map((x, idx) => (idx === i ? v : x))); }
  protected remove(i: number): void { this.removed.update((r) => new Set(r).add(i)); }

  protected async save(): Promise<void> {
    const m = this.meal();
    if (!m || this.saving()) return;
    const items: ItemRequest[] = [];
    for (let i = 0; i < m.items.length; i++) {
      if (this.removed().has(i)) continue;
      const it = m.items[i];
      if (it.kind === 'FREE_TEXT') { items.push({ freeText: it.name }); continue; }
      const q = parseQty(this.qty()[i]);
      if (!Number.isFinite(q) || q <= 0) { this.error.set(`Indica una cantidad mayor que 0 para «${it.name}» o quítalo.`); return; }
      items.push(it.kind === 'FOOD' ? { variantId: it.variantId!, quantity: q, unitCode: it.unitCode! } : { recipeId: it.recipeId!, servings: q });
    }
    if (items.length === 0) { this.error.set('No queda nada en esta comida: para borrarla usa «Borrar» en Hoy.'); return; }
    this.saving.set(true); this.error.set('');
    try {
      await this.api.replaceMeal(m.id, { date: this.date(), mealSlot: this.slot(), items });
      await this.router.navigate(['/hoy'], { queryParams: { date: this.date() } });
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
}
