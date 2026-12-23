import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { shiftDate, todayIso } from '../core/format';
import { Values } from '../core/photo';
import { Ui } from '../core/ui';
import { STATUS_TEXT, TStatus, WMeeting, WProject, WTask } from '../core/workspace';
import { PhotoSheet } from './photo-sheet';
import { Sheet } from './sheet';

export type WorkSheetId = 'elige' | 'tarea' | 'reunion' | 'proyecto' | 'foto';

/** Hojas de Trabajo: elegir, tarea, reunión, proyecto y lectura de documentos. Las usan Hoy, Tareas y Calendario. */
@Component({
  selector: 'app-work-sheets',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PhotoSheet, RouterLink, Sheet],
  template: `
    @switch (view()) {
      @case ('elige') {
        <app-sheet heading="¿Qué añadimos?" (closed)="closed.emit()">
          <div class="quick-grid">
            <button type="button" class="quick wide" (click)="view.set('foto')"><span aria-hidden="true">📸</span><span>Leer un documento o captura<small>Correo, pizarra, libreta o PDF</small></span></button>
            <button type="button" class="quick" (click)="view.set('tarea')"><span aria-hidden="true">✅</span><span>Tarea</span></button>
            <button type="button" class="quick" (click)="view.set('reunion')"><span aria-hidden="true">🗓️</span><span>Reunión</span></button>
            <a class="quick" routerLink="/trabajo/registrar" [queryParams]="date() ? { date: date() } : null"><span aria-hidden="true">📝</span><span>Nota</span></a>
            <button type="button" class="quick" (click)="view.set('proyecto')"><span aria-hidden="true">🗂️</span><span>Proyecto</span></button>
          </div>
        </app-sheet>
      }
      @case ('foto') { <app-photo-sheet kind="WORK" [save]="savePhoto" (saved)="saved.emit()" (closed)="closed.emit()" /> }
      @case ('proyecto') {
        <app-sheet [heading]="project() ? 'Proyecto' : 'Nuevo proyecto'" (closed)="closed.emit()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre del proyecto" [value]="pName()" (input)="pName.set($any($event.target).value)" placeholder="Formación, Visor externo…" /></label>
          <label class="field"><span>Resumen</span><textarea rows="5" maxlength="20000" aria-label="Resumen del proyecto" placeholder="De qué va, en qué punto está, a quién preguntar…" [value]="pSum()" (input)="pSum.set($any($event.target).value)"></textarea></label>
          @if (project(); as p) { <button type="button" class="link" [disabled]="busy()" (click)="archive(p)">{{ p.archived ? 'Reactivar proyecto' : 'Archivar proyecto' }}</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveProject()">{{ project() ? 'Guardar proyecto' : 'Crear proyecto' }}</button></div>
        </app-sheet>
      }
      @case ('reunion') {
        <app-sheet [heading]="meeting() ? 'Reunión' : 'Nueva reunión'" (closed)="closed.emit()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Título</span><input type="text" maxlength="160" aria-label="Título de la reunión" [value]="mTitle()" (input)="mTitle.set($any($event.target).value)" /></label>
          <div class="row">
            <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha de la reunión" [value]="mDate()" (change)="mDate.set($any($event.target).value)" /></label>
            <label class="field"><span>Hora</span><input type="time" aria-label="Hora de la reunión" [value]="mTime()" (change)="mTime.set($any($event.target).value)" /></label>
          </div>
          @if (projects().length) { <label class="field"><span>Proyecto</span><select aria-label="Proyecto de la reunión" (change)="mProject.set($any($event.target).value)"><option value="">Sin proyecto</option>@for (p of projects(); track p.id) { <option [value]="p.id" [selected]="p.id === mProject()">{{ p.name }}</option> }</select></label> }
          <label class="field"><span>Resumen</span><textarea rows="5" maxlength="20000" aria-label="Resumen de la reunión" placeholder="Escríbelo o pega aquí el de Granola u otra herramienta" [value]="mSum()" (input)="mSum.set($any($event.target).value)"></textarea></label>
          <label class="field"><span>Acuerdos</span><textarea rows="3" maxlength="2000" aria-label="Acuerdos" placeholder="Uno por línea: luego conviertes en tarea el que quieras" [value]="mAgree()" (input)="mAgree.set($any($event.target).value)"></textarea></label>
          <details [open]="!!(mPeople() || mNotes() || mDecide())"><summary>Más detalles</summary>
            <label class="field"><span>Participantes</span><input type="text" maxlength="300" aria-label="Participantes" [value]="mPeople()" (input)="mPeople.set($any($event.target).value)" /></label>
            <label class="field"><span>Notas</span><textarea rows="3" maxlength="2000" aria-label="Notas de la reunión" [value]="mNotes()" (input)="mNotes.set($any($event.target).value)"></textarea></label>
            <label class="field"><span>Decisiones</span><textarea rows="2" maxlength="2000" aria-label="Decisiones" [value]="mDecide()" (input)="mDecide.set($any($event.target).value)"></textarea></label>
          </details>
          @if (meeting(); as m) { <button type="button" class="link danger" (click)="delMeeting(m)">Borrar reunión</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveMeeting()">Guardar reunión</button></div>
        </app-sheet>
      }
      @case ('tarea') {
        <app-sheet [heading]="task() ? 'Tarea' : parent() ? 'Nueva subtarea' : 'Nueva tarea'" (closed)="closed.emit()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          @if (parent(); as p) { <p class="muted">Dentro de «{{ p.title }}».</p> }
          <label class="field"><span>Título</span><input type="text" maxlength="200" aria-label="Título de la tarea" [value]="tTitle()" (input)="tTitle.set($any($event.target).value)" /></label>
          <div class="field"><span>Para cuándo</span>
            <div class="chips"><button type="button" class="chip" [attr.aria-pressed]="tDue() === today" (click)="tDue.set(today)">Hoy</button><button type="button" class="chip" [attr.aria-pressed]="tDue() === tomorrow" (click)="tDue.set(tomorrow)">Mañana</button>
              <button type="button" class="chip" [attr.aria-pressed]="!tDue()" (click)="tDue.set('')">Sin fecha</button></div>
            <input type="date" aria-label="Fecha límite" [value]="tDue()" (change)="tDue.set($any($event.target).value)" /></div>
          @if (projects().length) {
            <div class="field"><span>Proyecto</span><div class="chips">@for (p of projects(); track p.id) { <button type="button" class="chip" [attr.aria-pressed]="tProject() === p.id" (click)="tProject.set(tProject() === p.id ? '' : p.id)">{{ p.name }}</button> }</div></div>
          }
          <div class="field"><span>Prioridad</span><div class="seg" role="group" aria-label="Prioridad"><button type="button" [attr.aria-pressed]="tPriority() === 'LOW'" (click)="tPriority.set('LOW')">Baja</button><button type="button" [attr.aria-pressed]="tPriority() === 'NORMAL'" (click)="tPriority.set('NORMAL')">Normal</button><button type="button" [attr.aria-pressed]="tPriority() === 'HIGH'" (click)="tPriority.set('HIGH')">Alta</button></div></div>
          <details [open]="!!task() && (tStatus() !== 'TODO' || tRec() !== 'NONE' || !!tDesc())"><summary>Más detalles</summary>
            <label class="field"><span>Estado</span><select aria-label="Estado de la tarea" (change)="tStatus.set($any($event.target).value)">@for (s of statuses; track s) { <option [value]="s" [selected]="tStatus() === s">{{ statusText[s] }}</option> }</select></label>
            @if (tStatus() === 'BLOCK') { <label class="field"><span>¿Qué la bloquea?</span><input type="text" maxlength="300" aria-label="Motivo del bloqueo" [value]="tBlock()" (input)="tBlock.set($any($event.target).value)" /></label> }
            <label class="field"><span>Se repite</span><select aria-label="Recurrencia" (change)="tRec.set($any($event.target).value)"><option value="NONE" [selected]="tRec() === 'NONE'">No se repite</option><option value="DAILY" [selected]="tRec() === 'DAILY'">Cada día</option><option value="WEEKLY" [selected]="tRec() === 'WEEKLY'">Cada semana</option><option value="MONTHLY" [selected]="tRec() === 'MONTHLY'">Cada mes</option></select></label>
            <label class="field"><span>Descripción</span><textarea rows="3" maxlength="1000" aria-label="Descripción de la tarea" [value]="tDesc()" (input)="tDesc.set($any($event.target).value)"></textarea></label>
          </details>
          @if (task(); as t) { <div class="between">@if (!t.parentId) { <button type="button" class="link" (click)="addSub(t)">Añadir subtarea</button> }<button type="button" class="link danger" (click)="delTask(t)">Borrar tarea</button></div> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveTask()">{{ task() ? 'Guardar cambios' : 'Añadir tarea' }}</button></div>
        </app-sheet>
      }
    }`,
})
export class WorkSheets implements OnInit {
  readonly start = input.required<WorkSheetId>();
  readonly editTask = input<WTask | null>(null); readonly editMeeting = input<WMeeting | null>(null); readonly editProject = input<WProject | null>(null);
  /** Día propuesto (calendario). */
  readonly date = input('');
  /** Proyecto propuesto (al añadir desde un proyecto abierto). */
  readonly inProject = input('');
  readonly closed = output<void>();
  readonly saved = output<void>();
  private readonly api = inject(Api); private readonly ui = inject(Ui);

  protected readonly view = signal<WorkSheetId>('elige');
  protected readonly today = todayIso(); protected readonly tomorrow = shiftDate(todayIso(), 1);
  protected readonly statuses: TStatus[] = ['TODO', 'DOING', 'BLOCK', 'DONE']; protected readonly statusText = STATUS_TEXT;
  protected readonly busy = signal(false); protected readonly error = signal('');
  private readonly allProjects = signal<WProject[]>([]);
  protected readonly projects = computed(() => this.allProjects().filter((p) => !p.archived || p.id === this.tProject() || p.id === this.mProject()));
  protected readonly task = signal<WTask | null>(null); protected readonly parent = signal<WTask | null>(null); protected readonly meeting = signal<WMeeting | null>(null); protected readonly project = signal<WProject | null>(null);
  protected readonly tTitle = signal(''); protected readonly tProject = signal(''); protected readonly tDue = signal(''); protected readonly tStatus = signal<TStatus>('TODO'); protected readonly tPriority = signal<'LOW' | 'NORMAL' | 'HIGH'>('NORMAL');
  protected readonly tBlock = signal(''); protected readonly tRec = signal('NONE'); protected readonly tDesc = signal('');
  protected readonly pName = signal(''); protected readonly pSum = signal(''); protected readonly mSum = signal('');
  protected readonly mTitle = signal(''); protected readonly mDate = signal(todayIso()); protected readonly mTime = signal(''); protected readonly mProject = signal(''); protected readonly mPeople = signal('');
  protected readonly mNotes = signal(''); protected readonly mAgree = signal(''); protected readonly mDecide = signal('');

  ngOnInit(): void {
    this.view.set(this.start());
    this.tProject.set(this.inProject()); this.mProject.set(this.inProject()); this.tDue.set(this.date()); if (this.date()) this.mDate.set(this.date());
    const t = this.editTask(); const m = this.editMeeting(); const p = this.editProject();
    if (t) {
      this.task.set(t); this.tTitle.set(t.title); this.tProject.set(t.projectId ?? ''); this.tDue.set(t.dueDate ?? ''); this.tStatus.set(t.status); this.tPriority.set(t.priority); this.tBlock.set(t.blockReason ?? ''); this.tRec.set(t.recurrence); this.tDesc.set(t.description ?? '');
    }
    if (m) {
      this.meeting.set(m); this.mTitle.set(m.title); this.mDate.set(m.date); this.mTime.set(m.time ?? ''); this.mProject.set(m.projectId ?? ''); this.mPeople.set(m.participants ?? ''); this.mNotes.set(m.notes ?? ''); this.mAgree.set(m.agreements ?? ''); this.mDecide.set(m.decisions ?? ''); this.mSum.set(m.summary ?? '');
    }
    if (p) { this.project.set(p); this.pName.set(p.name); this.pSum.set(p.summary ?? ''); }
    // Complemento: sin la lista de proyectos se puede guardar igual.
    this.api.workspace<WProject[]>('GET', '/projects', undefined, { state: 'all' }).then((l) => this.allProjects.set(l), () => undefined);
  }

  private async run(f: () => Promise<unknown>, done: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); this.ui.ok(done); this.saved.emit(); this.closed.emit(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected addSub(t: WTask): void {
    this.task.set(null); this.parent.set(t); this.tTitle.set(''); this.tDue.set(t.dueDate ?? ''); this.tStatus.set('TODO'); this.tRec.set('NONE'); this.tDesc.set(''); this.tBlock.set('');
  }
  protected async saveTask(): Promise<void> {
    if (!this.tTitle().trim()) { this.error.set('Escribe un título.'); return; }
    if (this.tStatus() === 'BLOCK' && !this.tBlock().trim()) { this.error.set('Indica qué bloquea la tarea.'); return; }
    const t = this.task();
    const body = { title: this.tTitle().trim(), projectId: this.tProject() || null, parentId: t?.parentId ?? this.parent()?.id ?? null, description: this.tDesc().trim() || null, status: this.tStatus(), priority: this.tPriority(),
      dueDate: this.tDue() || null, blockReason: this.tStatus() === 'BLOCK' ? this.tBlock().trim() : null, recurrence: this.tRec() };
    await this.run(() => (t ? this.api.workspace('PUT', `/tasks/${t.id}`, body) : this.api.workspace('POST', '/tasks', body)), 'Tarea guardada.');
  }
  protected async delTask(t: WTask): Promise<void> {
    if (await this.ui.confirm(`¿Borrar «${t.title}»?`)) await this.run(() => this.api.workspace('DELETE', `/tasks/${t.id}`), 'Tarea borrada.');
  }
  protected async saveMeeting(): Promise<void> {
    if (!this.mTitle().trim()) { this.error.set('Escribe un título.'); return; }
    const m = this.meeting();
    const body = { date: this.mDate(), time: this.mTime() || null, title: this.mTitle().trim(), projectId: this.mProject() || null, participants: this.mPeople().trim() || null, notes: this.mNotes().trim() || null, agreements: this.mAgree().trim() || null, decisions: this.mDecide().trim() || null, summary: this.mSum().trim() || null };
    await this.run(() => (m ? this.api.workspace('PUT', `/meetings/${m.id}`, body) : this.api.workspace('POST', '/meetings', body)), 'Reunión guardada.');
  }
  protected async delMeeting(m: WMeeting): Promise<void> {
    if (await this.ui.confirm(`¿Borrar la reunión «${m.title}»?`)) await this.run(() => this.api.workspace('DELETE', `/meetings/${m.id}`), 'Reunión borrada.');
  }
  protected async saveProject(): Promise<void> {
    if (!this.pName().trim()) { this.error.set('Escribe el nombre.'); return; }
    const p = this.project(); const body = { name: this.pName().trim(), description: p?.description ?? null, archived: p?.archived ?? false, summary: this.pSum().trim() || null };
    await this.run(() => (p ? this.api.workspace('PUT', `/projects/${p.id}`, body) : this.api.workspace('POST', '/projects', body)), p ? 'Proyecto guardado.' : 'Proyecto creado.');
  }
  protected async archive(p: WProject): Promise<void> {
    await this.run(() => this.api.workspace('PUT', `/projects/${p.id}`, { name: p.name, description: p.description, archived: !p.archived, summary: p.summary }), p.archived ? 'Proyecto reactivado.' : 'Proyecto archivado. Sus tareas se conservan.');
  }

  protected readonly savePhoto = (v: Values): Promise<unknown> => {
    const text = v['body'].trim();
    if (v['kind'] === 'NOTE') return this.api.createWorkEntry({ date: v['date'] || this.today, kind: 'NOTE', title: v['title'].slice(0, 200), body: text || v['title'] });
    if (v['kind'] === 'MEETING') return this.api.workspace('POST', '/meetings', { date: v['day'], time: v['time'] || null, title: v['title'], projectId: null, participants: null, notes: text || null, agreements: null, decisions: null });
    return this.api.workspace('POST', '/tasks', { title: v['title'], projectId: null, parentId: null, description: text || null, status: 'TODO', priority: v['priority'] || (v['kind'] === 'INCIDENT' ? 'HIGH' : 'NORMAL'), dueDate: v['date'] || null, blockReason: null, recurrence: 'NONE' });
  };
}
