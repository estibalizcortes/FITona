import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { count, dec, shiftDate, shortDate, todayIso } from '../core/format';
import { HMeasure, HSleep } from '../core/health';
import { listOf } from '../core/insights';
import { Turn, advice, load, metrics, monthPair, movers, shape, turn } from '../core/progress';
import { SSession, clockText, durationText, paceText } from '../core/sport';
import { Hero } from '../shared/hero';

const WORD: Record<Turn, string> = { up: '↗ sube', down: '↘ baja', same: '→ se mantiene' };

/** Progreso: cómo vas ahora (último mes, tendencias, forma y consejos). El acumulado está en Estadísticas. */
@Component({
  selector: 'app-sport-progress',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, RouterLink],
  template: `
    <app-hero heading="Progreso" pose="celebrating"><p>{{ headline() }}</p></app-hero>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (view(); as v) {
      @if (v.chart.list.length) {
        <article class="card"><h2>Cómo vas</h2>
          <div class="chips scroll" role="group" aria-label="Qué ver en la gráfica">@for (m of v.chart.list; track m.id) { <button type="button" class="chip" [attr.aria-pressed]="m.id === metric()?.id" (click)="picked.set(m.id)">{{ m.name }}</button> }</div>
          @if (metric(); as m) {
            <div class="bars dense" role="img" [attr.aria-label]="m.name + ' por semana, en ' + m.unit + ': ' + spoken()">
              @for (x of m.values; track $index; let last = $last) { <span [class.now]="last"><em>{{ x ? short(x) : '' }}</em>@if (x !== null) { <i [style.height.%]="x / top() * 100"></i> }<small>{{ last ? 'hoy' : $index % 3 === 0 ? day(v.chart.from[$index]) : '' }}</small></span> }
            </div>
            <p><strong>{{ m.name }}:</strong> {{ reading() }}</p><p class="muted">Cada barra son siete días, en {{ m.unit }}.</p>
          }</article>
      }
      <article class="card"><h2>Tu último mes</h2>
        @if (v.month.now.sessions) {
          <ul class="nums">
            <li><strong>{{ count(v.month.now.sessions, 'entrenamiento', 'entrenamientos') }}</strong> {{ versus(v.month.now.sessions, v.month.before.sessions, dec) }}</li>
            <li><strong>{{ dur(v.month.now.minutes) }}</strong> en movimiento, {{ versus(v.month.now.minutes, v.month.before.minutes, dur) }}</li>
            @if (v.month.now.km) { <li><strong>{{ dec(v.month.now.km) }} km</strong> {{ versus(v.month.now.km, v.month.before.km, dec) }}</li> }
            @if (v.month.now.climb !== null) { <li><strong>{{ dec(v.month.now.climb) }} m</strong> de subida, {{ versus(v.month.now.climb, v.month.before.climb, dec) }}</li> }
            @if (v.month.now.steps !== null) { <li><strong>{{ dec(v.month.now.steps) }}</strong> pasos entrenando, {{ versus(v.month.now.steps, v.month.before.steps, dec) }}</li> }
            @if (v.month.now.kcal !== null) { <li><strong>{{ dec(v.month.now.kcal) }} kcal</strong> según el reloj</li> }
          </ul>
        } @else { <p>En los últimos 30 días no hay entrenamientos apuntados.</p> }
        @for (m of v.moves; track m.name) { <div class="share"><span>{{ m.icon }} {{ m.name }}<small class="muted"> {{ word[m.turn] }}</small></span><strong>{{ dur(m.now) }}</strong><i><b [style.width.%]="m.now / v.moveMax * 100"></b></i></div> }
        <p class="muted">Últimos 30 días frente a los 30 anteriores.</p></article>

      @if (v.tips.more.length || v.tips.less.length) {
        <article class="card"><h2>Qué te recomiendo</h2>
          @if (v.tips.more.length) { <h3>Hacer más</h3><ul class="advice">@for (a of v.tips.more; track a.title) { <li><strong>{{ a.title }}</strong><span>{{ a.why }}</span></li> }</ul> }
          <h3>Hacer menos</h3>
          @if (v.tips.less.length) { <ul class="advice">@for (a of v.tips.less; track a.title) { <li><strong>{{ a.title }}</strong><span>{{ a.why }}</span></li> }</ul> } @else { <p>Nada que recortar ahora mismo.</p> }
          <p class="muted">Son pautas generales calculadas con lo que apuntas; no sustituyen a un profesional.</p></article>
      }

      <article class="card"><h2>Estado de entrenamiento</h2>
        <p class="state"><strong>{{ v.load.name }}</strong></p><p>{{ v.load.text }}</p>
        <ul class="nums"><li><strong>{{ dur(v.load.week) }}</strong> en los últimos 7 días</li><li><strong>{{ dur(v.load.usual) }}</strong> a la semana antes, de media</li></ul></article>

      <article class="card"><h2>Carrera: tu forma estimada</h2>
        @if (v.shape; as f) {
          <ul class="nums"><li><strong>{{ dec(f.vo2) }}</strong> VO₂ máx.{{ f.before !== null ? ', hace tres meses ' + dec(f.before) : '' }}</li><li><strong>{{ pace(f.threshold) }}</strong> ritmo de umbral de lactato</li></ul>
          <table class="races"><caption>Si corrieras hoy</caption><tbody>@for (r of f.races; track r.km) { <tr><th scope="row">{{ r.name }}{{ r.far ? ' *' : '' }}</th><td>{{ clock(r.seconds) }}</td></tr> }</tbody></table>
          <p class="muted">Sale de tu mejor carrera {{ f.old ? 'del último año' : 'de los últimos 90 días' }}: {{ dec(f.from.km) }} km en {{ dur(f.from.minutes) }}, {{ shortDate(f.from.date) }}.{{ f.old ? ' Es antigua: puede que hoy no la refleje.' : '' }} Es una estimación (fórmula de Daniels y Gilbert), no una medición.</p>
          @if (farAny()) { <p class="muted">* No has corrido últimamente nada cercano a esa distancia: tómalo como lo mejor posible, con preparación.</p> }
        } @else { <p>Con una carrera de 3 km o más, con distancia y duración, podré estimar tu VO₂ máx. y tus tiempos.</p> }</article>

      <article class="card"><h2>Pulso y sueño</h2>
        <ul class="nums">
          @if (v.month.now.hr !== null) { <li><strong>{{ v.month.now.hr }} ppm</strong> de media entrenando, {{ versus(v.month.now.hr, v.month.before.hr, dec) }}</li> }
          @if (v.month.now.maxHr !== null) { <li><strong>{{ v.month.now.maxHr }} ppm</strong> el máximo del mes</li> }
          @if (v.rest !== null) { <li><strong>{{ v.rest }} ppm</strong> de media en tus mediciones</li> }
          @if (v.sleep !== null) { <li><strong>{{ dur(v.sleep) }}</strong> de sueño por noche</li> }
          @if (v.quality !== null) { <li><strong>{{ dec(v.quality) }} de 5</strong> calidad del sueño</li> }
        </ul>
        @if (v.month.now.hr === null) { <p>Sin pulso este mes. Al leer una captura del reloj se guarda solo; también puedes escribirlo en «Más detalles» de un entrenamiento.</p> }
        @if (v.sleep === null) { <p>Sin noches apuntadas este mes. <a routerLink="/salud" [queryParams]="{ tab: 'mediciones' }">Apuntar el sueño</a></p> }
      </article>
    } @else if (!error()) { <div class="skeleton" aria-label="Cargando"></div> }
  `,
})
export class SportProgress {
  /** Cambia cuando se guarda algo en Deporte: vuelve a leer. */
  readonly version = input<unknown>();
  private readonly api = inject(Api);
  private readonly today = todayIso();
  protected readonly count = count; protected readonly dec = dec; protected readonly shortDate = shortDate; protected readonly dur = durationText; protected readonly pace = paceText; protected readonly clock = clockText; protected readonly word = WORD;
  protected readonly error = signal(''); protected readonly picked = signal('time');
  private readonly data = signal<{ sessions: SSession[]; sleep: HSleep[]; pulse: HMeasure[] } | null>(null);

  constructor() { effect(() => { this.version(); void this.load(); }); }

  private async load(): Promise<void> {
    const from = shiftDate(this.today, -364); const to = this.today; const recent = { from: shiftDate(to, -90), to };
    try {
      // Salud es un complemento: si no responde, el resto se ve igual.
      const [sessions, sleep, pulse] = await Promise.all([this.api.sport<SSession[]>('GET', '/sessions', undefined, { from, to, status: 'DONE' }),
        this.api.health<HSleep[]>('GET', '/sleep', undefined, recent).catch(() => []), this.api.health<HMeasure[]>('GET', '/measures', undefined, { ...recent, kind: 'HEART_RATE' }).catch(() => [])]);
      this.data.set({ sessions, sleep, pulse }); this.error.set('');
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected readonly view = computed(() => {
    const d = this.data(); if (!d) return null;
    const t = this.today; const month = <T extends { date: string }>(l: T[]): T[] => l.filter((x) => x.date > shiftDate(t, -30)); const avg = (l: number[]): number | null => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : null);
    const round = (n: number | null, k = 1): number | null => (n === null ? null : Math.round(n * k) / k); const moves = movers(d.sessions, t); const nights = month(d.sleep);
    return {
      chart: metrics(d.sessions, d.sleep, d.pulse, t), month: monthPair(d.sessions, t), moves, moveMax: Math.max(1, ...moves.map((m) => m.now)), load: load(d.sessions, t), shape: shape(d.sessions, t), tips: advice(d.sessions, d.sleep, t),
      sleep: round(avg(nights.map((n) => n.minutes))), quality: round(avg(nights.flatMap((n) => n.quality ?? [])), 10), rest: round(avg(month(d.pulse).map((p) => p.value))),
    };
  });
  protected readonly headline = computed(() => {
    const v = this.view(); if (!v) return 'Cómo vas ahora.';
    const of = (t: Turn): string => listOf(v.moves.filter((m) => m.turn === t).map((m) => m.name.toLowerCase()));
    const parts = [of('up') && `subes en ${of('up')}`, of('down') && `bajas en ${of('down')}`, of('same') && `te mantienes en ${of('same')}`].filter(Boolean);
    return parts.length ? `Este mes ${parts.join('; ')}.` : 'Cuando entrenes, aquí verás qué sube y qué baja.';
  });
  protected readonly metric = computed(() => { const l = this.view()?.chart.list ?? []; return l.find((m) => m.id === this.picked()) ?? l[0]; });
  protected readonly top = computed(() => Math.max(...(this.metric()?.values ?? []).map((x) => x ?? 0), 0.1));
  protected readonly spoken = computed(() => (this.metric()?.values ?? []).map((x) => (x === null ? 'sin dato' : dec(x))).join(', '));
  /** Cuatro últimas barras frente a las cuatro anteriores. */
  protected readonly reading = computed(() => {
    const m = this.metric(); if (!m) return ''; const mean = (l: (number | null)[]): number | null => { const k = l.filter((x) => x !== null); return k.length ? k.reduce((a, b) => a + b, 0) / k.length : null; };
    const now = mean(m.values.slice(-4)); const before = mean(m.values.slice(-8, -4)); const say = (n: number): string => `${dec(Math.round(n * 10) / 10)} ${m.unit}`;
    if (now === null) return 'sin datos en las últimas cuatro semanas.'; if (before === null) return `${say(now)} de media por semana; aún no hay con qué comparar.`;
    const small = ['speed', 'hr', 'rest', 'sleep'].includes(m.id); const t = small ? (Math.abs(now - before) < before * 0.03 ? 'same' : now > before ? 'up' : 'down') : turn(now, before, 1);
    return `${{ up: 'sube', down: 'baja', same: 'se mantiene' }[t]}. ${say(now)} ${small ? 'de media' : 'por semana'} en las últimas cuatro semanas; en las cuatro anteriores, ${say(before)}.`;
  });
  protected farAny(): boolean { return !!this.view()?.shape?.races.some((r) => r.far); }
  protected short(n: number): string { return n >= 1000 ? dec(Math.round(n / 100) / 10) + 'k' : dec(n >= 100 ? Math.round(n) : Math.round(n * 10) / 10); }
  protected day(iso: string): string { return iso.slice(8) + '/' + iso.slice(5, 7); }
  protected versus(now: number, before: number | null, f: (n: number) => string): string { return before === null ? 'sin dato del mes anterior' : now === before ? 'igual que el mes anterior' : `el mes anterior ${f(before)}`; }
}
