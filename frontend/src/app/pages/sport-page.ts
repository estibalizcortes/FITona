import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal, input } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { urlTab } from '../core/tabs';
import { dec, shortDate, todayIso } from '../core/format';
import { monthLabel, monthNow, parseMoney, shiftMonth } from '../core/money';
import {
  BACHATA_KINDS, RUN_KINDS, SExPoint, SItem, SRoutine, SSession, SSet, SStats, SStatus, SType, STATUS_NAMES, TYPE_ICONS, TYPE_NAMES, durationText, paceFrom, paceText, parseTrack,
} from '../core/sport';

type Tab = 'resumen' | 'registrar' | 'calendario' | 'rutinas';
interface LiveSet { exercise: string; setNo: number; reps: string; weight: string; done: boolean }
const DRAFT = 'fitona.sport.draft';
/** Una serie se identifica por ejercicio + número (la vista puede traer una copia anterior del objeto). */
const same = (a: LiveSet, b: LiveSet): boolean => a.exercise === b.exercise && a.setNo === b.setNo;

/** Deporte: registra y planifica carrera, fuerza, bachata, caminatas y actividades propias; lo planificado no es lo realizado. */
@Component({
  selector: 'app-sport-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="sport">
      <h1>Deporte</h1>
      <div class="chips" role="tablist">
        @for (t of tabs; track t[0]) { <button type="button" role="tab" class="chip" [attr.aria-selected]="tab() === t[0]" [class.on]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}</button> }
      </div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (ok()) { <p class="ok" role="status">{{ ok() }}</p> }

      @switch (tab()) {
        @case ('resumen') {
          @if (stats(); as s) {
            <div class="stats">
              <article class="card stat"><span class="muted small">Entrenamientos esta semana</span><strong>{{ s.weekSessions }}</strong></article>
              <article class="card stat"><span class="muted small">Tiempo activo</span><strong>{{ dur(s.weekMinutes) }}</strong></article>
              <article class="card stat"><span class="muted small">Distancia</span><strong>{{ dec(s.weekKm) }} km</strong></article>
              <article class="card stat"><span class="muted small">Fuerza · Bachata</span><strong>{{ s.weekStrength }} · {{ s.weekBachataHours }} h</strong></article>
            </div>
            <p class="small">Próximo entrenamiento planificado: <strong>{{ s.nextPlanned ? shortDate(s.nextPlanned) : 'ninguno' }}</strong>. Las calorías gastadas no se muestran: serían solo estimaciones.</p>
            <article class="card"><h2>Tiempo por actividad (90 días)</h2>
              <ul class="items">@for (b of s.byType; track b.type) { <li><span>{{ icon(b.type) }} {{ typeName(b.type) }}</span><strong>{{ dur(b.minutes) }}</strong></li> } @empty { <li class="muted">Aún no hay entrenamientos realizados.</li> }</ul></article>
            @if (s.runs.length > 0) {
              <article class="card"><h2>Carrera</h2>
                @if (runLine()) { <svg viewBox="0 0 300 100" class="chart" role="img" aria-label="Evolución del ritmo"><polyline fill="none" stroke="#ff9600" stroke-width="3" [attr.points]="runLine()" /></svg>
                  <p class="muted small">Evolución del ritmo (más abajo = más rápido).</p> }
                <p class="small">Más larga: {{ s.longestRun?.distanceKm ? (dec(s.longestRun.distanceKm) + ' km (' + shortDate(s.longestRun.date) + ')') : '—' }} · Ritmo más rápido (≥ 1 km): {{ s.fastestRun ? pace(s.fastestRun.paceSecPerKm) + ' (' + shortDate(s.fastestRun.date) + ')' : '—' }}</p></article>
            }
            @if (exNames().length > 0) {
              <article class="card"><h2>Progresión de fuerza</h2>
                <label class="field"><span>Ejercicio</span><select aria-label="Ejercicio" (change)="exSel.set($any($event.target).value)">@for (n of exNames(); track n) { <option [value]="n" [selected]="n === exCurrent()">{{ n }}</option> }</select></label>
                <ul class="items">@for (p of exPoints(); track p.date) { <li><span>{{ shortDate(p.date) }}</span><span>máx. {{ p.maxWeightKg ?? '—' }} kg · volumen {{ p.volumeKg }} kg · {{ p.sets }} series</span></li> }</ul></article>
            }
          } @else if (!error()) { <p class="muted">Cargando…</p> }
        }
        @case ('registrar') {
          <article class="card">
            <h2>{{ editId() ? 'Editar entrenamiento' : 'Nuevo entrenamiento' }}</h2>
            <label class="btn">⬆️ Importar un archivo GPX o TCX (Garmin, Strava…)<input type="file" accept=".gpx,.tcx,application/gpx+xml,text/xml" aria-label="Importar archivo GPX o TCX" class="sr-only" (change)="importTrack($event)" /></label>
            <p class="muted small">El archivo se lee en tu móvil y solo rellena duración, distancia y fecha: tú revisas y guardas. No se conecta con Garmin ni se envía a ningún sitio (los .FIT no se pueden leer todavía).</p>
            <div class="chips">@for (t of typeKeys; track t) { <button type="button" class="chip" [class.on]="fType() === t" (click)="fType.set(t)">{{ icon(t) }} {{ typeName(t) }}</button> }</div>
            <div class="chips">@for (s of statusKeys; track s) { <button type="button" class="chip" [class.on]="fStatus() === s" (click)="fStatus.set(s)">{{ statusName(s) }}</button> }</div>
            <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha del entrenamiento" [value]="fDate()" (change)="fDate.set($any($event.target).value)" /></label>
            @if (fType() === 'CUSTOM') { <label class="field"><span>Actividad</span><input type="text" maxlength="80" aria-label="Nombre de la actividad" [value]="fLabel()" (input)="fLabel.set($any($event.target).value)" placeholder="Yoga, natación…" /></label> }
            @if (fType() === 'RUN') { <label class="field"><span>Tipo de entrenamiento</span><select aria-label="Tipo de carrera" (change)="fSub.set($any($event.target).value)"><option value="">Sin indicar</option>@for (k of runKinds; track k) { <option [value]="k" [selected]="fSub() === k">{{ k }}</option> }</select></label> }
            @if (fType() === 'BACHATA') { <label class="field"><span>Tipo de sesión</span><select aria-label="Tipo de bachata" (change)="fSub.set($any($event.target).value)"><option value="">Sin indicar</option>@for (k of bachataKinds; track k) { <option [value]="k" [selected]="fSub() === k">{{ k }}</option> }</select></label> }
            @if (fType() !== 'STRENGTH' || fStatus() !== 'DONE') {
              <div class="row">
                <label class="field"><span>Duración (min)</span><input type="text" inputmode="numeric" aria-label="Duración en minutos" [value]="fDur()" (input)="fDur.set($any($event.target).value)" /></label>
                @if (fType() === 'RUN' || fType() === 'WALK') { <label class="field"><span>Distancia (km)</span><input type="text" inputmode="decimal" aria-label="Distancia en km" [value]="fKm()" (input)="fKm.set($any($event.target).value)" /></label> }
              </div>
              @if (livePace()) { <p class="small">Ritmo medio: <strong>{{ livePace() }}</strong></p> }
            }
            @if (fType() === 'RUN' || fType() === 'WALK') { <label class="field"><span>Frecuencia cardíaca media (opcional)</span><input type="text" inputmode="numeric" aria-label="Frecuencia cardíaca" [value]="fHr()" (input)="fHr.set($any($event.target).value)" /></label> }
            <label class="field"><span>Esfuerzo percibido (RPE 1-10, opcional)</span><select aria-label="RPE" (change)="fRpe.set($any($event.target).value)"><option value="">Sin indicar</option>@for (n of [1,2,3,4,5,6,7,8,9,10]; track n) { <option [value]="n" [selected]="fRpe() === '' + n">{{ n }}</option> }</select></label>
            @if (fType() === 'BACHATA') { <label class="field"><span>Figuras o técnicas (opcional)</span><input type="text" maxlength="300" aria-label="Técnicas" [value]="fTech()" (input)="fTech.set($any($event.target).value)" /></label> }
            <label class="field"><span>Sensaciones / observaciones</span><input type="text" maxlength="200" aria-label="Sensaciones" [value]="fFeel()" (input)="fFeel.set($any($event.target).value)" /></label>
            @if (fType() === 'STRENGTH') {
              <label class="field"><span>Rutina</span><select aria-label="Rutina de fuerza" (change)="pickRoutine($any($event.target).value)"><option value="">Sin rutina</option>@for (r of strengthRoutines(); track r.id) { <option [value]="r.id" [selected]="r.id === fRoutine()">{{ r.name }}</option> }</select></label>
              @if (fStatus() === 'DONE') {
                <h3>Series</h3>
                @for (g of liveGroups(); track g[0]) {
                  <div class="exercise"><strong>{{ g[0] }}</strong> @if (lastHint()[g[0]]) { <span class="muted small">última vez: {{ lastHint()[g[0]] }}</span> }
                    @for (s of g[1]; track s.setNo) {
                      <div class="setrow">
                        <label class="check"><input type="checkbox" [checked]="s.done" (change)="toggleSet(s)" [attr.aria-label]="'Serie ' + s.setNo + ' de ' + g[0] + ' hecha'" /></label>
                        <span>Serie {{ s.setNo }}</span>
                        <input type="text" inputmode="numeric" [attr.aria-label]="'Repeticiones ' + g[0] + ' serie ' + s.setNo" [value]="s.reps" (input)="setField(s, 'reps', $any($event.target).value)" placeholder="reps" />
                        <input type="text" inputmode="decimal" [attr.aria-label]="'Peso ' + g[0] + ' serie ' + s.setNo" [value]="s.weight" (input)="setField(s, 'weight', $any($event.target).value)" placeholder="kg" />
                      </div>
                    }
                    <button type="button" class="link" (click)="addSet(g[0])">+ serie</button></div>
                }
                <div class="row">
                  <label class="field"><span>Añadir ejercicio</span><input type="text" maxlength="120" aria-label="Nuevo ejercicio" [value]="newEx()" (input)="newEx.set($any($event.target).value)" /></label>
                  <button type="button" class="btn" (click)="addExercise()">Añadir</button>
                </div>
                <div class="actions"><button type="button" class="btn" (click)="startRest(90)">⏱ Descanso 90 s</button><button type="button" class="btn" (click)="startRest(60)">⏱ 60 s</button>
                  @if (rest() > 0) { <strong aria-live="polite">{{ rest() }} s</strong> }</div>
                <p class="muted small">El borrador se guarda en este móvil: si cierras la app, lo recuperas.</p>
              }
            }
            <label class="field"><span>Notas</span><input type="text" maxlength="500" aria-label="Notas del entrenamiento" [value]="fNote()" (input)="fNote.set($any($event.target).value)" /></label>
            <div class="actions">
              <button type="button" class="btn primary" [disabled]="busy()" (click)="save()">{{ editId() ? 'Guardar cambios' : 'Guardar' }}</button>
              @if (editId() || hasDraft()) { <button type="button" class="btn" (click)="reset()">{{ editId() ? 'Cancelar' : 'Descartar borrador' }}</button> }
            </div>
          </article>
        }
        @case ('calendario') {
          <div class="datebar">
            <button type="button" class="icon-btn" (click)="goMonth(-1)" aria-label="Mes anterior">‹</button>
            <div class="date"><strong>{{ monthLabel(month()) }}</strong><input type="month" aria-label="Mes" [value]="month()" (change)="setMonth($any($event.target).value)" /></div>
            <button type="button" class="icon-btn" (click)="goMonth(1)" aria-label="Mes siguiente">›</button>
          </div>
          <p class="muted small">🗓 planificado · ✓ realizado · ✕ cancelado · 💤 descanso. Un día sin marca es «sin registro», no un fallo.</p>
          <ul class="items">
            @for (s of monthSessions(); track s.id) {
              <li class="between"><div><strong>{{ shortDate(s.date) }} · {{ icon(s.type) }} {{ s.label ?? typeName(s.type) }}</strong> <span class="muted small">{{ statusName(s.status) }}</span>
                  <div class="small">{{ dur(s.durationMin) }}{{ s.distanceKm ? ' · ' + dec(s.distanceKm) + ' km · ' + pace(s.paceSecPerKm) : '' }}{{ s.routineName ? ' · ' + s.routineName : '' }}{{ s.rpe ? ' · RPE ' + s.rpe : '' }}</div></div>
                <span>@if (s.status === 'PLANNED') { <button type="button" class="btn" (click)="complete(s)">Marcar realizado</button> }
                  <button type="button" class="link" (click)="edit(s)">Editar</button> <button type="button" class="link danger" (click)="del(s)" [attr.aria-label]="'Borrar entrenamiento del ' + s.date">Borrar</button></span></li>
            } @empty { <li class="muted">Nada este mes.</li> }
          </ul>
        }
        @case ('rutinas') {
          @for (r of routines(); track r.id) {
            <article class="card"><div class="between"><h2>{{ r.name }} <span class="muted small">({{ r.kind === 'RUN' ? 'carrera' : 'fuerza' }})</span></h2>
                <span><button type="button" class="link" (click)="editRoutine(r)">Editar</button> <button type="button" class="link danger" (click)="delRoutine(r)">Borrar</button></span></div>
              <ol>@for (i of r.items; track $index) { <li>{{ i.name }}{{ i.sets ? ' · ' + i.sets + '×' + (i.reps ?? '') : '' }}{{ i.weightKg ? ' · ' + i.weightKg + ' kg' : '' }}{{ i.durationSec ? ' · ' + i.durationSec + ' s' : '' }}{{ i.distanceKm ? ' · ' + i.distanceKm + ' km' : '' }}{{ i.restSec ? ' · descanso ' + i.restSec + ' s' : '' }}</li> }</ol></article>
          } @empty { <p class="muted">Crea una rutina de fuerza (Rutina A, Tren superior…) o un plan de carrera.</p> }
          <article class="card">
            <h2>{{ rId() ? 'Editar rutina' : 'Nueva rutina' }}</h2>
            <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre de la rutina" [value]="rName()" (input)="rName.set($any($event.target).value)" /></label>
            <div class="chips"><button type="button" class="chip" [class.on]="rKind() === 'STRENGTH'" (click)="rKind.set('STRENGTH')">Fuerza</button><button type="button" class="chip" [class.on]="rKind() === 'RUN'" (click)="rKind.set('RUN')">Carrera</button></div>
            @for (it of rItems(); track $index) {
              <div class="between"><span>{{ $index + 1 }}. {{ it.name }}{{ it.sets ? ' · ' + it.sets + '×' + (it.reps ?? '') : '' }}{{ it.weightKg ? ' · ' + it.weightKg + ' kg' : '' }}{{ it.durationSec ? ' · ' + it.durationSec + ' s' : '' }}{{ it.distanceKm ? ' · ' + it.distanceKm + ' km' : '' }}</span>
                <button type="button" class="link danger" (click)="rItems.set(without(rItems(), $index))" [attr.aria-label]="'Quitar ' + it.name">Quitar</button></div>
            }
            <div class="row">
              <label class="field"><span>{{ rKind() === 'RUN' ? 'Fase' : 'Ejercicio' }}</span><input type="text" maxlength="120" aria-label="Nombre del paso" [value]="iName()" (input)="iName.set($any($event.target).value)" /></label>
              <label class="field"><span>Series</span><input type="text" inputmode="numeric" aria-label="Series" [value]="iSets()" (input)="iSets.set($any($event.target).value)" /></label>
              <label class="field"><span>Reps</span><input type="text" inputmode="numeric" aria-label="Repeticiones" [value]="iReps()" (input)="iReps.set($any($event.target).value)" /></label>
              <label class="field"><span>Peso (kg)</span><input type="text" inputmode="decimal" aria-label="Peso en kg" [value]="iKg()" (input)="iKg.set($any($event.target).value)" /></label>
              <label class="field"><span>Duración (s)</span><input type="text" inputmode="numeric" aria-label="Duración en segundos" [value]="iSec()" (input)="iSec.set($any($event.target).value)" /></label>
              <label class="field"><span>Descanso (s)</span><input type="text" inputmode="numeric" aria-label="Descanso en segundos" [value]="iRest()" (input)="iRest.set($any($event.target).value)" /></label>
            </div>
            <button type="button" class="btn" (click)="addItem()">Añadir paso</button>
            <div class="actions"><button type="button" class="btn primary" [disabled]="busy()" (click)="saveRoutine()">Guardar rutina</button>@if (rId()) { <button type="button" class="btn" (click)="resetRoutine()">Cancelar</button> }</div>
          </article>
        }
      }
    </section>
  `,
})
export class SportPage implements OnInit, OnDestroy {
  protected readonly dec = dec; protected readonly shortDate = shortDate;
  private readonly api = inject(Api);
  protected readonly monthLabel = monthLabel;
  protected readonly runKinds = RUN_KINDS; protected readonly bachataKinds = BACHATA_KINDS;
  protected readonly typeKeys: SType[] = ['RUN', 'STRENGTH', 'BACHATA', 'WALK', 'CUSTOM'];
  protected readonly statusKeys: SStatus[] = ['DONE', 'PLANNED', 'CANCELLED', 'REST'];
  protected readonly tabs: [Tab, string][] = [['resumen', 'Resumen'], ['registrar', 'Registrar'], ['calendario', 'Calendario'], ['rutinas', 'Rutinas']];
  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly error = signal(''); protected readonly ok = signal(''); protected readonly busy = signal(false);
  protected readonly stats = signal<SStats | null>(null); protected readonly sessions = signal<SSession[]>([]); protected readonly routines = signal<SRoutine[]>([]);
  protected readonly month = signal(monthNow()); protected readonly exSel = signal('');
  protected readonly editId = signal<string | null>(null);
  protected readonly fType = signal<SType>('RUN'); protected readonly fStatus = signal<SStatus>('DONE'); protected readonly fDate = signal(todayIso()); protected readonly fLabel = signal(''); protected readonly fSub = signal('');
  protected readonly fDur = signal(''); protected readonly fKm = signal(''); protected readonly fHr = signal(''); protected readonly fRpe = signal(''); protected readonly fTech = signal(''); protected readonly fFeel = signal(''); protected readonly fNote = signal('');
  protected readonly fRoutine = signal(''); protected readonly live = signal<LiveSet[]>([]); protected readonly newEx = signal(''); protected readonly rest = signal(0); protected readonly lastHint = signal<Record<string, string>>({});
  protected readonly rId = signal<string | null>(null); protected readonly rName = signal(''); protected readonly rKind = signal<'STRENGTH' | 'RUN'>('STRENGTH'); protected readonly rItems = signal<SItem[]>([]);
  protected readonly iName = signal(''); protected readonly iSets = signal(''); protected readonly iReps = signal(''); protected readonly iKg = signal(''); protected readonly iSec = signal(''); protected readonly iRest = signal('');
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly strengthRoutines = computed(() => this.routines().filter((r) => r.kind === 'STRENGTH'));
  protected readonly monthSessions = computed(() => this.sessions().filter((s) => s.date.startsWith(this.month())).sort((a, b) => a.date.localeCompare(b.date)));
  protected readonly exNames = computed(() => Object.keys(this.stats()?.strength ?? {}));
  protected readonly exCurrent = computed(() => this.exSel() || this.exNames()[0] || '');
  protected readonly exPoints = computed<SExPoint[]>(() => this.stats()?.strength[this.exCurrent()] ?? []);
  protected readonly liveGroups = computed(() => {
    const m = new Map<string, LiveSet[]>();
    for (const s of this.live()) m.set(s.exercise, [...(m.get(s.exercise) ?? []), s]);
    return [...m.entries()];
  });
  protected readonly livePace = computed(() => {
    const d = Number(this.fDur()); const k = parseMoney(this.fKm());
    return (this.fType() === 'RUN' || this.fType() === 'WALK') && Number.isFinite(d) && Number.isFinite(k) && d > 0 && k > 0 ? paceText(paceFrom(d, k)) : '';
  });
  protected readonly runLine = computed(() => {
    const r = (this.stats()?.runs ?? []).filter((x) => x.paceSecPerKm);
    if (r.length < 2) return '';
    const v = r.map((x) => x.paceSecPerKm!); const lo = Math.min(...v); const hi = Math.max(...v); const span = hi - lo || 1;
    return r.map((x, i) => `${(i / (r.length - 1)) * 300},${10 + ((x.paceSecPerKm! - lo) / span) * 80}`).join(' ');
  });
  protected hasDraft(): boolean { return this.live().length > 0; }

  protected icon(t: string): string { return TYPE_ICONS[t as SType] ?? '⭐'; }
  protected typeName(t: string): string { return TYPE_NAMES[t as SType] ?? t; }
  protected statusName(s: string): string { return STATUS_NAMES[s as SStatus] ?? s; }
  protected dur(m: number | null): string { return durationText(m); }
  protected pace(p: number | null): string { return paceText(p); }
  protected without<T>(a: T[], i: number): T[] { return a.filter((_, x) => x !== i); }


  async ngOnInit(): Promise<void> {
    this.restoreDraft();
    await this.loadAll();
  }
  ngOnDestroy(): void { if (this.timer) clearInterval(this.timer); }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.ok.set('');
    try { await f(); if (done) this.ok.set(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const [st, se, ro] = await Promise.all([this.api.sport<SStats>('GET', '/stats'), this.api.sport<SSession[]>('GET', '/sessions', undefined, { from: shiftMonth(this.month(), -1) + '-01', to: shiftMonth(this.month(), 2) + '-01' }), this.api.sport<SRoutine[]>('GET', '/routines')]);
      this.stats.set(st); this.sessions.set(se); this.routines.set(ro);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected goMonth(d: number): void { this.month.set(shiftMonth(this.month(), d)); void this.loadAll(); }
  protected setMonth(v: string): void { if (/^\d{4}-\d{2}$/.test(v)) { this.month.set(v); void this.loadAll(); } }

  // --- borrador de fuerza (se conserva en el móvil si se cierra la app) ---
  private saveDraft(): void {
    try { localStorage.setItem(DRAFT, JSON.stringify({ live: this.live(), routine: this.fRoutine(), date: this.fDate() })); } catch { /* sin almacenamiento */ }
  }
  private restoreDraft(): void {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { live: LiveSet[]; routine: string; date: string } | null;
      if (d?.live?.length) { this.fType.set('STRENGTH'); this.live.set(d.live); this.fRoutine.set(d.routine); this.fDate.set(d.date); this.tab.set('registrar'); }
    } catch { /* borrador ilegible: se ignora */ }
  }
  private clearDraft(): void { try { localStorage.removeItem(DRAFT); } catch { /* nada */ } }

  protected async pickRoutine(id: string): Promise<void> {
    this.fRoutine.set(id);
    const r = this.routines().find((x) => x.id === id);
    if (!r) return;
    const sets: LiveSet[] = [];
    for (const it of r.items) for (let n = 1; n <= (it.sets ?? 1); n++) sets.push({ exercise: it.name, setNo: n, reps: it.reps ? String(it.reps) : '', weight: it.weightKg ? String(it.weightKg) : '', done: false });
    this.live.set(sets);
    const hints: Record<string, string> = {};
    for (const it of r.items) {
      try { const last = await this.api.sport<SSet[]>('GET', '/exercises/last', undefined, { name: it.name }); if (last.length) hints[it.name] = last.map((s) => `${s.reps ?? '—'}×${s.weightKg ?? '—'} kg`).join(', '); } catch { /* sin referencia */ }
    }
    this.lastHint.set(hints); this.saveDraft();
  }
  protected toggleSet(s: LiveSet): void { this.live.update((l) => l.map((x) => (same(x, s) ? { ...x, done: !x.done } : x))); this.saveDraft(); }
  protected setField(s: LiveSet, k: 'reps' | 'weight', v: string): void { this.live.update((l) => l.map((x) => (same(x, s) ? { ...x, [k]: v } : x))); this.saveDraft(); }
  protected addSet(ex: string): void { const n = this.live().filter((x) => x.exercise === ex).length + 1; this.live.update((l) => [...l, { exercise: ex, setNo: n, reps: '', weight: '', done: false }]); this.saveDraft(); }
  protected addExercise(): void { const n = this.newEx().trim(); if (n) { this.addSet(n); this.newEx.set(''); } }
  protected startRest(sec: number): void {
    if (this.timer) clearInterval(this.timer);
    this.rest.set(sec);
    this.timer = setInterval(() => { this.rest.update((r) => Math.max(0, r - 1)); if (this.rest() === 0 && this.timer) { clearInterval(this.timer); this.timer = null; } }, 1000);
  }

  protected reset(): void {
    this.editId.set(null); this.fStatus.set('DONE'); this.fDate.set(todayIso()); this.fLabel.set(''); this.fSub.set(''); this.fDur.set(''); this.fKm.set(''); this.fHr.set(''); this.fRpe.set('');
    this.fTech.set(''); this.fFeel.set(''); this.fNote.set(''); this.fRoutine.set(''); this.live.set([]); this.clearDraft();
  }
  protected edit(s: SSession): void {
    this.editId.set(s.id); this.fType.set(s.type); this.fStatus.set(s.status); this.fDate.set(s.date); this.fLabel.set(s.label ?? ''); this.fSub.set(s.subtype ?? ''); this.fDur.set(s.durationMin ? String(s.durationMin) : '');
    this.fKm.set(s.distanceKm ? String(s.distanceKm).replace('.', ',') : ''); this.fHr.set(s.avgHr ? String(s.avgHr) : ''); this.fRpe.set(s.rpe ? String(s.rpe) : ''); this.fTech.set(s.techniques ?? ''); this.fFeel.set(s.feeling ?? ''); this.fNote.set(s.note ?? '');
    this.fRoutine.set(s.routineId ?? ''); this.live.set([]);
    if (s.type === 'STRENGTH') void this.api.sport<SSession>('GET', `/sessions/${s.id}`).then((f) => this.live.set((f.sets ?? []).map((x) => ({ exercise: x.exercise, setNo: x.setNo, reps: x.reps !== null ? String(x.reps) : '', weight: x.weightKg !== null ? String(x.weightKg) : '', done: true }))));
    this.tab.set('registrar');
  }
  protected complete(s: SSession): void { this.edit(s); this.fStatus.set('DONE'); }

  protected async importTrack(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set(''); this.ok.set('');
    if (file.size > 5_000_000) { this.error.set('El archivo es demasiado grande (máximo 5 MB).'); return; }
    const t = parseTrack(await file.text());
    if (!t) { this.error.set('No he encontrado distancia y duración en ese archivo. Solo se leen GPX y TCX con puntos y horas.'); return; }
    this.fDate.set(t.date); this.fDur.set(String(t.durationMin)); this.fKm.set(String(t.distanceKm).replace('.', ','));
    if (this.fType() !== 'RUN' && this.fType() !== 'WALK') this.fType.set('RUN');
    this.fStatus.set('DONE');
    this.ok.set(`Importado de ${t.format}: ${t.distanceKm === null ? '—' : dec(t.distanceKm)} km en ${t.durationMin} min. Revisa y pulsa Guardar.`);
  }

  protected async save(): Promise<void> {
    const dur = this.fDur().trim() ? Number(this.fDur()) : null; const km = this.fKm().trim() ? parseMoney(this.fKm()) : null;
    if ((dur !== null && (!Number.isInteger(dur) || dur < 1)) || (km !== null && !Number.isFinite(km))) { this.error.set('Duración (minutos enteros) o distancia no válidas.'); return; }
    const sets = this.fType() === 'STRENGTH' && this.fStatus() === 'DONE'
      ? this.live().filter((s) => s.done && (s.reps.trim() || s.weight.trim())).map((s) => ({ exercise: s.exercise, setNo: s.setNo, reps: s.reps.trim() ? Number(s.reps) : null, weightKg: s.weight.trim() ? parseMoney(s.weight) : null, durationSec: null })) : [];
    if (sets.some((s) => (s.reps !== null && !Number.isInteger(s.reps)) || (s.weightKg !== null && !Number.isFinite(s.weightKg)))) { this.error.set('Revisa repeticiones y pesos.'); return; }
    const body = { date: this.fDate(), status: this.fStatus(), type: this.fType(), label: this.fType() === 'CUSTOM' ? this.fLabel().trim() || null : null, subtype: this.fSub() || null, durationMin: dur, distanceKm: km,
      avgHr: this.fHr().trim() ? Number(this.fHr()) : null, rpe: this.fRpe() ? Number(this.fRpe()) : null, feeling: this.fFeel() || null, techniques: this.fTech() || null, note: this.fNote() || null, routineId: this.fRoutine() || null, sets };
    await this.run(async () => {
      if (this.editId()) await this.api.sport('PUT', `/sessions/${this.editId()}`, body); else await this.api.sport('POST', '/sessions', body);
      this.reset(); await this.loadAll(); this.tab.set('calendario');
    }, this.fStatus() === 'PLANNED' ? 'Entrenamiento planificado.' : 'Entrenamiento guardado.');
  }
  protected async del(s: SSession): Promise<void> {
    if (!confirm(`¿Borrar el entrenamiento del ${s.date}?`)) return;
    await this.run(async () => { await this.api.sport('DELETE', `/sessions/${s.id}`); await this.loadAll(); }, 'Borrado.');
  }

  protected resetRoutine(): void { this.rId.set(null); this.rName.set(''); this.rItems.set([]); }
  protected editRoutine(r: SRoutine): void { this.rId.set(r.id); this.rName.set(r.name); this.rKind.set(r.kind); this.rItems.set(r.items); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }
  protected addItem(): void {
    const n = this.iName().trim(); if (!n) return;
    const num = (v: string) => (v.trim() ? Number(v.replace(',', '.')) : null);
    this.rItems.update((a) => [...a, { name: n, sets: num(this.iSets()), reps: num(this.iReps()), weightKg: num(this.iKg()), durationSec: num(this.iSec()), distanceKm: null, restSec: num(this.iRest()), note: null }]);
    this.iName.set(''); this.iSets.set(''); this.iReps.set(''); this.iKg.set(''); this.iSec.set(''); this.iRest.set('');
  }
  protected async saveRoutine(): Promise<void> {
    if (!this.rName().trim()) { this.error.set('Pon un nombre a la rutina.'); return; }
    const body = { name: this.rName().trim(), kind: this.rKind(), note: null, items: this.rItems() };
    await this.run(async () => { if (this.rId()) await this.api.sport('PUT', `/routines/${this.rId()}`, body); else await this.api.sport('POST', '/routines', body); this.resetRoutine(); await this.loadAll(); }, 'Rutina guardada.');
  }
  protected async delRoutine(r: SRoutine): Promise<void> {
    if (!confirm(`¿Borrar la rutina «${r.name}»? Lo entrenado con ella se conserva.`)) return;
    await this.run(async () => { await this.api.sport('DELETE', `/routines/${r.id}`); await this.loadAll(); }, 'Rutina borrada.');
  }
}
