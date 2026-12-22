import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { urlTab } from '../core/tabs';
import { shiftDate, shortDate, todayIso } from '../core/format';
import { PRIORITY_TEXT, RECURRENCE_TEXT, STATUS_TEXT, TStatus, WMeeting, WProject, WTask, agreementLines, isOverdue } from '../core/workspace';

type Tab = 'tareas' | 'proyectos' | 'reuniones' | 'informe';

/** Trabajo: tareas, proyectos, reuniones con acuerdos e informe semanal. Todo se guarda en tu cuenta; nada va a servicios externos. */
@Component({
  selector: 'app-work-board-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="board">
      <h1>Tareas y proyectos</h1>
      <div class="chips" role="tablist">
        @for (t of tabs; track t[0]) { <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === t[0]" [class.on]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (ok()) { <p class="ok" role="status">{{ ok() }}</p> }
      @switch (tab()) {
        @case ('tareas') {
          <article class="card">
            <h2>{{ tId() ? 'Editar tarea' : 'Nueva tarea' }}</h2>
            <label class="field"><span>Título</span><input type="text" maxlength="200" aria-label="Título de la tarea" [value]="tTitle()" (input)="tTitle.set($any($event.target).value)" /></label>
            <div class="row">
              <label class="field"><span>Proyecto (opcional)</span><select aria-label="Proyecto de la tarea" (change)="tProject.set($any($event.target).value)"><option value="">Sin proyecto</option>@for (p of activeProjects(); track p.id) { <option [value]="p.id" [selected]="p.id === tProject()">{{ p.name }}</option> }</select></label>
              <label class="field"><span>Fecha límite (opcional)</span><input type="date" aria-label="Fecha límite" [value]="tDue()" (change)="tDue.set($any($event.target).value)" /></label>
            </div>
            @if (tId() || showMore()) {
              <div class="row">
                <label class="field"><span>Estado</span><select aria-label="Estado de la tarea" (change)="tStatus.set($any($event.target).value)">@for (s of statuses; track s) { <option [value]="s" [selected]="tStatus() === s">{{ statusText(s) }}</option> }</select></label>
                <label class="field"><span>Prioridad</span><select aria-label="Prioridad" (change)="tPriority.set($any($event.target).value)"><option value="HIGH" [selected]="tPriority() === 'HIGH'">Alta</option><option value="NORMAL" [selected]="tPriority() === 'NORMAL'">Normal</option><option value="LOW" [selected]="tPriority() === 'LOW'">Baja</option></select></label>
              </div>
              @if (tStatus() === 'BLOCK') { <label class="field"><span>¿Qué la bloquea?</span><input type="text" maxlength="300" aria-label="Motivo del bloqueo" [value]="tBlock()" (input)="tBlock.set($any($event.target).value)" /></label> }
              <label class="field"><span>Se repite</span><select aria-label="Recurrencia" (change)="tRec.set($any($event.target).value)"><option value="NONE" [selected]="tRec() === 'NONE'">No se repite</option><option value="DAILY" [selected]="tRec() === 'DAILY'">Cada día</option><option value="WEEKLY" [selected]="tRec() === 'WEEKLY'">Cada semana</option><option value="MONTHLY" [selected]="tRec() === 'MONTHLY'">Cada mes</option></select></label>
              <label class="field"><span>Descripción</span><input type="text" maxlength="1000" aria-label="Descripción de la tarea" [value]="tDesc()" (input)="tDesc.set($any($event.target).value)" /></label>
            } @else { <button type="button" class="link" (click)="showMore.set(true)">Más opciones (prioridad, estado, repetición…)</button> }
            <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="saveTask()">{{ tId() ? 'Guardar cambios' : 'Añadir tarea' }}</button>
              @if (tId()) { <button type="button" class="btn" (click)="resetTask()">Cancelar</button> }</div>
          </article>
          <div class="chips">@for (f of filters; track f[0]) { <button type="button" class="chip" [class.on]="scope() === f[0]" (click)="setScope(f[0])">{{ f[1] }}</button> }</div>
          <ul class="items">
            @for (t of tasks(); track t.id) {
              <li class="between"><div>
                  <label class="check"><input type="checkbox" [checked]="t.status === 'DONE'" [attr.aria-label]="'Completar ' + t.title" (change)="toggleDone(t)" /> <span [class.done]="t.status === 'DONE'"><strong>{{ t.parentId ? '↳ ' : '' }}{{ t.title }}</strong></span></label>
                  <div class="muted small">{{ statusText(t.status) }} · prioridad {{ priority(t.priority) }}{{ t.projectName ? ' · ' + t.projectName : '' }}{{ t.dueDate ? ' · límite: ' + shortDate(t.dueDate) : '' }}{{ overdue(t) ? ' · vencida' : '' }}{{ t.recurrence !== 'NONE' ? ' · ' + rec(t.recurrence) : '' }}</div>
                  @if (t.status === 'BLOCK') { <div class="small">Bloqueada: {{ t.blockReason }}</div> }</div>
                <span><button type="button" class="link" (click)="addSub(t)">+ subtarea</button> <button type="button" class="link" (click)="editTask(t)">Editar</button> <button type="button" class="link danger" (click)="delTask(t)" [attr.aria-label]="'Borrar ' + t.title">Borrar</button></span></li>
            } @empty { <li class="muted">No hay tareas aquí.</li> }
          </ul>
        }
        @case ('proyectos') {
          <article class="card">
            <h2>Nuevo proyecto</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre del proyecto" [value]="pName()" (input)="pName.set($any($event.target).value)" placeholder="SITUA2, Visor externo, Formación…" /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addProject()">Crear proyecto</button>
          </article>
          <ul class="items">
            @for (p of projects(); track p.id) {
              <li class="between"><div><strong>{{ p.name }}</strong> <span class="muted small">{{ p.archived ? '(archivado)' : '' }}</span><div class="small">{{ p.openTasks }} abiertas · {{ p.doneTasks }} completadas</div></div>
                <span><button type="button" class="link" (click)="openProject(p)">Ver tareas</button> <button type="button" class="link" (click)="archive(p)">{{ p.archived ? 'Reactivar' : 'Archivar' }}</button></span></li>
            } @empty { <li class="muted">Crea tu primer proyecto.</li> }
          </ul>
          <label class="check"><input type="checkbox" [checked]="showArchived()" (change)="toggleArchived($any($event.target).checked)" /> <span>Mostrar archivados</span></label>
        }
        @case ('reuniones') {
          <article class="card">
            <h2>Nueva reunión</h2>
            <label class="field"><span>Título</span><input type="text" maxlength="160" aria-label="Título de la reunión" [value]="mTitle()" (input)="mTitle.set($any($event.target).value)" /></label>
            <div class="row">
              <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha de la reunión" [value]="mDate()" (change)="mDate.set($any($event.target).value)" /></label>
              <label class="field"><span>Hora</span><input type="time" aria-label="Hora de la reunión" [value]="mTime()" (change)="mTime.set($any($event.target).value)" /></label>
            </div>
            <label class="field"><span>Proyecto</span><select aria-label="Proyecto de la reunión" (change)="mProject.set($any($event.target).value)"><option value="">Sin proyecto</option>@for (p of activeProjects(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></label>
            <label class="field"><span>Participantes</span><input type="text" maxlength="300" aria-label="Participantes" [value]="mPeople()" (input)="mPeople.set($any($event.target).value)" /></label>
            <label class="field"><span>Notas</span><input type="text" maxlength="2000" aria-label="Notas de la reunión" [value]="mNotes()" (input)="mNotes.set($any($event.target).value)" /></label>
            <label class="field"><span>Acuerdos (uno por línea)</span><textarea rows="3" maxlength="2000" aria-label="Acuerdos" [value]="mAgree()" (input)="mAgree.set($any($event.target).value)"></textarea></label>
            <label class="field"><span>Decisiones</span><input type="text" maxlength="2000" aria-label="Decisiones" [value]="mDecide()" (input)="mDecide.set($any($event.target).value)" /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addMeeting()">Guardar reunión</button>
          </article>
          @for (m of meetings(); track m.id) {
            <article class="card">
              <div class="between"><h2>{{ m.title }}</h2><button type="button" class="link danger" (click)="delMeeting(m)" [attr.aria-label]="'Borrar ' + m.title">Borrar</button></div>
              <p class="small">{{ shortDate(m.date) }} {{ m.time ?? '' }}{{ m.projectName ? ' · ' + m.projectName : '' }}{{ m.participants ? ' · ' + m.participants : '' }}</p>
              @if (m.notes) { <p class="small">{{ m.notes }}</p> }
              @for (a of lines(m.agreements); track a) { <div class="between small"><span>✔ {{ a }}</span><button type="button" class="link" [disabled]="busy()" (click)="toTask(m, a)">Convertir en tarea</button></div> }
              @if (m.decisions) { <p class="small"><strong>Decisiones:</strong> {{ m.decisions }}</p> }
            </article>
          } @empty { <p class="muted">Aún no hay reuniones.</p> }
        }
        @case ('informe') {
          <article class="card">
            <h2>Informe semanal</h2>
            <div class="row">
              <label class="field"><span>Desde</span><input type="date" aria-label="Informe desde" [value]="rFrom()" (change)="rFrom.set($any($event.target).value)" /></label>
              <label class="field"><span>Hasta</span><input type="date" aria-label="Informe hasta" [value]="rTo()" (change)="rTo.set($any($event.target).value)" /></label>
            </div>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="makeReport()">Generar informe</button>
            @if (report()) { <pre class="report">{{ report() }}</pre><div class="actions"><button type="button" class="btn" (click)="copyReport()">Copiar</button><button type="button" class="btn" (click)="downloadReport()">Descargar .txt</button></div> }
            <p class="muted small">Se genera en el servidor solo con tus registros. No se envía a ningún servicio de IA; si algún día se usa IA con notas de trabajo, pedirá un permiso específico.</p>
          </article>
        }
      }
    </section>
  `,
})
export class WorkBoardPage implements OnInit {
  protected readonly shortDate = shortDate;
  private readonly api = inject(Api);
  protected readonly today = todayIso();
  protected readonly statuses: TStatus[] = ['TODO', 'DOING', 'BLOCK', 'DONE'];
  protected readonly tabs: [Tab, string][] = [['tareas', 'Tareas'], ['proyectos', 'Proyectos'], ['reuniones', 'Reuniones'], ['informe', 'Informe']];
  protected readonly filters: [string, string][] = [['open', 'Abiertas'], ['today', 'Para hoy'], ['done', 'Completadas'], ['all', 'Todas']];
  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly error = signal(''); protected readonly ok = signal(''); protected readonly busy = signal(false);
  protected readonly scope = signal('open'); protected readonly projectFilter = signal('');
  protected readonly tasks = signal<WTask[]>([]); protected readonly projects = signal<WProject[]>([]); protected readonly meetings = signal<WMeeting[]>([]);
  protected readonly showArchived = signal(false); protected readonly showMore = signal(false);
  protected readonly tId = signal<string | null>(null); protected readonly tTitle = signal(''); protected readonly tProject = signal(''); protected readonly tDue = signal(''); protected readonly tStatus = signal<TStatus>('TODO');
  protected readonly tPriority = signal('NORMAL'); protected readonly tBlock = signal(''); protected readonly tRec = signal('NONE'); protected readonly tDesc = signal(''); protected readonly tParent = signal('');
  protected readonly pName = signal('');
  protected readonly mTitle = signal(''); protected readonly mDate = signal(todayIso()); protected readonly mTime = signal(''); protected readonly mProject = signal(''); protected readonly mPeople = signal('');
  protected readonly mNotes = signal(''); protected readonly mAgree = signal(''); protected readonly mDecide = signal('');
  protected readonly rFrom = signal(shiftDate(todayIso(), -6)); protected readonly rTo = signal(todayIso()); protected readonly report = signal('');
  protected readonly activeProjects = computed(() => this.projects().filter((p) => !p.archived));

  protected statusText(s: TStatus): string { return STATUS_TEXT[s]; }
  protected priority(p: 'LOW' | 'NORMAL' | 'HIGH'): string { return PRIORITY_TEXT[p].toLowerCase(); }
  protected rec(r: 'NONE' | 'DAILY' | 'WEEKLY' | 'MONTHLY'): string { return RECURRENCE_TEXT[r].toLowerCase(); }
  protected overdue(t: WTask): boolean { return isOverdue(t, this.today); }
  protected lines(t: string | null): string[] { return agreementLines(t); }

  async ngOnInit(): Promise<void> { await this.loadAll(); }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.ok.set('');
    try { await f(); if (done) this.ok.set(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const params: Record<string, string> = { scope: this.scope() };
      if (this.projectFilter()) params['project'] = this.projectFilter();
      const [t, p, m] = await Promise.all([this.api.workspace<WTask[]>('GET', '/tasks', undefined, params), this.api.workspace<WProject[]>('GET', '/projects', undefined, { state: this.showArchived() ? 'all' : 'active' }), this.api.workspace<WMeeting[]>('GET', '/meetings')]);
      this.tasks.set(t); this.projects.set(p); this.meetings.set(m);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected setScope(s: string): void { this.scope.set(s); void this.loadAll(); }
  protected toggleArchived(v: boolean): void { this.showArchived.set(v); void this.loadAll(); }
  protected openProject(p: WProject): void { this.projectFilter.set(p.id); this.scope.set('all'); this.tab.set('tareas'); void this.loadAll(); }

  protected resetTask(): void { this.tId.set(null); this.tTitle.set(''); this.tDue.set(''); this.tStatus.set('TODO'); this.tPriority.set('NORMAL'); this.tBlock.set(''); this.tRec.set('NONE'); this.tDesc.set(''); this.tParent.set(''); this.showMore.set(false); }
  protected editTask(t: WTask): void {
    this.tId.set(t.id); this.tTitle.set(t.title); this.tProject.set(t.projectId ?? ''); this.tDue.set(t.dueDate ?? ''); this.tStatus.set(t.status); this.tPriority.set(t.priority); this.tBlock.set(t.blockReason ?? '');
    this.tRec.set(t.recurrence); this.tDesc.set(t.description ?? ''); this.tParent.set(t.parentId ?? ''); window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  protected addSub(t: WTask): void { this.resetTask(); this.tParent.set(t.id); this.tProject.set(t.projectId ?? ''); this.tTitle.set(''); this.ok.set(`Subtarea de «${t.title}»: escribe el título y pulsa Añadir.`); window.scrollTo({ top: 0, behavior: 'smooth' }); }
  private body(over: Partial<{ status: TStatus }> = {}): Record<string, unknown> {
    return { title: this.tTitle().trim(), projectId: this.tProject() || null, parentId: this.tParent() || null, description: this.tDesc() || null, status: over.status ?? this.tStatus(), priority: this.tPriority(),
      dueDate: this.tDue() || null, blockReason: this.tBlock() || null, recurrence: this.tRec() };
  }
  protected async saveTask(): Promise<void> {
    if (!this.tTitle().trim()) { this.error.set('Escribe un título.'); return; }
    if (this.tStatus() === 'BLOCK' && !this.tBlock().trim()) { this.error.set('Indica qué bloquea la tarea.'); return; }
    await this.run(async () => { if (this.tId()) await this.api.workspace('PUT', `/tasks/${this.tId()}`, this.body()); else await this.api.workspace('POST', '/tasks', this.body()); this.resetTask(); await this.loadAll(); }, 'Tarea guardada.');
  }
  protected async toggleDone(t: WTask): Promise<void> {
    await this.run(async () => {
      await this.api.workspace('PUT', `/tasks/${t.id}`, { title: t.title, projectId: t.projectId, parentId: t.parentId, description: t.description, status: t.status === 'DONE' ? 'TODO' : 'DONE', priority: t.priority, dueDate: t.dueDate, blockReason: null, recurrence: t.recurrence });
      await this.loadAll();
    });
  }
  protected async delTask(t: WTask): Promise<void> {
    if (!confirm(`¿Borrar «${t.title}»?`)) return;
    await this.run(async () => { await this.api.workspace('DELETE', `/tasks/${t.id}`); await this.loadAll(); }, 'Tarea borrada.');
  }

  protected async addProject(): Promise<void> {
    if (!this.pName().trim()) { this.error.set('Escribe el nombre.'); return; }
    await this.run(async () => { await this.api.workspace('POST', '/projects', { name: this.pName().trim(), description: null, archived: false }); this.pName.set(''); await this.loadAll(); }, 'Proyecto creado.');
  }
  protected async archive(p: WProject): Promise<void> {
    await this.run(async () => { await this.api.workspace('PUT', `/projects/${p.id}`, { name: p.name, description: p.description, archived: !p.archived }); await this.loadAll(); });
  }

  protected async addMeeting(): Promise<void> {
    if (!this.mTitle().trim()) { this.error.set('Escribe un título.'); return; }
    await this.run(async () => {
      await this.api.workspace('POST', '/meetings', { date: this.mDate(), time: this.mTime() || null, title: this.mTitle().trim(), projectId: this.mProject() || null, participants: this.mPeople() || null, notes: this.mNotes() || null, agreements: this.mAgree() || null, decisions: this.mDecide() || null });
      this.mTitle.set(''); this.mNotes.set(''); this.mAgree.set(''); this.mDecide.set(''); await this.loadAll();
    }, 'Reunión guardada.');
  }
  protected async toTask(m: WMeeting, text: string): Promise<void> {
    await this.run(async () => { await this.api.workspace('POST', `/meetings/${m.id}/task`, { text, dueDate: null }); await this.loadAll(); }, `«${text}» ya es una tarea.`);
  }
  protected async delMeeting(m: WMeeting): Promise<void> {
    if (!confirm(`¿Borrar la reunión «${m.title}»?`)) return;
    await this.run(async () => { await this.api.workspace('DELETE', `/meetings/${m.id}`); await this.loadAll(); }, 'Reunión borrada.');
  }

  protected async makeReport(): Promise<void> {
    await this.run(async () => { this.report.set((await this.api.workspace<{ text: string }>('GET', '/report', undefined, { from: this.rFrom(), to: this.rTo() })).text); });
  }
  protected async copyReport(): Promise<void> {
    try { await navigator.clipboard.writeText(this.report()); this.ok.set('Informe copiado.'); } catch { this.error.set('No he podido copiar: selecciona el texto y cópialo a mano.'); }
  }
  protected downloadReport(): void {
    const url = URL.createObjectURL(new Blob([this.report()], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `informe-trabajo-${this.rTo()}.txt`; a.click(); URL.revokeObjectURL(url);
  }
}
