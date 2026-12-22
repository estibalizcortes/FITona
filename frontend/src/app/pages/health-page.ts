import {
  ChangeDetectionStrategy,
  Component,
  OnInit,
  computed,
  inject,
  signal,
  input,
} from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { urlTab } from '../core/tabs';
import { dec, shiftDate, shortDate, todayIso } from '../core/format';
import {
  GENERAL_EMOJI,
  HAppt,
  HDaily,
  HMeasure,
  HMed,
  HRec,
  HSleep,
  HSlot,
  HSymptom,
  HSymptomStat,
  MEASURE_KINDS,
  REC_KINDS,
  SLEEP_QUALITY_EMOJI,
  SLOT_TEXT,
  STRESS_EMOJI,
  SYMPTOM_PRESETS,
  dayTitle,
  hoursText,
  sleepMinutes,
} from '../core/health';
import { parseMoney } from '../core/money';

type Tab = 'hoy' | 'sintomas' | 'medicacion' | 'mediciones' | 'citas' | 'ciclo' | 'informe';
interface Cycle {
  enabled: boolean;
  periods: { id: string; start: string; end: string | null; note: string | null }[];
  avgCycleDays: number | null;
  predictedNext: string | null;
  disclaimer: string;
}

/** Salud: cuaderno personal. No diagnostica ni recomienda tratamientos; solo guarda lo que tú anotas y te lo muestra. */
@Component({
  selector: 'app-health-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="health">
      <h1>Salud</h1>
      <p class="muted small">
        Es tu cuaderno: FITona no diagnostica ni recomienda tratamientos. Ante cualquier duda,
        consulta con un profesional.
      </p>
      <div class="chips" role="tablist">
        @for (t of tabs; track t[0]) {
          <button
            type="button"
            role="tab"
            class="chip"
            [attr.aria-selected]="tab() === t[0]"
            [class.on]="tab() === t[0]"
            (click)="tab.set(t[0])"
          >
            {{ t[1] }}
          </button>
        }
      </div>
      @if (error()) {
        <p class="error" role="alert">{{ error() }}</p>
      }
      @if (ok()) {
        <p class="ok" role="status">{{ ok() }}</p>
      }

      @switch (tab()) {
        @case ('hoy') {
          <div class="datebar">
            <button type="button" class="icon-btn" (click)="goDay(-1)" aria-label="Día anterior">
              ‹
            </button>
            <div class="date">
              <strong>{{ dayTitle(date()) }}</strong
              ><input
                type="date"
                aria-label="Elegir fecha"
                [value]="date()"
                (change)="setDate($any($event.target).value)"
              />
            </div>
            <button type="button" class="icon-btn" (click)="goDay(1)" aria-label="Día siguiente">
              ›
            </button>
          </div>
          <article class="card">
            <h2>¿Cómo me encuentro? <span class="muted small">(opcional)</span></h2>
            <div class="field">
              <span>Estado general</span>
              <div class="emoji-scale">
                @for (e of generalEmoji; track $index) {
                  <button
                    type="button"
                    class="emoji-pick"
                    [class.on]="daily().general === $index + 1"
                    [attr.aria-pressed]="daily().general === $index + 1"
                    [attr.aria-label]="e[1]"
                    (click)="setScale('general', $index + 1)"
                  >
                    {{ e[0] }}
                  </button>
                }
                @if (daily().general) {
                  <button type="button" class="link" (click)="setScale('general', null)">
                    Quitar
                  </button>
                }
              </div>
            </div>
            <div class="field">
              <span>Estrés</span>
              <div class="emoji-scale">
                @for (e of stressEmoji; track $index) {
                  <button
                    type="button"
                    class="emoji-pick"
                    [class.on]="daily().stress === $index + 1"
                    [attr.aria-pressed]="daily().stress === $index + 1"
                    [attr.aria-label]="e[1]"
                    (click)="setScale('stress', $index + 1)"
                  >
                    {{ e[0] }}
                  </button>
                }
                @if (daily().stress) {
                  <button type="button" class="link" (click)="setScale('stress', null)">
                    Quitar
                  </button>
                }
              </div>
            </div>
            <label class="field"
              ><span>Observaciones</span
              ><input
                type="text"
                maxlength="500"
                aria-label="Observaciones del día"
                [value]="dNote()"
                (input)="dNote.set($any($event.target).value)"
            /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="saveDaily()">
              Guardar el día
            </button>
          </article>
          <article class="card">
            <h2>¿Cómo has dormido? <span class="muted small">🌙</span></h2>
            <p class="muted small">
              Se guarda en el día en que te levantas. Es una estimación tuya, no una medición
              clínica.
            </p>
            <div class="row">
              <label class="field"
                ><span>Me acosté</span
                ><input
                  type="time"
                  aria-label="Hora de acostarse"
                  [value]="bed()"
                  (change)="bed.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Me levanté</span
                ><input
                  type="time"
                  aria-label="Hora de levantarse"
                  [value]="wake()"
                  (change)="wake.set($any($event.target).value)"
              /></label>
            </div>
            <p class="small">
              Duración: <strong>{{ hoursText(minutes()) }}</strong>
            </p>
            <div class="field">
              <span>Calidad del sueño</span>
              <div class="emoji-scale">
                @for (e of sleepEmoji; track $index) {
                  <button
                    type="button"
                    class="emoji-pick"
                    [class.on]="sQ() === '' + ($index + 1)"
                    [attr.aria-pressed]="sQ() === '' + ($index + 1)"
                    [attr.aria-label]="e[1]"
                    (click)="sQ.set('' + ($index + 1))"
                  >
                    {{ e[0] }}
                  </button>
                }
                @if (sQ()) {
                  <button type="button" class="link" (click)="sQ.set('')">Quitar</button>
                }
              </div>
            </div>
            <label class="field"
              ><span>Despertares</span
              ><input
                type="text"
                inputmode="numeric"
                aria-label="Despertares"
                [value]="sAw()"
                (input)="sAw.set($any($event.target).value)"
            /></label>
            <div class="actions">
              <button
                type="button"
                class="btn primary"
                [disabled]="busy() || minutes() === null"
                (click)="saveSleep()"
              >
                Guardar sueño
              </button>
              @if (sleepToday()) {
                <button type="button" class="link danger" (click)="delSleep()">Borrar</button>
              }
            </div>
          </article>
        }
        @case ('sintomas') {
          <article class="card">
            <h2>{{ symId() ? 'Editar síntoma' : 'Anotar un síntoma' }}</h2>
            <div class="chips">
              @for (p of presets; track p) {
                <button
                  type="button"
                  class="chip"
                  [class.on]="symName() === p"
                  (click)="symName.set(p)"
                >
                  {{ p }}
                </button>
              }
            </div>
            <label class="field"
              ><span>Síntoma</span
              ><input
                type="text"
                maxlength="80"
                aria-label="Nombre del síntoma"
                [value]="symName()"
                (input)="symName.set($any($event.target).value)"
                placeholder="Elige uno o escribe otro"
            /></label>
            <div class="row">
              <label class="field"
                ><span>Fecha</span
                ><input
                  type="date"
                  aria-label="Fecha del síntoma"
                  [value]="symDate()"
                  (change)="symDate.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Hora (opcional)</span
                ><input
                  type="time"
                  aria-label="Hora del síntoma"
                  [value]="symTime()"
                  (change)="symTime.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Intensidad: {{ symInt() }}/10</span
              ><input
                type="range"
                min="1"
                max="10"
                aria-label="Intensidad"
                [value]="symInt()"
                (input)="symInt.set(+$any($event.target).value)"
            /></label>
            <div class="row">
              <label class="field"
                ><span>Duración (min, opcional)</span
                ><input
                  type="text"
                  inputmode="numeric"
                  aria-label="Duración en minutos"
                  [value]="symDur()"
                  (input)="symDur.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Localización (opcional)</span
                ><input
                  type="text"
                  maxlength="80"
                  aria-label="Localización"
                  [value]="symLoc()"
                  (input)="symLoc.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Posibles factores (los indicas tú)</span
              ><input
                type="text"
                maxlength="300"
                aria-label="Factores"
                [value]="symFac()"
                (input)="symFac.set($any($event.target).value)"
            /></label>
            <label class="field"
              ><span>Observaciones</span
              ><input
                type="text"
                maxlength="500"
                aria-label="Observaciones del síntoma"
                [value]="symNote()"
                (input)="symNote.set($any($event.target).value)"
            /></label>
            <div class="actions">
              <button type="button" class="btn primary" [disabled]="busy()" (click)="saveSymptom()">
                {{ symId() ? 'Guardar cambios' : 'Anotar' }}
              </button>
              @if (symId()) {
                <button type="button" class="btn" (click)="resetSymptom()">Cancelar</button>
              }
            </div>
          </article>
          @if (symStats().length > 0) {
            <article class="card">
              <h2>Últimos 30 días</h2>
              <ul class="items">
                @for (s of symStats(); track s.name) {
                  <li>
                    <span>{{ s.name }}</span
                    ><span
                      >{{ s.entries }} veces · {{ s.days }} días · intensidad media
                      {{ s.avgIntensity }}/10</span
                    >
                  </li>
                }
              </ul>
            </article>
          }
          <ul class="items">
            @for (s of symptoms(); track s.id) {
              <li class="between">
                <div>
                  <strong>{{ s.name }}</strong> · {{ s.intensity }}/10
                  <div class="muted small">
                    {{ shortDate(s.date) }} {{ s.time ?? ''
                    }}{{ s.durationMin ? ' · ' + s.durationMin + ' min' : ''
                    }}{{ s.location ? ' · ' + s.location : ''
                    }}{{ s.factors ? ' · ' + s.factors : '' }}
                  </div>
                </div>
                <span
                  ><button type="button" class="link" (click)="editSymptom(s)">Editar</button>
                  <button
                    type="button"
                    class="link danger"
                    (click)="delSymptom(s)"
                    [attr.aria-label]="'Borrar ' + s.name"
                  >
                    Borrar
                  </button></span
                >
              </li>
            } @empty {
              <li class="muted">Sin síntomas anotados en los últimos 30 días.</li>
            }
          </ul>
        }
        @case ('medicacion') {
          <article class="card">
            <h2>
              Tomas de hoy <span class="muted small">{{ dayTitle(date()) }}</span>
            </h2>
            @for (s of slots(); track s.medId + s.time) {
              <div class="between">
                <div>
                  <strong>{{ s.time }} · {{ s.name }}</strong>
                  <span class="muted small">{{ s.dose }}</span>
                  <div class="small">{{ slotText(s.status) }}</div>
                </div>
                <span
                  ><button
                    type="button"
                    class="btn"
                    [disabled]="busy()"
                    (click)="intake(s, 'TAKEN')"
                  >
                    Tomada
                  </button>
                  <button
                    type="button"
                    class="btn"
                    [disabled]="busy()"
                    (click)="intake(s, 'MISSED')"
                  >
                    No tomada
                  </button>
                  @if (s.status === 'TAKEN' || s.status === 'MISSED') {
                    <button type="button" class="link" (click)="intake(s, 'CLEAR')">
                      Deshacer
                    </button>
                  }
                </span>
              </div>
            } @empty {
              <p class="muted">
                No hay tomas previstas para hoy (los horarios los escribes tú más abajo).
              </p>
            }
          </article>
          <article class="card">
            <h2>Mis medicamentos y tratamientos</h2>
            <p class="muted small">
              Escribe solo lo que te indique tu profesional sanitario. FITona no sugiere
              medicamentos, dosis ni cambios, y los avisos no sustituyen a tu rutina médica.
            </p>
            @for (m of meds(); track m.id) {
              <div class="between">
                <div>
                  <strong>{{ m.name }}</strong>
                  <span class="muted small">{{ m.active ? '' : '(finalizado)' }}</span>
                  <div class="small">
                    {{ m.dose ?? 'dosis sin indicar' }} ·
                    {{ m.frequency ?? 'frecuencia sin indicar' }} · horarios:
                    {{ m.schedule ?? 'sin horarios' }}
                  </div>
                </div>
                <span
                  ><button type="button" class="link" (click)="toggleMed(m)">
                    {{ m.active ? 'Finalizar' : 'Reactivar' }}
                  </button></span
                >
              </div>
            } @empty {
              <p class="muted">Todavía no hay medicación anotada.</p>
            }
          </article>
          <article class="card">
            <h2>Añadir</h2>
            <label class="field"
              ><span>Nombre</span
              ><input
                type="text"
                maxlength="120"
                aria-label="Nombre del medicamento"
                [value]="mName()"
                (input)="mName.set($any($event.target).value)"
            /></label>
            <div class="row">
              <label class="field"
                ><span>Dosis (como te la han indicado)</span
                ><input
                  type="text"
                  maxlength="120"
                  aria-label="Dosis"
                  [value]="mDose()"
                  (input)="mDose.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Frecuencia</span
                ><input
                  type="text"
                  maxlength="120"
                  aria-label="Frecuencia"
                  [value]="mFreq()"
                  (input)="mFreq.set($any($event.target).value)"
                  placeholder="Cada 8 horas…"
              /></label>
            </div>
            <label class="field"
              ><span>Horarios (HH:MM separados por comas)</span
              ><input
                type="text"
                aria-label="Horarios"
                [value]="mSched()"
                (input)="mSched.set($any($event.target).value)"
                placeholder="08:00,20:00"
            /></label>
            <div class="row">
              <label class="field"
                ><span>Inicio</span
                ><input
                  type="date"
                  aria-label="Inicio del tratamiento"
                  [value]="mStart()"
                  (change)="mStart.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Fin (opcional)</span
                ><input
                  type="date"
                  aria-label="Fin del tratamiento"
                  [value]="mEnd()"
                  (change)="mEnd.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Motivo (opcional)</span
              ><input
                type="text"
                maxlength="200"
                aria-label="Motivo"
                [value]="mReason()"
                (input)="mReason.set($any($event.target).value)"
            /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addMed()">
              Añadir
            </button>
          </article>
        }
        @case ('mediciones') {
          <article class="card">
            <h2>Nueva medición</h2>
            <div class="chips">
              @for (k of kinds; track k[0]) {
                <button
                  type="button"
                  class="chip"
                  [class.on]="mKind() === k[0]"
                  (click)="pickKind(k)"
                >
                  {{ k[1] }}
                </button>
              }
            </div>
            @if (mKind() === 'CUSTOM') {
              <label class="field"
                ><span>Qué mides</span
                ><input
                  type="text"
                  maxlength="60"
                  aria-label="Qué mides"
                  [value]="mLabel()"
                  (input)="mLabel.set($any($event.target).value)"
              /></label>
            }
            <div class="row">
              <label class="field"
                ><span>{{ mKind() === 'BLOOD_PRESSURE' ? 'Sistólica' : 'Valor' }}</span
                ><input
                  type="text"
                  inputmode="decimal"
                  aria-label="Valor"
                  [value]="mV1()"
                  (input)="mV1.set($any($event.target).value)"
              /></label>
              @if (mKind() === 'BLOOD_PRESSURE') {
                <label class="field"
                  ><span>Diastólica</span
                  ><input
                    type="text"
                    inputmode="decimal"
                    aria-label="Valor diastólica"
                    [value]="mV2()"
                    (input)="mV2.set($any($event.target).value)"
                /></label>
              }
              <label class="field"
                ><span>Unidad</span
                ><input
                  type="text"
                  maxlength="16"
                  aria-label="Unidad"
                  [value]="mUnit()"
                  (input)="mUnit.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Fecha</span
              ><input
                type="date"
                aria-label="Fecha de la medición"
                [value]="mDate()"
                (change)="mDate.set($any($event.target).value)"
            /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addMeasure()">
              Guardar medición
            </button>
            <p class="muted small">
              El peso que guardes aquí se puede reutilizar en Comida; FITona no da alertas clínicas.
            </p>
          </article>
          @if (weights().length > 1) {
            <article class="card">
              <h2>Evolución del peso</h2>
              <svg viewBox="0 0 300 100" class="chart" role="img" aria-label="Evolución del peso">
                <polyline
                  fill="none"
                  stroke="#ff4b4b"
                  stroke-width="3"
                  [attr.points]="weightLine()"
                />
              </svg>
              <p class="muted small">
                De {{ weights()[0].value }} a {{ weights()[weights().length - 1].value }}
                {{ weights()[0].unit }} entre {{ weights()[0].date }} y
                {{ weights()[weights().length - 1].date }}.
              </p>
            </article>
          }
          <ul class="items">
            @for (m of measures(); track m.id) {
              <li class="between">
                <span
                  >{{ shortDate(m.date) }} · {{ m.label ?? kindName(m.kind) }}:
                  <strong
                    >{{ dec(m.value) }}{{ m.value2 !== null ? '/' + dec(m.value2) : '' }} {{ m.unit }}</strong
                  ></span
                >
                <button
                  type="button"
                  class="link danger"
                  (click)="delMeasure(m)"
                  [attr.aria-label]="'Borrar medición del ' + m.date"
                >
                  Borrar
                </button>
              </li>
            } @empty {
              <li class="muted">Sin mediciones.</li>
            }
          </ul>
          <article class="card">
            <h2>Sueño reciente</h2>
            <ul class="items">
              @for (s of sleepList(); track s.date) {
                <li>
                  <span>{{ shortDate(s.date) }} · {{ s.bed }} → {{ s.wake }}</span
                  ><strong>{{ hoursText(s.minutes) }}</strong>
                </li>
              } @empty {
                <li class="muted">Sin sueño registrado.</li>
              }
            </ul>
          </article>
        }
        @case ('citas') {
          <article class="card">
            <h2>Nueva cita</h2>
            <label class="field"
              ><span>Especialidad</span
              ><input
                type="text"
                maxlength="80"
                aria-label="Especialidad"
                [value]="aSpec()"
                (input)="aSpec.set($any($event.target).value)"
            /></label>
            <div class="row">
              <label class="field"
                ><span>Fecha</span
                ><input
                  type="date"
                  aria-label="Fecha de la cita"
                  [value]="aDate()"
                  (change)="aDate.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Hora</span
                ><input
                  type="time"
                  aria-label="Hora de la cita"
                  [value]="aTime()"
                  (change)="aTime.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Profesional o centro (opcional)</span
              ><input
                type="text"
                maxlength="120"
                aria-label="Profesional o centro"
                [value]="aProv()"
                (input)="aProv.set($any($event.target).value)"
            /></label>
            <label class="field"
              ><span>Motivo</span
              ><input
                type="text"
                maxlength="300"
                aria-label="Motivo de la cita"
                [value]="aReason()"
                (input)="aReason.set($any($event.target).value)"
            /></label>
            <label class="field"
              ><span>Preguntas que quiero hacer</span
              ><input
                type="text"
                maxlength="1000"
                aria-label="Preguntas"
                [value]="aQ()"
                (input)="aQ.set($any($event.target).value)"
            /></label>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="addAppt()">
              Añadir cita
            </button>
          </article>
          @for (a of appts(); track a.id) {
            <article class="card">
              <div class="between">
                <h2>
                  {{ a.specialty }}
                  <span class="muted small">{{ a.done ? '(realizada)' : '(pendiente)' }}</span>
                </h2>
                <button
                  type="button"
                  class="link danger"
                  (click)="delAppt(a)"
                  [attr.aria-label]="'Borrar cita ' + a.specialty"
                >
                  Borrar
                </button>
              </div>
              <p class="small">
                {{ shortDate(a.date) }} {{ a.time ?? '' }} {{ a.provider ? '· ' + a.provider : '' }}
              </p>
              @if (a.reason) {
                <p class="small">Motivo: {{ a.reason }}</p>
              }
              @if (a.questions) {
                <p class="small">Preguntas: {{ a.questions }}</p>
              }
              @if (a.done) {
                <p class="small">Resultado: {{ a.result ?? 'sin anotar' }}</p>
              } @else {
                <label class="field"
                  ><span>Resultado de la consulta</span
                  ><input
                    type="text"
                    maxlength="1000"
                    [attr.aria-label]="'Resultado de ' + a.specialty"
                    [value]="resText()[a.id] ?? ''"
                    (input)="setRes(a.id, $any($event.target).value)"
                /></label>
                <button type="button" class="btn" [disabled]="busy()" (click)="finishAppt(a)">
                  Marcar como realizada
                </button>
              }
            </article>
          } @empty {
            <p class="muted">No hay citas.</p>
          }
        }
        @case ('ciclo') {
          <article class="card">
            <h2>Seguimiento del ciclo (opcional)</h2>
            @if (!cycle()?.enabled) {
              <p class="small">
                Es totalmente opcional. Si lo activas, anotas tú las fechas de tu periodo y FITona
                calcula una media; no se activa nada por su cuenta.
              </p>
              <button
                type="button"
                class="btn primary"
                [disabled]="busy()"
                (click)="setCycle(true)"
              >
                Activar el seguimiento
              </button>
            } @else {
              <p class="muted small">{{ cycle()?.disclaimer }}</p>
              <div class="row">
                <label class="field"
                  ><span>Inicio del periodo</span
                  ><input
                    type="date"
                    aria-label="Inicio del periodo"
                    [value]="cStart()"
                    (change)="cStart.set($any($event.target).value)"
                /></label>
                <label class="field"
                  ><span>Fin (opcional)</span
                  ><input
                    type="date"
                    aria-label="Fin del periodo"
                    [value]="cEnd()"
                    (change)="cEnd.set($any($event.target).value)"
                /></label>
              </div>
              <label class="field"
                ><span>Observaciones</span
                ><input
                  type="text"
                  maxlength="500"
                  aria-label="Observaciones del ciclo"
                  [value]="cNote()"
                  (input)="cNote.set($any($event.target).value)"
              /></label>
              <button type="button" class="btn primary" [disabled]="busy()" (click)="addPeriod()">
                Anotar periodo
              </button>
              @if (cycle()?.predictedNext) {
                <p class="small">
                  Previsión (estimación, no un dato clínico): próximo periodo hacia el
                  <strong>{{ cycle()?.predictedNext }}</strong>, con un ciclo medio de
                  {{ cycle()?.avgCycleDays }} días.
                </p>
              } @else if ((cycle()?.periods?.length ?? 0) < 3) {
                <p class="muted small">
                  Con tres periodos anotados se calcula una media. Hasta entonces no hay previsión:
                  no se inventa.
                </p>
              }
              <ul class="items">
                @for (p of cycle()?.periods ?? []; track p.id) {
                  <li class="between">
                    <span
                      >{{ p.start }}{{ p.end ? ' → ' + p.end : ''
                      }}{{ p.note ? ' · ' + p.note : '' }}</span
                    ><button
                      type="button"
                      class="link danger"
                      (click)="delPeriod(p.id)"
                      [attr.aria-label]="'Borrar periodo ' + p.start"
                    >
                      Borrar
                    </button>
                  </li>
                }
              </ul>
              <button type="button" class="link" [disabled]="busy()" (click)="setCycle(false)">
                Desactivar y ocultar (tus anotaciones se conservan)
              </button>
            }
          </article>
        }
        @case ('informe') {
          <article class="card">
            <h2>Informe para una consulta</h2>
            <div class="row">
              <label class="field"
                ><span>Desde</span
                ><input
                  type="date"
                  aria-label="Informe desde"
                  [value]="repFrom()"
                  (change)="repFrom.set($any($event.target).value)"
              /></label>
              <label class="field"
                ><span>Hasta</span
                ><input
                  type="date"
                  aria-label="Informe hasta"
                  [value]="repTo()"
                  (change)="repTo.set($any($event.target).value)"
              /></label>
            </div>
            <button type="button" class="btn primary" [disabled]="busy()" (click)="makeReport()">
              Generar informe
            </button>
            @if (report()) {
              <pre class="report">{{ report() }}</pre>
              <div class="actions">
                <button type="button" class="btn" (click)="copyReport()">Copiar</button
                ><button type="button" class="btn" (click)="printReport()">Imprimir</button>
              </div>
            }
          </article>
          <article class="card">
            <h2>Mi historial personal</h2>
            <p class="muted small">
              Solo lo que tú decidas guardar, en texto. No subas documentos médicos aquí.
            </p>
            <ul class="items">
              @for (r of records(); track r.id) {
                <li class="between">
                  <span
                    ><strong>{{ recName(r.kind) }}:</strong> {{ r.title
                    }}{{ r.detail ? ' · ' + r.detail : '' }}</span
                  >
                  <button
                    type="button"
                    class="link danger"
                    (click)="delRec(r)"
                    [attr.aria-label]="'Borrar ' + r.title"
                  >
                    Borrar
                  </button>
                </li>
              } @empty {
                <li class="muted">Vacío.</li>
              }
            </ul>
            <div class="row">
              <label class="field"
                ><span>Tipo</span
                ><select
                  aria-label="Tipo de anotación"
                  (change)="rKind.set($any($event.target).value)"
                >
                  @for (k of recKinds; track k[0]) {
                    <option [value]="k[0]">{{ k[1] }}</option>
                  }
                </select></label
              >
              <label class="field"
                ><span>Título</span
                ><input
                  type="text"
                  maxlength="160"
                  aria-label="Título de la anotación"
                  [value]="rTitle()"
                  (input)="rTitle.set($any($event.target).value)"
              /></label>
            </div>
            <label class="field"
              ><span>Detalle (opcional)</span
              ><input
                type="text"
                maxlength="1500"
                aria-label="Detalle de la anotación"
                [value]="rDetail()"
                (input)="rDetail.set($any($event.target).value)"
            /></label>
            <button type="button" class="btn" [disabled]="busy()" (click)="addRec()">
              Guardar anotación
            </button>
          </article>
        }
      }
    </section>
  `,
})
export class HealthPage implements OnInit {
  protected readonly dec = dec; protected readonly shortDate = shortDate;
  private readonly api = inject(Api);
  protected readonly hoursText = hoursText;
  protected readonly dayTitle = dayTitle;
  protected readonly generalEmoji = GENERAL_EMOJI;
  protected readonly stressEmoji = STRESS_EMOJI;
  protected readonly sleepEmoji = SLEEP_QUALITY_EMOJI;
  protected readonly presets = SYMPTOM_PRESETS;
  protected readonly kinds = MEASURE_KINDS;
  protected readonly recKinds = REC_KINDS;
  protected readonly tabs: [Tab, string][] = [
    ['hoy', 'Hoy'],
    ['sintomas', 'Síntomas'],
    ['medicacion', 'Medicación'],
    ['mediciones', 'Mediciones'],
    ['citas', 'Citas'],
    ['ciclo', 'Ciclo'],
    ['informe', 'Informe'],
  ];

  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs);
  protected readonly date = signal(todayIso());
  protected readonly error = signal('');
  protected readonly ok = signal('');
  protected readonly busy = signal(false);
  protected readonly daily = signal<HDaily>({
    date: todayIso(),
    general: null,
    mood: null,
    energy: null,
    stress: null,
    sleepQuality: null,
    note: null,
  });
  protected readonly dNote = signal('');
  protected readonly slots = signal<HSlot[]>([]);
  protected readonly bed = signal('23:00');
  protected readonly wake = signal('07:00');
  protected readonly sQ = signal('');
  protected readonly sAw = signal('');
  protected readonly sleepToday = signal<HSleep | null>(null);
  protected readonly sleepList = signal<HSleep[]>([]);
  protected readonly symptoms = signal<HSymptom[]>([]);
  protected readonly symStats = signal<HSymptomStat[]>([]);
  protected readonly symId = signal<string | null>(null);
  protected readonly symName = signal('');
  protected readonly symDate = signal(todayIso());
  protected readonly symTime = signal('');
  protected readonly symInt = signal(3);
  protected readonly symDur = signal('');
  protected readonly symLoc = signal('');
  protected readonly symFac = signal('');
  protected readonly symNote = signal('');
  protected readonly meds = signal<HMed[]>([]);
  protected readonly mName = signal('');
  protected readonly mDose = signal('');
  protected readonly mFreq = signal('');
  protected readonly mSched = signal('');
  protected readonly mStart = signal('');
  protected readonly mEnd = signal('');
  protected readonly mReason = signal('');
  protected readonly measures = signal<HMeasure[]>([]);
  protected readonly mKind = signal('WEIGHT');
  protected readonly mLabel = signal('');
  protected readonly mV1 = signal('');
  protected readonly mV2 = signal('');
  protected readonly mUnit = signal('kg');
  protected readonly mDate = signal(todayIso());
  protected readonly appts = signal<HAppt[]>([]);
  protected readonly resText = signal<Record<string, string>>({});
  protected readonly aSpec = signal('');
  protected readonly aDate = signal(todayIso());
  protected readonly aTime = signal('');
  protected readonly aProv = signal('');
  protected readonly aReason = signal('');
  protected readonly aQ = signal('');
  protected readonly records = signal<HRec[]>([]);
  protected readonly rKind = signal('ALLERGY');
  protected readonly rTitle = signal('');
  protected readonly rDetail = signal('');
  protected readonly repFrom = signal(shiftDate(todayIso(), -29));
  protected readonly repTo = signal(todayIso());
  protected readonly report = signal('');
  protected readonly cycle = signal<Cycle | null>(null);
  protected readonly cStart = signal(todayIso());
  protected readonly cEnd = signal('');
  protected readonly cNote = signal('');

  protected readonly minutes = computed(() => sleepMinutes(this.bed(), this.wake()));
  protected readonly weights = computed(() =>
    this.measures()
      .filter((m) => m.kind === 'WEIGHT')
      .sort((a, b) => a.date.localeCompare(b.date)),
  );
  protected readonly weightLine = computed(() => {
    const w = this.weights();
    if (w.length < 2) return '';
    const vs = w.map((x) => x.value);
    const lo = Math.min(...vs);
    const hi = Math.max(...vs);
    const span = hi - lo || 1;
    return w
      .map((x, i) => `${(i / (w.length - 1)) * 300},${90 - ((x.value - lo) / span) * 80}`)
      .join(' ');
  });

  protected slotText(s: string): string {
    return SLOT_TEXT[s] ?? s;
  }
  protected kindName(k: string): string {
    return MEASURE_KINDS.find((x) => x[0] === k)?.[1] ?? k;
  }
  protected recName(k: string): string {
    return REC_KINDS.find((x) => x[0] === k)?.[1] ?? k;
  }


  async ngOnInit(): Promise<void> {
    await this.loadAll();
  }

  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    this.ok.set('');
    try {
      await f();
      if (done) this.ok.set(done);
    } catch (e) {
      this.error.set(errorMessage(e));
    } finally {
      this.busy.set(false);
    }
  }

  protected async loadAll(): Promise<void> {
    try {
      const [sy, ss, md, me, ap, rc, sl] = await Promise.all([
        this.api.health<HSymptom[]>('GET', '/symptoms'),
        this.api.health<HSymptomStat[]>('GET', '/symptoms/summary'),
        this.api.health<HMed[]>('GET', '/meds', undefined, { state: 'all' }),
        this.api.health<HMeasure[]>('GET', '/measures'),
        this.api.health<HAppt[]>('GET', '/appts', undefined, { state: 'all' }),
        this.api.health<HRec[]>('GET', '/records'),
        this.api.health<HSleep[]>('GET', '/sleep'),
      ]);
      try {
        this.cycle.set(await this.api.health<Cycle>('GET', '/cycle'));
      } catch {
        /* sin ciclo */
      }
      this.symptoms.set(sy);
      this.symStats.set(ss);
      this.meds.set(md);
      this.measures.set(me);
      this.appts.set(ap);
      this.records.set(rc);
      this.sleepList.set(sl);
      await this.loadDay();
    } catch (e) {
      this.error.set(errorMessage(e));
    }
  }
  protected async loadDay(): Promise<void> {
    const d = await this.api.health<HDaily>('GET', '/daily', undefined, { date: this.date() });
    this.daily.set(d);
    this.dNote.set(d.note ?? '');
    this.slots.set(
      await this.api.health<HSlot[]>('GET', '/meds/day', undefined, { date: this.date() }),
    );
    const s = this.sleepList().find((x) => x.date === this.date()) ?? null;
    this.sleepToday.set(s);
    if (s) {
      this.bed.set(s.bed);
      this.wake.set(s.wake);
      this.sQ.set(s.quality ? String(s.quality) : '');
      this.sAw.set(s.awakenings !== null ? String(s.awakenings) : '');
    }
  }
  protected goDay(d: number): void {
    this.date.set(shiftDate(this.date(), d));
    void this.loadDay();
  }
  protected setDate(v: string): void {
    if (v) {
      this.date.set(v);
      void this.loadDay();
    }
  }

  protected setScale(k: keyof HDaily, v: number | null): void {
    this.daily.update((d) => ({ ...d, [k]: v }));
  }
  protected async saveDaily(): Promise<void> {
    const d = this.daily();
    await this.run(async () => {
      await this.api.health('PUT', '/daily', {
        date: this.date(),
        general: d.general,
        mood: d.mood,
        energy: d.energy,
        stress: d.stress,
        sleepQuality: d.sleepQuality,
        note: this.dNote() || null,
      });
    }, 'Día guardado.');
  }
  protected async intake(s: HSlot, status: 'TAKEN' | 'MISSED' | 'CLEAR'): Promise<void> {
    await this.run(async () => {
      this.slots.set(
        await this.api.health<HSlot[]>('PUT', '/intakes', {
          medId: s.medId,
          date: this.date(),
          time: s.time,
          status,
        }),
      );
    });
  }
  protected async saveSleep(): Promise<void> {
    const aw = this.sAw().trim();
    if (aw && !/^\d{1,2}$/.test(aw)) {
      this.error.set('Los despertares son un número entero.');
      return;
    }
    await this.run(async () => {
      await this.api.health('PUT', '/sleep', {
        date: this.date(),
        bed: this.bed(),
        wake: this.wake(),
        quality: this.sQ() ? Number(this.sQ()) : null,
        awakenings: aw ? Number(aw) : null,
        note: null,
      });
      this.sleepList.set(await this.api.health<HSleep[]>('GET', '/sleep'));
      await this.loadDay();
    }, 'Sueño guardado.');
  }
  protected async delSleep(): Promise<void> {
    await this.run(async () => {
      await this.api.health('DELETE', '/sleep', undefined, { date: this.date() });
      this.sleepToday.set(null);
      this.sleepList.set(await this.api.health<HSleep[]>('GET', '/sleep'));
    }, 'Sueño borrado.');
  }

  protected resetSymptom(): void {
    this.symId.set(null);
    this.symName.set('');
    this.symTime.set('');
    this.symInt.set(3);
    this.symDur.set('');
    this.symLoc.set('');
    this.symFac.set('');
    this.symNote.set('');
  }
  protected editSymptom(s: HSymptom): void {
    this.symId.set(s.id);
    this.symName.set(s.name);
    this.symDate.set(s.date);
    this.symTime.set(s.time ?? '');
    this.symInt.set(s.intensity);
    this.symDur.set(s.durationMin ? String(s.durationMin) : '');
    this.symLoc.set(s.location ?? '');
    this.symFac.set(s.factors ?? '');
    this.symNote.set(s.note ?? '');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  protected async saveSymptom(): Promise<void> {
    if (!this.symName().trim()) {
      this.error.set('Indica el síntoma.');
      return;
    }
    if (this.symDur().trim() && !/^\d{1,4}$/.test(this.symDur().trim())) {
      this.error.set('La duración son minutos (número entero).');
      return;
    }
    const body = {
      date: this.symDate(),
      time: this.symTime() || null,
      name: this.symName().trim(),
      intensity: this.symInt(),
      durationMin: this.symDur().trim() ? Number(this.symDur()) : null,
      location: this.symLoc() || null,
      factors: this.symFac() || null,
      note: this.symNote() || null,
    };
    await this.run(async () => {
      if (this.symId()) await this.api.health('PUT', `/symptoms/${this.symId()}`, body);
      else await this.api.health('POST', '/symptoms', body);
      this.resetSymptom();
      await this.loadAll();
    }, 'Síntoma guardado.');
  }
  protected async delSymptom(s: HSymptom): Promise<void> {
    if (!confirm(`¿Borrar «${s.name}» del ${s.date}?`)) return;
    await this.run(async () => {
      await this.api.health('DELETE', `/symptoms/${s.id}`);
      await this.loadAll();
    }, 'Borrado.');
  }

  protected async addMed(): Promise<void> {
    if (!this.mName().trim()) {
      this.error.set('Escribe el nombre.');
      return;
    }
    await this.run(async () => {
      await this.api.health('POST', '/meds', {
        name: this.mName().trim(),
        dose: this.mDose() || null,
        frequency: this.mFreq() || null,
        schedule: this.mSched().replace(/\s/g, '') || null,
        startDate: this.mStart() || null,
        endDate: this.mEnd() || null,
        reason: this.mReason() || null,
        active: true,
      });
      this.mName.set('');
      this.mDose.set('');
      this.mFreq.set('');
      this.mSched.set('');
      await this.loadAll();
    }, 'Medicación añadida.');
  }
  protected async toggleMed(m: HMed): Promise<void> {
    await this.run(async () => {
      await this.api.health('PUT', `/meds/${m.id}`, {
        name: m.name,
        dose: m.dose,
        frequency: m.frequency,
        schedule: m.schedule,
        startDate: m.startDate,
        endDate: m.endDate,
        reason: m.reason,
        active: !m.active,
      });
      await this.loadAll();
    });
  }

  protected pickKind(k: [string, string, string]): void {
    this.mKind.set(k[0]);
    this.mUnit.set(k[2]);
  }
  protected async addMeasure(): Promise<void> {
    const v = parseMoney(this.mV1());
    const v2 = this.mV2().trim() ? parseMoney(this.mV2()) : null;
    if (!Number.isFinite(v) || (v2 !== null && !Number.isFinite(v2))) {
      this.error.set('Indica un valor válido.');
      return;
    }
    if (!this.mUnit().trim()) {
      this.error.set('Indica la unidad.');
      return;
    }
    await this.run(async () => {
      await this.api.health('POST', '/measures', {
        date: this.mDate(),
        kind: this.mKind(),
        label: this.mKind() === 'CUSTOM' ? this.mLabel() || null : null,
        value: v,
        value2: this.mKind() === 'BLOOD_PRESSURE' ? v2 : null,
        unit: this.mUnit().trim(),
        note: null,
      });
      this.mV1.set('');
      this.mV2.set('');
      await this.loadAll();
    }, 'Medición guardada.');
  }
  protected async delMeasure(m: HMeasure): Promise<void> {
    if (!confirm('¿Borrar esta medición?')) return;
    await this.run(async () => {
      await this.api.health('DELETE', `/measures/${m.id}`);
      await this.loadAll();
    }, 'Borrada.');
  }

  protected async addAppt(): Promise<void> {
    if (!this.aSpec().trim()) {
      this.error.set('Indica la especialidad.');
      return;
    }
    await this.run(async () => {
      await this.api.health('POST', '/appts', {
        date: this.aDate(),
        time: this.aTime() || null,
        specialty: this.aSpec().trim(),
        provider: this.aProv() || null,
        reason: this.aReason() || null,
        questions: this.aQ() || null,
        result: null,
        nextReview: null,
        done: false,
      });
      this.aSpec.set('');
      this.aReason.set('');
      this.aQ.set('');
      this.aProv.set('');
      await this.loadAll();
    }, 'Cita añadida.');
  }
  protected setRes(id: string, v: string): void {
    this.resText.update((r) => ({ ...r, [id]: v }));
  }
  protected async finishAppt(a: HAppt): Promise<void> {
    await this.run(async () => {
      await this.api.health('PUT', `/appts/${a.id}`, {
        date: a.date,
        time: a.time,
        specialty: a.specialty,
        provider: a.provider,
        reason: a.reason,
        questions: a.questions,
        result: this.resText()[a.id] || null,
        nextReview: a.nextReview,
        done: true,
      });
      await this.loadAll();
    }, 'Cita marcada como realizada.');
  }
  protected async delAppt(a: HAppt): Promise<void> {
    if (!confirm(`¿Borrar la cita de ${a.specialty}?`)) return;
    await this.run(async () => {
      await this.api.health('DELETE', `/appts/${a.id}`);
      await this.loadAll();
    }, 'Borrada.');
  }

  protected async addRec(): Promise<void> {
    if (!this.rTitle().trim()) {
      this.error.set('Escribe un título.');
      return;
    }
    await this.run(async () => {
      await this.api.health('POST', '/records', {
        kind: this.rKind(),
        title: this.rTitle().trim(),
        detail: this.rDetail() || null,
        date: null,
      });
      this.rTitle.set('');
      this.rDetail.set('');
      await this.loadAll();
    }, 'Anotación guardada.');
  }
  protected async delRec(r: HRec): Promise<void> {
    if (!confirm(`¿Borrar «${r.title}»?`)) return;
    await this.run(async () => {
      await this.api.health('DELETE', `/records/${r.id}`);
      await this.loadAll();
    }, 'Borrada.');
  }
  protected async setCycle(on: boolean): Promise<void> {
    await this.run(async () => {
      this.cycle.set(await this.api.health<Cycle>('PUT', '/settings', { cycleEnabled: on }));
    });
  }
  protected async addPeriod(): Promise<void> {
    await this.run(async () => {
      this.cycle.set(
        await this.api.health<Cycle>('POST', '/cycle', {
          startDate: this.cStart(),
          endDate: this.cEnd() || null,
          note: this.cNote() || null,
        }),
      );
      this.cEnd.set('');
      this.cNote.set('');
    }, 'Periodo anotado.');
  }
  protected async delPeriod(id: string): Promise<void> {
    if (!confirm('¿Borrar este periodo?')) return;
    await this.run(async () => {
      await this.api.health('DELETE', `/cycle/${id}`);
      this.cycle.set(await this.api.health<Cycle>('GET', '/cycle'));
    }, 'Borrado.');
  }
  protected async makeReport(): Promise<void> {
    await this.run(async () => {
      this.report.set(
        (
          await this.api.health<{ text: string }>('GET', '/report', undefined, {
            from: this.repFrom(),
            to: this.repTo(),
          })
        ).text,
      );
    });
  }
  protected async copyReport(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.report());
      this.ok.set('Informe copiado.');
    } catch {
      this.error.set('No he podido copiar: selecciona el texto y cópialo a mano.');
    }
  }
  protected printReport(): void {
    window.print();
  }
}
