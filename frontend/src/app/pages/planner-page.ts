import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { CalItem, Entry, Habit, Priority, addDays, buildWeek, priorities, weekOf } from '../core/atlas';
import { shortDate, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';
import { MODULE_ICONS, MODULE_NAMES, itemLink, itemTitle } from '../core/global';
import { PRIORITY_TEXT, WTask } from '../core/workspace';

/** Agenda semanal única: calendario de todos los módulos, tareas (con su recurrencia) y hábitos. */
@Component({
  selector: 'app-planner-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, Sheet],
  template: `
    <section>
      <div class="between head"><h1>Agenda</h1><button type="button" class="btn primary" (click)="adding.set(true)">Hábitos</button></div>
      <div class="datebar">
        <button type="button" class="ghost" (click)="shift(-7)" aria-label="Semana anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ short(days()[0]) }} a {{ short(days()[6]) }}</strong></div>
        <button type="button" class="ghost" (click)="shift(7)" aria-label="Semana siguiente"><app-icon [d]="icons.next" /></button>
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (urgent().length) {
        <h2>No lo pierdas de vista</h2>
        <ul class="group">@for (t of urgent(); track t.id) { <li><span class="blob" aria-hidden="true">💼</span><a class="open" routerLink="/trabajo/tareas"><span>{{ t.title }}</span><small>{{ t.overdue ? 'Era para el ' + short(t.due!) : 'Prioridad alta' }}</small></a><app-icon [d]="icons.next" /></li> }</ul>
      }
      @for (d of week(); track d.date) {
        <div class="group-title" [class.free]="!d.entries.length"><h2>{{ d.date === today ? 'Hoy' : day(d.date) }}</h2><span>{{ d.entries.length ? (d.date === today ? day(d.date) : '') : 'Libre' }}</span></div>
        @if (d.entries.length) {
          <ul class="group" [class.now]="d.date === today">
            @for (e of d.entries; track e.type + e.id) {
              <li>
                @if (e.type === 'event') { <span class="blob" aria-hidden="true">{{ icon(e.module) }}</span> }
                @else { <button type="button" class="tick" role="checkbox" [attr.aria-checked]="e.done" [disabled]="busy() || (e.type === 'habit' && d.date > today)" (click)="toggle(e, d.date, !e.done)" [attr.aria-label]="'Hecho: ' + e.title"><app-icon [d]="icons.check" /></button> }
                <a class="open" [class.done]="e.done" [routerLink]="link(e)[0]" [queryParams]="link(e)[1]"><span>{{ itemTitle(e) }}</span><small>{{ e.kind }}{{ e.recurring && e.type === 'task' ? ', se repite' : '' }}{{ e.priority === 'HIGH' ? ', prioridad alta' : '' }}</small></a>
                @if (e.time) { <span class="side">{{ e.time }}</span> }
              </li>
            }
          </ul>
        }
      }
      <div class="actions"><a class="btn" routerLink="/buscar" [queryParams]="{ tab: 'calendario' }">Ver más adelante</a></div>
    </section>
    @if (adding()) {
      <app-sheet heading="Hábitos" (closed)="adding.set(false)">
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <label class="field"><span>Qué quieres hacer</span><input type="text" maxlength="120" placeholder="Leer un rato" [value]="title()" (input)="title.set($any($event.target).value)" /></label>
        <div class="field"><span>Qué días</span><div class="weekdays" role="group" aria-label="Días de la semana">
          @for (l of letters; track $index) { <button type="button" class="chip" [attr.aria-pressed]="mask()[$index] === '1'" (click)="flip($index)" [attr.aria-label]="dayNames[$index]">{{ l }}</button> }
        </div></div>
        <div class="field"><span>De qué va</span><div class="chips scroll" role="group" aria-label="Módulo">@for (m of modules; track m[0]) { <button type="button" class="chip" [attr.aria-pressed]="m[0] === module()" (click)="module.set(m[0])">{{ icon(m[0]) }} {{ m[1] }}</button> }</div></div>
        <div class="field"><span>Prioridad</span><div class="seg" role="group" aria-label="Prioridad">@for (p of prios; track p) { <button type="button" [attr.aria-pressed]="p === priority()" (click)="priority.set(p)">{{ prioText[p] }}</button> }</div></div>
        @if (habits().length) {
          <h3>Los que tienes</h3>
          <ul class="group flat">@for (h of habits(); track h.id) { <li><span class="blob" aria-hidden="true">{{ icon(h.module) }}</span><span class="open"><span>{{ h.title }}</span><small>{{ daysText(h.days) }}</small></span><button type="button" class="round" (click)="remove(h)" [attr.aria-label]="'Borrar hábito ' + h.title"><app-icon [d]="icons.trash" /></button></li> }</ul>
        }
        <div sheet-foot><button type="button" class="btn primary" [disabled]="busy() || !title().trim() || mask() === '0000000'" (click)="create()">Añadir hábito</button></div>
      </app-sheet>
    }
  `,
})
export class PlannerPage {
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  protected readonly today = todayIso();
  protected readonly icons = ICONS; protected readonly itemTitle = itemTitle; protected readonly adding = signal(false);
  protected readonly dayNames = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
  protected short(iso: string): string { return shortDate(iso, '0000-01-01').replace(/ \d{4}$/, ''); }
  protected link(e: Entry): [string, Record<string, string>] { return itemLink(e); }
  protected daysText(m: string): string { return m === '1111111' ? 'Todos los días' : this.dayNames.filter((_, i) => m[i] === '1').join(', '); }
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
  protected readonly title = signal(''); protected readonly module = signal('care'); protected readonly priority = signal<Priority>('NORMAL'); protected readonly mask = signal('1111111');
  protected readonly error = signal(''); protected readonly busy = signal(false);

  constructor() { void this.load(); }

  protected day(iso: string): string {
    const t = new Date(iso + 'T12:00:00').toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric' });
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
      this.title.set(''); this.ui.ok('Hábito añadido.');
    });
  }
  protected async remove(h: Habit): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar el hábito «${h.title}» y sus marcas?`)) return;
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
