import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal, input } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { todayIso } from '../core/format';
import {
  EXPENSE_CATEGORIES, INCOME_CATEGORIES, MAccount, MGoal, MRecurring, MSeries, MSummary, MTx, PALETTE, budgetState, eur, monthLabel, monthNow,
  parseMoney, pctUsed, shiftMonth,
} from '../core/money';

type Tab = 'resumen' | 'movs' | 'presu' | 'pagos' | 'ahorro';

/** Economía manual: resumen del mes, movimientos, presupuestos, pagos periódicos y ahorro. El servidor calcula; aquí solo se muestra. */
@Component({
  selector: 'app-economy-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="economy">
      <h1>Economía</h1>
      <div class="datebar">
        <button type="button" class="icon-btn" (click)="go(-1)" aria-label="Mes anterior">‹</button>
        <div class="date"><strong>{{ label() }}</strong>
          <input type="month" aria-label="Mes" [value]="month()" (change)="setMonth($any($event.target).value)" /></div>
        <button type="button" class="icon-btn" (click)="go(1)" aria-label="Mes siguiente">›</button>
      </div>
      <div class="chips" role="tablist">
        @for (t of tabs; track t[0]) {
          <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === t[0]" [class.on]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button>
        }
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (ok()) { <p class="ok" role="status">{{ ok() }}</p> }

      @switch (tab()) {
        @case ('resumen') {
          @if (sum(); as s) {
            <div class="stats">
              <article class="card stat"><span class="muted small">Ingresos</span><strong class="pos">{{ eur(s.income) }}</strong></article>
              <article class="card stat"><span class="muted small">Gastos</span><strong class="neg">{{ eur(s.expense) }}</strong></article>
              <article class="card stat"><span class="muted small">Balance del mes</span><strong>{{ eur(s.balance) }}</strong></article>
              <article class="card stat"><span class="muted small">Saldo disponible</span><strong>{{ eur(s.available) }}</strong></article>
            </div>
            <p class="muted small">Saldo disponible = dinero inicial + todos los ingresos − todos los gastos. Balance = ingresos − gastos de este mes. Lo aportado a objetivos de ahorro ({{ eur(s.savedInGoals) }}) no cuenta como gasto.</p>
            <p class="small">Gastos fijos: <strong>{{ eur(s.fixedExpense) }}</strong> · variables: <strong>{{ eur(s.variableExpense) }}</strong>.
              Mes anterior: ingresos {{ eur(s.prevIncome) }} · gastos {{ eur(s.prevExpense) }}
              ({{ s.expense - s.prevExpense >= 0 ? '+' : '−' }}{{ eur(abs(s.expense - s.prevExpense)) }} de gasto).</p>
            <article class="card">
              <h2>Gastos por categoría</h2>
              @if (s.byCategory.length === 0) { <p class="muted">Sin gastos este mes.</p> } @else {
                <svg viewBox="0 0 42 42" class="donut" role="img" [attr.aria-label]="'Total de gastos ' + eur(s.expense)">
                  <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#eee" stroke-width="6" />
                  @for (a of arcs(); track a.category) {
                    <circle cx="21" cy="21" r="15.9155" fill="none" [attr.stroke]="a.color" stroke-width="6" [attr.stroke-dasharray]="a.dash" [attr.stroke-dashoffset]="a.offset" />
                  }
                  <text x="21" y="22.5" text-anchor="middle" font-size="4.2" font-weight="700">{{ eur(s.expense) }}</text>
                </svg>
                <ul class="legend">
                  @for (a of arcs(); track a.category) {
                    <li><button type="button" class="link" (click)="openCategory(a.category)"><i [style.background]="a.color"></i> {{ a.category }}</button>
                      <span>{{ eur(a.amount) }} · {{ a.pct }} %</span></li>
                  }
                </ul>
              }
            </article>
            @if (series(); as se) {
              <article class="card">
                <h2>Ingresos frente a gastos</h2>
                <svg viewBox="0 0 300 130" class="chart" role="img" aria-label="Ingresos y gastos de los últimos meses">
                  @for (b of bars(); track b.month) {
                    <rect [attr.x]="b.x" [attr.y]="100 - b.hi" width="16" [attr.height]="b.hi" fill="#58cc02" rx="3" />
                    <rect [attr.x]="b.x + 18" [attr.y]="100 - b.he" width="16" [attr.height]="b.he" fill="#ff9600" rx="3" />
                    <text [attr.x]="b.x + 17" y="115" text-anchor="middle" font-size="9">{{ b.label }}</text>
                  }
                </svg>
                <p class="muted small"><i class="sw" style="background:#58cc02"></i> ingresos <i class="sw" style="background:#ff9600"></i> gastos</p>
                <ul class="items">
                  @for (m of se.months; track m.month) {
                    <li><span>{{ monthLabel(m.month) }}</span><span>{{ eur(m.income) }} − {{ eur(m.expense) }} = <strong>{{ eur(m.saving) }}</strong> · saldo {{ eur(m.balanceEnd) }}</span></li>
                  }
                </ul>
              </article>
              <article class="card">
                <h2>Gasto acumulado del mes</h2>
                <svg viewBox="0 0 300 110" class="chart" role="img" aria-label="Gasto acumulado del mes">
                  <polyline fill="none" stroke="#1cb0f6" stroke-width="3" [attr.points]="line()" />
                  @if (generalBudget(); as g) { <line x1="0" x2="300" [attr.y1]="budgetY()" [attr.y2]="budgetY()" stroke="#ff4b4b" stroke-dasharray="4 3" /> }
                </svg>
                <p class="muted small">Acumulado: {{ eur(lastCum()) }}{{ generalBudget() ? ' · línea roja: presupuesto ' + eur(generalBudget()!.budget) : '' }}</p>
              </article>
            }
            <article class="card">
              <h2>Cuentas</h2>
              @if (accounts().length === 0) { <p class="muted">Opcional: añade tus cuentas para ver el saldo de cada una (el dinero que ya tienes se escribe como saldo inicial).</p> }
              <ul class="items">
                @for (a of accounts(); track a.id) {
                  <li><span>{{ a.name }}{{ a.archived ? ' (archivada)' : '' }}</span><strong>{{ eur(a.balance) }}</strong></li>
                }
              </ul>
              <div class="row">
                <label class="field"><span>Nueva cuenta</span><input type="text" maxlength="60" aria-label="Nombre de la cuenta" [value]="accName()" (input)="accName.set($any($event.target).value)" placeholder="Banco, efectivo…" /></label>
                <label class="field"><span>Saldo inicial (€)</span><input type="text" inputmode="decimal" aria-label="Saldo inicial" [value]="accOpen()" (input)="accOpen.set($any($event.target).value)" /></label>
              </div>
              <button type="button" class="btn" [disabled]="busy()" (click)="addAccount()">Añadir cuenta</button>
            </article>
            @if (s.upcoming.length > 0) {
              <article class="card"><h2>Próximos pagos (30 días)</h2>
                <ul class="items">@for (u of s.upcoming; track u.id) { <li><span>{{ u.title }} · {{ u.nextDate }}</span><strong>{{ eur(u.amount) }}</strong></li> }</ul></article>
            }
          } @else if (!error()) { <p class="muted" aria-live="polite">Cargando…</p> }
        }
        @case ('movs') {
          <article class="card">
            <h2>{{ editing() ? 'Editar movimiento' : 'Nuevo movimiento' }}</h2>
            <div class="chips">
              @for (k of kinds; track k[0]) { <button type="button" class="chip" [class.on]="fKind() === k[0]" (click)="fKind.set(k[0])">{{ k[1] }}</button> }
            </div>
            <div class="row">
              <label class="field"><span>Importe (€)</span><input type="text" inputmode="decimal" aria-label="Importe" [value]="fAmount()" (input)="fAmount.set($any($event.target).value)" /></label>
              <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha del movimiento" [value]="fDate()" (change)="fDate.set($any($event.target).value)" /></label>
            </div>
            <label class="field"><span>Concepto</span><input type="text" maxlength="120" aria-label="Concepto" [value]="fTitle()" (input)="fTitle.set($any($event.target).value)" /></label>
            @if (fKind() !== 'TRANSFER') {
              <label class="field"><span>Categoría</span>
                <input type="text" maxlength="40" list="cats" aria-label="Categoría" [value]="fCat()" (input)="fCat.set($any($event.target).value)" placeholder="Elige o escribe una" />
                <datalist id="cats">@for (c of catOptions(); track c) { <option [value]="c"></option> }</datalist></label>
            }
            @if (accounts().length > 0) {
              <div class="row">
                <label class="field"><span>{{ fKind() === 'TRANSFER' ? 'Desde' : 'Cuenta' }}</span>
                  <select aria-label="Cuenta" (change)="fAcc.set($any($event.target).value)"><option value="">Sin cuenta</option>
                    @for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === fAcc()">{{ a.name }}</option> }</select></label>
                @if (fKind() === 'TRANSFER') {
                  <label class="field"><span>Hacia</span>
                    <select aria-label="Cuenta destino" (change)="fTo.set($any($event.target).value)"><option value="">Elige…</option>
                      @for (a of accounts(); track a.id) { <option [value]="a.id" [selected]="a.id === fTo()">{{ a.name }}</option> }</select></label>
                }
              </div>
            }
            @if (fKind() === 'EXPENSE') {
              <label class="check"><input type="checkbox" [checked]="fFixed()" (change)="fFixed.set($any($event.target).checked)" /> <span>Gasto fijo (se repite cada mes)</span></label>
            }
            <div class="actions">
              <button type="button" class="btn primary" [disabled]="busy()" (click)="saveTx()">{{ busy() ? 'Guardando…' : editing() ? 'Guardar cambios' : 'Añadir' }}</button>
              @if (editing()) { <button type="button" class="btn" (click)="resetForm()">Cancelar</button> }
            </div>
          </article>
          <div class="row">
            <label class="field"><span>Buscar</span><input type="search" aria-label="Buscar movimientos" [value]="q()" (input)="q.set($any($event.target).value)" (change)="loadTx()" /></label>
            <label class="field"><span>Categoría</span><input type="text" aria-label="Filtrar por categoría" [value]="catFilter()" (change)="catFilter.set($any($event.target).value); loadTx()" /></label>
          </div>
          <div class="actions"><button type="button" class="btn" (click)="loadTx()">Filtrar</button><button type="button" class="btn" (click)="exportCsv()">Exportar CSV</button></div>
          @if (txs().length === 0) { <p class="muted">No hay movimientos con este filtro.</p> }
          <ul class="items">
            @for (t of txs(); track t.id) {
              <li class="between">
                <div><strong>{{ t.title }}</strong><div class="muted small">{{ t.date }} · {{ t.kind === 'TRANSFER' ? 'Transferencia' : t.category }}{{ t.fixed ? ' · fijo' : '' }}</div></div>
                <div class="right"><strong [class.pos]="t.kind === 'INCOME'" [class.neg]="t.kind === 'EXPENSE'">{{ t.kind === 'INCOME' ? '+' : t.kind === 'EXPENSE' ? '−' : '' }}{{ eur(t.amount) }}</strong>
                  <div><button type="button" class="link" (click)="edit(t)">Editar</button> <button type="button" class="link" (click)="dup(t)">Duplicar</button>
                    <button type="button" class="link danger" (click)="del(t)" [attr.aria-label]="'Borrar ' + t.title">Borrar</button></div></div>
              </li>
            }
          </ul>
        }
        @case ('presu') {
          @if (sum(); as s) {
            <article class="card">
              <h2>Presupuesto de {{ label() }}</h2>
              @for (b of s.budgets; track b.category) {
                <div class="budget">
                  <div class="between"><strong>{{ b.category ?? 'General' }}</strong><span>{{ eur(b.spent) }} de {{ eur(b.budget) }} · {{ pct(b.spent, b.budget) }} %</span></div>
                  <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="min100(pct(b.spent, b.budget))">
                    <i [style.width.%]="min100(pct(b.spent, b.budget))" [class]="state(b.spent, b.budget)"></i></div>
                  <p class="small">{{ stateText(b.spent, b.budget) }} · quedan {{ eur(max0(b.budget - b.spent)) }}</p>
                </div>
              } @empty { <p class="muted">Aún no has fijado ningún presupuesto para este mes.</p> }
              <div class="row">
                <label class="field"><span>Categoría (vacío = general)</span><input type="text" list="cats" maxlength="40" aria-label="Categoría del presupuesto" [value]="bCat()" (input)="bCat.set($any($event.target).value)" /></label>
                <label class="field"><span>Importe (€)</span><input type="text" inputmode="decimal" aria-label="Importe del presupuesto" [value]="bAmt()" (input)="bAmt.set($any($event.target).value)" /></label>
              </div>
              <div class="actions">
                <button type="button" class="btn primary" [disabled]="busy()" (click)="saveBudget()">Guardar presupuesto</button>
                <button type="button" class="btn" [disabled]="busy()" (click)="copyBudget()">Reutilizar el del mes anterior</button>
              </div>
            </article>
          }
        }
        @case ('pagos') {
          <article class="card">
            <h2>Gastos recurrentes y suscripciones</h2>
            <p class="muted small">Un pago previsto no es un gasto hasta que lo confirmas. FITona no contrata ni cancela nada.</p>
            @for (r of recurring(); track r.id) {
              <div class="budget between">
                <div><strong>{{ r.title }}</strong> <span class="muted small">{{ r.active ? '' : '(cancelado)' }}</span>
                  <div class="small">{{ eur(r.amount) }} · {{ periodName(r.period) }} · próximo {{ r.nextDate }} · {{ eur(r.monthlyEquivalent) }}/mes · {{ eur(r.monthlyEquivalent * 12) }}/año</div></div>
                <div>
                  @if (r.active) { <button type="button" class="btn" [disabled]="busy()" (click)="pay(r)">Confirmar pago</button> }
                  <button type="button" class="link" (click)="toggleRec(r)">{{ r.active ? 'Cancelar' : 'Reactivar' }}</button>
                </div>
              </div>
            } @empty { <p class="muted">Todavía no hay pagos periódicos.</p> }
            <p class="small">Coste mensual equivalente (activos): <strong>{{ eur(monthlyTotal()) }}</strong> · anual: <strong>{{ eur(monthlyTotal() * 12) }}</strong></p>
          </article>
          <article class="card">
            <h2>Nuevo pago periódico</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="120" aria-label="Nombre del pago" [value]="rTitle()" (input)="rTitle.set($any($event.target).value)" /></label>
            <div class="row">
              <label class="field"><span>Importe (€)</span><input type="text" inputmode="decimal" aria-label="Importe del pago" [value]="rAmt()" (input)="rAmt.set($any($event.target).value)" /></label>
              <label class="field"><span>Periodicidad</span>
                <select aria-label="Periodicidad" (change)="rPeriod.set($any($event.target).value)">
                  <option value="MONTHLY">Mensual</option><option value="WEEKLY">Semanal</option><option value="YEARLY">Anual</option></select></label>
            </div>
            <div class="row">
              <label class="field"><span>Próxima fecha</span><input type="date" aria-label="Próxima fecha de pago" [value]="rDate()" (change)="rDate.set($any($event.target).value)" /></label>
              <label class="field"><span>Categoría</span><input type="text" list="cats" maxlength="40" aria-label="Categoría del pago" [value]="rCat()" (input)="rCat.set($any($event.target).value)" /></label>
            </div>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addRecurring()">Añadir pago</button>
          </article>
        }
        @case ('ahorro') {
          <article class="card">
            <h2>Objetivos de ahorro</h2>
            @for (g of goals(); track g.id) {
              <div class="budget">
                <div class="between"><strong>{{ g.name }}</strong><span>{{ eur(g.saved) }} de {{ eur(g.target) }} · {{ g.percent }} %</span></div>
                <div class="bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" [attr.aria-valuenow]="g.percent"><i class="good" [style.width.%]="g.percent"></i></div>
                <p class="small">Faltan {{ eur(g.remaining) }}{{ g.dueDate ? ' · fecha objetivo ' + g.dueDate : '' }}</p>
                <div class="row">
                  <label class="field"><span>Aportar (€, negativo = retirar)</span><input type="text" inputmode="decimal" [attr.aria-label]="'Aportación a ' + g.name" [value]="contrib()[g.id] ?? ''" (input)="setContrib(g.id, $any($event.target).value)" /></label>
                  <button type="button" class="btn" [disabled]="busy()" (click)="contribute(g)">Registrar aportación</button>
                </div>
                <button type="button" class="link danger" (click)="delGoal(g)">Borrar objetivo</button>
              </div>
            } @empty { <p class="muted">Crea un objetivo (viaje, fondo de emergencia…).</p> }
          </article>
          <article class="card">
            <h2>Nuevo objetivo</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre del objetivo" [value]="gName()" (input)="gName.set($any($event.target).value)" /></label>
            <div class="row">
              <label class="field"><span>Importe objetivo (€)</span><input type="text" inputmode="decimal" aria-label="Importe objetivo" [value]="gTarget()" (input)="gTarget.set($any($event.target).value)" /></label>
              <label class="field"><span>Fecha (opcional)</span><input type="date" aria-label="Fecha objetivo" [value]="gDue()" (change)="gDue.set($any($event.target).value)" /></label>
            </div>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addGoal()">Crear objetivo</button>
          </article>
          @if (series(); as se) {
            <article class="card"><h2>Ahorro de cada mes</h2>
              <p class="muted small">Ahorro = ingresos − gastos del mes.</p>
              <ul class="items">@for (m of se.months; track m.month) { <li><span>{{ monthLabel(m.month) }}</span><strong>{{ eur(m.saving) }}</strong></li> }</ul></article>
          }
        }
      }
    </section>
  `,
})
export class EconomyPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly eur = eur;
  protected readonly monthLabel = monthLabel;
  protected readonly tabs: [Tab, string][] = [['resumen', 'Resumen'], ['movs', 'Movimientos'], ['presu', 'Presupuestos'], ['pagos', 'Pagos'], ['ahorro', 'Ahorro']];
  protected readonly kinds: ['EXPENSE' | 'INCOME' | 'TRANSFER', string][] = [['EXPENSE', 'Gasto'], ['INCOME', 'Ingreso'], ['TRANSFER', 'Transferencia']];

  protected readonly tab = signal<Tab>('resumen');
  protected readonly month = signal(monthNow());
  protected readonly label = computed(() => monthLabel(this.month()));
  protected readonly error = signal('');
  protected readonly ok = signal('');
  protected readonly busy = signal(false);
  protected readonly sum = signal<MSummary | null>(null);
  protected readonly series = signal<MSeries | null>(null);
  protected readonly accounts = signal<MAccount[]>([]);
  protected readonly txs = signal<MTx[]>([]);
  protected readonly recurring = signal<MRecurring[]>([]);
  protected readonly goals = signal<MGoal[]>([]);

  protected readonly accName = signal(''); protected readonly accOpen = signal('');
  protected readonly editing = signal<string | null>(null);
  protected readonly fKind = signal<'EXPENSE' | 'INCOME' | 'TRANSFER'>('EXPENSE');
  protected readonly fAmount = signal(''); protected readonly fDate = signal(todayIso()); protected readonly fTitle = signal(''); protected readonly fCat = signal('');
  protected readonly fAcc = signal(''); protected readonly fTo = signal(''); protected readonly fFixed = signal(false);
  protected readonly q = signal(''); protected readonly catFilter = signal('');
  protected readonly bCat = signal(''); protected readonly bAmt = signal('');
  protected readonly rTitle = signal(''); protected readonly rAmt = signal(''); protected readonly rPeriod = signal('MONTHLY');
  protected readonly rDate = signal(todayIso()); protected readonly rCat = signal('Suscripciones');
  protected readonly gName = signal(''); protected readonly gTarget = signal(''); protected readonly gDue = signal('');
  protected readonly contrib = signal<Record<string, string>>({});

  protected readonly catOptions = computed(() => (this.fKind() === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES));
  protected readonly arcs = computed(() => {
    const s = this.sum();
    if (!s || s.expense <= 0) return [];
    let acc = 0;
    return s.byCategory.map((c, i) => {
      const pct = (c.amount / s.expense) * 100;
      const a = { category: c.category, amount: c.amount, pct: Math.round(pct), color: PALETTE[i % PALETTE.length], dash: `${pct} ${100 - pct}`, offset: 25 - acc };
      acc += pct;
      return a;
    });
  });
  protected readonly bars = computed(() => {
    const m = this.series()?.months ?? [];
    const max = Math.max(1, ...m.flatMap((x) => [x.income, x.expense]));
    return m.map((x, i) => ({ month: x.month, x: 8 + i * (284 / Math.max(1, m.length)), hi: (x.income / max) * 90, he: (x.expense / max) * 90, label: x.month.slice(5) }));
  });
  protected readonly generalBudget = computed(() => this.sum()?.budgets.find((b) => b.category === null) ?? null);
  protected readonly lastCum = computed(() => this.series()?.days.at(-1)?.cumulative ?? 0);
  private readonly lineMax = computed(() => Math.max(1, this.lastCum(), this.generalBudget()?.budget ?? 0));
  protected readonly line = computed(() => {
    const d = this.series()?.days ?? [];
    const n = Math.max(1, d.length - 1);
    return d.map((p, i) => `${(i / n) * 300},${105 - (p.cumulative / this.lineMax()) * 100}`).join(' ');
  });
  protected readonly budgetY = computed(() => 105 - ((this.generalBudget()?.budget ?? 0) / this.lineMax()) * 100);
  protected readonly monthlyTotal = computed(() => this.recurring().filter((r) => r.active && r.kind === 'EXPENSE').reduce((a, r) => a + r.monthlyEquivalent, 0));

  protected abs(n: number): number { return Math.abs(n); }
  protected pct(s: number, b: number): number { return pctUsed(s, b); }
  protected min100(n: number): number { return Math.min(100, n); }
  protected max0(n: number): number { return Math.max(0, n); }
  protected state(s: number, b: number): string { return budgetState(s, b); }
  protected stateText(s: number, b: number): string { const st = budgetState(s, b); return st === 'over' ? 'Presupuesto superado' : st === 'near' ? 'Cerca del límite' : 'Dentro del presupuesto'; }
  protected periodName(p: string): string { return p === 'WEEKLY' ? 'semanal' : p === 'YEARLY' ? 'anual' : 'mensual'; }

  /** ?tab=… permite abrir directamente una pestaña (p. ej. desde el registro rápido). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });

  async ngOnInit(): Promise<void> {
    const tp = this.tabParam();
    if (tp && ['resumen','movs','presu','pagos','ahorro'].includes(tp)) this.tab.set(tp as never); await this.reload(); }

  protected go(d: number): void { this.month.set(shiftMonth(this.month(), d)); void this.reload(); }
  protected setMonth(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) { this.month.set(v); void this.reload(); } }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.ok.set('');
    try { await f(); if (done) this.ok.set(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected async reload(): Promise<void> {
    this.error.set('');
    const m = this.month();
    try {
      const [s, se, acc, rec, goals, tx] = await Promise.all([
        this.api.money<MSummary>('GET', '/summary', undefined, { month: m }), this.api.money<MSeries>('GET', '/series', undefined, { month: m, months: '6' }),
        this.api.money<MAccount[]>('GET', '/accounts'), this.api.money<MRecurring[]>('GET', '/recurring'), this.api.money<MGoal[]>('GET', '/goals'),
        this.api.money<MTx[]>('GET', '/tx', undefined, this.txParams()),
      ]);
      this.sum.set(s); this.series.set(se); this.accounts.set(acc); this.recurring.set(rec); this.goals.set(goals); this.txs.set(tx);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  private txParams(): Record<string, string> {
    const p: Record<string, string> = { month: this.month() };
    if (this.q().trim()) p['q'] = this.q().trim();
    if (this.catFilter().trim()) p['category'] = this.catFilter().trim();
    return p;
  }
  protected async loadTx(): Promise<void> {
    try { this.txs.set(await this.api.money<MTx[]>('GET', '/tx', undefined, this.txParams())); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected openCategory(c: string): void { this.catFilter.set(c); this.tab.set('movs'); void this.loadTx(); }

  protected async addAccount(): Promise<void> {
    const open = this.accOpen().trim() === '' ? 0 : parseMoney(this.accOpen());
    if (!this.accName().trim() || Number.isNaN(open)) { this.error.set('Indica un nombre y un saldo inicial válido.'); return; }
    await this.run(async () => { await this.api.money('POST', '/accounts', { name: this.accName().trim(), openingBalance: open }); this.accName.set(''); this.accOpen.set(''); await this.reload(); }, 'Cuenta añadida.');
  }

  protected resetForm(): void { this.editing.set(null); this.fAmount.set(''); this.fTitle.set(''); this.fCat.set(''); this.fFixed.set(false); this.fTo.set(''); }
  protected edit(t: MTx): void {
    this.editing.set(t.id); this.fKind.set(t.kind); this.fAmount.set(String(t.amount).replace('.', ',')); this.fDate.set(t.date); this.fTitle.set(t.title);
    this.fCat.set(t.category); this.fAcc.set(t.accountId ?? ''); this.fTo.set(t.toAccountId ?? ''); this.fFixed.set(t.fixed); this.tab.set('movs');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  protected async saveTx(): Promise<void> {
    const amount = parseMoney(this.fAmount());
    const kind = this.fKind();
    if (!Number.isFinite(amount) || amount <= 0) { this.error.set('Indica un importe mayor que 0.'); return; }
    if (!this.fTitle().trim()) { this.error.set('Escribe un concepto.'); return; }
    const category = kind === 'TRANSFER' ? 'Traspaso' : this.fCat().trim() || 'Otros';
    const body = { date: this.fDate(), kind, amount, category, title: this.fTitle().trim(), note: null, accountId: this.fAcc() || null, toAccountId: kind === 'TRANSFER' ? this.fTo() || null : null, fixed: kind === 'EXPENSE' && this.fFixed() };
    await this.run(async () => {
      if (this.editing()) await this.api.money('PUT', `/tx/${this.editing()}`, body); else await this.api.money('POST', '/tx', body);
      this.resetForm(); await this.reload();
    }, this.editing() ? 'Movimiento actualizado.' : 'Movimiento guardado.');
  }
  protected async dup(t: MTx): Promise<void> { await this.run(async () => { await this.api.money('POST', `/tx/${t.id}/duplicate`); await this.reload(); }, 'Duplicado con la fecha de hoy.'); }
  protected async del(t: MTx): Promise<void> {
    if (!confirm(`¿Borrar «${t.title}»?`)) return;
    await this.run(async () => { await this.api.money('DELETE', `/tx/${t.id}`); await this.reload(); }, 'Borrado.');
  }

  protected async saveBudget(): Promise<void> {
    const a = parseMoney(this.bAmt());
    if (!Number.isFinite(a)) { this.error.set('Indica un importe válido.'); return; }
    await this.run(async () => { await this.api.money('PUT', '/budgets', { month: this.month(), category: this.bCat().trim() || null, amount: a }); this.bAmt.set(''); await this.reload(); }, 'Presupuesto guardado.');
  }
  protected async copyBudget(): Promise<void> {
    await this.run(async () => { await this.api.money('POST', '/budgets/copy', { from: shiftMonth(this.month(), -1), to: this.month() }); await this.reload(); }, 'Presupuestos del mes anterior copiados (los que ya tenías no se tocan).');
  }

  protected async addRecurring(): Promise<void> {
    const a = parseMoney(this.rAmt());
    if (!this.rTitle().trim() || !Number.isFinite(a) || a <= 0) { this.error.set('Indica nombre e importe válido.'); return; }
    await this.run(async () => {
      await this.api.money('POST', '/recurring', { title: this.rTitle().trim(), kind: 'EXPENSE', amount: a, category: this.rCat().trim() || 'Otros', period: this.rPeriod(), nextDate: this.rDate(), active: true, accountId: null });
      this.rTitle.set(''); this.rAmt.set(''); await this.reload();
    }, 'Pago periódico añadido.');
  }
  protected async pay(r: MRecurring): Promise<void> { await this.run(async () => { await this.api.money('POST', `/recurring/${r.id}/pay`); await this.reload(); }, `Pago de «${r.title}» registrado como gasto.`); }
  protected async toggleRec(r: MRecurring): Promise<void> {
    await this.run(async () => {
      await this.api.money('PUT', `/recurring/${r.id}`, { title: r.title, kind: r.kind, amount: r.amount, category: r.category, period: r.period, nextDate: r.nextDate, active: !r.active, accountId: r.accountId });
      await this.reload();
    });
  }

  protected async addGoal(): Promise<void> {
    const t = parseMoney(this.gTarget());
    if (!this.gName().trim() || !Number.isFinite(t) || t <= 0) { this.error.set('Indica nombre e importe objetivo válido.'); return; }
    await this.run(async () => { await this.api.money('POST', '/goals', { name: this.gName().trim(), target: t, dueDate: this.gDue() || null }); this.gName.set(''); this.gTarget.set(''); await this.reload(); }, 'Objetivo creado.');
  }
  protected setContrib(id: string, v: string): void { this.contrib.update((c) => ({ ...c, [id]: v })); }
  protected async contribute(g: MGoal): Promise<void> {
    const a = parseMoney((this.contrib()[g.id] ?? '').replace(/^-/, ''));
    const neg = (this.contrib()[g.id] ?? '').trim().startsWith('-');
    if (!Number.isFinite(a) || a <= 0) { this.error.set('Indica un importe válido.'); return; }
    await this.run(async () => { await this.api.money('POST', `/goals/${g.id}/contribute`, { amount: neg ? -a : a, date: todayIso() }); this.setContrib(g.id, ''); await this.reload(); }, 'Aportación registrada.');
  }
  protected async delGoal(g: MGoal): Promise<void> {
    if (!confirm(`¿Borrar el objetivo «${g.name}» y sus aportaciones?`)) return;
    await this.run(async () => { await this.api.money('DELETE', `/goals/${g.id}`); await this.reload(); }, 'Objetivo borrado.');
  }

  protected async exportCsv(): Promise<void> {
    await this.run(async () => {
      const csv = await this.api.moneyCsv();
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const a = document.createElement('a'); a.href = url; a.download = 'fitona-economia.csv'; a.click(); URL.revokeObjectURL(url);
    });
  }
}
