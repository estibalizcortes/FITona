import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { shortDate, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { RECURRENCE_TEXT, WTask, projectColor } from '../core/workspace';
import { Icon } from './icon';

/** Una tarea: se completa con la casilla y se abre tocando el texto. */
@Component({
  selector: 'li[appTask]',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  host: { class: 'task', '[class.done]': 't().status === "DONE"', '[class.sub]': 'sub()' },
  template: `
    <button type="button" class="tick" role="checkbox" [attr.aria-checked]="t().status === 'DONE'" [attr.aria-label]="'Completar ' + t().title" [disabled]="busy()" (click)="toggled.emit()"><app-icon [d]="icons.check" /></button>
    <button type="button" class="open" (click)="opened.emit()">{{ t().title }}
      @if (t().projectName || when() || t().status !== 'TODO' || t().recurrence !== 'NONE') {
        <small>@if (t().projectName) { <span class="proj" [style.--p]="color()">{{ t().projectName }}</span> } @if (when()) { <span>{{ when() }}</span> } @if (t().status === 'DOING') { <span>En marcha</span> }
          @if (t().status === 'BLOCK') { <span class="stop">Bloqueada: {{ t().blockReason }}</span> } @if (t().recurrence !== 'NONE') { <span>{{ rec[t().recurrence] }}</span> }</small>
      }</button>
    @if (t().priority === 'HIGH' && t().status !== 'DONE') { <app-icon [d]="icons.flag" role="img" aria-label="Prioridad alta" /> }`,
})
export class TaskRow {
  readonly t = input.required<WTask>({ alias: 'appTask' });
  readonly sub = input(false); readonly busy = input(false); readonly hideDate = input(false);
  readonly toggled = output<void>(); readonly opened = output<void>();
  protected readonly icons = ICONS; protected readonly rec = RECURRENCE_TEXT;
  protected readonly color = computed(() => projectColor(this.t().projectId));
  protected readonly when = computed(() => { const d = this.t().dueDate; if (!d || this.hideDate() || this.t().status === 'DONE') return ''; return d < todayIso() ? `era para ${shortDate(d)}` : shortDate(d); });
}
