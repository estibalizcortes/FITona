import { ChangeDetectionStrategy, Component, OnInit, inject, input, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { newUuid } from '../core/identity';
import { SLOT_NAMES, slotForNow, todayIso } from '../core/format';
import { RecentMeal } from '../core/models';
import { DraftItem } from '../core/recognize';
import { MealRecognizer } from '../shared/meal-recognizer';

/** «Registrar comida»: fecha, tipo de comida y «¿Qué has comido?». Registrar guarda directamente y lleva a Hoy. */
@Component({
  selector: 'app-add-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MealRecognizer],
  template: `
    <section>
      <h1>Registrar comida</h1>
      <div class="row">
        <label class="field">
          <span>Comida</span>
          <select aria-label="Comida" [value]="slot()" (change)="slot.set($any($event.target).value)">
            @for (s of slots; track s[0]) { <option [value]="s[0]" [selected]="s[0] === slot()">{{ s[1] }}</option> }
          </select>
        </label>
        <label class="field">
          <span>Fecha</span>
          <input type="date" [value]="dateValue()" (change)="dateValue.set($any($event.target).value)" />
        </label>
      </div>
      <app-meal-recognizer [register]="register" [initialText]="initialText()" />
      @if (favs().length > 0) {
        <details class="card">
          <summary>⭐ Mis favoritas</summary>
          <ul class="items">
            @for (f of favs(); track f.id) {
              <li><span class="small"><strong>{{ f.name }}</strong></span>
                <span><button type="button" class="btn" [disabled]="repeating()" (click)="logFav(f.id)">Registrar</button> <button type="button" class="link danger" (click)="delFav(f.id)" [attr.aria-label]="'Quitar ' + f.name">Quitar</button></span></li>
            }
          </ul>
        </details>
      }
      @if (recent().length > 0) {
        <details class="card">
          <summary>🔁 Repetir una comida anterior</summary>
          <ul class="items">
            @for (r of recent(); track r.id) {
              <li><span class="small">{{ r.summary }}</span>
                <button type="button" class="btn" [disabled]="repeating()" (click)="repeat(r.id)">Repetir</button></li>
            }
          </ul>
        </details>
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

  protected readonly slot = signal(slotForNow());
  protected readonly dateValue = signal(todayIso());
  /** «Otra» solo se conserva para consultar registros antiguos. */
  protected readonly slots = Object.entries(SLOT_NAMES).filter(([k]) => k !== 'OTHER');
  protected readonly initialText = signal('');
  protected readonly recent = signal<RecentMeal[]>([]);
  protected readonly favs = signal<{ id: string; name: string }[]>([]);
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

  protected async repeat(id: string): Promise<void> {
    this.repeating.set(true);
    try {
      await this.api.repeatMeal(id, this.dateValue(), this.slot());
      await this.router.navigate(['/hoy'], { queryParams: { date: this.dateValue() } });
    } catch (e) { alert(errorMessage(e)); } finally { this.repeating.set(false); }
  }

  protected async logFav(id: string): Promise<void> {
    this.repeating.set(true);
    try {
      await this.api.raw('POST', `/meals/favorites/${id}/log`, { date: this.dateValue(), mealSlot: this.slot() });
      await this.router.navigate(['/hoy'], { queryParams: { date: this.dateValue() } });
    } catch (e) { alert(errorMessage(e)); } finally { this.repeating.set(false); }
  }
  protected async delFav(id: string): Promise<void> {
    try { await this.api.raw('DELETE', `/meals/favorites/${id}`); this.favs.update((f) => f.filter((x) => x.id !== id)); } catch (e) { alert(errorMessage(e)); }
  }

  /** Guarda de verdad (espera al servidor). Si falla, lanza el error y el recognizer conserva la propuesta. */
  protected readonly register = async (items: DraftItem[]): Promise<void> => {
    try {
      await this.api.createEntry({ id: this.entryId, date: this.dateValue(), mealSlot: this.slot(), items: items.map((d) => d.req) });
    } catch (e) { throw new Error(errorMessage(e)); }
    this.entryId = newUuid();
    await this.router.navigate(['/hoy'], { queryParams: { date: this.dateValue() } });
  };
}
