import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { todayIso } from '../core/format';
import { KindConfig, PERSONAL, PersonalEntry, PersonalModule, PersonalRequest, parseAmount, spentOn, sum } from '../core/personal';
import { longDate } from '../core/work';

/** Pantalla de Salud, Economía, Deporte y Cuidado personal: pestañas por tipo, formulario y lista. */
@Component({
  selector: 'app-personal-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section>
      <h1>{{ config().name }}</h1>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (!loaded()) {
        @if (!error()) { <p class="muted" aria-live="polite">Cargando…</p> }
        @else { <button type="button" class="btn" (click)="load()">Reintentar</button> }
      } @else if (needsConsent()) {
        <article class="card">
          <p>Lo que guardes aquí son <strong>datos de salud</strong>. Solo se usan para mostrártelos; puedes descargarlos o borrarlos desde «Yo».</p>
          <button type="button" class="btn primary" (click)="accept()">Acepto que FITona los guarde</button>
        </article>
      } @else {
        <div class="chips">
          @for (k of config().kinds; track k.kind) {
            <button type="button" class="chip" [attr.aria-pressed]="k.kind === kind().kind" (click)="select(k.kind)">{{ k.label }}</button>
          }
        </div>

        @if (config().monthly) {
          <label class="field"><span>Mes</span>
            <input type="month" aria-label="Mes" [value]="month()" (change)="setMonth($any($event.target).value)" /></label>
          <article class="card day" aria-label="Resumen del mes">
            @if (module() === 'money') {
              <p>Ingresos <strong>{{ num(totals().income) }} €</strong> · Gastos <strong>{{ num(totals().expense) }} €</strong> · Balance <strong>{{ num(totals().balance) }} €</strong></p>
            } @else {
              <p><strong>{{ totals().runs }}</strong> {{ totals().runs === 1 ? 'carrera' : 'carreras' }} · <strong>{{ num(totals().km) }} km</strong> · <strong>{{ totals().strength }}</strong> de fuerza · <strong>{{ totals().minutes }}</strong> min</p>
            }
          </article>
        }

        <form class="card" (submit)="save($event)">
          <h2>{{ editing() ? 'Editar' : 'Añadir' }}</h2>
          <label class="field"><span>{{ kind().title }}</span>
            <input type="text" required maxlength="200" [value]="title()" (input)="title.set($any($event.target).value)" /></label>
          <div class="row">
            @if (kind().dated) {
              <label class="field"><span>Fecha</span>
                <input type="date" required [value]="date()" (input)="date.set($any($event.target).value)" /></label>
            }
            @if (kind().amount) {
              <label class="field"><span>{{ kind().amount }}</span>
                <input type="text" inputmode="decimal" [required]="!!kind().required" [value]="amount()" (input)="amount.set($any($event.target).value)" /></label>
            }
            @if (kind().minutes) {
              <label class="field"><span>Minutos (opcional)</span>
                <input type="number" min="1" max="6000" step="1" [value]="minutes()" (input)="minutes.set($any($event.target).value)" /></label>
            }
          </div>
          <label class="field"><span>{{ kind().detail }}</span>
            <textarea rows="2" maxlength="2000" [value]="detail()" (input)="detail.set($any($event.target).value)"></textarea></label>
          <div class="actions">
            <button type="submit" class="btn primary" [disabled]="busy() || !title().trim()">{{ busy() ? 'Guardando…' : 'Guardar' }}</button>
            @if (editing()) { <button type="button" class="btn" (click)="reset()">Cancelar</button> }
          </div>
        </form>

        @if (list().length === 0) {
          <p class="empty muted">Aún no hay nada aquí.</p>
        } @else {
          <ul class="items">
            @for (e of list(); track e.id) {
              <li>
                <div class="between"><strong>{{ e.title }}</strong>
                  @if (e.amount !== null) { <span class="chip-static">{{ num(e.amount) }} {{ kind().unit }}</span> }</div>
                @if (kind().dated) { <div class="muted small">{{ fmt(e.date) }}@if (e.minutes) { · {{ e.minutes }} min }</div> }
                @if (kind().kind === 'BUDGET') { <div class="small">Gastado: {{ num(spent(e.title)) }} € de {{ num(e.amount ?? 0) }} €</div> }
                @if (e.detail) { <div class="muted preview">{{ e.detail }}</div> }
                <div class="actions">
                  @if (kind().daily) {
                    <button type="button" class="btn" [disabled]="busy()" [attr.aria-pressed]="e.doneOn === today" (click)="toggleDone(e)">{{ e.doneOn === today ? 'Hecho hoy ✓' : 'Marcar hecho hoy' }}</button>
                  }
                  <button type="button" class="link" [attr.aria-label]="'Editar ' + e.title" (click)="edit(e)">Editar</button>
                  <button type="button" class="link danger" [disabled]="busy()" [attr.aria-label]="'Borrar ' + e.title" (click)="remove(e)">Borrar</button>
                </div>
              </li>
            }
          </ul>
        }
      }
    </section>
  `,
})
export class PersonalPage implements OnInit {
  /** Llega de route data. */
  readonly module = input.required<PersonalModule>();
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  protected readonly today = todayIso();
  protected readonly config = computed(() => PERSONAL[this.module()]);
  private readonly selected = signal('');
  protected readonly kind = computed<KindConfig>(() => this.config().kinds.find((k) => k.kind === this.selected()) ?? this.config().kinds[0]);
  protected readonly entries = signal<PersonalEntry[]>([]);
  protected readonly month = signal(todayIso().slice(0, 7));
  private readonly inMonth = computed(() => this.entries().filter((e) => e.date.startsWith(this.month())));
  protected readonly list = computed(() =>
    (this.config().monthly ? this.inMonth() : this.entries()).filter((e) => e.kind === this.kind().kind));
  protected readonly totals = computed(() => {
    const of = (k: string) => this.inMonth().filter((e) => e.kind === k);
    const income = sum(of('INCOME')), expense = sum(of('EXPENSE'));
    return {
      income, expense, balance: Math.round((income - expense) * 100) / 100,
      runs: of('RUN').length, km: sum(of('RUN')), strength: of('STRENGTH').length,
      minutes: this.inMonth().reduce((t, e) => t + (e.minutes ?? 0), 0),
    };
  });
  protected readonly loaded = signal(false);
  protected readonly needsConsent = signal(false);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly editing = signal<PersonalEntry | null>(null);
  protected readonly title = signal('');
  protected readonly date = signal(todayIso());
  protected readonly amount = signal('');
  protected readonly minutes = signal('');
  protected readonly detail = signal('');

  ngOnInit(): Promise<void> { return this.load(); }

  protected async load(): Promise<void> {
    this.error.set('');
    try {
      if (this.config().consent) this.needsConsent.set(!(await this.api.personalConsent()).granted);
      this.entries.set(await this.api.personalList(this.module()));
      this.loaded.set(true);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected accept(): Promise<void> {
    return this.run(async () => { await this.api.grantPersonalConsent(); this.needsConsent.set(false); });
  }

  protected select(kind: string): void { this.selected.set(kind); this.reset(); }
  protected setMonth(m: string): void { if (m) { this.month.set(m); this.reset(); } }
  protected spent(category: string): number { return spentOn(this.inMonth(), category); }
  protected num(n: number): string { return n.toLocaleString('es-ES', { maximumFractionDigits: 2 }); }
  protected fmt(iso: string): string { return longDate(iso); }

  protected reset(): void {
    this.editing.set(null); this.error.set('');
    const today = todayIso();
    this.date.set(!this.config().monthly || today.startsWith(this.month()) ? today : `${this.month()}-01`);
    this.title.set(''); this.amount.set(''); this.minutes.set(''); this.detail.set('');
  }

  protected edit(e: PersonalEntry): void {
    this.editing.set(e);
    this.title.set(e.title); this.date.set(e.date); this.detail.set(e.detail ?? '');
    this.amount.set(e.amount === null ? '' : String(e.amount).replace('.', ','));
    this.minutes.set(e.minutes === null ? '' : String(e.minutes));
    window.scrollTo({ top: 0 });
  }

  protected async save(ev: Event): Promise<void> {
    ev.preventDefault();
    const amount = parseAmount(this.amount());
    if (Number.isNaN(amount) || (this.kind().required && amount === null)) {
      this.error.set('Escribe un número válido (sin signo y con dos decimales como máximo).');
      return;
    }
    const old = this.editing();
    const req: PersonalRequest = {
      kind: this.kind().kind, date: this.date(), title: this.title().trim(), amount,
      minutes: this.minutes() ? Number(this.minutes()) : null, detail: this.detail().trim() || null, doneOn: old?.doneOn ?? null,
    };
    await this.run(async () => {
      await this.api.savePersonal(this.module(), req, old?.id);
      this.reset();
      this.entries.set(await this.api.personalList(this.module()));
    });
  }

  protected toggleDone(e: PersonalEntry): Promise<void> {
    return this.run(async () => {
      const { id, module, ...req } = e;
      await this.api.savePersonal(module, { ...req, doneOn: e.doneOn === todayIso() ? null : todayIso() }, id);
      this.entries.set(await this.api.personalList(this.module()));
    });
  }

  protected async remove(e: PersonalEntry): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar «${e.title}»? No se puede deshacer.`)) return;
    await this.run(async () => {
      await this.api.deletePersonal(this.module(), e.id);
      if (this.editing()?.id === e.id) this.reset();
      this.entries.update((list) => list.filter((x) => x.id !== e.id));
    });
  }

  private async run(task: () => Promise<void>): Promise<void> {
    this.busy.set(true); this.error.set('');
    try { await task(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
}
