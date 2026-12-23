import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { shiftDate, shortDate, todayIso } from '../core/format';
import { dayTitle } from '../core/health';
import { ICONS } from '../core/icons';
import { Repeated, frequentTx, missingThisMonth, spentUntil, usualFor } from '../core/insights';
import {
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, MAccount, MGoal, MSeries, MSummary, MTx, PALETTE, compareCategories, eur, moneyIcon, monthLabel, monthNow, monthlyToGoal, parseMoney, shiftMonth,
} from '../core/money';
import { Values, sameTx } from '../core/photo';
import { urlSheet, urlTab } from '../core/tabs';
import { Ui } from '../core/ui';
import { Choices } from '../shared/choices';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { PhotoSheet } from '../shared/photo-sheet';
import { Sheet } from '../shared/sheet';

type Tab = 'resumen' | 'movs' | 'ahorro' | 'comparar';
type Kind = 'EXPENSE' | 'INCOME' | 'TRANSFER';
type SheetId = 'elige' | 'foto' | 'mov' | 'cuenta' | 'objetivo' | 'aporta';

/** Economía: el mes de un vistazo, movimientos, ahorro y comparación. El servidor calcula; aquí solo se muestra. Los traspasos nunca son gasto ni ingreso. */
@Component({
  selector: 'app-economy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Choices, Fiona, Hero, Icon, PhotoSheet, Sheet],
  template: `
    @if (tab() === 'resumen') {
      <app-hero heading="Tu dinero" pose="saving">
        @if (sum(); as s) { <p>Balance del mes</p><strong class="huge">{{ s.balance > 0 ? '+' : '' }}{{ eur(s.balance) }}</strong><ul class="nums"><li><strong>{{ eur(s.income) }}</strong> ha entrado</li><li><strong>{{ eur(s.expense) }}</strong> ha salido</li></ul> }
      </app-hero>
    } @else { <h1>{{ headings[tab()] }}</h1> }
    @if (tab() !== 'ahorro') {
      <div class="datebar">
        <button type="button" class="round" (click)="go(-1)" aria-label="Mes anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ label() }}</strong><input type="month" aria-label="Mes" [value]="month()" (change)="setMonth($any($event.target).value)" /></div>
        <button type="button" class="round" (click)="go(1)" aria-label="Mes siguiente"><app-icon [d]="icons.next" /></button>
      </div>
    }
    @if (error() && !sheet()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (!sum() && !error()) { <div class="skeleton" aria-label="Cargando"></div><div class="skeleton"></div> }

    @if (sum(); as s) {
      @switch (tab()) {
        @case ('resumen') {
          @for (m of missing(); track m.title) {
            <div class="tip"><div>{{ m.kind === 'INCOME' ? 'Este mes aún no está' : 'Falta por apuntar' }} <strong>{{ m.title }}</strong>, que suele ser {{ eur(m.amount) }}.</div><button type="button" class="btn" (click)="fromRepeated(m)" [attr.aria-label]="'Apuntar ' + m.title">Apuntar</button></div>
          }
          @if (pace(); as p) { <p class="lead">{{ p }}</p> }
          <article class="card"><h2>En qué se ha ido</h2>
            @if (s.byCategory.length === 0) { <p class="muted">Sin gastos este mes.</p> } @else {
              <svg viewBox="0 0 42 42" class="donut" role="img" [attr.aria-label]="'Total de gastos ' + eur(s.expense)">
                @for (a of arcs(); track a.category) { <circle cx="21" cy="21" r="15.9155" fill="none" [attr.stroke]="a.color" stroke-width="7" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" /> }
                <text x="21" y="22.4" text-anchor="middle" font-size="4" font-weight="800">{{ eur(s.expense) }}</text>
              </svg>
              <ul class="cats">@for (a of arcs(); track a.category) { <li><button type="button" (click)="openCategory(a.category)" [attr.aria-label]="'Ver movimientos de ' + a.category + ', ' + eur(a.amount)"><i [style.background]="a.color"></i><span>{{ a.category }}</span><small>{{ a.pct }} %</small><strong>{{ eur(a.amount) }}</strong></button></li> }</ul>
            }
            @if (s.fixedExpense) { <p class="muted">Fijo cada mes: {{ eur(s.fixedExpense) }}. El resto, {{ eur(s.variableExpense) }}, es lo que varía.</p> }</article>
          @if (line().now; as now) {
            <article class="card"><h2>Cómo va subiendo el gasto</h2>
              <svg viewBox="0 0 300 116" class="trend" role="img" [attr.aria-label]="'Gasto acumulado: ' + eur(lastCum())">
                @if (line().before) { <polyline fill="none" class="prev" stroke-width="4" [attr.points]="line().before" /> } <polyline fill="none" stroke-width="5" [attr.points]="now" />
                @if (generalBudget()) { <line x1="0" x2="300" [attr.y1]="budgetY()" [attr.y2]="budgetY()" stroke="#5d5870" stroke-dasharray="2 5" stroke-width="2" /> }
              </svg>
              <p class="key"><i></i> {{ label() }}@if (line().before) { <i class="pale"></i> {{ monthLabel(prevMonth()) }} }{{ generalBudget() ? '. Punteada: tu presupuesto, ' + eur(generalBudget()!.budget) : '' }}</p></article>
          }
          @if (bars().length) {
            <article class="card"><h2>Los últimos meses</h2>
              <div class="bars pairs" role="img" [attr.aria-label]="'Ingresos y gastos: ' + barsText()">@for (b of bars(); track b.month) { <span><div><i class="in" [style.height.%]="b.hi"></i><i class="out" [style.height.%]="b.he"></i></div><small>{{ b.label }}</small></span> }</div>
              <p class="key"><i class="in"></i> entra <i class="out"></i> sale</p>
              <details><summary>Ver las cifras</summary><ul class="cats">@for (m of series()!.months; track m.month) { <li><span>{{ monthLabel(m.month) }}</span><small>{{ eur(m.income) }} − {{ eur(m.expense) }}</small><strong>{{ eur(m.saving) }}</strong></li> }</ul></details></article>
          }
          @if (accountGroups().length) {
            <article class="card"><h2>Dónde está tu dinero</h2>@for (g of accountGroups(); track g.title) { <div class="between"><h3>{{ g.title }}</h3><strong class="huge">{{ eur(g.total) }}</strong></div><ul class="cats">@for (a of g.list; track a.id) { @if (!a.archived) { <li><span>{{ a.name }}</span><strong>{{ eur(a.balance) }}</strong></li> } }</ul> }
              <p class="muted small">Cuentan los movimientos en los que eliges cuenta. Marca una como «dinero aparte» en Ahorro.</p></article>
          }
          <article class="card"><h2>Lo que tienes</h2><p class="huge">{{ eur(s.available) }}</p><p class="muted">Dinero inicial más todo lo que ha entrado, menos todo lo que ha salido.{{ s.savedInGoals ? ' De ahí, ' + eur(s.savedInGoals) + ' están apartados en tus objetivos.' : '' }}</p></article>
        }
        @case ('movs') {
          <div class="find"><input type="search" enterkeyhint="search" aria-label="Buscar movimientos" placeholder="Buscar" [value]="q()" (input)="search($any($event.target).value)" />
            <select aria-label="Filtrar por categoría" (change)="catFilter.set($any($event.target).value); loadTx()"><option value="">Todas</option>@for (c of filterCats(); track c) { <option [value]="c" [selected]="c === catFilter()">{{ c }}</option> }</select></div>
          @for (g of days(); track g.date) {
            <div class="group-title"><h2>{{ dayTitle(g.date) }}</h2><span>{{ g.spent ? eur(g.spent) : '' }}</span></div>
            <ul class="group">@for (t of g.list; track t.id) {
              <li><span class="blob" aria-hidden="true">{{ icon(t.category) }}</span><button type="button" class="open" (click)="edit(t)">{{ t.title }}<small>{{ t.kind === 'TRANSFER' ? route(t) : t.category }}{{ t.fixed ? ', fijo' : '' }}</small></button>
                <span class="side" [class.income]="t.kind === 'INCOME'">{{ t.kind === 'INCOME' ? '+' : t.kind === 'EXPENSE' ? '−' : '' }}{{ eur(t.amount) }}</span></li> }</ul>
          } @empty { <div class="empty"><app-fiona pose="saving" [size]="120" /><p>{{ q() || catFilter() ? 'No hay movimientos con este filtro.' : 'Nada apuntado este mes. Con la foto de un tique o una captura del banco se rellena solo.' }}</p>@if (!q() && !catFilter()) { <button type="button" class="btn primary" (click)="sheet.set('foto')">Leer un tique</button> }</div> }
          @if (txs().length) { <button type="button" class="link" (click)="exportCsv()">Descargar todo en CSV</button> }
        }
        @case ('ahorro') {
          <div class="between head"><h2>Objetivos</h2><button type="button" class="btn" (click)="openSheet('objetivo')">Nuevo</button></div>
          @for (g of goals(); track g.id) {
            <article class="card goal"><div class="between"><strong>{{ g.name }}</strong><span>{{ g.percent }} %</span></div>
              <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-label]="g.name" [attr.aria-valuenow]="g.percent"><i [style.width.%]="g.percent > 100 ? 100 : g.percent"></i></div>
              <p>{{ eur(g.saved) }} de {{ eur(g.target) }}{{ g.dueDate ? ', para el ' + shortDate(g.dueDate) : '' }}</p>
              @if (monthly(g); as m) { <p class="muted">Para llegar a tiempo, unos {{ eur(m) }} al mes.</p> }
              <div class="between"><button type="button" class="btn primary" (click)="goal.set(g); openSheet('aporta')" [attr.aria-label]="'Aportar a ' + g.name">Aportar</button><button type="button" class="link danger" (click)="delGoal(g)" [attr.aria-label]="'Borrar ' + g.name">Borrar</button></div></article>
          } @empty { <p class="muted">Un viaje, un fondo para imprevistos… Aportar aquí no cuenta como gasto.</p> }
          <div class="between head"><h2>Cuentas</h2><button type="button" class="btn" (click)="account.set(null); openSheet('cuenta')">Nueva</button></div>
          @for (g of accountGroups(); track g.title) { <div class="group-title"><h3>{{ g.title }}</h3><span>{{ eur(g.total) }}</span></div><ul class="group">@for (a of g.list; track a.id) { <li><span class="blob" aria-hidden="true">{{ a.separate ? '🐷' : '🏦' }}</span><button type="button" class="open" (click)="account.set(a); openSheet('cuenta')">{{ a.name }}@if (a.archived) { <small>Archivada</small> }</button><span class="side">{{ eur(a.balance) }}</span></li> }</ul> }
          @if (!accounts().length) { <p class="muted">Añade tu banco o tu efectivo para ver cuánto hay en cada sitio y apuntar traspasos.</p> }
        }
        @case ('comparar') {
          <label class="field"><span>Comparar {{ label() }} con</span><input type="month" aria-label="Mes con el que comparar" [value]="other()" (change)="setOther($any($event.target).value)" /></label>
          <ul class="versus">
            @for (c of comparison(); track c.category) {
              <li><div><span>{{ icon(c.category) }} {{ c.category }}</span><strong>{{ c.diff > 0 ? '+' : c.diff < 0 ? '−' : '' }}{{ eur(abs(c.diff)) }}</strong></div>
                <i [style.width.%]="c.now / compareMax() * 100"></i><i class="pale" [style.width.%]="c.before / compareMax() * 100"></i><small>{{ eur(c.now) }} ahora, {{ eur(c.before) }} entonces</small></li>
            } @empty { <li class="muted">Sin gastos en ninguno de los dos meses.</li> }
          </ul>
        }
      }
    }

    @switch (sheet()) {
      @case ('elige') {
        <app-sheet heading="¿Qué apuntamos?" (closed)="close()"><div class="quick-grid">
          <button type="button" class="quick wide" (click)="sheet.set('foto')"><span aria-hidden="true">📸</span><span>Leer tique o captura del banco<small>Varios movimientos a la vez</small></span></button>
          <button type="button" class="quick" (click)="add('EXPENSE')"><span aria-hidden="true">🛒</span><span>Gasto</span></button><button type="button" class="quick" (click)="add('INCOME')"><span aria-hidden="true">💶</span><span>Ingreso</span></button>
          <button type="button" class="quick" (click)="add('TRANSFER')"><span aria-hidden="true">🔀</span><span>Traspaso</span></button><button type="button" class="quick" (click)="goals().length === 1 ? goal.set(goals()[0]) : null; goals().length === 1 ? openSheet('aporta') : toSavings()"><span aria-hidden="true">🐷</span><span>Ahorro</span></button></div></app-sheet>
      }
      @case ('foto') { <app-photo-sheet kind="MONEY" [options]="accountOptions()" [save]="savePhoto" [warn]="repeated" [fill]="complete" (saved)="reload()" (closed)="close()" /> }
      @case ('mov') {
        <app-sheet [heading]="editing() ? 'Movimiento' : 'Nuevo movimiento'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <div class="seg" role="group" aria-label="Tipo de movimiento">@for (k of kinds; track k[0]) { <button type="button" [attr.aria-pressed]="fKind() === k[0]" (click)="setKind(k[0])">{{ k[1] }}</button> }</div>
          <label class="amount"><input type="text" inputmode="decimal" aria-label="Importe" placeholder="0,00" [value]="fAmount()" (input)="fAmount.set($any($event.target).value)" /><span aria-hidden="true">€</span></label>
          @if (!editing() && frequent().length) { <div class="chips scroll" role="group" aria-label="Repetir">@for (t of frequent(); track t.id) { <button type="button" class="chip" (click)="use(t)">{{ icon(t.category) }} {{ t.title }}</button> }</div> }
          <label class="field"><span>Concepto</span><input type="text" maxlength="120" aria-label="Concepto" [value]="fTitle()" (input)="setTitle($any($event.target).value)" /></label>
          @if (fKind() !== 'TRANSFER') { <app-choices label="Categoría" [options]="catOptions()" [value]="fCat()" (picked)="fCat.set($event); catByHand = true" /> }
          <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha del movimiento" [value]="fDate()" (change)="fDate.set($any($event.target).value)" /></label>
          @if (openAccounts().length) {
            <div class="row">
              <label class="field"><span>{{ fKind() === 'TRANSFER' ? 'Desde' : 'Cuenta' }}</span><select aria-label="Cuenta" (change)="fAcc.set($any($event.target).value)"><option value="">{{ fKind() === 'TRANSFER' ? 'Elige…' : 'Sin cuenta' }}</option>@for (a of openAccounts(); track a.id) { <option [value]="a.id" [selected]="a.id === fAcc()">{{ a.name }}</option> }</select></label>
              @if (fKind() === 'TRANSFER') { <label class="field"><span>Hacia</span><select aria-label="Cuenta destino" (change)="fTo.set($any($event.target).value)"><option value="">Elige…</option>@for (a of openAccounts(); track a.id) { <option [value]="a.id" [selected]="a.id === fTo()">{{ a.name }}</option> }</select></label> }
            </div>
          }
          @if (fKind() === 'TRANSFER') { <p class="muted">{{ openAccounts().length < 2 ? 'Para apuntar un traspaso necesitas dos cuentas. Créalas en Ahorro.' : 'Mover dinero entre tus cuentas no cuenta como gasto ni como ingreso.' }}</p> }
          @if (fKind() === 'EXPENSE') { <label class="check"><input type="checkbox" [checked]="fFixed()" (change)="fFixed.set($any($event.target).checked)" /> <span>Gasto fijo (se repite cada mes)</span></label> }
          @if (editing()) { <div class="between"><button type="button" class="link" (click)="dup()">Repetir hoy</button><button type="button" class="link danger" (click)="del()">Borrar</button></div> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveTx()">{{ busy() ? 'Guardando…' : editing() ? 'Guardar cambios' : 'Guardar' }}</button></div>
        </app-sheet>
      }
      @case ('cuenta') {
        <app-sheet [heading]="account() ? 'Cuenta' : 'Nueva cuenta'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Nombre</span><input type="text" maxlength="60" aria-label="Nombre de la cuenta" [value]="accName()" (input)="accName.set($any($event.target).value)" placeholder="Banco, efectivo…" /></label>
          <label class="field"><span>Lo que había al empezar (€)</span><input type="text" inputmode="decimal" aria-label="Saldo inicial" [value]="accOpen()" (input)="accOpen.set($any($event.target).value)" /></label>
          <label class="check"><input type="checkbox" [checked]="accSep()" (change)="accSep.set($any($event.target).checked)" /> <span>Es dinero aparte (ahorro, sobre, imprevistos…)</span></label>
          @if (account(); as a) { <button type="button" class="link" [disabled]="busy()" (click)="saveAccount(!a.archived)">{{ a.archived ? 'Reactivar cuenta' : 'Archivar cuenta' }}</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveAccount()">Guardar cuenta</button></div>
        </app-sheet>
      }
      @case ('objetivo') {
        <app-sheet heading="Nuevo objetivo" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>¿Para qué?</span><input type="text" maxlength="80" aria-label="Nombre del objetivo" [value]="gName()" (input)="gName.set($any($event.target).value)" /></label>
          <div class="row"><label class="field"><span>Cuánto (€)</span><input type="text" inputmode="decimal" aria-label="Importe objetivo" [value]="gTarget()" (input)="gTarget.set($any($event.target).value)" /></label>
            <label class="field"><span>Para cuándo</span><input type="date" aria-label="Fecha objetivo" [value]="gDue()" (change)="gDue.set($any($event.target).value)" /></label></div>
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="addGoal()">Crear objetivo</button></div>
        </app-sheet>
      }
      @case ('aporta') {
        @if (goal(); as g) {
          <app-sheet [heading]="g.name" (closed)="close()">
            @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
            <p class="muted">Llevas {{ eur(g.saved) }} de {{ eur(g.target) }}.</p>
            <label class="amount"><input type="text" inputmode="decimal" [attr.aria-label]="'Aportación a ' + g.name" placeholder="0,00" [value]="gAmount()" (input)="gAmount.set($any($event.target).value)" /><span aria-hidden="true">€</span></label>
            @if (monthly(g); as m) { <div class="chips"><button type="button" class="chip" (click)="gAmount.set(text(m))">{{ eur(m) }}, lo de este mes</button></div> }
            @if (g.saved > 0) { <button type="button" class="link" [disabled]="busy()" (click)="contribute(g, -1)">Retirar esta cantidad</button> }
            <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="contribute(g, 1)">Aportar</button></div>
          </app-sheet>
        }
      }
    }
  `,
})
export class EconomyPage implements OnInit {
  protected readonly shortDate = shortDate; protected readonly dayTitle = dayTitle; protected readonly eur = eur; protected readonly monthLabel = monthLabel; protected readonly icon = moneyIcon; protected readonly icons = ICONS;
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  private readonly today = todayIso();
  protected readonly headings: Record<Tab, string> = { resumen: '', movs: 'Movimientos', ahorro: 'Ahorro', comparar: 'Comparar' };
  private readonly tabs: [Tab, string][] = [['resumen', ''], ['movs', ''], ['ahorro', ''], ['comparar', '']];
  protected readonly kinds: [Kind, string][] = [['EXPENSE', 'Gasto'], ['INCOME', 'Ingreso'], ['TRANSFER', 'Traspaso']];

  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly sheet = urlSheet<SheetId>(this.sheetParam);
  protected readonly month = signal(monthNow());
  protected readonly label = computed(() => monthLabel(this.month()));
  protected readonly prevMonth = computed(() => shiftMonth(this.month(), -1));
  protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly sum = signal<MSummary | null>(null); protected readonly series = signal<MSeries | null>(null);
  protected readonly accounts = signal<MAccount[]>([]); protected readonly txs = signal<MTx[]>([]); protected readonly goals = signal<MGoal[]>([]);
  /** Los movimientos de los últimos siete meses: de aquí salen las categorías habituales, los avisos de lo que falta y los duplicados. */
  private readonly history = signal<MTx[]>([]);

  protected readonly account = signal<MAccount | null>(null); protected readonly accName = signal(''); protected readonly accOpen = signal(''); protected readonly accSep = signal(false);
  protected readonly editing = signal<string | null>(null);
  protected readonly fKind = signal<Kind>('EXPENSE');
  protected readonly fAmount = signal(''); protected readonly fDate = signal(todayIso()); protected readonly fTitle = signal(''); protected readonly fCat = signal('');
  protected readonly fAcc = signal(''); protected readonly fTo = signal(''); protected readonly fFixed = signal(false);
  protected catByHand = false;
  protected readonly q = signal(''); protected readonly catFilter = signal('');
  protected readonly gName = signal(''); protected readonly gTarget = signal(''); protected readonly gDue = signal(''); protected readonly goal = signal<MGoal | null>(null); protected readonly gAmount = signal('');

  /** Primero las categorías que más usa esta persona. */
  protected readonly catOptions = computed(() => {
    const kind = this.fKind(); const base = kind === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES; const n = new Map<string, number>();
    for (const t of this.history()) if (t.kind === kind) n.set(t.category, (n.get(t.category) ?? 0) + 1);
    return [...new Set([...[...n.entries()].sort((a, b) => b[1] - a[1]).map((x) => x[0]), ...base])];
  });
  protected readonly filterCats = computed(() => [...new Set([...(this.sum()?.byCategory ?? []).map((c) => c.category), ...this.txs().filter((t) => t.kind !== 'TRANSFER').map((t) => t.category), ...(this.catFilter() ? [this.catFilter()] : [])])].sort());
  protected readonly frequent = computed(() => frequentTx(this.history(), this.fKind(), this.today));
  protected readonly missing = computed(() => (this.month() === monthNow() ? missingThisMonth(this.history(), this.today).filter((m) => m.day <= Number(this.today.slice(8))).slice(0, 2) : []));
  protected readonly pace = computed(() => {
    const s = this.sum(); if (!s || this.month() !== monthNow()) return '';
    const day = Number(this.today.slice(8)); const before = spentUntil(this.history(), this.prevMonth(), day); if (!before || !s.expense) return '';
    const d = Math.round((spentUntil(this.history(), this.month(), day) - before) * 100) / 100; const m = monthLabel(this.prevMonth()).split(' ')[0].toLowerCase();
    return Math.abs(d) < 1 ? `Llevas lo mismo gastado que en ${m} a estas alturas.` : `Llevas ${eur(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} gastados que en ${m} a estas alturas.`;
  });
  /** El día a día y lo apartado, cada uno con su suma (sin contar las archivadas). */
  protected readonly accountGroups = computed(() => [false, true].map((sep) => { const list = this.accounts().filter((a) => a.separate === sep); return { title: sep ? 'Dinero aparte' : 'Día a día', list, total: list.reduce((n, a) => n + (a.archived ? 0 : a.balance), 0) }; }).filter((g) => g.list.length));
  protected readonly openAccounts = computed(() => this.accounts().filter((a) => !a.archived || a.id === this.fAcc() || a.id === this.fTo()));
  protected readonly accountOptions = computed(() => { const l = this.accounts().filter((a) => !a.archived).map((a): [string, string] => [a.id, a.name]); return { accountId: l, toAccountId: l }; });
  protected readonly days = computed(() => {
    const g = new Map<string, MTx[]>();
    for (const t of this.txs()) g.set(t.date, [...(g.get(t.date) ?? []), t]);
    return [...g].map(([date, list]) => ({ date, list, spent: list.length > 1 ? list.filter((t) => t.kind === 'EXPENSE').reduce((s, t) => s + t.amount, 0) : 0 }));
  });
  protected readonly arcs = computed(() => {
    const s = this.sum(); if (!s || s.expense <= 0) return [];
    let acc = 0;
    return s.byCategory.map((c, i) => {
      const pct = (c.amount / s.expense) * 100;
      const a = { category: c.category, amount: c.amount, pct: Math.round(pct), color: PALETTE[i % PALETTE.length], dash: `${Math.max(pct - 0.8, 0.4)} ${100 - Math.max(pct - 0.8, 0.4)}`, offset: 25 - acc };
      acc += pct;
      return a;
    });
  });
  protected readonly bars = computed(() => {
    const m = this.series()?.months ?? []; const max = Math.max(1, ...m.flatMap((x) => [x.income, x.expense]));
    return m.some((x) => x.income || x.expense) ? m.map((x) => ({ month: x.month, hi: (x.income / max) * 100, he: (x.expense / max) * 100, label: monthLabel(x.month).slice(0, 3).toLowerCase() })) : [];
  });
  protected readonly barsText = computed(() => (this.series()?.months ?? []).map((m) => `${monthLabel(m.month)}, ${eur(m.income)} y ${eur(m.expense)}`).join('; '));
  protected readonly generalBudget = computed(() => this.sum()?.budgets.find((b) => b.category === null) ?? null);
  protected readonly lastCum = computed(() => this.series()?.days.at(-1)?.cumulative ?? 0);
  private readonly before = computed(() => { const last = new Date(Number(this.prevMonth().slice(0, 4)), Number(this.prevMonth().slice(5)), 0).getDate(); return Array.from({ length: last }, (_, i) => spentUntil(this.history(), this.prevMonth(), i + 1)); });
  private readonly lineMax = computed(() => Math.max(1, this.lastCum(), this.generalBudget()?.budget ?? 0, this.before().at(-1) ?? 0));
  protected readonly line = computed(() => {
    const at = (l: number[]): string => l.map((v, i) => `${4 + (i / 30) * 292},${110 - (v / this.lineMax()) * 104}`).join(' ');
    // Este mes solo hasta hoy: los días que faltan no son gasto cero.
    const d = (this.series()?.days ?? []).filter((x) => x.date <= this.today); const b = this.before();
    return { now: d.length > 1 && this.lastCum() ? at(d.map((x) => x.cumulative)) : '', before: b.at(-1) ? at(b) : '' };
  });
  protected readonly budgetY = computed(() => 110 - ((this.generalBudget()?.budget ?? 0) / this.lineMax()) * 104);

  protected abs(n: number): number { return Math.abs(n); }
  protected text(n: number): string { return String(n).replace('.', ','); }
  protected monthly(g: MGoal): number | null { return monthlyToGoal(g, this.today); }
  protected route(t: MTx): string { const n = (id: string | null): string => this.accounts().find((a) => a.id === id)?.name ?? '—'; return `Traspaso de ${n(t.accountId)} a ${n(t.toAccountId)}`; }

  /** Mes elegido para comparar (por defecto, el anterior). */
  private readonly otherPick = signal('');
  protected readonly other = computed(() => this.otherPick() || this.prevMonth());
  private readonly otherSum = signal<MSummary | null>(null);
  protected readonly comparison = computed(() => compareCategories(this.sum()?.byCategory ?? [], this.otherSum()?.byCategory ?? []));
  protected readonly compareMax = computed(() => Math.max(1, ...this.comparison().flatMap((c) => [c.now, c.before])));
  protected setOther(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) { this.otherPick.set(v); void this.reload(); } }

  async ngOnInit(): Promise<void> { await this.reload(); }
  protected go(d: number): void { this.month.set(shiftMonth(this.month(), d)); void this.reload(); }
  protected setMonth(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) { this.month.set(v); void this.reload(); } }

  private async run(f: () => Promise<unknown>, done = '', undo?: () => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); if (done) this.ui.ok(done, undo); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async reload(): Promise<void> {
    const m = this.month();
    try {
      const [s, se, acc, goals, tx, hist, other] = await Promise.all([
        this.api.money<MSummary>('GET', '/summary', undefined, { month: m }), this.api.money<MSeries>('GET', '/series', undefined, { month: m, months: '6' }),
        this.api.money<MAccount[]>('GET', '/accounts'), this.api.money<MGoal[]>('GET', '/goals'), this.api.money<MTx[]>('GET', '/tx', undefined, this.txParams()),
        this.api.money<MTx[]>('GET', '/tx', undefined, { from: shiftMonth(m < monthNow() ? m : monthNow(), -6) + '-01', to: shiftDate(this.today, 1) }), this.api.money<MSummary>('GET', '/summary', undefined, { month: this.other() }),
      ]);
      if (m !== this.month()) return;
      this.sum.set(s); this.series.set(se); this.accounts.set(acc); this.goals.set(goals); this.txs.set(tx); this.history.set(hist); this.otherSum.set(other); this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  private txParams(): Record<string, string> {
    const p: Record<string, string> = { month: this.month() };
    if (this.q().trim()) p['q'] = this.q().trim();
    if (this.catFilter()) p['category'] = this.catFilter();
    return p;
  }
  private seq = 0; private timer: ReturnType<typeof setTimeout> | undefined;
  protected search(v: string): void { this.q.set(v); clearTimeout(this.timer); this.timer = setTimeout(() => void this.loadTx(), 300); }
  protected async loadTx(): Promise<void> {
    const n = ++this.seq;
    try { const l = await this.api.money<MTx[]>('GET', '/tx', undefined, this.txParams()); if (n === this.seq) this.txs.set(l); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected openCategory(c: string): void { this.catFilter.set(c); this.tab.set('movs'); window.scrollTo({ top: 0 }); void this.loadTx(); }

  // --- hojas ---
  protected close(): void { this.error.set(''); this.sheet.set(null); }
  protected toSavings(): void { this.close(); this.tab.set('ahorro'); }
  protected openSheet(s: 'cuenta' | 'objetivo' | 'aporta'): void {
    const a = this.account(); this.error.set(''); this.accName.set(a?.name ?? ''); this.accSep.set(a?.separate ?? false); this.accOpen.set(a ? this.text(a.openingBalance) : ''); this.gName.set(''); this.gTarget.set(''); this.gDue.set(''); this.gAmount.set(''); this.sheet.set(s);
  }

  // --- movimientos ---
  protected add(kind: Kind): void {
    this.editing.set(null); this.catByHand = false; this.fKind.set(kind); this.fAmount.set(''); this.fTitle.set(kind === 'TRANSFER' ? 'Traspaso' : ''); this.fCat.set(''); this.fDate.set(this.today); this.fFixed.set(false); this.fAcc.set(''); this.fTo.set(''); this.error.set(''); this.sheet.set('mov');
  }
  protected setKind(k: Kind): void { this.fKind.set(k); if (!this.catByHand) this.fCat.set(''); if (k === 'TRANSFER' && !this.fTitle()) this.fTitle.set('Traspaso'); }
  /** Al escribir un concepto conocido se propone la categoría y la cuenta de la última vez (si no se ha elegido ya otra). */
  protected setTitle(v: string): void {
    this.fTitle.set(v);
    const u = usualFor(v, this.fKind(), this.history());
    if (u && !this.catByHand) { this.fCat.set(u.category); this.fAcc.set(u.accountId ?? ''); }
  }
  protected use(t: MTx): void { this.setTitle(t.title); this.fCat.set(t.category); this.fAcc.set(t.accountId ?? ''); this.fTo.set(t.toAccountId ?? ''); if (!this.fAmount()) this.fAmount.set(this.text(t.amount)); }
  protected fromRepeated(m: Repeated): void { this.add(m.kind as Kind); this.fTitle.set(m.title); this.fCat.set(m.category); this.fAmount.set(this.text(m.amount)); this.fAcc.set(m.accountId ?? ''); }
  protected edit(t: MTx): void {
    this.add(t.kind); this.catByHand = true;
    this.editing.set(t.id); this.fAmount.set(this.text(t.amount)); this.fDate.set(t.date); this.fTitle.set(t.title); this.fCat.set(t.category); this.fAcc.set(t.accountId ?? ''); this.fTo.set(t.toAccountId ?? ''); this.fFixed.set(t.fixed);
  }
  protected async saveTx(): Promise<void> {
    const amount = parseMoney(this.fAmount()); const kind = this.fKind(); const id = this.editing();
    if (!Number.isFinite(amount) || amount <= 0) { this.error.set('Indica un importe mayor que 0.'); return; }
    if (!this.fTitle().trim()) { this.error.set('Escribe un concepto.'); return; }
    if (kind === 'TRANSFER' && (!this.fAcc() || !this.fTo() || this.fAcc() === this.fTo())) { this.error.set('Elige dos cuentas distintas para el traspaso.'); return; }
    const body = { date: this.fDate(), kind, amount, category: kind === 'TRANSFER' ? 'Traspaso' : this.fCat().trim() || 'Otros', title: this.fTitle().trim(), note: this.txs().find((t) => t.id === id)?.note ?? null, accountId: this.fAcc() || null, toAccountId: kind === 'TRANSFER' ? this.fTo() : null, fixed: kind === 'EXPENSE' && this.fFixed() };
    const same = id ? null : sameTx(body, this.history());
    if (same && !await this.ui.confirm(`¿Guardarlo otra vez? Ya tienes «${same.title}» de ${eur(same.amount)}, ${shortDate(same.date)}.`, 'Guardar', false)) return;
    await this.run(async () => { await (id ? this.api.money('PUT', `/tx/${id}`, body) : this.api.money('POST', '/tx', body)); this.sheet.set(null); await this.reload(); }, id ? 'Movimiento actualizado.' : 'Movimiento guardado.');
  }
  protected async dup(): Promise<void> { await this.run(async () => { await this.api.money('POST', `/tx/${this.editing()}/duplicate`); this.sheet.set(null); await this.reload(); }, 'Apuntado con la fecha de hoy.'); }
  protected async del(): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar «${this.fTitle()}»?`)) return;
    await this.run(async () => { await this.api.money('DELETE', `/tx/${this.editing()}`); this.sheet.set(null); await this.reload(); }, 'Movimiento borrado.');
  }

  // --- tiques y capturas ---
  protected readonly complete = (v: Values): Values => { const u = usualFor(v['title'], v['kind'], this.history()); return { ...v, category: v['category'] || u?.category || '', accountId: v['accountId'] || (v['kind'] !== 'TRANSFER' && u?.accountId) || '' }; };
  protected readonly repeated = (v: Values): string => {
    if (v['kind'] === 'TRANSFER' && this.accounts().filter((a) => !a.archived).length < 2) return 'Un traspaso entre tus cuentas no es un gasto. Para guardarlo crea antes las dos cuentas en Ahorro.';
    const amount = parseMoney(v['amount'] ?? '');
    const s = v['date'] && amount > 0 ? sameTx({ date: v['date'], amount, kind: v['kind'], title: v['title'] }, this.history()) : null;
    return s ? `Parece que ya está: «${s.title}», ${eur(s.amount)}, ${shortDate(s.date)}. Márcalo solo si es otro.` : '';
  };
  protected readonly savePhoto = (v: Values): Promise<unknown> => this.api.money('POST', '/tx', {
    date: v['date'], kind: v['kind'], amount: parseMoney(v['amount']), category: v['kind'] === 'TRANSFER' ? 'Traspaso' : v['category'] || 'Otros', title: v['title'].trim(), note: null,
    accountId: v['accountId'] || null, toAccountId: v['kind'] === 'TRANSFER' ? v['toAccountId'] || null : null, fixed: false });

  // --- cuentas y ahorro ---
  protected async saveAccount(archived = this.account()?.archived ?? false): Promise<void> {
    const neg = this.accOpen().trim().startsWith('-'); const n = this.accOpen().trim() === '' ? 0 : parseMoney(this.accOpen().replace(/^\s*-/, ''));
    if (!this.accName().trim() || Number.isNaN(n)) { this.error.set('Indica un nombre y un importe inicial válido.'); return; }
    const a = this.account(); const body = { name: this.accName().trim(), openingBalance: neg ? -n : n, archived, separate: this.accSep() };
    await this.run(async () => { await (a ? this.api.money('PUT', `/accounts/${a.id}`, body) : this.api.money('POST', '/accounts', body)); this.sheet.set(null); await this.reload(); }, 'Cuenta guardada.');
  }
  protected async addGoal(): Promise<void> {
    const t = parseMoney(this.gTarget());
    if (!this.gName().trim() || !Number.isFinite(t) || t <= 0) { this.error.set('Indica un nombre y un importe válido.'); return; }
    await this.run(async () => { await this.api.money('POST', '/goals', { name: this.gName().trim(), target: t, dueDate: this.gDue() || null }); this.sheet.set(null); await this.reload(); }, 'Objetivo creado.');
  }
  protected async contribute(g: MGoal, sign: 1 | -1): Promise<void> {
    const a = parseMoney(this.gAmount());
    if (!Number.isFinite(a) || a <= 0) { this.error.set('Indica un importe válido.'); return; }
    await this.run(async () => { await this.api.money('POST', `/goals/${g.id}/contribute`, { amount: sign * a, date: this.today }); this.sheet.set(null); await this.reload(); }, sign > 0 ? 'Aportación guardada.' : 'Retirada guardada.');
  }
  protected async delGoal(g: MGoal): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar el objetivo «${g.name}» y sus aportaciones?`)) return;
    await this.run(async () => { await this.api.money('DELETE', `/goals/${g.id}`); await this.reload(); }, 'Objetivo borrado.');
  }
  protected async exportCsv(): Promise<void> {
    await this.run(async () => {
      const url = URL.createObjectURL(new Blob([await this.api.moneyCsv()], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = 'fitona-economia.csv'; a.click(); URL.revokeObjectURL(url);
    });
  }
}
