import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import { isoOf, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { monthLabel, shiftMonth } from '../core/money';
import { Icon } from './icon';

/** Calendario de un mes, igual en todos los módulos: cada día muestra hasta tres marcas y se elige con un toque. */
@Component({
  selector: 'app-month',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <div class="datebar">
      <button type="button" class="round" (click)="month.set(shift(month(), -1))" aria-label="Mes anterior"><app-icon [d]="icons.back" /></button>
      <div class="date"><strong>{{ label() }}</strong><input type="month" aria-label="Mes" [value]="month()" (change)="pick($any($event.target).value)" /></div>
      <button type="button" class="round" (click)="month.set(shift(month(), 1))" aria-label="Mes siguiente"><app-icon [d]="icons.next" /></button>
    </div>
    <div class="month-grid" role="group" [attr.aria-label]="label()">
      @for (w of ['L', 'M', 'X', 'J', 'V', 'S', 'D']; track w) { <span class="head" aria-hidden="true">{{ w }}</span> }
      @for (c of cells(); track $index) {
        @if (c) {
          <button type="button" [class.today]="c.iso === today" [class.sel]="c.iso === selected()" [attr.aria-pressed]="c.iso === selected()" [attr.aria-label]="c.day + ', ' + describe()(c.iso)" (click)="chosen.emit(c.iso)">
            <b>{{ c.day }}</b><span aria-hidden="true">@for (m of c.marks; track $index) { <i [class.hollow]="m === 'o'" [class.glyph]="m.length > 1 || m === '✕' || m === '◐'">{{ m === '•' || m === 'o' ? '' : m }}</i> }</span></button>
        } @else { <span></span> }
      }
    </div>`,
})
export class MonthGrid {
  readonly month = model.required<string>();
  readonly selected = input<string>('');
  /** Marcas por día: «•» hecho, «o» pendiente o un símbolo. */
  readonly marks = input<Record<string, string[]>>({});
  readonly describe = input<(iso: string) => string>(() => '');
  readonly chosen = output<string>();
  protected readonly today = todayIso(); protected readonly icons = ICONS; protected readonly shift = shiftMonth;
  protected readonly label = computed(() => monthLabel(this.month()));
  protected readonly cells = computed(() => {
    const [y, m] = this.month().split('-').map(Number);
    const days = Array.from({ length: new Date(y, m, 0).getDate() }, (_, i) => { const iso = isoOf(new Date(y, m - 1, i + 1)); return { day: i + 1, iso, marks: (this.marks()[iso] ?? []).slice(0, 3) }; });
    return [...Array.from({ length: (new Date(y, m - 1, 1).getDay() + 6) % 7 }, () => null), ...days];
  });
  protected pick(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) this.month.set(v); }
}
