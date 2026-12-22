import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { shiftDate, shortDate, todayIso } from '../core/format';
import { dayTitle } from '../core/health';
import { urlTab } from '../core/tabs';
import { STATUS_TEXT } from '../core/workspace';
import { Hit, Item, MODULE_ICONS, MODULE_NAMES, groupByDate, groupByModule, itemLink, itemTitle } from '../core/global';

type Tab = 'buscar' | 'calendario';

/** Búsqueda global y calendario general: solo leen tus datos; cada elemento enlaza con su módulo de origen (no se duplica nada). */
@Component({
  selector: 'app-global-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section class="global">
      <h1>Buscar y calendario</h1>
      <div class="chips" role="tablist">
        <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === 'buscar'" [class.on]="tab() === 'buscar'" (click)="tab.set('buscar')">Buscar</button>
        <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === 'calendario'" [class.on]="tab() === 'calendario'" (click)="tab.set('calendario')">Calendario general</button>
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (tab() === 'buscar') {
        <label class="field"><span>¿Qué buscas?</span><input type="search" aria-label="Buscar en FITona" [value]="q()" (input)="q.set($any($event.target).value)" (keyup.enter)="search()" placeholder="Alimento, receta, tarea, gasto, entrenamiento…" /></label>
        <button type="button" class="btn primary" [disabled]="busy() || q().trim().length < 2" (click)="search()">Buscar</button>
        <p class="muted small">La búsqueda se hace en tu cuenta; el texto no se envía a ningún servicio externo.</p>
        @if (searched()) {
          @for (g of grouped(); track g[0]) {
            <article class="card"><h2>{{ icon(g[0]) }} {{ name(g[0]) }}</h2>
              <ul class="items">@for (h of g[1]; track $index) { <li><a [routerLink]="link(h)[0]" [queryParams]="link(h)[1]"><strong>{{ itemTitle(h) }}</strong></a> <span class="muted small">{{ h.kind }}{{ h.subtitle ? ' · ' + (status[h.subtitle] ?? h.subtitle) : '' }}{{ h.date ? ' · ' + short(h.date) : '' }}</span></li> }</ul></article>
          } @empty { <p class="muted">No he encontrado nada con «{{ lastQ() }}».</p> }
        }
      } @else {
        <div class="datebar">
          <button type="button" class="icon-btn" (click)="shift(-14)" aria-label="Quince días antes">‹</button>
          <div class="date"><strong>{{ short(from()) }} – {{ short(to()) }}</strong></div>
          <button type="button" class="icon-btn" (click)="shift(14)" aria-label="Quince días después">›</button>
        </div>
        <div class="chips">@for (m of moduleKeys; track m) { <button type="button" class="chip" [attr.aria-pressed]="!hidden().has(m)" [class.on]="!hidden().has(m)" (click)="toggle(m)">{{ icon(m) }} {{ name(m) }}</button> }</div>
        @for (d of days(); track d[0]) {
          <article class="card"><h2>{{ dayTitle(d[0]) }}</h2>
            <ul class="items">@for (i of d[1]; track $index) { <li><a [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><strong>{{ icon(i.module) }} {{ itemTitle(i) }}</strong></a> <span class="muted small">{{ i.kind }}{{ i.time ? ' · ' + i.time : '' }}</span></li> }</ul></article>
        } @empty { <p class="muted">No hay nada previsto en estas fechas con estos filtros.</p> }
      }
    </section>
  `,
})
export class GlobalPage {
  private readonly api = inject(Api);
  protected readonly moduleKeys = Object.keys(MODULE_NAMES);
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, [['buscar', 'Buscar'], ['calendario', 'Calendario general']]); protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly q = signal(''); protected readonly lastQ = signal(''); protected readonly searched = signal(false); protected readonly hits = signal<Hit[]>([]);
  protected readonly from = signal(todayIso()); protected readonly to = signal(shiftDate(todayIso(), 30)); protected readonly items = signal<Item[]>([]); protected readonly hidden = signal<Set<string>>(new Set());
  protected readonly grouped = computed(() => groupByModule(this.hits()));
  protected readonly days = computed(() => groupByDate(this.items().filter((i) => !this.hidden().has(i.module))));
  protected icon(m: string): string { return MODULE_ICONS[m] ?? '•'; }
  protected name(m: string): string { return MODULE_NAMES[m] ?? m; }
  protected readonly link = itemLink; protected readonly itemTitle = itemTitle; protected readonly short = shortDate; protected readonly dayTitle = dayTitle;
  protected readonly status: Record<string, string> = STATUS_TEXT;

  constructor() { effect(() => { if (this.tab() === 'calendario') untracked(() => void this.loadCalendar()); }); }

  protected async search(): Promise<void> {
    const t = this.q().trim();
    if (t.length < 2 || this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { this.hits.set(await this.api.raw<Hit[]>('GET', '/search', undefined, { q: t })); this.lastQ.set(t); this.searched.set(true); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async shift(d: number): Promise<void> { this.from.set(shiftDate(this.from(), d)); this.to.set(shiftDate(this.to(), d)); await this.loadCalendar(); }
  protected toggle(m: string): void { this.hidden.update((h) => { const n = new Set(h); if (n.has(m)) n.delete(m); else n.add(m); return n; }); }
  private async loadCalendar(): Promise<void> {
    this.error.set('');
    try { this.items.set(await this.api.raw<Item[]>('GET', '/calendar', undefined, { from: this.from(), to: this.to() })); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
