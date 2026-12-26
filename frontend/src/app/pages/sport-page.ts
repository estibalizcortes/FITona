import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, signal, input } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { urlSheet, urlTab } from '../core/tabs';
import { count, dec, shiftDate, shortDate, todayIso } from '../core/format';
import { ICONS } from '../core/icons';
import { WEEKDAYS, listOf, mondayOf, nextHabit, sportHabits, weekday } from '../core/insights';
import { monthNow, parseMoney, shiftMonth } from '../core/money';
import { Values, numOf } from '../core/photo';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { LineChart } from '../shared/line-chart';
import { MonthGrid } from '../shared/month-grid';
import { PhotoSheet } from '../shared/photo-sheet';
import { Sheet } from '../shared/sheet';
import { SportProgress } from './sport-progress';
import {
  BACHATA_KINDS, RUN_KINDS, SExPoint, SItem, SRoutine, SSession, SSet, SStats, SStatus, SType, STATUS_NAMES, TYPE_ICONS, TYPE_NAMES, clockText, durationText, iconOf, paceFrom, paceText, paceTrend, parseTrack, sessionBody, sessionTitle,
} from '../core/sport';

type Tab = 'semana' | 'calendario' | 'progreso' | 'estadisticas' | 'rutinas';
type SheetId = 'elige' | 'foto' | 'manual' | 'rutina';
interface LiveSet { exercise: string; setNo: number; reps: string; weight: string; done: boolean }
const DRAFT = 'fitona.sport.draft';
/** Una serie se identifica por ejercicio + número (la vista puede traer una copia anterior del objeto). */
const same = (a: LiveSet, b: LiveSet): boolean => a.exercise === b.exercise && a.setNo === b.setNo;

/** Deporte: registra y planifica carrera, fuerza, bachata, caminatas y actividades propias; lo planificado no es lo realizado. */
@Component({
  selector: 'app-sport-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Hero, Icon, LineChart, MonthGrid, PhotoSheet, Sheet, SportProgress],
  template: `
    @if (error() && !sheet()) { <p class="error" role="alert">{{ error() }}</p> }
    @switch (tab()) {
      @case ('semana') {
        <app-hero heading="Esta semana" pose="sport">
          @if (week(); as w) {
            <p>{{ w.sessions ? 'Llevas ' + count(w.sessions, 'entrenamiento', 'entrenamientos') + '.' : 'Aún sin entrenamientos.' }}{{ w.plans ? ' Tienes ' + count(w.plans, 'planificado', 'planificados') + '.' : '' }}</p>
            @if (w.sessions) { <ul class="nums"><li><strong>{{ dur(w.minutes) }}</strong> en movimiento</li>@if (w.km) { <li><strong>{{ dec(w.km) }} km</strong> recorridos</li> }</ul> }
          }
        </app-hero>
        @if (!stats() && !error()) { <div class="skeleton" aria-label="Cargando"></div> }
        <ol class="lanes" aria-label="Días de la semana">
          @for (d of weekDays(); track d.iso) {
            <li [class.today]="d.iso === today"><button type="button" (click)="openDay(d.iso)" [attr.aria-label]="d.name + ' ' + d.num + ': ' + d.text">
              <span>{{ d.letter }}</span><b>{{ d.num }}</b>
              @for (s of d.list; track s.id) { <i [class.plan]="s.status === 'PLANNED'" [class.off]="s.status === 'CANCELLED' || s.status === 'REST'">{{ s.status === 'REST' ? '💤' : icon(s.type) }}</i> }
            </button></li>
          }
        </ol>
        @if (hasDraft()) {
          <div class="tip"><div><strong>Entrenamiento a medias</strong><br />{{ doneSets() }} de {{ live().length }} series. Está guardado en este móvil.</div><button type="button" class="btn primary" (click)="fType.set('STRENGTH'); sheet.set('manual')">Seguir</button></div>
        }
        @for (s of late(); track s.id) {
          <article class="card ask-plan"><p><strong>{{ title(s) }}</strong> estaba previsto {{ s.date === yesterday ? 'ayer' : 'el ' + dayName(s.date) }}. ¿Qué hacemos?</p>
            <div class="chips"><button type="button" class="btn primary" (click)="complete(s)">Lo hice</button><button type="button" class="btn" [disabled]="busy()" (click)="move(s, today)">Pasar a hoy</button><button type="button" class="btn" [disabled]="busy()" (click)="cancel(s)">Quitar del plan</button></div></article>
        }
        @for (s of coming(); track s.id; let first = $first) {
          @if (first) { <h2>Lo próximo</h2> }
          <article class="next-up"><span class="blob">{{ icon(s.type) }}</span><button type="button" class="open" (click)="edit(s)"><strong>{{ title(s) }}</strong><small>{{ upper(dayWord(s.date)) }}{{ s.durationMin ? ', ' + dur(s.durationMin) : '' }}</small></button>
            <button type="button" class="btn" (click)="complete(s)" [attr.aria-label]="'Marcar como hecho: ' + title(s) + ', ' + shortDate(s.date)">Hecho</button></article>
        }
        @if (habit(); as h) {
          <div class="tip"><app-fiona pose="thinking" [size]="66" /><div>Sueles entrenar {{ usualText() }}. ¿Apunto <strong>{{ typeName(h.type).toLowerCase() }}</strong> para {{ dayWord(h.date) }}?</div><button type="button" class="btn" [disabled]="busy()" (click)="plan(h.date, h.type)">Apuntar</button></div>
        }
        @if (recent().length) {
          <h2>Últimos entrenamientos</h2>
          <ul class="group">@for (s of recent(); track s.id) { <li><span class="blob" aria-hidden="true">{{ icon(s.type) }}</span><button type="button" class="open" (click)="edit(s)">{{ title(s) }}<small>{{ upper(dayWord(s.date)) }}{{ detail(s) }}</small></button><span class="side">{{ s.distanceKm ? dec(s.distanceKm) + ' km' : s.durationMin ? dur(s.durationMin) : '' }}</span></li> }</ul>
        } @else if (stats() && !coming().length) {
          <div class="empty"><p>Cuando registres algo lo verás aquí. Con una captura de Garmin o Strava se rellena solo.</p><button type="button" class="btn primary" (click)="sheet.set('foto')">Leer una captura</button></div>
        }
      }
      @case ('calendario') {
        <h1>Calendario</h1>
        <app-month [month]="month()" (monthChange)="setMonth($event)" [marks]="marks()" [selected]="day()" [describe]="describeDay" (chosen)="day.set($event)" />
        <p class="key"><i></i> hecho <i class="hollow"></i> planificado. Un día vacío es solo un día sin apuntar.</p>
        <div class="between"><h2>{{ upper(longDay(day())) }}</h2><button type="button" class="btn" (click)="openDay(day())">Añadir</button></div>
        <ul class="group">
          @for (s of dayList(); track s.id) {
            <li><span class="blob" aria-hidden="true">{{ icon(s.type) }}</span><button type="button" class="open" (click)="edit(s)">{{ title(s) }}<small>{{ statusName(s.status) }}{{ detail(s) }}</small></button>
              @if (s.status === 'PLANNED') { <button type="button" class="btn" (click)="complete(s)" [attr.aria-label]="'Marcar como hecho: ' + title(s) + ', ' + shortDate(s.date)">Hecho</button> }</li>
          } @empty { <li class="muted">Nada apuntado este día.</li> }
        </ul>
      }
      @case ('progreso') { <app-sport-progress [version]="stats()" /> }
      @case ('estadisticas') {
        <app-hero heading="Estadísticas" pose="sport">
          @if (stats()?.total; as t) { @if (t.since) { <p>Desde el {{ fullDate(t.since) }}</p><ul class="nums"><li><strong>{{ dec(t.sessions) }}</strong> {{ t.sessions === 1 ? 'entrenamiento' : 'entrenamientos' }}</li><li><strong>{{ hours(t.minutes) }} h</strong> en movimiento</li></ul> } }
        </app-hero>
        @if (stats(); as s) {
          @if (s.total.since) {
            <ul class="tiles">
              @if (s.total.km) { <li><span aria-hidden="true">📍</span><strong>{{ whole(s.total.km) }} km</strong>recorridos</li> }
              @if (s.total.steps) { <li><span aria-hidden="true">👟</span><strong>{{ dec(s.total.steps) }}</strong>pasos entrenando</li> }
              @if (s.total.elevationM) { <li><span aria-hidden="true">⛰️</span><strong>{{ dec(s.total.elevationM) }} m</strong>de subida</li> }
              @if (s.total.kcal) { <li><span aria-hidden="true">🔥</span><strong>{{ dec(s.total.kcal) }}</strong>kcal según el reloj</li> }
            </ul>
          }
          @if (s.runs.length) {
            <h2>Carrera</h2>
            @if (runLine(); as l) {
              <article class="card evo"><p>{{ l.monthly ? 'Tu ritmo medio, mes a mes' : 'Tu ritmo, carrera a carrera' }}</p>
                <app-line name="Evolución del ritmo; más arriba, más rápido" [values]="l.values" [labels]="l.labels" [format]="paceOf" [zero]="false" [sixty]="true" />
                <p class="muted">Más arriba, más rápido.{{ l.monthly ? ' Solo salen los meses con carreras.' : '' }}{{ l.skipped ? ' Sin ' + count(l.skipped, 'carrera', 'carreras') + ' de ritmo muy fuera de lo normal.' : '' }}</p></article>
            }
            <h2>Tus récords</h2>
            <ul class="group">
              @for (b of s.bests; track b.meters) { <li><span class="blob" aria-hidden="true">🏅</span><span class="open">{{ b.meters === 1000 ? '1 km' : b.meters / 1000 + ' km' }}<small>{{ fullDate(b.date) }}</small></span><span class="side">{{ clock(b.seconds) }}</span></li> }
              @if (s.longestRun?.distanceKm; as km) { <li><span class="blob" aria-hidden="true">🛣️</span><span class="open">La más larga<small>{{ fullDate(s.longestRun!.date) }}</small></span><span class="side">{{ dec(km) }} km</span></li> }
              @if (s.fastestRun) { <li><span class="blob" aria-hidden="true">⚡</span><span class="open">Mejor ritmo medio<small>{{ fullDate(s.fastestRun.date) }}</small></span><span class="side">{{ pace(s.fastestRun.paceSecPerKm) }}</span></li> }
            </ul>
          }
          @if (s.byType.length) {
            <h2>En qué pasas el tiempo</h2>
            <ul class="group">@for (b of s.byType; track b.type + b.label) { <li><span class="blob" aria-hidden="true">{{ iconOf(b.type, b.label) }}</span><span class="open"><span class="row">{{ b.label ?? typeName(b.type) }}<b>{{ dur(b.minutes) }}</b></span><i class="meter"><i [style.width.%]="b.minutes / typeMax() * 100"></i></i><small>{{ count(b.sessions, 'vez', 'veces') }}{{ b.km ? ', ' + dec(b.km) + ' km' : '' }}</small></span></li> }</ul>
          }
          @if (s.total.since) {
            @if (s.years.length > 1) {
              <h2>Horas por año</h2>
              <article class="card"><div class="bars solid" role="img" [attr.aria-label]="'Horas por año: ' + yearsText()">
                @for (y of s.years; track y.year) { <span [class.now]="y.minutes === yearMax()"><em>{{ hours(y.minutes) }}</em><i [style.height.%]="y.minutes / yearMax() * 100"></i><small>{{ y.year }}</small></span> }
              </div></article>
            }
            <h2>Qué días entrenas</h2>
            <article class="card"><div class="bars solid" role="img" [attr.aria-label]="'Días entrenados: ' + daysText()">
              @for (c of s.byDay; track $index) { <span [class.now]="c === dayMax()"><em>{{ c || '' }}</em><i [style.height.%]="c / dayMax() * 100"></i><small>{{ 'LMXJVSD'[$index] }}</small></span> }
            </div></article>
          }
          @if (exNames().length) {
            <h2>Fuerza</h2>
            <label class="field"><span>Ejercicio</span><select aria-label="Ejercicio" (change)="exSel.set($any($event.target).value)">@for (n of exNames(); track n) { <option [value]="n" [selected]="n === exCurrent()">{{ n }}</option> }</select></label>
            @if (exLine(); as l) { <article class="card evo"><p>Peso máximo de cada día</p><app-line [name]="'Peso máximo en ' + exCurrent()" [values]="l.values" [labels]="l.labels" [format]="kilos" /></article> }
            <ul class="group">@for (p of exPoints(); track p.date) { <li><span class="blob" aria-hidden="true">🏋️</span><span class="open">{{ upper(shortDate(p.date)) }}<small>{{ count(p.sets, 'serie', 'series') }}</small></span><span class="side">{{ p.maxWeightKg !== null ? dec(p.maxWeightKg) + ' kg' : 'Sin peso' }}</span></li> }</ul>
          }
          @if (s.total.since) { <details class="how"><summary>Cómo se cuenta</summary><p>Solo se suma lo que está apuntado; lo que no se sabe no cuenta. Los récords de 1, 5 y 10 km son tramos seguidos dentro de una carrera, sin descontar paradas.</p></details> }
          @if (!s.byType.length) { <div class="empty"><p>Aquí verás tu evolución cuando registres los primeros entrenamientos.</p></div> }
        } @else if (!error()) { <div class="skeleton" aria-label="Cargando"></div> }
      }
      @case ('rutinas') {
        <div class="between head"><h1>Rutinas</h1><button type="button" class="btn" (click)="resetRoutine(); sheet.set('rutina')">Nueva</button></div>
        @for (r of routines(); track r.id) {
          <article class="card routine"><div class="between"><button type="button" class="open" (click)="editRoutine(r)"><strong>{{ r.name }}</strong><small>{{ r.kind === 'RUN' ? 'Carrera' : 'Fuerza' }}, {{ count(r.items.length, 'paso', 'pasos') }}</small></button>
              <button type="button" class="btn primary" (click)="start(r)" [attr.aria-label]="'Empezar ' + r.name">Empezar</button></div>
            <ol>@for (i of r.items; track $index) { <li>{{ i.name }}<span>{{ itemText(i) }}</span></li> }</ol></article>
        } @empty { @if (stats()) { <div class="empty"><app-fiona pose="sport" [size]="120" /><p>Guarda aquí tus ejercicios con series y pesos. Al empezar la rutina solo tendrás que ir marcando.</p><button type="button" class="btn primary" (click)="resetRoutine(); sheet.set('rutina')">Crear una rutina</button></div> } }
      }
    }

    @switch (sheet()) {
      @case ('elige') {
        <app-sheet heading="¿Qué registramos?" (closed)="close()">
          <div class="quick-grid">
            <button type="button" class="quick wide" (click)="sheet.set('foto')"><span aria-hidden="true">📸</span><span>Leer una captura<small>Garmin, Strava o tu reloj</small></span></button>
            <button type="button" class="quick" (click)="open('DONE')"><span aria-hidden="true">✏️</span><span>Escribirlo</span></button>
            <button type="button" class="quick" (click)="open('PLANNED')"><span aria-hidden="true">🗓️</span><span>Planificar</span></button>
            <button type="button" class="quick" (click)="fType.set('STRENGTH'); open('DONE')"><span aria-hidden="true">🏋️</span><span>Fuerza en vivo</span></button>
            <button type="button" class="quick" (click)="sheet.set(null); tab.set('rutinas')"><span aria-hidden="true">📋</span><span>Mis rutinas</span></button>
            <label class="quick"><span aria-hidden="true">📍</span><span>GPX o TCX</span><input type="file" accept=".gpx,.tcx,application/gpx+xml,text/xml" aria-label="Importar archivo GPX o TCX" class="sr-only" (change)="importTrack($event)" /></label>
          </div>
          <p class="muted">El archivo GPX o TCX se lee en tu móvil y no se envía a nadie.</p>
        </app-sheet>
      }
      @case ('foto') { <app-photo-sheet kind="SPORT" [save]="savePhoto" [warn]="repeated" (saved)="loadAll()" (closed)="close()" /> }
      @case ('manual') {
        <app-sheet [heading]="editId() ? 'Entrenamiento' : fStatus() === 'PLANNED' ? 'Planificar' : 'Nuevo entrenamiento'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          @if (ok()) { <p class="ok" role="status">{{ ok() }}</p> }
          <div class="pick-type" role="group" aria-label="Actividad">@for (t of typeKeys; track t) { <button type="button" [attr.aria-pressed]="fType() === t" (click)="fType.set(t)"><span aria-hidden="true">{{ icon(t) }}</span>{{ typeName(t) }}</button> }</div>
          <div class="seg" role="group" aria-label="Estado">@for (s of statusShown(); track s) { <button type="button" [attr.aria-pressed]="fStatus() === s" (click)="fStatus.set(s)">{{ statusName(s) }}</button> }</div>
          @if (fType() === 'CUSTOM') { <label class="field"><span>Actividad</span><input type="text" maxlength="80" aria-label="Nombre de la actividad" [value]="fLabel()" (input)="fLabel.set($any($event.target).value)" placeholder="Yoga, natación…" /></label> }
          <div class="row">
            <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha del entrenamiento" [value]="fDate()" (change)="fDate.set($any($event.target).value)" /></label>
            @if (!liveMode()) { <label class="field"><span>Duración (min)</span><input type="text" inputmode="numeric" aria-label="Duración en minutos" [value]="fDur()" (input)="fDur.set($any($event.target).value)" /></label> }
            @if (moves()) { <label class="field"><span>Distancia (km)</span><input type="text" inputmode="decimal" aria-label="Distancia en km" [value]="fKm()" (input)="fKm.set($any($event.target).value)" /></label> }
          </div>
          @if (livePace()) { <p class="small">Ritmo medio: <strong>{{ livePace() }}</strong></p> }
          @if (fType() === 'STRENGTH' && strengthRoutines().length) {
            <label class="field"><span>Rutina</span><select aria-label="Rutina de fuerza" (change)="pickRoutine($any($event.target).value)"><option value="">Sin rutina</option>@for (r of strengthRoutines(); track r.id) { <option [value]="r.id" [selected]="r.id === fRoutine()">{{ r.name }}</option> }</select></label>
          }
          @if (liveMode()) {
            @for (g of liveGroups(); track g[0]) {
              <div class="exercise"><div class="between"><strong>{{ g[0] }}</strong>@if (lastHint()[g[0]]) { <span class="muted small">la última vez {{ lastHint()[g[0]] }}</span> }</div>
                @for (s of g[1]; track s.setNo) {
                  <div class="setrow" [class.done]="s.done">
                    <button type="button" class="tick" role="checkbox" [attr.aria-checked]="s.done" (click)="toggleSet(s)" [attr.aria-label]="'Serie ' + s.setNo + ' de ' + g[0] + ' hecha'"><app-icon [d]="icons.check" /></button>
                    <span>{{ s.setNo }}</span>
                    <label><input type="text" inputmode="numeric" [attr.aria-label]="'Repeticiones ' + g[0] + ' serie ' + s.setNo" [value]="s.reps" (input)="setField(s, 'reps', $any($event.target).value)" /> reps</label>
                    <label><input type="text" inputmode="decimal" [attr.aria-label]="'Peso ' + g[0] + ' serie ' + s.setNo" [value]="s.weight" (input)="setField(s, 'weight', $any($event.target).value)" /> kg</label>
                  </div>
                }
                <button type="button" class="link" (click)="addSet(g[0])">Añadir serie</button></div>
            }
            <div class="add-line"><input type="text" maxlength="120" aria-label="Nuevo ejercicio" placeholder="Añadir ejercicio" [value]="newEx()" (input)="newEx.set($any($event.target).value)" (keydown.enter)="addExercise()" /><button type="button" class="btn" (click)="addExercise()">Añadir</button></div>
            <div class="chips rest"><span>Descanso</span><button type="button" class="chip" (click)="startRest(60)">1 min</button><button type="button" class="chip" (click)="startRest(90)">1 min 30</button><strong aria-live="off">{{ rest() > 0 ? rest() + ' s' : '' }}</strong></div>
          }
          @if (fStatus() === 'DONE') {
            <div class="field"><span id="rpe-l">¿Cuánto te ha costado?</span><div class="scale" role="group" aria-labelledby="rpe-l">@for (n of efforts; track n[0]) { <button type="button" [attr.aria-pressed]="fRpe() === '' + n[0]" (click)="fRpe.set(fRpe() === '' + n[0] ? '' : '' + n[0])" [attr.aria-label]="'Esfuerzo ' + n[0] + ' de 10: ' + n[1]">{{ n[0] }}</button> }</div><small class="muted">{{ effortText() }}</small></div>
          }
          <details [open]="!!editId() && hasExtra()"><summary>Más detalles</summary>
            @if (fType() === 'RUN') { <label class="field"><span>Tipo de carrera</span><select aria-label="Tipo de carrera" (change)="fSub.set($any($event.target).value)"><option value="">Sin indicar</option>@for (k of runKinds; track k) { <option [value]="k" [selected]="fSub() === k">{{ k }}</option> }</select></label> }
            @if (fType() === 'BACHATA') { <label class="field"><span>Tipo de sesión</span><select aria-label="Tipo de bachata" (change)="fSub.set($any($event.target).value)"><option value="">Sin indicar</option>@for (k of bachataKinds; track k) { <option [value]="k" [selected]="fSub() === k">{{ k }}</option> }</select></label>
              <label class="field"><span>Figuras o técnicas</span><input type="text" maxlength="300" aria-label="Técnicas" [value]="fTech()" (input)="fTech.set($any($event.target).value)" /></label> }
            <div class="row">
              <label class="field"><span>Pulso medio</span><input type="text" inputmode="numeric" aria-label="Frecuencia cardíaca" [value]="fHr()" (input)="fHr.set($any($event.target).value)" /></label>
              <label class="field"><span>Pulso máximo</span><input type="text" inputmode="numeric" aria-label="Pulso máximo" [value]="fMax()" (input)="fMax.set($any($event.target).value)" /></label>
              <label class="field"><span>Calorías del reloj</span><input type="text" inputmode="numeric" aria-label="Calorías del reloj" [value]="fKcal()" (input)="fKcal.set($any($event.target).value)" /></label>
              @if (moves()) { <label class="field"><span>Desnivel (m)</span><input type="text" inputmode="numeric" aria-label="Desnivel en metros" [value]="fUp()" (input)="fUp.set($any($event.target).value)" /></label>
                <label class="field"><span>Pasos</span><input type="text" inputmode="numeric" aria-label="Pasos" [value]="fSteps()" (input)="fSteps.set($any($event.target).value)" /></label> }
            </div>
            <label class="field"><span>Sensaciones</span><input type="text" maxlength="200" aria-label="Sensaciones" [value]="fFeel()" (input)="fFeel.set($any($event.target).value)" /></label>
            <label class="field"><span>Notas</span><input type="text" maxlength="500" aria-label="Notas del entrenamiento" [value]="fNote()" (input)="fNote.set($any($event.target).value)" /></label>
          </details>
          @if (editId()) { <button type="button" class="link danger" (click)="delCurrent()">Borrar entrenamiento</button> }
          @else if (hasDraft()) { <button type="button" class="link danger" (click)="reset()">Descartar borrador</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="save()">{{ busy() ? 'Guardando…' : fStatus() === 'PLANNED' ? 'Guardar plan' : 'Guardar entrenamiento' }}</button></div>
        </app-sheet>
      }
      @case ('rutina') {
        <app-sheet [heading]="rId() ? 'Editar rutina' : 'Nueva rutina'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Nombre</span><input type="text" maxlength="80" aria-label="Nombre de la rutina" [value]="rName()" (input)="rName.set($any($event.target).value)" placeholder="Tren superior, Series del jueves…" /></label>
          <div class="seg" role="group" aria-label="Tipo de rutina"><button type="button" [attr.aria-pressed]="rKind() === 'STRENGTH'" (click)="rKind.set('STRENGTH')">Fuerza</button><button type="button" [attr.aria-pressed]="rKind() === 'RUN'" (click)="rKind.set('RUN')">Carrera</button></div>
          @if (rItems().length) { <ol class="group steps-edit">@for (it of rItems(); track $index) { <li><span class="open">{{ it.name }}<small>{{ itemText(it) }}</small></span><button type="button" class="round" (click)="rItems.set(without(rItems(), $index))" [attr.aria-label]="'Quitar ' + it.name"><app-icon [d]="icons.close" /></button></li> }</ol> }
          <div class="step-new"><h3>Añadir {{ rKind() === 'RUN' ? 'fase' : 'ejercicio' }}</h3>
            <label class="field"><span>Nombre</span><input type="text" maxlength="120" aria-label="Nombre del paso" [value]="iName()" (input)="iName.set($any($event.target).value)" /></label>
            <div class="row three">
              @if (rKind() === 'STRENGTH') {
                <label class="field"><span>Series</span><input type="text" inputmode="numeric" aria-label="Series" [value]="iSets()" (input)="iSets.set($any($event.target).value)" /></label>
                <label class="field"><span>Reps</span><input type="text" inputmode="numeric" aria-label="Repeticiones" [value]="iReps()" (input)="iReps.set($any($event.target).value)" /></label>
                <label class="field"><span>Peso (kg)</span><input type="text" inputmode="decimal" aria-label="Peso en kg" [value]="iKg()" (input)="iKg.set($any($event.target).value)" /></label>
              } @else { <label class="field"><span>Distancia (km)</span><input type="text" inputmode="decimal" aria-label="Distancia del paso en km" [value]="iKm()" (input)="iKm.set($any($event.target).value)" /></label> }
              <label class="field"><span>Duración (s)</span><input type="text" inputmode="numeric" aria-label="Duración en segundos" [value]="iSec()" (input)="iSec.set($any($event.target).value)" /></label>
              <label class="field"><span>Descanso (s)</span><input type="text" inputmode="numeric" aria-label="Descanso en segundos" [value]="iRest()" (input)="iRest.set($any($event.target).value)" /></label>
            </div>
            <button type="button" class="btn" (click)="addItem()">Añadir paso</button></div>
          @if (rId()) { <button type="button" class="link danger" (click)="delRoutine()">Borrar rutina</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveRoutine()">Guardar rutina</button></div>
        </app-sheet>
      }
    }
  `,
})
export class SportPage implements OnInit, OnDestroy {
  protected readonly dec = dec; protected readonly shortDate = shortDate;
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  protected readonly count = count; protected readonly icons = ICONS; protected readonly today = todayIso(); protected readonly yesterday = shiftDate(todayIso(), -1);
  protected readonly efforts: [number, string][] = [[1, 'casi nada'], [2, 'muy suave'], [3, 'suave'], [4, 'moderado'], [5, 'algo duro'], [6, 'duro'], [7, 'bastante duro'], [8, 'muy duro'], [9, 'casi al límite'], [10, 'máximo']];
  protected readonly runKinds = RUN_KINDS; protected readonly bachataKinds = BACHATA_KINDS;
  protected readonly typeKeys: SType[] = ['RUN', 'STRENGTH', 'BACHATA', 'WALK', 'CUSTOM'];
  protected readonly statusKeys: SStatus[] = ['DONE', 'PLANNED', 'CANCELLED', 'REST'];
  private readonly tabs: [Tab, string][] = [['semana', ''], ['calendario', ''], ['progreso', ''], ['estadisticas', ''], ['rutinas', '']];
  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly sheet = urlSheet<SheetId>(this.sheetParam);
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly error = signal(''); protected readonly ok = signal(''); protected readonly busy = signal(false);
  protected readonly stats = signal<SStats | null>(null); protected readonly sessions = signal<SSession[]>([]); protected readonly routines = signal<SRoutine[]>([]);
  protected readonly month = signal(monthNow()); protected readonly exSel = signal('');
  protected readonly editId = signal<string | null>(null);
  protected readonly fType = signal<SType>('RUN'); protected readonly fStatus = signal<SStatus>('DONE'); protected readonly fDate = signal(todayIso()); protected readonly fLabel = signal(''); protected readonly fSub = signal('');
  protected readonly fDur = signal(''); protected readonly fKm = signal(''); protected readonly fHr = signal(''); protected readonly fMax = signal(''); protected readonly fKcal = signal(''); protected readonly fUp = signal(''); protected readonly fSteps = signal(''); protected readonly fRpe = signal(''); protected readonly fTech = signal(''); protected readonly fFeel = signal(''); protected readonly fNote = signal('');
  protected readonly fRoutine = signal(''); protected readonly live = signal<LiveSet[]>([]); protected readonly newEx = signal(''); protected readonly rest = signal(0); protected readonly lastHint = signal<Record<string, string>>({});
  protected readonly rId = signal<string | null>(null); protected readonly rName = signal(''); protected readonly rKind = signal<'STRENGTH' | 'RUN'>('STRENGTH'); protected readonly rItems = signal<SItem[]>([]);
  protected readonly iName = signal(''); protected readonly iSets = signal(''); protected readonly iReps = signal(''); protected readonly iKg = signal(''); protected readonly iSec = signal(''); protected readonly iRest = signal(''); protected readonly iKm = signal('');
  private timer: ReturnType<typeof setInterval> | null = null;

  protected readonly strengthRoutines = computed(() => this.routines().filter((r) => r.kind === 'STRENGTH'));
  protected readonly day = signal(todayIso());
  protected readonly habits = computed(() => sportHabits(this.sessions(), this.today));
  protected readonly habit = computed(() => (this.stats() ? nextHabit(this.habits(), this.sessions(), this.today) : null));
  protected readonly usualText = computed(() => 'los ' + listOf(this.habits().usualDays.map((d) => WEEKDAYS[d] + (d > 4 ? 's' : ''))));
  protected readonly typeMax = computed(() => Math.max(1, ...(this.stats()?.byType ?? []).map((b) => b.minutes)));
  protected readonly dayMax = computed(() => Math.max(1, ...(this.stats()?.byDay ?? [])));
  protected readonly yearMax = computed(() => Math.max(1, ...(this.stats()?.years ?? []).map((y) => y.minutes)));
  protected readonly yearsText = computed(() => (this.stats()?.years ?? []).map((y) => `${y.year} ${this.hours(y.minutes)}`).join(', '));
  protected readonly daysText = computed(() => (this.stats()?.byDay ?? []).map((c, d) => `${WEEKDAYS[d]} ${c}`).join(', '));
  protected readonly weekDays = computed(() => WEEKDAYS.map((name, d) => {
    const iso = shiftDate(mondayOf(this.today), d); const list = this.sessions().filter((s) => s.date === iso);
    return { iso, name, letter: 'LMXJVSD'[d], num: Number(iso.slice(8)), list: list.slice(0, 3), text: list.map((s) => `${this.title(s)} ${STATUS_NAMES[s.status].toLowerCase()}`).join(', ') || 'nada apuntado' };
  }));
  protected readonly week = computed(() => {
    if (!this.stats()) return null;
    const from = mondayOf(this.today); const l = this.sessions().filter((s) => s.date >= from && s.date < shiftDate(from, 7)); const done = l.filter((s) => s.status === 'DONE');
    return { sessions: done.length, minutes: done.reduce((t, s) => t + (s.durationMin ?? 0), 0), km: Math.round(done.reduce((t, s) => t + (s.distanceKm ?? 0), 0) * 10) / 10, plans: l.filter((s) => s.status === 'PLANNED' && s.date >= this.today).length };
  });
  /** Planificados de los últimos 7 días que siguen sin respuesta (más atrás ya no se pregunta). */
  protected readonly late = computed(() => this.sessions().filter((s) => s.status === 'PLANNED' && s.date < this.today && s.date >= shiftDate(this.today, -7)).slice(0, 2));
  protected readonly coming = computed(() => this.sessions().filter((s) => s.status === 'PLANNED' && s.date >= this.today).sort((a, b) => a.date.localeCompare(b.date)).slice(0, 3));
  protected readonly recent = computed(() => this.sessions().filter((s) => s.status === 'DONE').slice(0, 5));
  protected readonly dayList = computed(() => this.sessions().filter((s) => s.date === this.day()));
  protected readonly marks = computed(() => {
    const m: Record<string, string[]> = {};
    for (const s of this.sessions()) if (s.status === 'DONE' || s.status === 'PLANNED') (m[s.date] ??= []).push(s.status === 'DONE' ? '•' : 'o');
    return m;
  });
  protected readonly describeDay = (iso: string): string => count(this.sessions().filter((s) => s.date === iso).length, 'entrenamiento', 'entrenamientos');
  protected readonly moves = computed(() => this.fType() === 'RUN' || this.fType() === 'WALK');
  protected readonly liveMode = computed(() => this.fType() === 'STRENGTH' && this.fStatus() === 'DONE');
  protected readonly statusShown = computed<SStatus[]>(() => (this.editId() ? ['DONE', 'PLANNED', 'CANCELLED', 'REST'] : ['DONE', 'PLANNED']));
  protected readonly doneSets = computed(() => this.live().filter((s) => s.done).length);
  protected readonly effortText = computed(() => this.efforts.find((e) => String(e[0]) === this.fRpe())?.[1] ?? 'Opcional. 1 es casi nada y 10, el máximo.');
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
    const t = paceTrend(this.stats()?.runs ?? []); if (t.paces.length < 2) return null;
    // En negativo para que lo más rápido quede arriba.
    return { values: t.paces.map((p) => -p), labels: t.at.map((d) => (t.monthly ? new Date(d + '-15T12:00').toLocaleDateString('es-ES', { month: 'short', year: 'numeric' }) : shortDate(d))), monthly: t.monthly, skipped: t.skipped };
  });
  protected readonly exLine = computed(() => { const l = this.exPoints().filter((p) => p.maxWeightKg !== null).sort((a, b) => a.date.localeCompare(b.date)); return l.length < 2 ? null : { values: l.map((p) => p.maxWeightKg), labels: l.map((p) => shortDate(p.date)) }; });
  protected readonly paceOf = (n: number): string => paceText(-n); protected readonly kilos = (n: number): string => dec(n) + ' kg'; protected iconOf(type: string, label: string | null): string { return iconOf(type as SType, label); }
  protected whole(n: number): string { return dec(Math.round(n)); }
  protected hasDraft(): boolean { return this.live().length > 0; }

  protected icon(t: string): string { return TYPE_ICONS[t as SType] ?? '⭐'; }
  protected typeName(t: string): string { return TYPE_NAMES[t as SType] ?? t; }
  protected statusName(s: string): string { return STATUS_NAMES[s as SStatus] ?? s; }
  protected dur(m: number | null): string { return durationText(m); }
  protected pace(p: number | null): string { return paceText(p); }
  protected readonly clock = clockText;
  protected hours(m: number): string { return dec(m < 600 ? Math.round(m / 6) / 10 : Math.round(m / 60)); }
  protected fullDate(iso: string): string { return new Date(iso + 'T12:00').toLocaleDateString('es-ES', { day: 'numeric', month: 'long', year: 'numeric' }); }
  protected without<T>(a: T[], i: number): T[] { return a.filter((_, x) => x !== i); }


  protected title(s: SSession): string { return sessionTitle(s); }
  protected dayName(iso: string): string { return WEEKDAYS[weekday(iso)]; }
  protected dayWord(iso: string): string { const w = shortDate(iso); return /^(hoy|ayer|mañana)$/.test(w) ? w : `el ${this.dayName(iso)} ${w}`; }
  protected longDay(iso: string): string { const w = shortDate(iso); return /^(hoy|ayer|mañana)$/.test(w) ? w : `${this.dayName(iso)} ${w}`; }
  protected upper(s: string): string { return s.charAt(0).toUpperCase() + s.slice(1); }
  protected detail(s: SSession): string {
    const l = [s.distanceKm && s.durationMin ? this.dur(s.durationMin) : '', s.paceSecPerKm ? this.pace(s.paceSecPerKm) : '', s.avgHr ? `${s.avgHr} ppm` : '', s.rpe ? `esfuerzo ${s.rpe}` : ''].filter(Boolean);
    return l.length ? ', ' + l.join(', ') : '';
  }
  protected itemText(i: SItem): string {
    return [i.sets ? `${i.sets} × ${i.reps ?? '—'}` : '', i.weightKg ? `${dec(i.weightKg)} kg` : '', i.distanceKm ? `${dec(i.distanceKm)} km` : '', i.durationSec ? `${i.durationSec} s` : '', i.restSec ? `descanso ${i.restSec} s` : ''].filter(Boolean).join(', ');
  }
  protected hasExtra(): boolean { return !!(this.fSub() || this.fHr() || this.fMax() || this.fKcal() || this.fUp() || this.fSteps() || this.fFeel() || this.fTech() || this.fNote()); }

  async ngOnInit(): Promise<void> {
    this.restoreDraft();
    await this.loadAll();
  }
  ngOnDestroy(): void { if (this.timer) clearInterval(this.timer); }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set(''); this.ok.set('');
    try { await f(); if (done) this.ui.ok(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const [st, se, ro] = await Promise.all([this.api.sport<SStats>('GET', '/stats'), this.api.sport<SSession[]>('GET', '/sessions', undefined, { from: this.from(), to: this.to() }), this.api.sport<SRoutine[]>('GET', '/routines')]);
      this.stats.set(st); this.sessions.set(se); this.routines.set(ro);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  /** Lo que se ve en el calendario y, siempre, las últimas semanas (de ahí salen las costumbres). */
  private from(): string { const a = shiftMonth(this.month(), -1) + '-01'; const b = shiftDate(this.today, -70); return a < b ? a : b; }
  private to(): string { const a = shiftMonth(this.month(), 2) + '-01'; const b = shiftDate(this.today, 60); return a > b ? a : b; }
  protected setMonth(v: string): void { this.month.set(v); if (!this.day().startsWith(v)) this.day.set(v === monthNow() ? this.today : v + '-01'); void this.loadAll(); }

  // --- hojas ---
  protected close(): void { this.error.set(''); this.ok.set(''); if (this.editId()) this.reset(); this.sheet.set(null); }
  protected open(status: SStatus): void { this.fStatus.set(status); this.sheet.set('manual'); }
  protected openDay(iso: string): void { if (!this.hasDraft()) this.reset(); this.fDate.set(iso); this.open(iso > this.today ? 'PLANNED' : 'DONE'); }
  protected start(r: SRoutine): void {
    if (!this.hasDraft()) this.reset();
    this.fType.set(r.kind); this.fStatus.set('DONE'); this.sheet.set('manual');
    if (r.kind === 'STRENGTH') { if (!this.hasDraft()) void this.pickRoutine(r.id); } else { this.fRoutine.set(r.id); this.fSub.set(''); }
  }

  // --- plan ---
  private async withSets(s: SSession): Promise<SSession> { return s.type === 'STRENGTH' ? this.api.sport<SSession>('GET', `/sessions/${s.id}`) : s; }
  protected async plan(date: string, type: SType): Promise<void> {
    await this.run(async () => { await this.api.sport('POST', '/sessions', { date, status: 'PLANNED', type, sets: [], label: type === 'CUSTOM' ? this.sessions().find((s) => s.type === 'CUSTOM')?.label ?? 'Actividad' : null }); await this.loadAll(); }, 'Entrenamiento planificado.');
  }
  protected async move(s: SSession, date: string): Promise<void> { await this.change(s, { date }, 'Lo he pasado a hoy.'); }
  protected async cancel(s: SSession): Promise<void> { await this.change(s, { status: 'CANCELLED' }, 'Quitado del plan.'); }
  private async change(s: SSession, over: Partial<SSession>, msg: string): Promise<void> {
    await this.run(async () => { await this.api.sport('PUT', `/sessions/${s.id}`, sessionBody(await this.withSets(s), over)); await this.loadAll(); }, msg);
  }

  // --- capturas ---
  protected readonly repeated = (v: Values): string => {
    const m = numOf(v['durationMin']); const same = this.sessions().find((s) => s.status === 'DONE' && s.date === v['date'] && s.type === v['type'] && (!m || !s.durationMin || Math.abs(s.durationMin - m) <= 5));
    return same ? `Ya tienes «${sessionTitle(same)}» ese día${same.durationMin ? ` (${durationText(same.durationMin)})` : ''}. Márcalo solo si es otro.` : '';
  };
  protected readonly savePhoto = (v: Values): Promise<unknown> => {
    const int = (k: string): number | null => { const n = numOf(v[k]); return n === null ? null : Math.round(n); };
    const body = { date: v['date'], status: 'DONE', type: v['type'], label: v['type'] === 'CUSTOM' ? v['label'] : null, durationMin: int('durationMin'), distanceKm: numOf(v['distanceKm']), avgHr: int('avgHr'), maxHr: int('maxHr'), kcal: int('kcal'), elevationM: int('elevationM'), steps: int('steps'), sets: [] };
    // Si ese día había un plan del mismo tipo, la captura lo da por hecho en vez de crear otro.
    const plan = this.sessions().find((s) => s.status === 'PLANNED' && s.date === v['date'] && s.type === v['type']);
    return plan ? this.api.sport('PUT', `/sessions/${plan.id}`, sessionBody(plan, body as Partial<SSession>)) : this.api.sport('POST', '/sessions', body);
  };

  // --- borrador de fuerza (se conserva en el móvil si se cierra la app) ---
  private saveDraft(): void {
    try { localStorage.setItem(DRAFT, JSON.stringify({ live: this.live(), routine: this.fRoutine(), date: this.fDate() })); } catch { /* sin almacenamiento */ }
  }
  private restoreDraft(): void {
    try {
      const d = JSON.parse(localStorage.getItem(DRAFT) ?? 'null') as { live: LiveSet[]; routine: string; date: string } | null;
      if (d?.live?.length) { this.fType.set('STRENGTH'); this.live.set(d.live); this.fRoutine.set(d.routine); this.fDate.set(d.date); }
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
    this.editId.set(null); this.fStatus.set('DONE'); this.fDate.set(todayIso()); this.fLabel.set(''); this.fSub.set(''); this.fDur.set(''); this.fKm.set(''); this.fHr.set(''); this.fMax.set(''); this.fKcal.set(''); this.fUp.set(''); this.fSteps.set(''); this.fRpe.set('');
    this.fTech.set(''); this.fFeel.set(''); this.fNote.set(''); this.fRoutine.set(''); this.live.set([]); this.clearDraft();
  }
  protected edit(s: SSession): void {
    this.editId.set(s.id); this.fType.set(s.type); this.fStatus.set(s.status); this.fDate.set(s.date); this.fLabel.set(s.label ?? ''); this.fSub.set(s.subtype ?? ''); this.fDur.set(s.durationMin ? String(s.durationMin) : '');
    this.fKm.set(s.distanceKm ? String(s.distanceKm).replace('.', ',') : ''); this.fHr.set(s.avgHr ? String(s.avgHr) : ''); this.fMax.set(s.maxHr ? String(s.maxHr) : ''); this.fKcal.set(s.kcal ? String(s.kcal) : ''); this.fUp.set(s.elevationM !== null ? String(s.elevationM) : ''); this.fSteps.set(s.steps ? String(s.steps) : ''); this.fRpe.set(s.rpe ? String(s.rpe) : ''); this.fTech.set(s.techniques ?? ''); this.fFeel.set(s.feeling ?? ''); this.fNote.set(s.note ?? '');
    this.fRoutine.set(s.routineId ?? ''); this.live.set([]);
    if (s.type === 'STRENGTH') void this.api.sport<SSession>('GET', `/sessions/${s.id}`).then((f) => this.live.set((f.sets ?? []).map((x) => ({ exercise: x.exercise, setNo: x.setNo, reps: x.reps !== null ? String(x.reps) : '', weight: x.weightKg !== null ? String(x.weightKg) : '', done: true }))));
    this.error.set(''); this.sheet.set('manual');
  }
  protected complete(s: SSession): void { this.edit(s); this.fStatus.set('DONE'); }

  protected async importTrack(ev: Event): Promise<void> {
    const input = ev.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    this.error.set(''); this.ok.set(''); this.sheet.set('manual');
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
    const nums = { avgHr: numOf(this.fHr()), maxHr: numOf(this.fMax()), kcal: numOf(this.fKcal()), elevationM: this.moves() ? numOf(this.fUp()) : null, steps: this.moves() ? numOf(this.fSteps()) : null };
    if (Object.values(nums).some((n) => n !== null && !Number.isInteger(n))) { this.error.set('Pulso, calorías, desnivel y pasos van en números enteros.'); return; }
    if (this.fType() === 'CUSTOM' && !this.fLabel().trim()) { this.error.set('Escribe el nombre de la actividad.'); return; }
    if (this.fStatus() === 'DONE' && this.fType() !== 'STRENGTH' && dur === null) { this.error.set('Indica cuánto duró, en minutos.'); return; }
    const sets = this.fType() === 'STRENGTH' && this.fStatus() === 'DONE'
      ? this.live().filter((s) => s.done && (s.reps.trim() || s.weight.trim())).map((s) => ({ exercise: s.exercise, setNo: s.setNo, reps: s.reps.trim() ? Number(s.reps) : null, weightKg: s.weight.trim() ? parseMoney(s.weight) : null, durationSec: null })) : [];
    if (sets.some((s) => (s.reps !== null && !Number.isInteger(s.reps)) || (s.weightKg !== null && !Number.isFinite(s.weightKg)))) { this.error.set('Revisa repeticiones y pesos.'); return; }
    const body = { date: this.fDate(), status: this.fStatus(), type: this.fType(), label: this.fType() === 'CUSTOM' ? this.fLabel().trim() || null : null, subtype: this.fSub() || null, durationMin: dur, distanceKm: km,
      ...nums, rpe: this.fRpe() ? Number(this.fRpe()) : null, feeling: this.fFeel() || null, techniques: this.fTech() || null, note: this.fNote() || null, routineId: this.fRoutine() || null, sets };
    await this.run(async () => {
      if (this.editId()) await this.api.sport('PUT', `/sessions/${this.editId()}`, body); else await this.api.sport('POST', '/sessions', body);
      this.reset(); this.sheet.set(null); await this.loadAll();
    }, this.fStatus() === 'PLANNED' ? 'Entrenamiento planificado.' : 'Entrenamiento guardado.');
  }
  protected async delCurrent(): Promise<void> {
    const s = this.sessions().find((x) => x.id === this.editId());
    if (!s || !await this.ui.confirm(`¿Borrar «${sessionTitle(s)}» del ${shortDate(s.date)}?`)) return;
    await this.run(async () => { await this.api.sport('DELETE', `/sessions/${s.id}`); this.reset(); this.sheet.set(null); await this.loadAll(); }, 'Entrenamiento borrado.');
  }
  protected resetRoutine(): void { this.rId.set(null); this.rName.set(''); this.rItems.set([]); }
  protected editRoutine(r: SRoutine): void { this.rId.set(r.id); this.rName.set(r.name); this.rKind.set(r.kind); this.rItems.set(r.items); this.sheet.set('rutina'); }
  protected addItem(): void {
    const n = this.iName().trim(); if (!n) return;
    const num = numOf;
    if ([this.iSets(), this.iReps(), this.iKg(), this.iSec(), this.iRest(), this.iKm()].some((v) => Number.isNaN(num(v)))) { this.error.set('Series, repeticiones, pesos y tiempos van en números.'); return; }
    this.error.set('');
    this.rItems.update((a) => [...a, { name: n, sets: num(this.iSets()), reps: num(this.iReps()), weightKg: num(this.iKg()), durationSec: num(this.iSec()), distanceKm: num(this.iKm()), restSec: num(this.iRest()), note: null }]);
    this.iName.set(''); this.iSets.set(''); this.iReps.set(''); this.iKg.set(''); this.iSec.set(''); this.iRest.set(''); this.iKm.set('');
  }
  protected async saveRoutine(): Promise<void> {
    if (!this.rName().trim()) { this.error.set('Pon un nombre a la rutina.'); return; }
    const body = { name: this.rName().trim(), kind: this.rKind(), note: null, items: this.rItems() };
    await this.run(async () => { if (this.rId()) await this.api.sport('PUT', `/routines/${this.rId()}`, body); else await this.api.sport('POST', '/routines', body); this.resetRoutine(); this.sheet.set(null); await this.loadAll(); }, 'Rutina guardada.');
  }
  protected async delRoutine(): Promise<void> {
    const r = this.routines().find((x) => x.id === this.rId());
    if (!r || !await this.ui.confirm(`¿Borrar la rutina «${r.name}»? Lo entrenado con ella se conserva.`)) return;
    await this.run(async () => { await this.api.sport('DELETE', `/routines/${r.id}`); this.resetRoutine(); this.sheet.set(null); await this.loadAll(); }, 'Rutina borrada.');
  }
}
