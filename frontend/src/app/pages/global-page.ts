import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { shiftDate, shortDate, todayIso } from '../core/format';
import { dayTitle } from '../core/health';
import { urlTab } from '../core/tabs';
import { STATUS_TEXT } from '../core/workspace';
import { ICONS } from '../core/icons';
import { Fiona } from '../shared/fiona';
import { Icon } from '../shared/icon';
import { Hit, Item, MODULE_ICONS, MODULE_NAMES, groupByDate, groupByModule, itemLink, itemTitle } from '../core/global';

type Tab = 'buscar' | 'calendario';

/** Búsqueda global y calendario general: solo leen tus datos; cada elemento enlaza con su módulo de origen (no se duplica nada). */
@Component({
  selector: 'app-global-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon, RouterLink],
  template: `
    <section class="global">
      <div class="between head"><h1>{{ tab() === 'buscar' ? 'Buscar' : 'Todo lo previsto' }}</h1></div>
      <div class="seg" role="tablist">
        <button type="button" role="tab" [attr.aria-selected]="tab() === 'buscar'" (click)="tab.set('buscar')">Buscar</button>
        <button type="button" role="tab" [attr.aria-selected]="tab() === 'calendario'" (click)="tab.set('calendario')">Calendario</button>
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (tab() === 'buscar') {
        <input type="search" aria-label="Buscar en FITona" [value]="q()" (input)="type($any($event.target).value)" (keyup.enter)="search()" placeholder="Alimento, tarea, gasto, entreno…" autocomplete="off" enterkeyhint="search" />
        @if (searched() && q().trim().length >= 2) {
          @for (g of grouped(); track g[0]) {
            <h2>{{ name(g[0]) }}</h2>
            <ul class="group">@for (h of g[1]; track $index) { <li><span class="blob" aria-hidden="true">{{ icon(g[0]) }}</span><a class="open" [routerLink]="link(h)[0]" [queryParams]="link(h)[1]"><span>{{ itemTitle(h) }}</span><small>{{ h.kind }}{{ h.subtitle ? ', ' + (status[h.subtitle] ?? h.subtitle) : '' }}</small></a>@if (h.date) { <span class="side muted small">{{ short(h.date) }}</span> }</li> }</ul>
          } @empty { <div class="empty"><app-fiona pose="thinking" [size]="130" /><p>No he encontrado nada con «{{ lastQ() }}».</p></div> }
        } @else { <div class="empty"><app-fiona pose="waiting" [size]="130" /><p><strong>Busco en todos tus módulos a la vez.</strong></p><p class="muted">Solo en tu cuenta: lo que escribes no sale de FITona.</p></div> }
      } @else {
        <div class="datebar">
          <button type="button" class="ghost" (click)="shift(-14)" aria-label="Quince días antes"><app-icon [d]="icons.back" /></button>
          <div class="date"><strong>{{ short(from()) }} a {{ short(to()) }}</strong></div>
          <button type="button" class="ghost" (click)="shift(14)" aria-label="Quince días después"><app-icon [d]="icons.next" /></button>
        </div>
        <div class="chips scroll" role="group" aria-label="Módulos que se ven">@for (m of moduleKeys; track m) { <button type="button" class="chip" [attr.aria-pressed]="!hidden().has(m)" (click)="toggle(m)">{{ icon(m) }} {{ name(m) }}</button> }</div>
        @for (d of days(); track d[0]) {
          <h2>{{ dayTitle(d[0]) }}</h2>
          <ul class="group">@for (i of d[1]; track $index) { <li><span class="blob" aria-hidden="true">{{ icon(i.module) }}</span><a class="open" [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><span>{{ itemTitle(i) }}</span><small>{{ i.kind }}</small></a>@if (i.time) { <span class="side">{{ i.time }}</span> }</li> }</ul>
        } @empty { <div class="empty"><app-fiona pose="resting" [size]="130" /><p>No hay nada en estas fechas con estos filtros.</p></div> }
      }
    </section>
  `,
})
export class GlobalPage {
  private readonly api = inject(Api);
  protected readonly icons = ICONS;
  protected readonly moduleKeys = Object.keys(MODULE_NAMES);
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, [['buscar', 'Buscar'], ['calendario', 'Calendario general']]); protected readonly error = signal('');
  protected readonly q = signal(''); protected readonly lastQ = signal(''); protected readonly searched = signal(false); protected readonly hits = signal<Hit[]>([]);
  protected readonly from = signal(todayIso()); protected readonly to = signal(shiftDate(todayIso(), 30)); protected readonly items = signal<Item[]>([]); protected readonly hidden = signal<Set<string>>(new Set());
  protected readonly grouped = computed(() => groupByModule(this.hits()));
  protected readonly days = computed(() => groupByDate(this.items().filter((i) => !this.hidden().has(i.module))));
  protected icon(m: string): string { return MODULE_ICONS[m] ?? '•'; }
  protected name(m: string): string { return MODULE_NAMES[m] ?? m; }
  protected readonly link = itemLink; protected readonly itemTitle = itemTitle; protected readonly short = shortDate; protected readonly dayTitle = dayTitle;
  protected readonly status: Record<string, string> = STATUS_TEXT;

  constructor() { effect(() => { if (this.tab() === 'calendario') untracked(() => void this.loadCalendar()); }); }

  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Busca sola al dejar de escribir. */
  protected type(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => void this.search(), 350); }
  protected async search(): Promise<void> {
    clearTimeout(this.timer);
    const t = this.q().trim();
    if (t.length < 2) { this.searched.set(false); return; }
    this.error.set('');
    try {
      const hits = await this.api.raw<Hit[]>('GET', '/search', undefined, { q: t });
      if (t !== this.q().trim()) return; // ya se ha escrito otra cosa
      this.hits.set(hits); this.lastQ.set(t); this.searched.set(true);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected async shift(d: number): Promise<void> { this.from.set(shiftDate(this.from(), d)); this.to.set(shiftDate(this.to(), d)); await this.loadCalendar(); }
  protected toggle(m: string): void { this.hidden.update((h) => { const n = new Set(h); if (n.has(m)) n.delete(m); else n.add(m); return n; }); }
  private async loadCalendar(): Promise<void> {
    this.error.set('');
    try { this.items.set(await this.api.raw<Item[]>('GET', '/calendar', undefined, { from: this.from(), to: this.to() })); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
