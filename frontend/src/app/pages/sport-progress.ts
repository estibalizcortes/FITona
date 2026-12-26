import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { dec, shiftDate, shortDate, todayIso } from '../core/format';
import { HMeasure, HSleep } from '../core/health';
import { listOf } from '../core/insights';
import { LEVELS, Metric, Turn, advice, load, metrics, monthPair, movers, shape, turn } from '../core/progress';
import { SSession, clockText, durationText, paceText } from '../core/sport';
import { Hero } from '../shared/hero';
import { LineChart } from '../shared/line-chart';

const ARROW: Record<Turn, string> = { up: '↗', down: '↘', same: '→' };
const RANGES: [number, string][] = [[91, '3 meses'], [182, '6 meses'], [364, '1 año']];

/** Progreso: cómo vas ahora (evolución, último mes, forma y consejos). El acumulado está en Estadísticas. */
@Component({
  selector: 'app-sport-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, LineChart, RouterLink],
  template: `
    <app-hero heading="Progreso" pose="celebrating"><p>{{ headline() }}</p></app-hero>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (view(); as v) {
      @if (metric(); as m) {
        <div class="chips scroll" role="group" aria-label="Qué ver en la gráfica">@for (x of chart()!.list; track x.id) { <button type="button" class="chip" [attr.aria-pressed]="x.id === m.id" (click)="picked.set(x.id)">{{ x.name }}</button> }</div>
        <article class="card evo"><p>{{ m.name }} en los últimos 30 días</p>
          <p class="big"><strong>{{ last() === null ? 'Sin dato' : show()(last()!) }}</strong>@if (change(); as c) { <span class="trendy" [class.up]="c.turn === 'up'" [class.down]="c.turn === 'down'">{{ c.text }}</span> }</p>
          <app-line [name]="'Evolución: ' + m.name" [values]="m.values" [labels]="dates()" [format]="show()" [zero]="!m.rate" [sixty]="m.unit === 'min'" />
          <div class="seg" role="group" aria-label="Periodo">@for (r of ranges; track r[0]) { <button type="button" [attr.aria-pressed]="range() === r[0]" (click)="range.set(r[0])">{{ r[1] }}</button> }</div></article>
      }

      <h2>Tu último mes</h2>
      @if (v.month.now.sessions) {
        <ul class="tiles">@for (t of tiles(); track t.name) { <li><span aria-hidden="true">{{ t.icon }}</span><strong>{{ t.value }}</strong>{{ t.name }}@if (t.before) { <span class="trendy" [class.up]="t.turn === 'up'" [class.down]="t.turn === 'down'">{{ arrow[t.turn] }} antes {{ t.before }}</span> }</li> }</ul>
      } @else { <div class="empty"><p>En los últimos 30 días no hay entrenamientos apuntados.</p></div> }

      @if (v.moves.length) {
        <h2>Qué sube y qué baja</h2>
        <ul class="group">@for (m of v.moves; track m.name) { <li><span class="blob" aria-hidden="true">{{ m.icon }}</span><span class="open">{{ m.name }}<small>{{ m.now ? dur(m.now) : 'Nada' }} este mes, antes {{ m.before ? dur(m.before) : 'nada' }}</small></span><span class="trendy" [class.up]="m.turn === 'up'" [class.down]="m.turn === 'down'">{{ arrow[m.turn] }} {{ m.turn === 'up' ? 'Sube' : m.turn === 'down' ? 'Baja' : 'Igual' }}</span></li> }</ul>
      }

      @if (v.tips.more.length) { <h2>Te vendría bien más</h2><ul class="group">@for (a of v.tips.more; track a.title) { <li><span class="blob" aria-hidden="true">{{ a.icon }}</span><span class="open">{{ a.title }}<small>{{ a.why }}</small></span></li> }</ul> }
      @if (v.tips.less.length) { <h2>Te vendría bien menos</h2><ul class="group">@for (a of v.tips.less; track a.title) { <li><span class="blob" aria-hidden="true">{{ a.icon }}</span><span class="open">{{ a.title }}<small>{{ a.why }}</small></span></li> }</ul> }

      <h2>Estado de entrenamiento</h2>
      <article class="card evo"><p class="big"><strong>{{ v.load.name }}</strong></p><p>{{ v.load.text }}</p>
        @if (v.load.level !== null) { <ol class="levels" aria-hidden="true">@for (l of levels; track l) { <li [class.on]="$index === v.load.level">{{ l }}</li> }</ol> }
        <ul class="nums"><li><strong>{{ dur(v.load.week) }}</strong> en los últimos 7 días</li><li><strong>{{ dur(v.load.usual) }}</strong> es tu semana habitual</li></ul></article>

      <h2>Si corrieras hoy</h2>
      @if (v.shape; as f) {
        <ul class="tiles">
          @for (r of f.races; track r.km) { <li><strong>{{ clock(r.seconds) }}</strong>{{ r.name }}{{ r.far ? ' *' : '' }}</li> }
          <li><strong>{{ dec(f.vo2) }}</strong>VO₂ máx. estimado@if (f.before !== null) { <span class="trendy">hace 3 meses {{ dec(f.before) }}</span> }</li>
          <li><strong>{{ pace(f.threshold) }}</strong>umbral de lactato estimado</li>
        </ul>
        @if (farAny()) { <p class="muted">* Aún no has corrido una distancia parecida: es lo mejor posible, con preparación.</p> }
        @if (f.old) { <p class="muted">Sale de una carrera antigua: puede que hoy no la refleje.</p> }
      } @else { <div class="empty"><p>Con una carrera de 3 km o más, con distancia y duración, podré estimar tu VO₂ máx. y tus tiempos.</p></div> }

      <h2>Pulso y sueño</h2>
      <ul class="group">
        <li><span class="blob" aria-hidden="true">❤️</span><span class="open">Pulso entrenando<small>{{ v.month.now.hr === null ? 'Sin pulso este mes. Al leer una captura del reloj se guarda solo.' : v.month.now.maxHr !== null ? 'Máximo del mes, ' + v.month.now.maxHr + ' ppm' : 'Media del mes' }}</small></span>@if (v.month.now.hr !== null) { <span class="side">{{ v.month.now.hr }} ppm</span> }</li>
        @if (v.rest !== null) { <li><span class="blob" aria-hidden="true">🩺</span><span class="open">Pulso en tus mediciones<small>Media del mes</small></span><span class="side">{{ v.rest }} ppm</span></li> }
        <li><span class="blob" aria-hidden="true">😴</span><a class="open" routerLink="/salud" [queryParams]="{ tab: 'mediciones' }">Sueño<small>{{ v.sleep === null ? 'Sin noches este mes. Toca para apuntarlas.' : v.quality !== null ? 'Calidad, ' + dec(v.quality) + ' de 5' : 'Media por noche' }}</small></a>@if (v.sleep !== null) { <span class="side">{{ dur(v.sleep) }}</span> }</li>
      </ul>

      <details class="how"><summary>Cómo se calcula</summary>
        <p>Cada punto de la gráfica resume los 30 días anteriores. «Antes» son los 30 días previos al último mes.</p>
        @if (v.shape; as f) { <p>Los tiempos, el VO₂ máx. y el umbral salen de tu mejor carrera {{ f.old ? 'del último año' : 'de los últimos 90 días' }} ({{ dec(f.from.km) }} km en {{ dur(f.from.minutes) }}, {{ shortDate(f.from.date) }}) con la fórmula de Daniels y Gilbert. Son estimaciones, no mediciones.</p> }
        <p>Los consejos son pautas generales (OMS y sociedades del sueño) aplicadas a lo que apuntas; no sustituyen a un profesional.</p></details>
    } @else if (!error()) { <div class="skeleton" aria-label="Cargando"></div> }
  `,
})
export class SportProgress {
  /** Cambia cuando se guarda algo en Deporte: vuelve a leer. */
  readonly version = input<unknown>();
  private readonly api = inject(Api);
  private readonly today = todayIso();
  protected readonly dec = dec; protected readonly shortDate = shortDate; protected readonly dur = durationText; protected readonly pace = paceText; protected readonly clock = clockText;
  protected readonly arrow = ARROW; protected readonly levels = LEVELS; protected readonly ranges = RANGES;
  protected readonly error = signal(''); protected readonly picked = signal('time'); protected readonly range = signal(RANGES[0][0]);
  private readonly data = signal<{ sessions: SSession[]; sleep: HSleep[]; pulse: HMeasure[] } | null>(null);

  constructor() { effect(() => { this.version(); void this.load(); }); }

  private async load(): Promise<void> {
    // Un año de gráfica más los 30 días que resume su primer punto.
    const to = this.today; const span = { from: shiftDate(to, -395), to };
    try {
      // Salud es un complemento: si no responde, el resto se ve igual.
      const [sessions, sleep, pulse] = await Promise.all([this.api.sport<SSession[]>('GET', '/sessions', undefined, { ...span, status: 'DONE' }),
        this.api.health<HSleep[]>('GET', '/sleep', undefined, span).catch(() => []), this.api.health<HMeasure[]>('GET', '/measures', undefined, { ...span, kind: 'HEART_RATE' }).catch(() => [])]);
      this.data.set({ sessions, sleep, pulse }); this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected readonly view = computed(() => {
    const d = this.data(); if (!d) return null;
    const t = this.today; const month = <T extends { date: string }>(l: T[]): T[] => l.filter((x) => x.date > shiftDate(t, -30)); const avg = (l: number[]): number | null => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
    const round = (n: number | null, k = 1): number | null => (n === null ? null : Math.round(n * k) / k); const nights = month(d.sleep);
    return {
      month: monthPair(d.sessions, t), moves: movers(d.sessions, t), load: load(d.sessions, t), shape: shape(d.sessions, t), tips: advice(d.sessions, d.sleep, t),
      sleep: round(avg(nights.map((n) => n.minutes))), quality: round(avg(nights.flatMap((n) => n.quality ?? [])), 10), rest: round(avg(month(d.pulse).map((p) => p.value))),
    };
  });
  protected readonly headline = computed(() => {
    const v = this.view(); if (!v) return 'Cómo vas ahora.';
    const of = (t: Turn): string => listOf(v.moves.filter((m) => m.turn === t).map((m) => m.name.toLowerCase()));
    const parts = [of('up') && `subes en ${of('up')}`, of('down') && `bajas en ${of('down')}`, of('same') && `te mantienes en ${of('same')}`].filter(Boolean);
    return parts.length ? `Este mes ${parts.join('; ')}.` : 'Cuando entrenes, aquí verás qué sube y qué baja.';
  });
  protected readonly tiles = computed(() => {
    const m = this.view()?.month; if (!m) return []; const { now, before } = m;
    const tile = (icon: string, name: string, a: number | null, b: number | null, f: (n: number) => string, least: number) => (a === null ? [] : [{ icon, name, value: f(a), before: b === null ? '' : f(b), turn: b === null ? ('same' as Turn) : turn(a, b, least) }]);
    return [
      ...tile('📅', now.sessions === 1 ? 'entrenamiento' : 'entrenamientos', now.sessions, before.sessions, dec, 1), ...tile('⏱️', 'en movimiento', now.minutes, before.minutes, durationText, 20),
      ...tile('📍', 'recorridos', now.km || null, before.km, (n) => dec(n) + ' km', 1), ...tile('⛰️', 'de subida', now.climb, before.climb, (n) => dec(n) + ' m', 10),
      ...tile('👟', 'pasos entrenando', now.steps, before.steps, dec, 500), ...tile('🔥', 'kcal según el reloj', now.kcal, before.kcal, dec, 50),
    ];
  });

  // --- gráfica ---
  protected readonly chart = computed(() => { const d = this.data(); return d ? metrics(d.sessions, d.sleep, d.pulse, this.today, this.range()) : null; });
  protected readonly metric = computed<Metric | undefined>(() => { const l = this.chart()?.list ?? []; return l.find((m) => m.id === this.picked()) ?? l[0]; });
  protected readonly dates = computed(() => (this.chart()?.dates ?? []).map((d) => (d === this.today ? 'Hoy' : shortDate(d))));
  protected readonly last = computed(() => this.metric()?.values.at(-1) ?? null);
  protected readonly show = computed(() => { const u = this.metric()?.unit; return (n: number): string => (u === 'min' ? (n && n % 60 === 0 ? `${n / 60} h` : durationText(n)) : u === 'pasos' ? dec(n) : `${dec(n)} ${u}`); });
  protected readonly change = computed(() => {
    const m = this.metric(); const now = this.last(); if (!m || now === null || m.before === null) return null;
    const d = Math.round((now - m.before) * 100) / 100; const t: Turn = d > 0 ? 'up' : d < 0 ? 'down' : 'same';
    return { turn: m.rate ? ('same' as Turn) : t, text: d ? `${ARROW[t]} ${this.show()(Math.abs(d))} ${d > 0 ? 'más' : 'menos'} que el mes anterior` : 'Igual que el mes anterior' };
  });
  protected farAny(): boolean { return !!this.view()?.shape?.races.some((r) => r.far); }
}
