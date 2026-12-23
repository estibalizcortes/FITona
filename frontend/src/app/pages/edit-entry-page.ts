import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { SLOT_NAMES, parseQty, unitLabel } from '../core/format';
import { ICONS } from '../core/icons';
import { Ui } from '../core/ui';
import { Icon } from '../shared/icon';
import { Editable, ItemRequest, Unit } from '../core/models';

/** Corregir una comida ya guardada: cambiar fecha, franja o cantidades, o quitar elementos. El servidor recalcula los nutrientes. */
@Component({
  selector: 'app-edit-entry-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Editar comida</h1></div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (meal(); as m) {
        <div class="chips scroll" role="group" aria-label="Comida">@for (s of slots; track s[0]) { <button type="button" class="chip" [attr.aria-pressed]="s[0] === slot()" (click)="slot.set(s[0])">{{ s[1] }}</button> }</div>
        <label class="field"><span>Fecha</span><input type="date" [value]="date()" (change)="date.set($any($event.target).value)" /></label>
        <ul class="group">
          @for (it of m.items; track $index) {
            @if (!removed().has($index)) {
              <li>
                <div class="open"><span>{{ it.name }}</span>@if (it.kind === 'FREE_TEXT') { <small>Sin cifras</small> }</div>
                @if (it.kind === 'FOOD') {
                  <label class="grams"><input type="text" inputmode="decimal" [attr.aria-label]="'Cantidad de ' + it.name" [value]="qty()[$index]" (input)="setQty($index, $any($event.target).value)" /><span>{{ unit(it.unitCode, qty()[$index]) }}</span></label>
                } @else if (it.kind === 'RECIPE') {
                  <label class="grams"><input type="text" inputmode="decimal" [attr.aria-label]="'Raciones de ' + it.name" [value]="qty()[$index]" (input)="setQty($index, $any($event.target).value)" /><span>raciones</span></label>
                }
                <button type="button" class="round" (click)="remove($index)" [attr.aria-label]="'Quitar ' + it.name"><app-icon [d]="icons.close" /></button>
              </li>
            }
          }
        </ul>
        <button type="button" class="btn primary big" [disabled]="saving()" (click)="save()">{{ saving() ? 'Guardando…' : 'Guardar cambios' }}</button>
        <div class="actions"><a class="link" routerLink="/hoy" [queryParams]="{ date: m.date }">Cancelar</a></div>
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>
  `,
})
export class EditEntryPage implements OnInit {
  readonly id = input.required<string>();
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly ui = inject(Ui);
  protected readonly icons = ICONS;
  private readonly units = signal<Unit[]>([]);
  protected readonly slots = Object.entries(SLOT_NAMES);
  protected readonly meal = signal<Editable | null>(null);
  protected readonly slot = signal('');
  protected readonly date = signal('');
  protected readonly qty = signal<string[]>([]);
  protected readonly removed = signal<Set<number>>(new Set());
  protected readonly saving = signal(false);
  protected readonly error = signal('');

  protected unit(code: string | null | undefined, q: string): string { return code === 'G' ? 'g' : unitLabel(this.units(), code ?? null, parseQty(q)); }

  async ngOnInit(): Promise<void> {
    this.api.reference().then((r) => this.units.set(r.units), () => undefined); // sin nombres de unidad se ve el código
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
    if (items.length === 0) { this.error.set('No queda nada en esta comida: para borrarla tócala en Hoy y elige «Borrar».'); return; }
    this.saving.set(true); this.error.set('');
    try {
      await this.api.replaceMeal(m.id, { date: this.date(), mealSlot: this.slot(), items });
      await this.router.navigate(['/hoy'], { queryParams: { date: this.date() } });
      this.ui.ok('Comida actualizada.');
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
}
