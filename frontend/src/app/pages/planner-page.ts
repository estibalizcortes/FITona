import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { CalItem, Entry, Habit, Priority, addDays, buildWeek, priorities, weekOf } from '../core/atlas';
import { todayIso } from '../core/format';
import { MODULE_ICONS, MODULE_NAMES } from '../core/global';
import { PRIORITY_TEXT, WTask } from '../core/workspace';

/** Agenda semanal única: calendario de todos los módulos, tareas (con su recurrencia) y hábitos. */
@Component({
  selector: 'app-planner-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <h1>Agenda</h1>
      <div class="datebar">
        <button type="button" class="icon-btn" (click)="shift(-7)" aria-label="Semana anterior">‹</button>
        <div class="date"><strong>{{ day(days()[0]) }} – {{ day(days()[6]) }}</strong></div>
        <button type="button" class="icon-btn" (click)="shift(7)" aria-label="Semana siguiente">›</button>
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (habitStats().total) { <p class="muted small">Hábitos de la semana: {{ habitStats().done }} de {{ habitStats().total }} hechos.</p> }
      @if (urgent().length) {
        <article class="card">
          <h2>Prioridades</h2>
          <ul class="items">@for (t of urgent(); track t.id) { <li><a routerLink="/trabajo/tareas">{{ t.title }}</a> <span class="muted small">{{ t.overdue ? 'Vencida el ' + day(t.due!) : 'Prioridad alta' }}</span></li> }</ul>
        </article>
      }
      @for (d of week(); track d.date) {
        <article class="card agenda-day" [class.today]="d.date === today" [class.free]="!d.entries.length">
          <h2>{{ day(d.date) }}</h2>
          <ul class="items">
            @for (e of d.entries; track e.type + e.id) {
              <li>
                @if (e.type !== 'event') {
                  <input type="checkbox" [checked]="e.done" [disabled]="busy() || (e.type === 'habit' && d.date > today)" (change)="toggle(e, d.date, $any($event.target).checked)" [attr.aria-label]="'Hecho: ' + e.title" />
                }
                <span class="grow" [class.done]="e.done">{{ icon(e.module) }} <a [routerLink]="e.route">{{ e.title }}</a>
                  <span class="muted small">{{ e.kind }}{{ e.time ? ' · ' + e.time : '' }}{{ e.recurring && e.type === 'task' ? ' · 🔁' : '' }}{{ e.priority === 'HIGH' ? ' · ❗ Alta' : '' }}</span></span>
              </li>
            } @empty { <li class="muted">Libre</li> }
          </ul>
        </article>
      }
      <article class="card">
        <h2>Nuevo hábito</h2>
        <label class="field"><span>Qué quieres hacer</span><input type="text" maxlength="120" [value]="title()" (input)="title.set($any($event.target).value)" /></label>
        <div class="row">
          <label class="field"><span>Módulo</span><select (change)="module.set($any($event.target).value)">@for (m of modules; track m[0]) { <option [value]="m[0]" [selected]="m[0] === module()">{{ m[1] }}</option> }</select></label>
          <label class="field"><span>Prioridad</span><select (change)="priority.set($any($event.target).value)">@for (p of prios; track p) { <option [value]="p" [selected]="p === priority()">{{ prioText[p] }}</option> }</select></label>
        </div>
        <div class="weekdays" role="group" aria-label="Días de la semana">
          @for (l of letters; track $index) { <button type="button" class="chip" [attr.aria-pressed]="mask()[$index] === '1'" (click)="flip($index)">{{ l }}</button> }
        </div>
        <div class="actions"><button type="button" class="btn primary" [disabled]="busy() || !title().trim() || mask() === '0000000'" (click)="create()">Añadir hábito</button>
          <a class="btn" routerLink="/trabajo/tareas">Nueva tarea</a></div>
        <ul class="items">@for (h of habits(); track h.id) { <li class="between"><span>{{ icon(h.module) }} {{ h.title }}</span><button type="button" class="icon-btn" (click)="remove(h)" [attr.aria-label]="'Borrar hábito ' + h.title">🗑</button></li> }</ul>
      </article>
    </section>
  `,
})
export class PlannerPage {
  private readonly api = inject(Api);
  protected readonly today = todayIso();
  protected readonly modules = Object.entries(MODULE_NAMES);
  protected readonly prios: Priority[] = ['LOW', 'NORMAL', 'HIGH'];
  protected readonly prioText = PRIORITY_TEXT;
  protected readonly letters = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  protected readonly days = signal(weekOf(todayIso()));
  private readonly events = signal<CalItem[]>([]);
  private readonly tasks = signal<WTask[]>([]);
  protected readonly habits = signal<Habit[]>([]);
  protected readonly week = computed(() => buildWeek(this.days(), this.events(), this.tasks(), this.habits()));
  protected readonly urgent = computed(() => priorities(this.tasks(), this.today));
  protected readonly habitStats = computed(() => {
    const all = this.week().flatMap((d) => d.entries).filter((e) => e.type === 'habit');
    return { total: all.length, done: all.filter((e) => e.done).length };
  });
  protected readonly title = signal(''); protected readonly module = signal('care'); protected readonly priority = signal<Priority>('NORMAL'); protected readonly mask = signal('1111111');
  protected readonly error = signal(''); protected readonly busy = signal(false);

  constructor() { void this.load(); }

  protected day(iso: string): string {
    const t = new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  protected icon(m: string): string { return MODULE_ICONS[m] ?? '•'; }
  protected shift(n: number): void { this.days.set(weekOf(addDays(this.days()[0], n))); void this.load(); }
  protected flip(i: number): void { this.mask.update((m) => m.slice(0, i) + (m[i] === '1' ? '0' : '1') + m.slice(i + 1)); }

  protected async toggle(e: Entry, date: string, done: boolean): Promise<void> {
    await this.run(async () => {
      if (e.type === 'habit') { await this.api.raw('PUT', `/habits/${e.id}/log`, { date, done }); return; }
      const t = this.tasks().find((x) => x.id === e.id);
      if (!t) return;
      // Misma petición que la pantalla de tareas: el servidor crea la siguiente si es recurrente.
      const { title, projectId, parentId, description, priority, dueDate, recurrence } = t;
      await this.api.raw('PUT', `/workspace/tasks/${t.id}`, { title, projectId, parentId, description, priority, dueDate, recurrence, blockReason: null, status: done ? 'DONE' : 'TODO' });
    });
  }
  protected async create(): Promise<void> {
    await this.run(async () => {
      await this.api.raw('POST', '/habits', { title: this.title().trim(), module: this.module(), days: this.mask(), priority: this.priority() });
      this.title.set('');
    });
  }
  protected async remove(h: Habit): Promise<void> {
    if (!confirm(`¿Borrar el hábito «${h.title}» y sus marcas?`)) return;
    await this.run(() => this.api.raw('DELETE', `/habits/${h.id}`));
  }

  private async run(f: () => Promise<unknown>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    let failed = '';
    try { await f(); } catch (e) { failed = errorMessage(e); }
    await this.load();
    if (failed) this.error.set(failed);
    this.busy.set(false);
  }
  /** Cada fuente falla por separado: lo que sí responde se muestra. */
  private async load(): Promise<void> {
    const [from, to] = [this.days()[0], this.days()[6]];
    this.error.set('');
    const [ev, ta, ha] = await Promise.allSettled([
      this.api.raw<CalItem[]>('GET', '/calendar', undefined, { from, to }),
      this.api.raw<WTask[]>('GET', '/workspace/tasks', undefined, { scope: 'all' }),
      this.api.raw<Habit[]>('GET', '/habits', undefined, { from, to }),
    ]);
    if (from !== this.days()[0]) return;
    if (ev.status === 'fulfilled') this.events.set(ev.value); else this.error.set(errorMessage(ev.reason));
    if (ta.status === 'fulfilled') this.tasks.set(ta.value); else this.error.set(errorMessage(ta.reason));
    if (ha.status === 'fulfilled') this.habits.set(ha.value); else this.error.set(errorMessage(ha.reason));
  }
}
