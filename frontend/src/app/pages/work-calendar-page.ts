import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { count, todayIso } from '../core/format';
import { WorkEntry } from '../core/models';
import { urlSheet } from '../core/tabs';
import { Ui } from '../core/ui';
import { longDate } from '../core/work';
import { WMeeting, WTask, taskBody } from '../core/workspace';
import { MonthGrid } from '../shared/month-grid';
import { TaskRow } from '../shared/task-row';
import { WorkEntryList } from '../shared/work-entry-list';
import { WorkSheetId, WorkSheets } from '../shared/work-sheets';

/** Calendario de Trabajo: tareas con fecha, reuniones y notas en el mismo mes. */
@Component({
  selector: 'app-work-calendar-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MonthGrid, RouterLink, TaskRow, WorkEntryList, WorkSheets],
  template: `
    <h1>Calendario</h1>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <app-month [month]="month()" (monthChange)="setMonth($event)" [marks]="marks()" [selected]="selected()" [describe]="describe" (chosen)="select($event)" />
    <p class="key"><i></i> reuniones y notas <i class="hollow"></i> tareas</p>
    <div class="between"><h2>{{ longDate(selected()) }}</h2><button type="button" class="btn" (click)="sheet.set('elige')">Añadir</button></div>
    @if (dayMeetings().length) {
      <ol class="hours">@for (m of dayMeetings(); track m.id) { <li><time>{{ m.time ?? '—' }}</time><div class="slot-in"><button type="button" (click)="meeting.set(m); sheet.set('reunion')">{{ m.title }}</button></div></li> }</ol>
    }
    @if (dayTasks().length) { <ul class="task-list">@for (t of dayTasks(); track t.id) { <li [appTask]="t" [hideDate]="true" [busy]="busy()" (toggled)="toggle(t)" (opened)="task.set(t); sheet.set('tarea')"></li> }</ul> }
    @if (dayEntries().length) { <app-work-entry-list [entries]="dayEntries()" /> }
    @if (!dayMeetings().length && !dayTasks().length && !dayEntries().length) { <p class="muted">No hay registros este día.</p> }
    <a class="btn" routerLink="/trabajo/registrar" [queryParams]="{ date: selected() }">Escribir una nota este día</a>
    @if (sheet(); as s) { <app-work-sheets [start]="s" [editTask]="task()" [editMeeting]="meeting()" [date]="selected()" (saved)="load()" (closed)="close()" /> }
  `,
})
export class WorkCalendarPage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  /** ?date=AAAA-MM-DD abre el calendario en ese día. */
  readonly dateParam = input<string | undefined>(undefined, { alias: 'date' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly sheet = urlSheet<WorkSheetId>(this.sheetParam);
  protected readonly selected = linkedSignal(() => { const d = this.dateParam(); return d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : todayIso(); });
  protected readonly month = linkedSignal(() => this.selected().slice(0, 7));
  private readonly counts = signal<Record<string, number>>({}); private readonly tasks = signal<WTask[]>([]); private readonly meetings = signal<WMeeting[]>([]);
  protected readonly dayEntries = signal<WorkEntry[]>([]);
  protected readonly task = signal<WTask | null>(null); protected readonly meeting = signal<WMeeting | null>(null);
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly longDate = longDate;
  protected readonly dayTasks = computed(() => this.tasks().filter((t) => t.dueDate === this.selected()));
  protected readonly dayMeetings = computed(() => this.meetings().filter((m) => m.date === this.selected()).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99')));
  protected readonly marks = computed(() => {
    const out: Record<string, string[]> = {};
    for (const d of new Set([...Object.keys(this.counts()).filter((k) => this.counts()[k]), ...this.meetings().map((m) => m.date)])) (out[d] ??= []).push('•');
    for (const d of new Set(this.tasks().filter((t) => t.status !== 'DONE' && t.dueDate).map((t) => t.dueDate!))) (out[d] ??= []).push('o');
    return out;
  });
  protected readonly describe = (iso: string): string =>
    [count(this.tasks().filter((t) => t.dueDate === iso).length, 'tarea', 'tareas'), count(this.meetings().filter((m) => m.date === iso).length, 'reunión', 'reuniones'), count(this.counts()[iso] ?? 0, 'nota', 'notas')].join(', ');

  async ngOnInit(): Promise<void> { await this.load(); }
  protected async load(): Promise<void> { await Promise.all([this.loadMonth(), this.loadDay(), this.loadBoard()]); }
  protected async setMonth(m: string): Promise<void> { this.month.set(m); await this.loadMonth(); }
  protected async select(iso: string): Promise<void> { this.selected.set(iso); await this.loadDay(); }
  protected close(): void { this.sheet.set(null); this.task.set(null); this.meeting.set(null); }
  protected async toggle(t: WTask): Promise<void> {
    this.busy.set(true);
    try { await this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t, { status: t.status === 'DONE' ? 'TODO' : 'DONE' })); await this.loadBoard(); } catch (e) { this.ui.error(errorMessage(e)); } finally { this.busy.set(false); }
  }
  private async loadBoard(): Promise<void> {
    try { const [t, m] = await Promise.all([this.api.workspace<WTask[]>('GET', '/tasks', undefined, { scope: 'all' }), this.api.workspace<WMeeting[]>('GET', '/meetings')]); this.tasks.set(t); this.meetings.set(m); } catch (e) { this.error.set(errorMessage(e)); }
  }
  private async loadMonth(): Promise<void> {
    try { this.counts.set(Object.fromEntries((await this.api.workCalendar(this.month())).map((d) => [d.date, d.count]))); } catch (e) { this.error.set(errorMessage(e)); }
  }
  private async loadDay(): Promise<void> {
    const iso = this.selected();
    try { const l = await this.api.workDay(iso); if (iso === this.selected()) this.dayEntries.set(l); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
