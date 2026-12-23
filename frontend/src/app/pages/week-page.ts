import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api } from '../core/api';
import { CCal } from '../core/care';
import { count, dec, shiftDate, shortDate, todayIso } from '../core/format';
import { HSleep, dayTitle, hoursText } from '../core/health';
import { MTx, eur } from '../core/money';
import { Prefs } from '../core/prefs';
import { SSession, durationText } from '../core/sport';
import { WeekData, average, daysWith, mondayOf, topCategory, total, weekDays } from '../core/week';
import { WTask } from '../core/workspace';
import { ICONS } from '../core/icons';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';

const EMPTY: WeekData = { meals: null, sport: null, sleep: null, spending: null, work: null, care: null };

const NAMES: Record<keyof WeekData, string> = { meals: 'Comida', sport: 'Deporte', sleep: 'Sueño', spending: 'Gastos', work: 'Trabajo', care: 'Cuidado personal' };

/** «Tu semana con Fiona»: lo que has anotado en los seis módulos, junto. Solo lee y describe: ni rachas, ni notas, ni comparaciones. */
@Component({
  selector: 'app-week-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, Icon, RouterLink],
  template: `
    <app-hero heading="Tu semana" [pose]="hasData() ? 'celebrating' : 'resting'"><p aria-live="polite">{{ intro() }}</p></app-hero>
    <section>
      <div class="datebar">
        <button type="button" class="ghost" (click)="go(-7)" aria-label="Semana anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ range() }}</strong></div>
        <button type="button" class="ghost" [disabled]="isCurrent()" (click)="go(7)" aria-label="Semana siguiente"><app-icon [d]="icons.next" /></button>
      </div>
      <ul class="week-grid">
        @for (d of days(); track d.date; let i = $index) {
          <li [class.today]="d.date === today" [class.future]="d.date > today" [attr.aria-label]="title(d.date) + ': ' + (d.marks.length ? count(d.marks.length, 'módulo con anotaciones', 'módulos con anotaciones') : 'sin anotaciones')">
            <b aria-hidden="true">{{ letters[i] }}</b>
            @for (m of d.marks; track m) { <span aria-hidden="true">{{ m }}</span> }
          </li>
        }
      </ul>

      @if (loading()) { <div class="skeleton skel-card" aria-hidden="true"></div> }
      @else {
        <div class="week-facts">
          @if (w().meals; as x) { @if (x.length) {
            <a class="fact m-food" routerLink="/hoy"><span>🥗 Comida</span><strong>{{ count(days7(x), 'día anotado', 'días anotados') }}</strong>
              @if (prefs.mode() !== 'SIMPLE' && avgKcal() !== null) { <span class="small">≈ {{ avgKcal() }} kcal de media esos días</span> }</a> } }
          @if (w().work; as x) { @if (x.length) {
            <a class="fact m-work" routerLink="/trabajo/tareas"><span>💼 Trabajo</span><strong>{{ count(x.length, 'tarea terminada', 'tareas terminadas') }}</strong></a> } }
          @if (w().sleep; as x) { @if (x.length) {
            <a class="fact m-health" routerLink="/salud" [queryParams]="{ tab: 'mediciones' }"><span>😴 Sueño</span><strong>{{ hours(avgSleep()) }}</strong><span class="small">de media en {{ count(x.length, 'noche anotada', 'noches anotadas') }}</span></a> } }
          @if (w().spending; as x) { @if (x.length) {
            <a class="fact m-money" routerLink="/economia" [queryParams]="{ tab: 'movs' }"><span>💶 Gastos</span><strong>{{ eur(spent()) }}</strong><span class="small">sobre todo en {{ top() }}</span></a> } }
          @if (w().sport; as x) { @if (x.length) {
            <a class="fact m-sport" routerLink="/deporte"><span>🏃 Movimiento</span><strong>{{ moved() }}</strong><span class="small">{{ count(x.length, 'sesión', 'sesiones') }}{{ km() }}</span></a> } }
          @if (w().care; as x) { @if (x.length) {
            <a class="fact m-care" routerLink="/cuidado" [queryParams]="{ tab: 'calendario' }"><span>🧴 Cuidado personal</span><strong>{{ count(x.length, 'rutina hecha', 'rutinas hechas') }}</strong></a> } }
        </div>
        @if (failed()) { <p class="warn" role="status">No he podido consultar {{ failedNames() }}. Lo demás está completo. <button type="button" class="link" (click)="load()">Volver a intentarlo</button></p> }
      }
      <p class="muted small">Solo reúne lo que has anotado: un hueco es un día sin apuntar, nada más.</p>
    </section>
  `,
})
export class WeekPage {
  private readonly api = inject(Api);
  protected readonly prefs = inject(Prefs);
  protected readonly today = todayIso(); protected readonly icons = ICONS;
  protected readonly letters = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
  protected readonly count = count; protected readonly eur = eur; protected readonly hours = hoursText; protected readonly title = dayTitle; protected readonly days7 = daysWith;
  private readonly monday = signal(mondayOf(this.today));
  protected readonly loading = signal(true);
  protected readonly w = signal<WeekData>(EMPTY);

  protected readonly isCurrent = computed(() => this.monday() === mondayOf(this.today));
  protected readonly range = computed(() => { const f = (d: string) => shortDate(d, '0000-01-01').replace(/ \d{4}$/, ''); return `${f(this.monday())} a ${f(shiftDate(this.monday(), 6))}`; });
  protected readonly days = computed(() => weekDays(this.monday(), this.w()));
  protected readonly hasData = computed(() => Object.values(this.w()).some((x) => x?.length));
  protected readonly failed = computed(() => Object.values(this.w()).some((x) => x === null));
  protected readonly failedNames = computed(() => new Intl.ListFormat('es').format((Object.keys(NAMES) as (keyof WeekData)[]).filter((k) => this.w()[k] === null).map((k) => NAMES[k])));
  protected readonly avgKcal = computed(() => average((this.w().meals ?? []).map((x) => x.kcal)));
  protected readonly avgSleep = computed(() => average((this.w().sleep ?? []).map((x) => x.minutes)));
  protected readonly spent = computed(() => total((this.w().spending ?? []).map((x) => x.amount)));
  protected readonly top = computed(() => topCategory(this.w().spending ?? []));
  protected readonly moved = computed(() => { const m = total((this.w().sport ?? []).map((x) => x.minutes)); return m === null ? 'Sin duración anotada' : durationText(m); });
  protected readonly km = computed(() => { const k = total((this.w().sport ?? []).map((x) => x.km)); return k === null ? '' : ` y ${dec(k)} km`; });
  protected readonly intro = computed(() => {
    if (this.loading()) return 'Un momento, la estoy juntando…';
    if (!this.hasData()) return this.failed() ? 'Ahora mismo no puedo consultarla.' : 'Aquí no hay nada anotado, y no pasa nada.';
    const s = [...(this.w().sleep ?? [])].sort((a, b) => b.minutes - a.minutes)[0];
    return s ? `Tu noche más larga: ${hoursText(s.minutes)}, ${s.date === this.today ? 'hoy' : 'el ' + dayTitle(s.date).split(',')[0].toLowerCase()}.` : 'Esto es lo que has ido anotando.';
  });

  constructor() { void this.load(); }

  protected go(d: number): void { this.monday.set(shiftDate(this.monday(), d)); void this.load(); }

  protected async load(): Promise<void> {
    const from = this.monday(); const to = shiftDate(from, 6);
    this.loading.set(true); this.w.set(EMPTY);
    const months = [...new Set([from.slice(0, 7), to.slice(0, 7)])];
    const inWeek = (d: string) => d >= from && d <= to;
    const ok = <T>(p: Promise<T>): Promise<T | null> => p.catch(() => null);
    const [meals, sport, sleep, spending, work, care] = await Promise.all([
      ok(this.api.mealStats(from, to).then((r) => r.days)),
      ok(this.api.sport<SSession[]>('GET', '/sessions', undefined, { from, to, status: 'DONE' }).then((r) => r.map((x) => ({ date: x.date, minutes: x.durationMin, km: x.distanceKm })))),
      ok(this.api.health<HSleep[]>('GET', '/sleep', undefined, { from, to })),
      ok(this.api.money<MTx[]>('GET', '/tx', undefined, { from, to, kind: 'EXPENSE' })),
      ok(this.api.workspace<WTask[]>('GET', '/tasks', undefined, { scope: 'done' }).then((r) => r.flatMap((t) => (t.completedOn && inWeek(t.completedOn) ? [{ date: t.completedOn }] : [])))),
      ok(Promise.all(months.map((month) => this.api.care<CCal[]>('GET', '/calendar', undefined, { month }))).then((r) => r.flat().filter((c) => inWeek(c.date)).flatMap((c) => [c.am, c.pm].filter((s) => s === 'DONE' || s === 'PARTIAL').map(() => ({ date: c.date }))))),
    ]);
    if (from !== this.monday()) return; // ya se está viendo otra semana
    this.w.set({ meals, sport, sleep, spending, work, care });
    this.loading.set(false);
  }
}
