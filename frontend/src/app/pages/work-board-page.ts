import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { count, shiftDate, shortDate, todayIso } from '../core/format';
import { mondayOf } from '../core/insights';
import { urlSheet, urlTab } from '../core/tabs';
import { Ui } from '../core/ui';
import { WMeeting, WProject, WTask, agreementLines, groupByProject, groupTasks, projectColor, taskBody } from '../core/workspace';
import { Fiona } from '../shared/fiona';
import { TaskRow } from '../shared/task-row';
import { WorkSheetId, WorkSheets } from '../shared/work-sheets';

type Tab = 'tareas' | 'proyectos' | 'reuniones' | 'informe';

/** Trabajo: todas las tareas por cuándo tocan, proyectos, reuniones con acuerdos e informe semanal. Todo se guarda en tu cuenta. */
@Component({
  selector: 'app-work-board-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, TaskRow, WorkSheets],
  template: `
    <h1>{{ headings[tab()] }}</h1>
    <div class="chips" role="tablist">@for (t of tabs; track t[0]) { <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }</div>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (!loaded() && !error()) { <div class="skeleton" aria-label="Cargando"></div><div class="skeleton"></div> }
    @switch (tab()) {
      @case ('tareas') {
        <div class="seg" role="group" aria-label="Qué tareas ver">@for (f of filters; track f[0]) { <button type="button" [attr.aria-pressed]="scope() === f[0]" (click)="setScope(f[0])">{{ f[1] }}</button> }</div>
        @if (activeProjects().length) {
          <div class="chips scroll" role="group" aria-label="Filtrar por proyecto"><button type="button" class="chip" [attr.aria-pressed]="!projectFilter()" (click)="setProject('')">Todos</button>
            @for (p of activeProjects(); track p.id) { <button type="button" class="chip proj" [style.--p]="color(p.id)" [attr.aria-pressed]="projectFilter() === p.id" (click)="setProject(p.id)">{{ p.name }}</button> }</div>
        }
        @if (current(); as p) {
          <article class="card project" [style.--p]="color(p.id)">
            <div class="between"><h2>{{ p.name }}</h2><button type="button" class="link" (click)="project.set(p); sheet.set('proyecto')" [attr.aria-label]="'Editar proyecto ' + p.name">Editar</button></div>
            @if (p.summary) { <p class="pre">{{ p.summary }}</p> } @else { <p class="muted">Sin resumen todavía. Pulsa Editar para escribir o pegar uno.</p> }
            @if (projectMeetings().length) { <details><summary>{{ count(projectMeetings().length, 'reunión', 'reuniones') }}</summary><ul class="cats">@for (m of projectMeetings(); track m.id) { <li><button type="button" (click)="meeting.set(m); sheet.set('reunion')"><span>{{ m.title }}</span><small>{{ shortDate(m.date) }}</small></button></li> }</ul></details> }
            <button type="button" class="btn" (click)="reportOf(p.id)">Informe de este proyecto</button>
          </article>
        } @else {
          <div class="between view"><span class="muted small">Ordenar</span><div class="chips"><button type="button" class="chip" [attr.aria-pressed]="byProject()" (click)="byProject.set(true)">Por proyecto</button><button type="button" class="chip" [attr.aria-pressed]="!byProject()" (click)="byProject.set(false)">Por fecha</button></div></div>
        }
        @for (g of groups(); track g.title) {
          <div class="group-title"><h2 [class.proj]="!!g.id" [style.--p]="color(g.id ?? null)">{{ g.title }}</h2><span>{{ g.tasks.length }}</span></div>
          <ul class="task-list">@for (t of g.tasks; track t.id) { <li [appTask]="t" [sub]="!!t.parentId" [hideDate]="g.title === 'Hoy'" [busy]="busy()" (toggled)="toggleDone(t)" (opened)="edit(t)"></li> }</ul>
        } @empty { @if (loaded()) { <div class="empty"><app-fiona pose="resting" [size]="120" /><p>{{ scope() === 'done' ? 'Aquí aparecerán las tareas que completes.' : 'No hay tareas pendientes.' }}</p><button type="button" class="btn primary" (click)="sheet.set('tarea')">Añadir una tarea</button></div> } }
      }
      @case ('proyectos') {
        <ul class="projects">
          @for (p of projects(); track p.id) { <li><button type="button" class="folder" [class.off]="p.archived" [style.--p]="color(p.id)" (click)="openProject(p)"><strong>{{ p.name }}</strong><small>{{ p.archived ? 'Archivado' : count(p.openTasks, 'abierta', 'abiertas') + ', ' + count(p.doneTasks, 'hecha', 'hechas') }}</small></button>
            <button type="button" class="link" (click)="project.set(p); sheet.set('proyecto')" [attr.aria-label]="'Editar proyecto ' + p.name">Editar</button></li> }
        </ul>
        @if (loaded() && !projects().length) { <div class="empty"><p>Un proyecto reúne sus tareas y reuniones y les da un color.</p></div> }
        <div class="actions"><button type="button" class="btn primary" (click)="sheet.set('proyecto')">Nuevo proyecto</button></div>
        <label class="check"><input type="checkbox" [checked]="showArchived()" (change)="toggleArchived($any($event.target).checked)" /> <span>Mostrar archivados</span></label>
      }
      @case ('reuniones') {
        @for (m of meetings(); track m.id) {
          <article class="card meet">
            <button type="button" class="open" (click)="meeting.set(m); sheet.set('reunion')"><strong>{{ m.title }}</strong><small>{{ shortDate(m.date) }}{{ m.time ? ', ' + m.time : '' }}{{ m.projectName ? '. ' + m.projectName : '' }}{{ m.participants ? '. ' + m.participants : '' }}</small></button>
            @if (m.summary) { <details><summary>Resumen</summary><p class="pre">{{ m.summary }}</p></details> }
            @if (m.notes) { <p>{{ m.notes }}</p> }
            @if (m.decisions) { <p><strong>Decisiones:</strong> {{ m.decisions }}</p> }
            @for (a of lines(m.agreements); track $index) { <div class="agree"><span>{{ a }}</span>@if (isTask(m, a)) { <span class="chip-static">En tareas</span> } @else { <button type="button" class="link" [disabled]="busy()" (click)="toTask(m, a)" [attr.aria-label]="'Convertir en tarea: ' + a">Hacer tarea</button> }</div> }
          </article>
        } @empty { @if (loaded()) { <div class="empty"><app-fiona pose="working" [size]="120" /><p>Apunta los acuerdos de una reunión y conviértelos en tareas con un toque.</p></div> } }
        <div class="actions"><button type="button" class="btn primary" (click)="sheet.set('reunion')">Nueva reunión</button></div>
      }
      @case ('informe') {
        <p>Un resumen en texto de lo que has registrado: tareas, reuniones y notas. Se genera solo con tus datos y no pasa por ninguna IA.</p>
        <label class="field"><span>De qué proyecto</span><select aria-label="Proyecto del informe" (change)="rProject.set($any($event.target).value); report.set('')"><option value="">Todo el trabajo</option>@for (p of projects(); track p.id) { <option [value]="p.id" [selected]="p.id === rProject()">{{ p.name }}</option> }</select></label>
        <div class="row">
          <label class="field"><span>Desde</span><input type="date" aria-label="Informe desde" [value]="rFrom()" (change)="rFrom.set($any($event.target).value)" /></label>
          <label class="field"><span>Hasta</span><input type="date" aria-label="Informe hasta" [value]="rTo()" (change)="rTo.set($any($event.target).value)" /></label>
        </div>
        <button type="button" class="btn primary big" [disabled]="busy()" (click)="makeReport()">Generar informe</button>
        @if (report()) { <pre class="report">{{ report() }}</pre><div class="actions"><button type="button" class="btn" (click)="copyReport()">Copiar</button><button type="button" class="btn" (click)="downloadReport()">Descargar .txt</button></div> }
      }
    }
    @if (sheet(); as s) { <app-work-sheets [start]="s" [editTask]="task()" [editMeeting]="meeting()" [editProject]="project()" [inProject]="projectFilter()" (saved)="loadAll()" (closed)="close()" /> }
  `,
})
export class WorkBoardPage implements OnInit {
  protected readonly shortDate = shortDate; protected readonly count = count; protected readonly color = projectColor;
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  private readonly today = todayIso();
  protected readonly headings: Record<Tab, string> = { tareas: 'Tareas', proyectos: 'Proyectos', reuniones: 'Reuniones', informe: 'Informe' };
  protected readonly tabs: [Tab, string][] = [['tareas', 'Tareas'], ['proyectos', 'Proyectos'], ['reuniones', 'Reuniones'], ['informe', 'Informe']];
  protected readonly filters: [string, string][] = [['open', 'Pendientes'], ['done', 'Hechas']];
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly sheet = urlSheet<WorkSheetId>(this.sheetParam);
  protected readonly error = signal(''); protected readonly busy = signal(false); protected readonly loaded = signal(false);
  protected readonly scope = signal('open'); protected readonly projectFilter = signal('');
  protected readonly tasks = signal<WTask[]>([]); protected readonly projects = signal<WProject[]>([]); protected readonly meetings = signal<WMeeting[]>([]);
  protected readonly showArchived = signal(false); protected readonly report = signal('');
  protected readonly task = signal<WTask | null>(null); protected readonly meeting = signal<WMeeting | null>(null); protected readonly project = signal<WProject | null>(null);
  protected readonly rFrom = signal(shiftDate(todayIso(), -6)); protected readonly rTo = signal(todayIso());
  protected readonly activeProjects = computed(() => this.projects().filter((p) => !p.archived || p.id === this.projectFilter()));
  protected readonly groups = computed((): { id?: string; title: string; tasks: WTask[] }[] => this.byProject() && !this.projectFilter() ? groupByProject(this.tasks(), this.projects(), this.today)
    : groupTasks(this.tasks(), this.today, shiftDate(mondayOf(this.today), 6)));
  protected readonly byProject = signal(true); protected readonly rProject = signal('');
  /** Proyecto abierto: sus tareas llevan encima su resumen y sus reuniones. */
  protected readonly current = computed(() => this.projects().find((p) => p.id === this.projectFilter()) ?? null);
  protected readonly projectMeetings = computed(() => this.meetings().filter((m) => m.projectId === this.projectFilter()));
  protected lines(t: string | null): string[] { return agreementLines(t); }
  protected isTask(m: WMeeting, a: string): boolean { return this.fromMeetings().has(m.id + '|' + a); }
  private readonly fromMeetings = signal(new Set<string>());

  async ngOnInit(): Promise<void> { await this.loadAll(); }

  private async run(f: () => Promise<unknown>, done = '', undo?: () => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); if (done) this.ui.ok(done, undo); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const params: Record<string, string> = { scope: this.scope() };
      if (this.projectFilter()) params['project'] = this.projectFilter();
      const [t, p, m, all] = await Promise.all([this.api.workspace<WTask[]>('GET', '/tasks', undefined, params), this.api.workspace<WProject[]>('GET', '/projects', undefined, { state: this.showArchived() ? 'all' : 'active' }),
        this.api.workspace<WMeeting[]>('GET', '/meetings'), this.api.workspace<WTask[]>('GET', '/tasks', undefined, { scope: 'all' })]);
      this.tasks.set(t); this.projects.set(p); this.meetings.set(m); this.fromMeetings.set(new Set(all.filter((x) => x.meetingId).map((x) => x.meetingId + '|' + x.title))); this.loaded.set(true); this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected close(): void { this.sheet.set(null); this.task.set(null); this.meeting.set(null); this.project.set(null); }
  protected edit(t: WTask): void { this.task.set(t); this.sheet.set('tarea'); }
  protected setScope(s: string): void { this.scope.set(s); void this.loadAll(); }
  protected setProject(id: string): void { this.projectFilter.set(id); void this.loadAll(); }
  protected toggleArchived(v: boolean): void { this.showArchived.set(v); void this.loadAll(); }
  protected openProject(p: WProject): void { this.projectFilter.set(p.id); this.scope.set('open'); this.tab.set('tareas'); void this.loadAll(); }

  protected async toggleDone(t: WTask): Promise<void> {
    const status = t.status === 'DONE' ? 'TODO' : 'DONE';
    await this.run(async () => { await this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t, { status })); await this.loadAll(); }, status === 'DONE' ? 'Hecha.' : 'Vuelve a estar pendiente.',
      t.recurrence === 'NONE' ? () => void this.run(async () => { await this.api.workspace('PUT', `/tasks/${t.id}`, taskBody(t)); await this.loadAll(); }) : undefined);
  }
  protected async toTask(m: WMeeting, text: string): Promise<void> {
    await this.run(async () => { await this.api.workspace('POST', `/meetings/${m.id}/task`, { text, dueDate: null }); await this.loadAll(); }, `«${text}» ya es una tarea.`);
  }
  protected async makeReport(): Promise<void> {
    await this.run(async () => { this.report.set((await this.api.workspace<{ text: string }>('GET', '/report', undefined, { from: this.rFrom(), to: this.rTo(), ...(this.rProject() && { project: this.rProject() }) })).text); });
  }
  protected reportOf(id: string): void { this.rProject.set(id); this.rFrom.set(shiftDate(this.today, -29)); this.rTo.set(this.today); this.report.set(''); this.tab.set('informe'); void this.makeReport(); }
  protected async copyReport(): Promise<void> {
    try { await navigator.clipboard.writeText(this.report()); this.ui.ok('Informe copiado.'); } catch { this.error.set('No he podido copiar: selecciona el texto y cópialo a mano.'); }
  }
  protected downloadReport(): void {
    const url = URL.createObjectURL(new Blob([this.report()], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `informe-trabajo-${this.rTo()}.txt`; a.click(); URL.revokeObjectURL(url);
  }
}
