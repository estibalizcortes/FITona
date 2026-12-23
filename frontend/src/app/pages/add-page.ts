import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { newUuid } from '../core/identity';
import { SLOT_NAMES, shiftDate, shortDate, slotForNow, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { Ui } from '../core/ui';
import { RecentMeal } from '../core/models';
import { DraftItem } from '../core/recognize';
import { Icon } from '../shared/icon';
import { MealRecognizer } from '../shared/meal-recognizer';

/** «Registrar comida»: fecha, tipo de comida y «¿Qué has comido?». Registrar guarda directamente y lleva a Hoy. */
@Component({
  selector: 'app-add-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, MealRecognizer],
  template: `
    <section>
      <div class="between head"><h1>¿Qué has comido?</h1></div>
      <div class="chips scroll" role="group" aria-label="Comida">
        @for (s of slots; track s[0]) { <button type="button" class="chip" [attr.aria-pressed]="s[0] === slot()" (click)="slot.set(s[0])">{{ s[1] }}</button> }
      </div>
      <div class="datebar">
        <button type="button" class="ghost" (click)="dateValue.set(shift(dateValue(), -1))" aria-label="Día anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ day() }}</strong><input type="date" aria-label="Fecha" [value]="dateValue()" (change)="setDate($any($event.target).value)" /></div>
        <button type="button" class="ghost" (click)="dateValue.set(shift(dateValue(), 1))" aria-label="Día siguiente"><app-icon [d]="icons.next" /></button>
      </div>
      <app-meal-recognizer [register]="register" [initialText]="initialText()" />
      @if (favs().length > 0) {
        <h2>Tus favoritas</h2>
        <ul class="group">
          @for (f of favs(); track f.id) {
            <li><button type="button" class="open" [disabled]="repeating()" (click)="logFav(f.id)" [attr.aria-label]="'Registrar ' + f.name"><span>{{ f.name }}</span></button>
              <button type="button" class="round" (click)="delFav(f.id)" [attr.aria-label]="'Quitar ' + f.name"><app-icon [d]="icons.close" /></button></li>
          }
        </ul>
      }
      @if (repeats().length > 0) {
        <h2>Repetir</h2>
        <ul class="group">
          @for (r of repeats(); track r.id) {
            <li><button type="button" class="open" [disabled]="repeating()" (click)="repeat(r.id)" [attr.aria-label]="'Repetir ' + r.summary"><span>{{ r.summary }}</span><small>{{ names[r.mealSlot] }}, {{ shortDate(r.date) }}</small></button><app-icon [d]="icons.plus" /></li>
          }
        </ul>
      }
    </section>
  `,
})
export class AddPage implements OnInit {
  readonly date = input<string | undefined>();
  readonly slotParam = input<string | undefined>(undefined, { alias: 'slot' });
  /** Alimento preseleccionado desde su ficha: ?food=<variantId>; se propone como texto en «¿Qué has comido?». */
  readonly food = input<string | undefined>();

  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly ui = inject(Ui);
  protected readonly icons = ICONS; protected readonly shift = shiftDate; protected readonly shortDate = shortDate; protected readonly names = SLOT_NAMES;

  protected readonly slot = signal(slotForNow());
  protected readonly dateValue = signal(todayIso());
  /** «Otra» solo se conserva para consultar registros antiguos. */
  protected readonly slots = Object.entries(SLOT_NAMES).filter(([k]) => k !== 'OTHER');
  protected readonly initialText = signal('');
  protected readonly recent = signal<RecentMeal[]>([]);
  protected readonly favs = signal<{ id: string; name: string }[]>([]);
  /** Primero lo que se comió otras veces en este mismo momento del día. */
  protected readonly repeats = computed(() => [...this.recent()].sort((a, b) => Number(b.mealSlot === this.slot()) - Number(a.mealSlot === this.slot())));
  protected readonly day = computed(() => { const s = shortDate(this.dateValue()); return s.charAt(0).toUpperCase() + s.slice(1); });
  protected readonly repeating = signal(false);
  /** Mismo id en los reintentos de guardado: el servidor no duplica el registro. */
  private entryId = newUuid();

  async ngOnInit(): Promise<void> {
    this.api.recentMeals().then((r) => this.recent.set(r)).catch(() => undefined);
    this.api.raw<{ id: string; name: string }[]>('GET', '/meals/favorites').then((f) => this.favs.set(f)).catch(() => undefined);
    if (this.date()) this.dateValue.set(this.date()!);
    if (this.slotParam() && this.slotParam() !== 'OTHER') this.slot.set(this.slotParam()!);
    if (this.food()) {
      try { this.initialText.set((await this.api.getFood(Number(this.food()))).displayName); } catch { /* sin ficha: se escribe a mano */ }
    }
  }

  protected setDate(v: string): void { if (v) this.dateValue.set(v); }
  private async done(): Promise<void> { await this.router.navigate(['/hoy'], { queryParams: { date: this.dateValue() } }); this.ui.ok(`${SLOT_NAMES[this.slot()]}: apuntado.`); }
  protected async repeat(id: string): Promise<void> {
    this.repeating.set(true);
    try {
      await this.api.repeatMeal(id, this.dateValue(), this.slot());
      await this.done();
    } catch (e) { this.ui.error(errorMessage(e)); } finally { this.repeating.set(false); }
  }

  protected async logFav(id: string): Promise<void> {
    this.repeating.set(true);
    try {
      await this.api.raw('POST', `/meals/favorites/${id}/log`, { date: this.dateValue(), mealSlot: this.slot() });
      await this.done();
    } catch (e) { this.ui.error(errorMessage(e)); } finally { this.repeating.set(false); }
  }
  protected async delFav(id: string): Promise<void> {
    if (!await this.ui.confirm('¿Quitarla de tus favoritas? Lo que ya apuntaste no cambia.', 'Quitar')) return;
    try { await this.api.raw('DELETE', `/meals/favorites/${id}`); this.favs.update((f) => f.filter((x) => x.id !== id)); } catch (e) { this.ui.error(errorMessage(e)); }
  }

  /** Guarda de verdad (espera al servidor). Si falla, lanza el error y el recognizer conserva la propuesta. */
  protected readonly register = async (items: DraftItem[]): Promise<void> => {
    try {
      await this.api.createEntry({ id: this.entryId, date: this.dateValue(), mealSlot: this.slot(), items: items.map((d) => d.req) });
    } catch (e) { throw new Error(errorMessage(e)); }
    this.entryId = newUuid();
    await this.done();
  };
}
