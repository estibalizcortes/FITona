import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { count, shiftDate, shortDate, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { quickTask } from '../core/insights';
import { WorkEntry } from '../core/models';
import { urlSheet } from '../core/tabs';
import { Ui } from '../core/ui';
import { WMeeting, WTask, taskBody } from '../core/workspace';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { TaskRow } from '../shared/task-row';
import { WorkEntryList } from '../shared/work-entry-list';
import { WorkSheetId, WorkSheets } from '../shared/work-sheets';

/** Trabajo, hoy: apuntar en una línea, las reuniones por hora, lo que toca y lo que quedó de otros días. */
@Component({
  selector: 'app-work-today-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, Icon, RouterLink, TaskRow, WorkEntryList, WorkSheets],
  template: `
    <app-hero [heading]="dayName" pose="working">
      @if (loaded()) { <p>{{ headline() }}</p> }
    </app-hero>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    <form class="capture" (submit)="capture($event)"><input type="text" maxlength="200" aria-label="Apuntar una tarea" placeholder="Llamar a Marta mañana" enterkeyhint="done" autocomplete="off" [value]="text()" (input)="text.set($any($event.target).value)" />
      <button type="submit" aria-label="Añadir tarea" [disabled]="!text().trim() || busy()"><app-icon [d]="icons.plus" /></button></form>
    <p class="capture-help">{{ preview() || 'Termina con «mañana» o «el viernes» y le pongo la fecha. Con «!» va con prioridad.' }}</p>

    @if (!loaded() && !error()) { <div class="skeleton" aria-label="Cargando"></div><div class="skeleton"></div> }
    @if (loaded()) {
      @if (meetings().length) {
        <h2>Reuniones</h2>
        <ol class="hours">
          @for (m of meetings(); track m.id) { <li [class.past]="!!m.time && m.time < now"><time>{{ m.time ?? '—' }}</time><div class="slot-in"><button type="button" (click)="meeting.set(m); sheet.set('reunion')">{{ m.title }}@if (m.participants) { <small>{{ m.participants }}</small> }</button></div></li> }
        </ol>
      }
      @if (late().length) {
        <div class="group-title"><h2>De días anteriores</h2><button type="button" class="link" [disabled]="busy()" (click)="allToday()">Pasar a hoy</button></div>
        <ul class="task-list">@for (t of late(); track t.id) { <li [appTask]="t" [busy]="busy()" (toggled)="toggle(t)" (opened)="edit(t)"></li> }</ul>
      }
      <div class="group-title"><h2>Para hoy</h2>@if (doneToday()) { <span>{{ count(doneToday(), 'hecha', 'hechas') }}</span> }</div>
      @if (due().length) { <ul class="task-list">@for (t of due(); track t.id) { <li [appTask]="t" [hideDate]="true" [busy]="busy()" (toggled)="toggle(t)" (opened)="edit(t)"></li> }</ul> }
      @else { <p class="muted">{{ doneToday() ? 'Todo lo de hoy está hecho.' : 'Nada con fecha de hoy.' }}@if (undated().length) { Puedes empezar por algo de lo que no tiene fecha:}</p>
        @if (undated().length) { <ul class="task-list">@for (t of undated(); track t.id) { <li [appTask]="t" [busy]="busy()" (toggled)="toggle(t)" (opened)="edit(t)"></li> }</ul> } }
      @if (blocked().length) { <h2>Esperando algo</h2><ul class="task-list">@for (t of blocked(); track t.id) { <li [appTask]="t" [busy]="busy()" (toggled)="toggle(t)" (opened)="edit(t)"></li> }</ul> }
      @if (soon().length) {
        <h2>Lo siguiente</h2>
        <ul class="group">@for (s of soon(); track s.id) { <li><span class="blob" aria-hidden="true">{{ s.meeting ? '🗓️' : '✅' }}</span><button type="button" class="open" (click)="s.meeting ? openMeeting(s.meeting) : edit(s.task!)">{{ s.title }}<small>{{ upper(day(s.date)) }}{{ s.meeting?.time ? ', ' + s.meeting!.time : '' }}</small></button></li> }</ul>
      }
      <div class="group-title"><h2>Notas de hoy</h2><a class="link" routerLink="/trabajo/registrar">Escribir</a></div>
      @if (entries().length) { <app-work-entry-list [entries]="entries()" /> } @else { <p class="muted">Aún no has escrito nada hoy.</p> }
    }
    @if (sheet(); as s) { <app-work-sheets [start]="s" [editTask]="task()" [editMeeting]="meeting()" (saved)="load()" (closed)="close()" /> }
  `,
})
export class WorkTodayPage implements OnInit {
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly sheet = urlSheet<WorkSheetId>(this.sheetParam);
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly icons = ICONS; protected readonly count = count; protected readonly today = todayIso();
  protected readonly now = new Date().toTimeString().slice(0, 5);
  protected readonly dayName = this.upper(new Date().toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }));
  protected readonly tasks = signal<WTask[]>([]); private readonly allMeetings = signal<WMeeting[]>([]); protected readonly entries = signal<WorkEntry[]>([]);
  protected readonly loaded = signal(false); protected readonly error = signal(''); protected readonly busy = signal(false); protected readonly text = signal('');
  protected readonly task = signal<WTask | null>(null); protected readonly meeting = signal<WMeeting | null>(null);

  private readonly open = computed(() => this.tasks().filter((t) => t.status !== 'DONE'));
  protected readonly blocked = computed(() => this.open().filter((t) => t.status === 'BLOCK'));
  private readonly free = computed(() => this.open().filter((t) => t.status !== 'BLOCK'));
  protected readonly late = computed(() => this.free().filter((t) => t.dueDate && t.dueDate < this.today).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)));
  protected readonly due = computed(() => this.free().filter((t) => t.dueDate === this.today).sort((a, b) => Number(b.priority === 'HIGH') - Number(a.priority === 'HIGH')));
  protected readonly undated = computed(() => this.free().filter((t) => !t.dueDate && !t.parentId).sort((a, b) => Number(b.priority === 'HIGH') - Number(a.priority === 'HIGH')).slice(0, 3));
  protected readonly doneToday = computed(() => this.tasks().filter((t) => t.status === 'DONE' && t.completedOn === this.today).length);
  protected readonly meetings = computed(() => this.allMeetings().filter((m) => m.date === this.today).sort((a, b) => (a.time ?? '99').localeCompare(b.time ?? '99')));
  protected readonly soon = computed(() => {
    const to = shiftDate(this.today, 7);
    return [...this.free().filter((t) => t.dueDate && t.dueDate > this.today && t.dueDate <= to).map((t) => ({ id: t.id, date: t.dueDate!, title: t.title, task: t as WTask | null, meeting: null as WMeeting | null })),
      ...this.allMeetings().filter((m) => m.date > this.today && m.date <= to).map((m) => ({ id: m.id, date: m.date, title: m.title, task: null as WTask | null, meeting: m as WMeeting | null }))]
      .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 4);
  });
  protected readonly headline = computed(() => {
    const m = this.meetings().filter((x) => !x.time || x.time >= this.now);
    const parts = [this.due().length ? count(this.due().length, 'tarea', 'tareas') : '', m.length ? count(m.length, 'reunión', 'reuniones') : ''].filter(Boolean);
    if (!parts.length) return 'Día despejado.';
    return `Te ${this.due().length + m.length === 1 ? 'queda' : 'quedan'} ${parts.join(' y ')}${m[0]?.time ? `. La próxima, a las ${m[0].time}` : ''}.`;
  });
  /** Lo que se va a guardar, antes de guardarlo. */
  protected readonly preview = computed(() => {
    const q = quickTask(this.text(), this.today);
    return q.dueDate || q.priority === 'HIGH' ? `«${q.title}»${q.dueDate ? ` para ${this.day(q.dueDate)}` : ''}${q.priority === 'HIGH' ? ', con prioridad' : ''}` : '';
  });
  protected day(iso: string): string { const w = shortDate(iso); return /^(hoy|ayer|mañana)$/.test(w) ? w : 'el ' + new Date(iso + 'T12:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' }); }
  protected upper(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1).replace(',', ''); }

  async ngOnInit(): Promise<void> { await this.load(); }
  protected async load(): Promise<void> {
    try {
      const [t, m, e] = await Promise.all([this.api.workspace<WTask[]>('GET', '/tasks', undefined, { scope: 'all' }), this.api.workspace<WMeeting[]>('GET', '/meetings'), this.api.workDay(this.today)]);
      this.tasks.set(t); this.allMeetings.set(m); this.entries.set(e); this.loaded.set(true); this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  private async run(f: () => Promise<unknown>): Promise<boolean> {
    if (this.busy()) return false;
    this.busy.set(true);
    try { await f(); await this.load(); return true; } catch (e) { this.ui.error(errorMessage(e)); return false; } finally { this.busy.set(false); }
  }
  protected close(): void { this.sheet.set(null); this.task.set(null); this.meeting.set(null); }
  protected edit(t: WTask): void { this.task.set(t); this.sheet.set('tarea'); }
  protected openMeeting(m: WMeeting): void { this.meeting.set(m); this.sheet.set('reunion'); }

  protected async capture(ev: Event): Promise<void> {
    ev.preventDefault();
    const q = quickTask(this.text(), this.today);
    if (!q.title) return;
    // Sin fecha escrita se queda en hoy: es la pantalla de hoy.
    const dueDate = q.dueDate ?? this.today;
    if (await this.run(() => this.api.workspace('POST', '/tasks', { title: q.title, projectId: null, parentId: null, description: null, status: 'TODO', priority: q.priority, dueDate, blockReason: null, recurrence: 'NONE' }))) { this.text.set(''); this.ui.ok(`Apuntada para ${this.day(dueDate)}.`); }
  }
  protected async toggle(t: WTask): Promise<void> {
    const status = t.status === 'DONE' ? 'TODO' : 'DONE';
    if (await this.run(() => this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t, { status }))) && status === 'DONE' && t.recurrence === 'NONE') this.ui.ok('Hecha.', () => void this.run(() => this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t))));
  }
  protected async allToday(): Promise<void> {
    const l = this.late();
    if (await this.run(async () => { for (const t of l) await this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t, { dueDate: this.today })); }))
      this.ui.ok(`${count(l.length, 'tarea pasada', 'tareas pasadas')} a hoy.`, () => void this.run(async () => { for (const t of l) await this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t)); }));
  }
}
