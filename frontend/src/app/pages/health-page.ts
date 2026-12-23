import { NgTemplateOutlet } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { count, dec, shiftDate, shortDate, todayIso } from '../core/format';
import {
  GENERAL_EMOJI, HAppt, HDaily, HMeasure, HMed, HRec, HSleep, HSlot, HSymptom, HSymptomStat, MEASURE_KINDS, REC_KINDS, SLEEP_QUALITY_EMOJI, SLOT_TEXT, STRESS_EMOJI, SYMPTOM_PRESETS,
  FLOWS, avgSleep, cycleDay, dayTitle, hoursText, nightBar, parseTimes, sleepMinutes, usualTime, weekLabel,
} from '../core/health';
import { ICONS } from '../core/icons';
import { mondayOf, weekday } from '../core/insights';
import { parseMoney } from '../core/money';
import { PhotoKind, Values, plain } from '../core/photo';
import { urlSheet, urlTab } from '../core/tabs';
import { Ui } from '../core/ui';
import { Choices } from '../shared/choices';
import { EmojiScale } from '../shared/emoji-scale';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { PhotoSheet } from '../shared/photo-sheet';
import { Sheet } from '../shared/sheet';

type Tab = 'hoy' | 'medicacion' | 'mediciones' | 'mas' | 'sintomas' | 'citas' | 'ciclo' | 'informe';
type SheetId = 'elige' | 'foto' | 'medicina-foto' | 'sueno' | 'medida' | 'medicina' | 'sintoma' | 'cita' | 'historial';
interface Cycle { enabled: boolean; periods: { id: string; start: string; end: string | null; note: string | null }[]; avgCycleDays: number | null; predictedNext: string | null; disclaimer: string; days: CycleDay[] }
interface CycleDay { date: string; flow: string | null; note: string | null }

/** Salud: cuaderno personal. No diagnostica ni recomienda tratamientos; solo guarda lo que tú anotas y te lo muestra. */
@Component({
  selector: 'app-health-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Choices, EmojiScale, Hero, Icon, NgTemplateOutlet, PhotoSheet, Sheet],
  template: `
    @if (tab() === 'hoy') {
      <app-hero heading="Tu salud" pose="resting">
        @if (sleepToday(); as s) { <p>{{ date() === today ? 'Esta noche has dormido' : 'Esa noche dormiste' }}</p><strong class="huge">{{ hoursText(s.minutes) }}</strong> }
        @else { <p>{{ date() === today ? '¿Qué tal has dormido?' : 'Esa noche no está anotada.' }}</p> <button type="button" class="btn" (click)="openSleep()">Anotar el sueño</button> }
      </app-hero>
      <div class="datebar">
        <button type="button" class="round" (click)="goDay(-1)" aria-label="Día anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ dayTitle(date()) }}{{ date().slice(0, 4) === today.slice(0, 4) ? '' : ' de ' + date().slice(0, 4) }}</strong><input type="date" aria-label="Elegir fecha" [value]="date()" (change)="setDate($any($event.target).value)" /></div>
        <button type="button" class="round" (click)="goDay(1)" aria-label="Día siguiente"><app-icon [d]="icons.next" /></button>
      </div>
    } @else {
      @if (isMore()) { <button type="button" class="link back-link" (click)="tab.set('mas')"><app-icon [d]="icons.back" /> Más</button> }
      <div class="between head"><h1>{{ headings[tab()] }}</h1>
        @switch (tab()) {
          @case ('sintomas') { <button type="button" class="btn" (click)="openSymptom()">Anotar</button> }
          @case ('citas') { <button type="button" class="btn" (click)="openAppt()">Nueva</button> }
          @case ('medicacion') { <button type="button" class="btn" (click)="openMed()">Añadir</button> }
          @case ('mediciones') { <button type="button" class="btn" (click)="addHere()">Anotar</button> }
        }</div>
    }
    @if (error() && !sheet()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (!ready() && !error()) { <div class="skeleton" aria-label="Cargando"></div><div class="skeleton"></div> }

    @if (ready()) {
      @switch (tab()) {
        @case ('hoy') {
          @for (a of nearAppts(); track a.id) {
            <div class="tip"><div>@if (a.date < today) { ¿Cómo fue la cita de <strong>{{ a.specialty }}</strong>? } @else { <strong>{{ a.specialty }}</strong>, {{ shortDate(a.date) }}{{ a.time ? ' a las ' + a.time : '' }}@if (a.questions) { <br />Llevas preguntas apuntadas. } }</div>
              <button type="button" class="btn" (click)="openAppt(a)" [attr.aria-label]="(a.date < today ? 'Anotar resultado de ' : 'Ver cita de ') + a.specialty">{{ a.date < today ? 'Anotar' : 'Ver' }}</button></div>
          }
          @if (cycle()?.enabled && cycleNow(); as n) { <button type="button" class="quick wide solo" (click)="pickCycleDay(date()); tab.set('ciclo')"><span aria-hidden="true">🌸</span><span>Día {{ n }} del ciclo<small>Anotar sangrado, notas o síntomas</small></span></button> }
          @if (slots().length) { <h2>Medicación</h2> <ng-container [ngTemplateOutlet]="doses" /> }
          <article class="card">
            <app-emoji-scale label="¿Cómo te encuentras?" [options]="generalEmoji" [value]="daily().general" (picked)="setScale('general', $event)" />
            <app-emoji-scale label="Estrés" [options]="stressEmoji" [value]="daily().stress" (picked)="setScale('stress', $event)" />
            <label class="field"><span>Nota del día</span><input type="text" maxlength="500" aria-label="Observaciones del día" [value]="daily().note ?? ''" (change)="setNote($any($event.target).value)" /></label>
          </article>
          <div class="between head"><h2>Tus noches</h2>@if (sleepToday()) { <button type="button" class="link" (click)="openSleep()">Editar el sueño</button> }</div>
          <ng-container [ngTemplateOutlet]="nightsChart" />
          @if (daySymptoms().length) { <h2>Síntomas</h2><ul class="group">@for (s of daySymptoms(); track s.id) { <li><span class="blob">{{ s.intensity }}</span><button type="button" class="open" (click)="openSymptom(s)">{{ s.name }}<small>{{ symptomLine(s) }}</small></button></li> }</ul> }
          <p class="muted">Es tu cuaderno: FITona no diagnostica ni recomienda tratamientos.</p>
        }
        @case ('medicacion') {
          @if (slots().length) { <h2>{{ date() === today ? 'Hoy' : dayTitle(date()) }}</h2> <ng-container [ngTemplateOutlet]="doses" /> }
          @if (activeMeds().length) {
            <h2>Lo que tomas</h2>
            <ul class="group">@for (m of activeMeds(); track m.id) { <li><span class="blob"><app-icon [d]="icons.pill" /></span><button type="button" class="open" (click)="openMed(m)">{{ m.name }}<small>{{ medLine(m) }}</small></button></li> }</ul>
          } @else { <div class="empty"><p>Todavía no hay medicación anotada. Haz una foto de la caja o la receta, o escríbela.</p><button type="button" class="btn primary" (click)="sheet.set('medicina-foto')">Leer caja o receta</button></div> }
          @if (oldMeds().length) { <details><summary>Finalizados ({{ oldMeds().length }})</summary><ul class="group">@for (m of oldMeds(); track m.id) { <li><button type="button" class="open" (click)="openMed(m)">{{ m.name }}<small>{{ medLine(m) }}</small></button></li> }</ul></details> }
          <p class="muted">Anota solo lo que te haya indicado tu profesional sanitario. FITona no sugiere medicamentos, dosis ni cambios.</p>
        }
        @case ('mediciones') {
          <div class="chips scroll" role="group" aria-label="Qué medida">@for (k of views; track k[0]) { <button type="button" class="chip" [attr.aria-pressed]="view() === k[0]" (click)="view.set(k[0])">{{ k[1] }}</button> }</div>
          @if (view() === 'SLEEP') {
            <article class="card"><ng-container [ngTemplateOutlet]="nightsChart" />
              @if (avgWeek(); as w) { <p><strong>{{ hoursText(w) }}</strong> de media esta semana, en {{ count(weekSleep().length, 'noche', 'noches') }}.</p> }
              @if (avg30(); as a) { <ul class="nums"><li><strong>{{ hoursText(avg7()) }}</strong> de media, 7 noches</li><li><strong>{{ hoursText(a) }}</strong> de media, 30 noches</li></ul> }</article>
            @if (weekSleep().length) { <ul class="group">@for (s of weekSleep(); track s.date) { <li><button type="button" class="open" (click)="setDate(s.date); openSleep(s)">{{ dayTitle(s.date) }}<small>{{ s.bed }} a {{ s.wake }}{{ s.quality ? ', ' + sleepEmoji[s.quality - 1][1].toLowerCase() : '' }}{{ s.awakenings !== null ? ', ' + count(s.awakenings, 'despertar', 'despertares') : '' }}</small></button><span class="side">{{ hoursText(s.minutes) }}</span></li> }</ul> }
            @else { <div class="empty"><p>Sin sueño anotado esta semana. Con una captura de Garmin se rellena solo.</p><button type="button" class="btn primary" (click)="sheet.set('foto')">Leer captura</button></div> }
          } @else {
            @for (g of groups(); track g.name) {
              <article class="card"><h2>{{ g.name }}</h2>
                <p class="last"><strong class="huge">{{ valueOf(g.list[0]) }} <small>{{ g.list[0].unit }}</small></strong><span class="muted">{{ shortDate(g.list[0].date) }}</span></p>
                @if (g.line) { <svg viewBox="0 0 300 100" class="trend" role="img" [attr.aria-label]="'Evolución: ' + g.name + ', de ' + valueOf(g.list[g.list.length - 1]) + ' a ' + valueOf(g.list[0])"><polyline fill="none" stroke-width="5" [attr.points]="g.line" />@if (g.line2) { <polyline fill="none" class="second" stroke-width="5" [attr.points]="g.line2" /> }</svg>
                  <p class="muted">Entre {{ g.lo }} y {{ g.hi }} {{ g.list[0].unit }}, desde {{ shortDate(g.list[g.list.length - 1].date) }}.</p> }
                <details><summary>{{ count(g.list.length, 'anotación', 'anotaciones') }}</summary><ul class="cats">@for (m of g.list; track m.id) { <li><span>{{ shortDate(m.date) }}</span><strong>{{ valueOf(m) }} {{ m.unit }}</strong><button type="button" class="round" (click)="delMeasure(m)" [attr.aria-label]="'Borrar medición del ' + shortDate(m.date)"><app-icon [d]="icons.trash" /></button></li> }</ul></details></article>
            } @empty { <div class="empty"><p>Aún no hay nada anotado aquí. Vale una foto de la pantalla del aparato.</p><button type="button" class="btn primary" (click)="sheet.set('foto')">Leer foto</button></div> }
            @if (view() === 'WEIGHT') { <p class="muted">El peso que guardes aquí se puede reutilizar en Comida.</p> }
          }
        }
        @case ('mas') {
          <ul class="group">@for (m of more(); track m[0]) { <li><span class="blob" aria-hidden="true">{{ m[2] }}</span><button type="button" class="open" (click)="tab.set(m[0])">{{ m[1] }}<small>{{ m[3] }}</small></button><app-icon [d]="icons.next" /></li> }</ul>
        }
        @case ('sintomas') {
          @if (symStats().length) { <article class="card"><h2>Últimos 30 días</h2><div class="share">@for (s of symStats(); track s.name) { <span>{{ s.name }}</span><span>{{ count(s.days, 'día', 'días') }}</span><i><b [style.width.%]="s.days / statMax() * 100"></b></i> }</div>@for (c of coincidences(); track c) { <p class="muted">{{ c }}</p> }</article> }
          @if (symptoms().length) { <ul class="group">@for (s of symptoms(); track s.id) { <li><span class="blob" [attr.aria-label]="'Intensidad ' + s.intensity + ' de 10'">{{ s.intensity }}</span><button type="button" class="open" (click)="openSymptom(s)">{{ s.name }}<small>{{ shortDate(s.date) }}{{ symptomLine(s) ? ', ' + symptomLine(s) : '' }}</small></button></li> }</ul> }
          @else { <p class="muted">Sin síntomas anotados en los últimos 30 días.</p> }
        }
        @case ('citas') {
          @for (a of nextAppts(); track a.id) {
            <article class="card"><h2>{{ a.specialty }}</h2><p>{{ dayTitle(a.date) }}{{ a.time ? ', ' + a.time : '' }}{{ a.provider ? '. ' + a.provider : '' }}</p>
              @if (a.reason) { <p class="muted">{{ a.reason }}</p> } @if (a.questions) { <p><strong>Para preguntar:</strong> {{ a.questions }}</p> }
              <button type="button" class="btn" (click)="openAppt(a)" [attr.aria-label]="'Abrir cita ' + a.specialty">{{ a.date < today ? 'Anotar cómo fue' : 'Abrir' }}</button></article>
          } @empty { <p class="muted">No hay citas pendientes.</p> }
          @if (pastAppts().length) { <h2>Anteriores</h2><ul class="group">@for (a of pastAppts(); track a.id) { <li><button type="button" class="open" (click)="openAppt(a)">{{ a.specialty }}<small>{{ shortDate(a.date) }}, {{ a.result ?? 'sin resultado anotado' }}</small></button></li> }</ul> }
        }
        @case ('ciclo') {
          @if (!cycle()?.enabled) {
            <article class="card"><p>Es totalmente opcional. Si lo activas, anotas tú las fechas de tu periodo y FITona calcula una media; no se activa nada por su cuenta.</p><button type="button" class="btn primary" [disabled]="busy()" (click)="setCycle(true)">Activar el seguimiento</button></article>
          } @else {
            <article class="card">
              <div class="datebar">
                <button type="button" class="round" (click)="pickCycleDay(shift(cDay(), -1))" aria-label="Día anterior del ciclo"><app-icon [d]="icons.back" /></button>
                <div class="date"><strong>{{ cDay() === today ? 'Hoy' : dayTitle(cDay()) }}</strong><input type="date" aria-label="Día del ciclo que quieres anotar" [max]="today" [value]="cDay()" (change)="pickCycleDay($any($event.target).value)" /></div>
                <button type="button" class="round" [disabled]="cDay() >= today" (click)="pickCycleDay(shift(cDay(), 1))" aria-label="Día siguiente del ciclo"><app-icon [d]="icons.next" /></button>
              </div>
              @if (cycleOn(cDay()); as n) { <p class="last"><strong class="huge">Día {{ n }}</strong><span class="muted">del ciclo</span></p> } @else { <p class="muted">Anota abajo cuándo empezó tu último periodo y sabré en qué día del ciclo estás.</p> }
              <div class="field"><span>Sangrado</span><div class="chips" role="group" aria-label="Sangrado">@for (f of flows; track f[0]) { <button type="button" class="chip" [attr.aria-pressed]="cycleEntry().flow === f[0]" [disabled]="busy()" (click)="saveCycleDay({ flow: cycleEntry().flow === f[0] ? null : f[0] })">{{ f[1] }}</button> }</div></div>
              <label class="field"><span>Nota del día</span><textarea rows="2" maxlength="500" aria-label="Nota del día del ciclo" [value]="cycleEntry().note ?? ''" (change)="saveCycleDay({ note: $any($event.target).value.trim() || null })"></textarea></label>
              <div class="between"><h3>Síntomas</h3><button type="button" class="btn" (click)="openSymptom(); symDate.set(cDay())">Anotar síntoma</button></div>
              @for (s of cycleSymptoms(); track s.id) { <button type="button" class="chip" (click)="openSymptom(s)">{{ s.name }}, {{ s.intensity }} de 10</button> } @empty { <p class="muted small">Ninguno anotado este día.</p> }
            </article>
            @if (cycle()!.days.length) { <h2>Tu diario</h2><ul class="group">@for (d of cycle()!.days; track d.date) { <li><span class="blob">{{ cycleOn(d.date) ?? '·' }}</span><button type="button" class="open" (click)="pickCycleDay(d.date)">{{ dayTitle(d.date) }}<small>{{ flowText(d) }}</small></button></li> }</ul> }
            @if (cycle()?.predictedNext; as next) { <article class="card"><p class="muted">Próximo periodo, estimado</p><strong class="huge">{{ shortDate(next) }}</strong><p class="muted">Con un ciclo medio de {{ cycle()?.avgCycleDays }} días.</p></article> }
            @else if (cycle()!.periods.length < 3) { <p class="muted">Con tres periodos anotados se calcula una media. Hasta entonces no hay previsión: no se inventa.</p> }
            <article class="card"><h2>Anotar periodo</h2>
              <div class="row"><label class="field"><span>Empezó</span><input type="date" aria-label="Inicio del periodo" [value]="cStart()" (change)="cStart.set($any($event.target).value)" /></label>
                <label class="field"><span>Terminó</span><input type="date" aria-label="Fin del periodo" [value]="cEnd()" (change)="cEnd.set($any($event.target).value)" /></label></div>
              <label class="field"><span>Nota</span><input type="text" maxlength="500" aria-label="Observaciones del ciclo" [value]="cNote()" (input)="cNote.set($any($event.target).value)" /></label>
              <button type="button" class="btn primary" [disabled]="busy()" (click)="addPeriod()">Guardar periodo</button></article>
            @if (cycle()!.periods.length) { <ul class="group">@for (p of cycle()!.periods; track p.id) { <li><div class="open">{{ shortDate(p.start) }}{{ p.end ? ' a ' + shortDate(p.end) : '' }}@if (p.note) { <small>{{ p.note }}</small> }</div><button type="button" class="round" (click)="delPeriod(p.id)" [attr.aria-label]="'Borrar periodo ' + p.start"><app-icon [d]="icons.trash" /></button></li> }</ul> }
            <p class="muted">{{ cycle()?.disclaimer }}</p>
            <button type="button" class="link" [disabled]="busy()" (click)="setCycle(false)">Desactivar y ocultar (tus anotaciones se conservan)</button>
          }
        }
        @case ('informe') {
          <article class="card"><h2>Cómo he estado</h2><p class="muted">Junta lo que has apuntado en el periodo que elijas, para leerlo tú o llevarlo a la consulta. No incluye tu dinero ni pasa por ninguna IA.</p>
            <div class="chips" role="group" aria-label="Periodo del informe">@for (d of [30, 90, 365]; track d) { <button type="button" class="chip" [attr.aria-pressed]="repFrom() === back(d) && repTo() === today" (click)="repFrom.set(back(d)); repTo.set(today)">{{ d === 365 ? 'Un año' : d + ' días' }}</button> }</div>
            <div class="row"><label class="field"><span>Desde</span><input type="date" aria-label="Informe desde" [value]="repFrom()" (change)="repFrom.set($any($event.target).value)" /></label>
              <label class="field"><span>Hasta</span><input type="date" aria-label="Informe hasta" [value]="repTo()" (change)="repTo.set($any($event.target).value)" /></label></div>
            <div class="field"><span>Qué incluye</span><div class="chips" role="group" aria-label="Qué incluye el informe">@for (o of parts; track o[0]) { <button type="button" class="chip" [attr.aria-pressed]="include().has(o[0])" (click)="togglePart(o[0])">{{ o[1] }}</button> }</div></div>
            <button type="button" class="btn primary" [disabled]="busy() || !include().size" (click)="makeReport()">Generar informe</button>
            @if (report()) { <pre class="report">{{ report() }}</pre><div class="between"><button type="button" class="btn" (click)="copyReport()">Copiar</button><button type="button" class="btn" (click)="printReport()">Imprimir</button></div> }</article>
          <div class="between head"><h2>Mi historial</h2><button type="button" class="btn" (click)="openRec()">Añadir</button></div>
          @if (records().length) { <ul class="group">@for (r of records(); track r.id) { <li><div class="open">{{ r.title }}<small>{{ recName(r.kind) }}{{ r.detail ? '. ' + r.detail : '' }}</small></div><button type="button" class="round" (click)="delRec(r)" [attr.aria-label]="'Borrar ' + r.title"><app-icon [d]="icons.trash" /></button></li> }</ul> }
          @else { <p class="muted">Alergias, diagnósticos, pruebas… Solo lo que tú quieras guardar, en texto.</p> }
        }
      }
    }

    <ng-template #doses>
      <ul class="group">@for (s of slots(); track s.medId + s.time) {
        <li><button type="button" class="tick" role="checkbox" [attr.aria-checked]="s.status === 'TAKEN'" [attr.aria-label]="s.name + ' de las ' + s.time + ', tomada'" (click)="intake(s, s.status === 'TAKEN' ? 'CLEAR' : 'TAKEN')"><app-icon [d]="icons.check" /></button>
          <div class="open" style="cursor: default">{{ s.name }}<small>{{ s.time }}{{ s.dose ? ', ' + s.dose : '' }}{{ s.status === 'MISSED' || s.status === 'NOT_RECORDED' ? '. ' + slotText(s.status) : '' }}</small></div>
          @if (s.status !== 'TAKEN') { <button type="button" class="round" [attr.aria-pressed]="s.status === 'MISSED'" (click)="intake(s, s.status === 'MISSED' ? 'CLEAR' : 'MISSED')" [attr.aria-label]="s.name + ' de las ' + s.time + ', no tomada'"><app-icon [d]="icons.close" /></button> }</li> }</ul>
    </ng-template>
    <ng-template #nightsChart>
      <div class="datebar">
        <button type="button" class="round" (click)="goDay(-7)" aria-label="Semana anterior"><app-icon [d]="icons.back" /></button>
        <div class="date"><strong>{{ weekText() }}</strong><input type="date" aria-label="Ir a la semana de" [max]="today" [value]="date()" (change)="setDate($any($event.target).value)" /></div>
        <button type="button" class="round" [disabled]="weekEnd() >= today" (click)="goDay(7)" aria-label="Semana siguiente"><app-icon [d]="icons.next" /></button>
      </div>
      <div class="nights"><div class="hours" aria-hidden="true"><span style="top: 0">20:00</span><span style="top: 25%">0:00</span><span style="top: 50%">4:00</span><span style="top: 75%">8:00</span><span style="top: 100%">12:00</span></div>
        @for (n of nights(); track n.date) { <div [class.sel]="n.date === date()" [class.none]="!n.bar">@if (n.bar; as b) { <i [style.top.%]="b.top" [style.height.%]="b.height"></i> }<button type="button" [disabled]="n.date > today" (click)="setDate(n.date)" [attr.aria-label]="dayTitle(n.date) + ': ' + (n.s ? hoursText(n.s.minutes) + ', de ' + n.s.bed + ' a ' + n.s.wake : 'sin anotar')"></button></div> }
        <small></small>@for (n of nights(); track n.date) { <small [class.now]="n.date === date()">{{ n.day }}<br />{{ +n.date.slice(8) }}</small> }</div>
      <p class="muted small">Toca la fecha para ir a cualquier semana.</p>
    </ng-template>

    @switch (sheet()) {
      @case ('elige') {
        <app-sheet heading="¿Qué anotamos?" (closed)="close()"><div class="quick-grid">
          <button type="button" class="quick wide" (click)="sheet.set('foto')"><span aria-hidden="true">📸</span><span>Leer sueño o una medida<small>Captura de Garmin, báscula, termómetro…</small></span></button>
          <button type="button" class="quick wide" (click)="sheet.set('medicina-foto')"><span aria-hidden="true">💊</span><span>Leer medicamento<small>Caja, receta o etiqueta de la farmacia</small></span></button>
          <button type="button" class="quick" (click)="openSleep()"><span aria-hidden="true">🌙</span><span>Sueño</span></button><button type="button" class="quick" (click)="openMeasure('WEIGHT')"><span aria-hidden="true">⚖️</span><span>Medida</span></button>
          <button type="button" class="quick" (click)="openSymptom()"><span aria-hidden="true">🤕</span><span>Síntoma</span></button><button type="button" class="quick" (click)="openAppt()"><span aria-hidden="true">🩺</span><span>Cita</span></button></div></app-sheet>
      }
      @case ('foto') { <app-photo-sheet kind="HEALTH" [save]="savePhoto" [warn]="warnPhoto" (saved)="loadAll()" (closed)="close()" /> }
      @case ('medicina-foto') { <app-photo-sheet kind="MEDICINE" [save]="saveMedPhoto" [warn]="warnMed" (saved)="loadAll()" (closed)="close()" /> }
      @case ('sueno') {
        <app-sheet [heading]="'Noche hasta ' + (date() === today ? 'hoy' : 'el ' + shortDate(date()))" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <div class="row"><label class="field"><span>Me acosté</span><input type="time" aria-label="Hora de acostarse" [value]="bed()" (change)="bed.set($any($event.target).value)" /></label>
            <label class="field"><span>Me levanté</span><input type="time" aria-label="Hora de levantarse" [value]="wake()" (change)="wake.set($any($event.target).value)" /></label></div>
          <p class="last"><strong class="huge">{{ hoursText(minutes()) }}</strong>@if (guessed()) { <span class="muted">Con tus horas de siempre. Cámbialas si no fue así.</span> }</p>
          <app-emoji-scale label="¿Qué tal has dormido?" [options]="sleepEmoji" [value]="sQ()" (picked)="sQ.set($event)" />
          <label class="field"><span>Veces que te despertaste</span><input type="text" inputmode="numeric" aria-label="Despertares" [value]="sAw()" (input)="sAw.set($any($event.target).value)" /></label>
          @if (sleepToday()) { <button type="button" class="link danger" (click)="delSleep()">Borrar esta noche</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy() || minutes() === null" (click)="saveSleep()">Guardar sueño</button></div>
        </app-sheet>
      }
      @case ('medida') {
        <app-sheet heading="Nueva medida" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <div class="chips" role="group" aria-label="Qué mides">@for (k of kinds; track k[0]) { <button type="button" class="chip" [attr.aria-pressed]="mKind() === k[0]" (click)="openMeasure(k[0])">{{ k[1] }}</button> }</div>
          @if (mKind() === 'CUSTOM') { <div class="row"><label class="field"><span>Qué mides</span><input type="text" maxlength="60" aria-label="Qué mides" [value]="mLabel()" (input)="mLabel.set($any($event.target).value)" /></label><label class="field"><span>Unidad</span><input type="text" maxlength="16" aria-label="Unidad" [value]="mUnit()" (input)="mUnit.set($any($event.target).value)" /></label></div> }
          <div class="amount"><input type="text" inputmode="decimal" [attr.aria-label]="mKind() === 'BLOOD_PRESSURE' ? 'Valor sistólica' : 'Valor'" [placeholder]="mKind() === 'BLOOD_PRESSURE' ? 'alta' : '0'" [value]="mV1()" (input)="mV1.set($any($event.target).value)" />
            @if (mKind() === 'BLOOD_PRESSURE') { <span aria-hidden="true">/</span><input type="text" inputmode="decimal" aria-label="Valor diastólica" placeholder="baja" [value]="mV2()" (input)="mV2.set($any($event.target).value)" /> }<span class="unit">{{ mUnit() }}</span></div>
          @if (lastOf(); as l) { <p class="muted">La última vez: {{ valueOf(l) }} {{ l.unit }}, {{ shortDate(l.date) }}.</p> }
          <label class="field"><span>Fecha</span><input type="date" aria-label="Fecha de la medición" [value]="mDate()" (change)="mDate.set($any($event.target).value)" /></label>
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="addMeasure()">Guardar medida</button></div>
        </app-sheet>
      }
      @case ('medicina') {
        <app-sheet [heading]="med()?.name ?? 'Nuevo medicamento'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Nombre</span><input type="text" maxlength="120" aria-label="Nombre del medicamento" [value]="mName()" (input)="mName.set($any($event.target).value)" /></label>
          <div class="row"><label class="field"><span>Dosis indicada</span><input type="text" maxlength="120" aria-label="Dosis" [value]="mDose()" (input)="mDose.set($any($event.target).value)" /></label>
            <label class="field"><span>Cada cuánto</span><input type="text" maxlength="120" aria-label="Frecuencia" [value]="mFreq()" (input)="mFreq.set($any($event.target).value)" /></label></div>
          <div class="field"><span>Horas a las que lo tomas</span><div class="times">@for (t of mTimes(); track t) { <button type="button" class="chip" (click)="dropTime(t)" [attr.aria-label]="'Quitar las ' + t">{{ t }} <app-icon [d]="icons.close" /></button> }
            <input type="time" aria-label="Nueva hora" #nt /> <button type="button" class="btn" (click)="addTime(nt.value); nt.value = ''">Añadir hora</button></div></div>
          <details [open]="!!med()?.endDate || !!med()?.reason"><summary>Fechas y motivo</summary>
            <div class="row"><label class="field"><span>Desde</span><input type="date" aria-label="Inicio del tratamiento" [value]="mStart()" (change)="mStart.set($any($event.target).value)" /></label>
              <label class="field"><span>Hasta</span><input type="date" aria-label="Fin del tratamiento" [value]="mEnd()" (change)="mEnd.set($any($event.target).value)" /></label></div>
            <label class="field"><span>Motivo</span><input type="text" maxlength="200" aria-label="Motivo" [value]="mReason()" (input)="mReason.set($any($event.target).value)" /></label></details>
          @if (med(); as m) { <button type="button" class="link" [disabled]="busy()" (click)="saveMed(nt.value, !m.active)">{{ m.active ? 'Ya no lo tomo' : 'Vuelvo a tomarlo' }}</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveMed(nt.value)">Guardar medicamento</button></div>
        </app-sheet>
      }
      @case ('sintoma') {
        <app-sheet [heading]="symId() ? 'Síntoma' : 'Anotar síntoma'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <app-choices label="Síntoma" [options]="symOptions()" [value]="symName()" (picked)="symName.set($event)" />
          <div class="field"><span>Intensidad <em>{{ symInt() }} de 10</em></span><div class="scale" role="group" aria-label="Intensidad">@for (n of ten; track n) { <button type="button" [attr.aria-pressed]="symInt() === n" (click)="symInt.set(n)">{{ n }}</button> }</div></div>
          <div class="row"><label class="field"><span>Fecha</span><input type="date" aria-label="Fecha del síntoma" [value]="symDate()" (change)="symDate.set($any($event.target).value)" /></label>
            <label class="field"><span>Hora</span><input type="time" aria-label="Hora del síntoma" [value]="symTime()" (change)="symTime.set($any($event.target).value)" /></label></div>
          <details [open]="!!symId()"><summary>Más detalles</summary>
            <div class="row"><label class="field"><span>Duración (min)</span><input type="text" inputmode="numeric" aria-label="Duración en minutos" [value]="symDur()" (input)="symDur.set($any($event.target).value)" /></label>
              <label class="field"><span>Dónde</span><input type="text" maxlength="80" aria-label="Localización" [value]="symLoc()" (input)="symLoc.set($any($event.target).value)" /></label></div>
            <label class="field"><span>Qué crees que pudo influir</span><input type="text" maxlength="300" aria-label="Factores" [value]="symFac()" (input)="symFac.set($any($event.target).value)" /></label>
            <label class="field"><span>Nota</span><input type="text" maxlength="500" aria-label="Observaciones del síntoma" [value]="symNote()" (input)="symNote.set($any($event.target).value)" /></label></details>
          @if (symId()) { <button type="button" class="link danger" (click)="delSymptom()">Borrar</button> }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveSymptom()">Guardar síntoma</button></div>
        </app-sheet>
      }
      @case ('cita') {
        <app-sheet [heading]="appt()?.specialty ?? 'Nueva cita'" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <label class="field"><span>Especialidad</span><input type="text" maxlength="80" aria-label="Especialidad" [value]="aSpec()" (input)="aSpec.set($any($event.target).value)" /></label>
          <div class="row"><label class="field"><span>Fecha</span><input type="date" aria-label="Fecha de la cita" [value]="aDate()" (change)="aDate.set($any($event.target).value)" /></label>
            <label class="field"><span>Hora</span><input type="time" aria-label="Hora de la cita" [value]="aTime()" (change)="aTime.set($any($event.target).value)" /></label></div>
          <label class="field"><span>Profesional o centro</span><input type="text" maxlength="120" aria-label="Profesional o centro" [value]="aProv()" (input)="aProv.set($any($event.target).value)" /></label>
          <label class="field"><span>Motivo</span><input type="text" maxlength="300" aria-label="Motivo de la cita" [value]="aReason()" (input)="aReason.set($any($event.target).value)" /></label>
          <label class="field"><span>Lo que quiero preguntar</span><textarea rows="3" maxlength="1000" aria-label="Preguntas" [value]="aQ()" (input)="aQ.set($any($event.target).value)"></textarea></label>
          @if (appt(); as a) {
            <label class="field"><span>Qué te han dicho</span><textarea rows="3" maxlength="1000" aria-label="Resultado de la consulta" [value]="aRes()" (input)="aRes.set($any($event.target).value)"></textarea></label>
            <label class="check"><input type="checkbox" [checked]="aDone()" (change)="aDone.set($any($event.target).checked)" /> <span>Ya he ido</span></label>
            <button type="button" class="link danger" (click)="delAppt(a)">Borrar cita</button>
          }
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="saveAppt()">Guardar cita</button></div>
        </app-sheet>
      }
      @case ('historial') {
        <app-sheet heading="Añadir al historial" (closed)="close()">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          <div class="chips" role="group" aria-label="Tipo de anotación">@for (k of recKinds; track k[0]) { <button type="button" class="chip" [attr.aria-pressed]="rKind() === k[0]" (click)="rKind.set(k[0])">{{ k[1] }}</button> }</div>
          <label class="field"><span>Título</span><input type="text" maxlength="160" aria-label="Título de la anotación" [value]="rTitle()" (input)="rTitle.set($any($event.target).value)" /></label>
          <label class="field"><span>Detalle</span><textarea rows="3" maxlength="1500" aria-label="Detalle de la anotación" [value]="rDetail()" (input)="rDetail.set($any($event.target).value)"></textarea></label>
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy()" (click)="addRec()">Guardar anotación</button></div>
        </app-sheet>
      }
    }
  `,
})
export class HealthPage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly dec = dec; protected readonly count = count; protected readonly shortDate = shortDate; protected readonly hoursText = hoursText; protected readonly dayTitle = dayTitle; protected readonly icons = ICONS;
  protected readonly generalEmoji = GENERAL_EMOJI; protected readonly stressEmoji = STRESS_EMOJI; protected readonly sleepEmoji = SLEEP_QUALITY_EMOJI;
  protected readonly kinds = MEASURE_KINDS; protected readonly recKinds = REC_KINDS; protected readonly ten = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  protected readonly views: [string, string][] = [['SLEEP', 'Sueño'], ...MEASURE_KINDS.map((k): [string, string] => [k[0], k[1]])];
  protected readonly today = todayIso();
  protected readonly headings: Record<Tab, string> = { hoy: '', medicacion: 'Medicación', mediciones: 'Medidas', mas: 'Más', sintomas: 'Síntomas', citas: 'Citas', ciclo: 'Ciclo', informe: 'Informe' };
  private readonly tabs = (Object.keys(this.headings) as Tab[]).map((t): [Tab, string] => [t, '']);

  /** ?tab=… abre directamente una pestaña (registro rápido, búsqueda, calendario). */
  readonly tabParam = input<string | undefined>(undefined, { alias: 'tab' });
  readonly sheetParam = input<string | undefined>(undefined, { alias: 'nuevo' });
  protected readonly tab = urlTab<Tab>(this.tabParam, this.tabs); protected readonly sheet = urlSheet<SheetId>(this.sheetParam);
  protected readonly isMore = computed(() => ['sintomas', 'citas', 'ciclo', 'informe'].includes(this.tab()));
  protected readonly date = signal(this.today); protected readonly error = signal(''); protected readonly busy = signal(false); protected readonly ready = signal(false);

  private readonly noDaily = (date: string): HDaily => ({ date, general: null, mood: null, energy: null, stress: null, sleepQuality: null, note: null });
  protected readonly daily = signal<HDaily>(this.noDaily(this.today)); protected readonly slots = signal<HSlot[]>([]);
  protected readonly sleepList = signal<HSleep[]>([]); protected readonly weekSleep = signal<HSleep[]>([]);
  protected readonly sleepToday = computed(() => this.weekSleep().find((x) => x.date === this.date()) ?? null);
  protected readonly bed = signal(''); protected readonly wake = signal(''); protected readonly sQ = signal<number | null>(null); protected readonly sAw = signal(''); protected readonly guessed = signal(false);
  protected readonly minutes = computed(() => sleepMinutes(this.bed(), this.wake()));
  protected readonly nights = computed(() => Array.from({ length: 7 }, (_, i) => {
    const date = shiftDate(mondayOf(this.date()), i); const s = this.weekSleep().find((x) => x.date === date) ?? null;
    return { date, s, bar: s && nightBar(s.bed, s.wake), day: 'LMXJVSD'[weekday(date)] };
  }));
  protected readonly weekEnd = computed(() => shiftDate(mondayOf(this.date()), 6)); protected readonly weekText = computed(() => weekLabel(mondayOf(this.date()), this.weekEnd()));
  protected readonly avgWeek = computed(() => avgSleep(this.weekSleep()));
  protected readonly avg7 = computed(() => avgSleep(this.sleepList().filter((s) => s.date > shiftDate(this.today, -7)))); protected readonly avg30 = computed(() => avgSleep(this.sleepList()));

  protected readonly symptoms = signal<HSymptom[]>([]); protected readonly symStats = signal<HSymptomStat[]>([]); protected readonly coincidences = signal<string[]>([]);
  protected readonly daySymptoms = computed(() => this.symptoms().filter((s) => s.date === this.date())); protected readonly statMax = computed(() => Math.max(1, ...this.symStats().map((s) => s.days)));
  /** Primero los que esta persona ya ha anotado. */
  protected readonly symOptions = computed(() => [...new Set([...this.symStats().map((s) => s.name), ...SYMPTOM_PRESETS])]);
  protected readonly symId = signal<string | null>(null); protected readonly symName = signal(''); protected readonly symDate = signal(this.today); protected readonly symTime = signal(''); protected readonly symInt = signal(3);
  protected readonly symDur = signal(''); protected readonly symLoc = signal(''); protected readonly symFac = signal(''); protected readonly symNote = signal('');

  protected readonly meds = signal<HMed[]>([]); protected readonly activeMeds = computed(() => this.meds().filter((m) => m.active)); protected readonly oldMeds = computed(() => this.meds().filter((m) => !m.active));
  protected readonly med = signal<HMed | null>(null); protected readonly mName = signal(''); protected readonly mDose = signal(''); protected readonly mFreq = signal(''); protected readonly mTimes = signal<string[]>([]);
  protected readonly mStart = signal(''); protected readonly mEnd = signal(''); protected readonly mReason = signal('');

  protected readonly measures = signal<HMeasure[]>([]); protected readonly view = signal('SLEEP');
  protected readonly mKind = signal('WEIGHT'); protected readonly mLabel = signal(''); protected readonly mV1 = signal(''); protected readonly mV2 = signal(''); protected readonly mUnit = signal('kg'); protected readonly mDate = signal(this.today);
  protected readonly lastOf = computed(() => (this.mKind() === 'CUSTOM' ? null : this.measures().find((m) => m.kind === this.mKind()) ?? null));
  protected readonly groups = computed(() => {
    const g = new Map<string, HMeasure[]>();
    for (const m of this.measures().filter((x) => x.kind === this.view())) { const k = m.label ?? MEASURE_KINDS.find((x) => x[0] === m.kind)?.[1] ?? m.kind; g.set(k, [...(g.get(k) ?? []), m]); }
    return [...g].map(([name, list]) => {
      const l = [...list].reverse(); const all = l.flatMap((m) => (m.value2 === null ? [m.value] : [m.value, m.value2])); const lo = Math.min(...all); const hi = Math.max(...all);
      const line = (f: (m: HMeasure) => number | null): string => (l.length < 2 ? '' : l.map((m, i) => `${5 + (i / (l.length - 1)) * 290},${92 - (((f(m) ?? lo) - lo) / (hi - lo || 1)) * 84}`).join(' '));
      return { name, list, lo: dec(lo), hi: dec(hi), line: line((m) => m.value), line2: l.some((m) => m.value2 !== null) ? line((m) => m.value2) : '' };
    });
  });

  protected readonly appts = signal<HAppt[]>([]);
  protected readonly nextAppts = computed(() => this.appts().filter((a) => !a.done).sort((a, b) => a.date.localeCompare(b.date))); protected readonly pastAppts = computed(() => this.appts().filter((a) => a.done).sort((a, b) => b.date.localeCompare(a.date)));
  protected readonly nearAppts = computed(() => (this.date() === this.today ? this.nextAppts().filter((a) => a.date <= shiftDate(this.today, 7)).slice(0, 2) : []));
  protected readonly appt = signal<HAppt | null>(null); protected readonly aSpec = signal(''); protected readonly aDate = signal(this.today); protected readonly aTime = signal(''); protected readonly aProv = signal(''); protected readonly aReason = signal(''); protected readonly aQ = signal('');
  protected readonly aRes = signal(''); protected readonly aDone = signal(false);

  protected readonly records = signal<HRec[]>([]); protected readonly rKind = signal('ALLERGY'); protected readonly rTitle = signal(''); protected readonly rDetail = signal('');
  protected readonly repFrom = signal(shiftDate(this.today, -29)); protected readonly repTo = signal(this.today); protected readonly report = signal('');
  protected readonly cycle = signal<Cycle | null>(null); protected readonly cStart = signal(this.today); protected readonly cEnd = signal(''); protected readonly cNote = signal('');
  protected readonly more = computed((): [Tab, string, string, string][] => [
    ['sintomas', 'Síntomas', '🤕', this.symptoms().length ? `${count(this.symptoms().length, 'anotado', 'anotados')} en 30 días` : 'Anota qué notas y con qué intensidad'],
    ['citas', 'Citas médicas', '🩺', this.nextAppts()[0] ? `${this.nextAppts()[0].specialty}, ${shortDate(this.nextAppts()[0].date)}` : 'Fechas, preguntas y resultados'],
    ['ciclo', 'Ciclo', '🌸', this.cycle()?.enabled ? 'Seguimiento activado' : 'Opcional, desactivado'],
    ['informe', 'Informe e historial', '📄', 'Cómo has estado, para ti o para la consulta'],
  ]);

  protected slotText(s: string): string { return SLOT_TEXT[s] ?? s; }
  protected recName(k: string): string { return REC_KINDS.find((x) => x[0] === k)?.[1] ?? k; }
  protected valueOf(m: HMeasure): string { return dec(m.value) + (m.value2 !== null ? '/' + dec(m.value2) : ''); }
  protected back(d: number): string { return shiftDate(this.today, 1 - d); }
  protected medLine(m: HMed): string { return [m.dose ?? 'dosis sin indicar', m.frequency, m.schedule ? 'a las ' + m.schedule.split(',').join(', ') : 'sin horas', m.endDate ? 'hasta ' + shortDate(m.endDate) : null].filter(Boolean).join(', '); }
  protected symptomLine(s: HSymptom): string { return [s.time, s.durationMin ? s.durationMin + ' min' : null, s.location, s.factors].filter(Boolean).join(', '); }

  async ngOnInit(): Promise<void> { await this.loadAll(); }
  private async run(f: () => Promise<void>, done = ''): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await f(); if (done) this.ui.ok(done); } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
  protected async loadAll(): Promise<void> {
    try {
      const [sy, ss, md, me, ap, rc, sl, cy, co] = await Promise.all([
        this.api.health<HSymptom[]>('GET', '/symptoms'), this.api.health<HSymptomStat[]>('GET', '/symptoms/summary'), this.api.health<HMed[]>('GET', '/meds', undefined, { state: 'all' }), this.api.health<HMeasure[]>('GET', '/measures'),
        this.api.health<HAppt[]>('GET', '/appts', undefined, { state: 'all' }), this.api.health<HRec[]>('GET', '/records'), this.api.health<HSleep[]>('GET', '/sleep'), this.api.health<Cycle>('GET', '/cycle').catch(() => null), this.api.health<string[]>('GET', '/coincidences').catch(() => []),
      ]);
      this.symptoms.set(sy); this.symStats.set(ss); this.meds.set(md); this.measures.set(me); this.appts.set(ap); this.records.set(rc); this.sleepList.set(sl); this.cycle.set(cy); this.coincidences.set(co);
      await this.loadDay(); this.ready.set(true);
      if (this.sheet() === 'sueno') this.openSleep(); // abierta desde un enlace: aún no tenía las horas
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  private async loadDay(): Promise<void> {
    const date = this.date();
    try {
      const [d, slots, week] = await Promise.all([this.api.health<HDaily>('GET', '/daily', undefined, { date }), this.api.health<HSlot[]>('GET', '/meds/day', undefined, { date }), this.api.health<HSleep[]>('GET', '/sleep', undefined, { from: mondayOf(date), to: shiftDate(mondayOf(date), 6) })]);
      if (date !== this.date()) return;
      this.daily.set(d); this.slots.set(slots); this.weekSleep.set(week);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected goDay(d: number): void { const to = shiftDate(this.date(), d); this.setDate(d > 1 && to > this.today ? this.today : to); }
  protected setDate(v: string): void { if (v && v !== this.date()) { this.date.set(v); this.daily.set(this.noDaily(v)); this.slots.set([]); void this.loadDay(); } }
  protected close(): void { this.error.set(''); this.sheet.set(null); }
  private open(s: SheetId): void { this.error.set(''); this.sheet.set(s); }

  // --- el día: se guarda solo; los envíos van en fila para que gane siempre el último toque ---
  private queue: Promise<unknown> = Promise.resolve();
  protected setScale(k: 'general' | 'stress', v: number | null): void { this.saveDaily({ [k]: v }); }
  protected setNote(v: string): void { this.saveDaily({ note: v.trim() || null }); }
  private saveDaily(p: Partial<HDaily>): void {
    const before = this.daily(); const body = { ...before, ...p, date: this.date() }; this.daily.set(body);
    this.queue = this.queue.then(() => this.api.health('PUT', '/daily', body)).catch((e) => { if (this.daily() === body) this.daily.set(before); this.ui.error(errorMessage(e)); });
  }
  protected intake(s: HSlot, status: 'TAKEN' | 'MISSED' | 'CLEAR'): void {
    const date = this.date();
    this.queue = this.queue.then(async () => { const l = await this.api.health<HSlot[]>('PUT', '/intakes', { medId: s.medId, date, time: s.time, status }); if (date === this.date()) this.slots.set(l); }).catch((e) => this.ui.error(errorMessage(e)));
  }

  // --- sueño ---
  protected openSleep(s = this.sleepToday()): void {
    const l = this.sleepList(); const b = usualTime(l.map((x) => x.bed)); const w = usualTime(l.map((x) => x.wake));
    this.bed.set(s?.bed ?? b ?? ''); this.wake.set(s?.wake ?? w ?? ''); this.guessed.set(!s && !!b && !!w); this.sQ.set(s?.quality ?? null); this.sAw.set(s?.awakenings !== null && s?.awakenings !== undefined ? String(s.awakenings) : ''); this.open('sueno');
  }
  protected async saveSleep(): Promise<void> {
    const aw = this.sAw().trim();
    if (aw && !/^\d{1,2}$/.test(aw)) { this.error.set('Los despertares son un número entero.'); return; }
    await this.run(async () => {
      await this.api.health('PUT', '/sleep', { date: this.date(), bed: this.bed(), wake: this.wake(), quality: this.sQ(), awakenings: aw ? Number(aw) : null, note: this.sleepToday()?.note ?? null });
      this.sheet.set(null); await this.loadAll();
    }, 'Sueño guardado.');
  }
  protected async delSleep(): Promise<void> {
    if (!await this.ui.confirm('¿Borrar el sueño de esta noche?')) return;
    await this.run(async () => { await this.api.health('DELETE', '/sleep', undefined, { date: this.date() }); this.sheet.set(null); await this.loadAll(); }, 'Sueño borrado.');
  }

  // --- síntomas ---
  protected openSymptom(s?: HSymptom): void {
    this.symId.set(s?.id ?? null); this.symName.set(s?.name ?? ''); this.symDate.set(s?.date ?? this.date()); this.symTime.set(s?.time ?? ''); this.symInt.set(s?.intensity ?? 3); this.symDur.set(s?.durationMin ? String(s.durationMin) : '');
    this.symLoc.set(s?.location ?? ''); this.symFac.set(s?.factors ?? ''); this.symNote.set(s?.note ?? ''); this.open('sintoma');
  }
  protected async saveSymptom(): Promise<void> {
    if (!this.symName().trim()) { this.error.set('Elige o escribe el síntoma.'); return; }
    if (this.symDur().trim() && !/^\d{1,4}$/.test(this.symDur().trim())) { this.error.set('La duración son minutos (número entero).'); return; }
    const id = this.symId();
    const body = { date: this.symDate(), time: this.symTime() || null, name: this.symName().trim(), intensity: this.symInt(), durationMin: this.symDur().trim() ? Number(this.symDur()) : null, location: this.symLoc() || null, factors: this.symFac() || null, note: this.symNote() || null };
    await this.run(async () => { await (id ? this.api.health('PUT', `/symptoms/${id}`, body) : this.api.health('POST', '/symptoms', body)); this.sheet.set(null); await this.loadAll(); }, 'Síntoma guardado.');
  }
  protected async delSymptom(): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar «${this.symName()}» del ${shortDate(this.symDate())}?`)) return;
    await this.run(async () => { await this.api.health('DELETE', `/symptoms/${this.symId()}`); this.sheet.set(null); await this.loadAll(); }, 'Síntoma borrado.');
  }

  // --- medicación ---
  protected openMed(m?: HMed): void {
    this.med.set(m ?? null); this.mName.set(m?.name ?? ''); this.mDose.set(m?.dose ?? ''); this.mFreq.set(m?.frequency ?? ''); this.mTimes.set(m?.schedule ? m.schedule.split(',') : []); this.mStart.set(m?.startDate ?? ''); this.mEnd.set(m?.endDate ?? ''); this.mReason.set(m?.reason ?? ''); this.open('medicina');
  }
  protected addTime(t: string): void { if (t) this.mTimes.update((l) => [...new Set([...l, t])].sort()); }
  protected dropTime(t: string): void { this.mTimes.update((l) => l.filter((x) => x !== t)); }
  protected async saveMed(pendingTime = '', active = this.med()?.active ?? true): Promise<void> {
    if (!this.mName().trim()) { this.error.set('Escribe el nombre.'); return; }
    this.addTime(pendingTime); // una hora elegida pero sin pulsar «Añadir» también cuenta
    const m = this.med();
    const body = { name: this.mName().trim(), dose: this.mDose().trim() || null, frequency: this.mFreq().trim() || null, schedule: this.mTimes().join(',') || null, startDate: this.mStart() || null, endDate: this.mEnd() || null, reason: this.mReason().trim() || null, active };
    await this.run(async () => { await (m ? this.api.health('PUT', `/meds/${m.id}`, body) : this.api.health('POST', '/meds', body)); this.sheet.set(null); await this.loadAll(); }, 'Medicación guardada.');
  }
  protected readonly warnMed = (v: Values): string => { const m = this.activeMeds().find((x) => plain(x.name) === plain(v['name'] ?? '')); return m ? `Ya tienes «${m.name}» en tu lista. Márcalo solo si quieres añadirlo otra vez.` : ''; };
  protected readonly saveMedPhoto = (v: Values): Promise<unknown> => this.api.health('POST', '/meds', { name: v['name'].trim(), dose: v['dose'].trim() || null, frequency: v['frequency'].trim() || null, schedule: (parseTimes(v['times']) ?? []).join(',') || null, startDate: null, endDate: null, reason: null, active: true });

  // --- medidas ---
  protected addHere(): void { if (this.view() === 'SLEEP') this.openSleep(); else this.openMeasure(this.view()); }
  protected openMeasure(kind: string): void { this.mKind.set(kind); this.mUnit.set(MEASURE_KINDS.find((k) => k[0] === kind)?.[2] ?? ''); this.mLabel.set(''); this.mV1.set(''); this.mV2.set(''); this.mDate.set(this.today); if (this.sheet() !== 'medida') this.open('medida'); }
  protected async addMeasure(): Promise<void> {
    const kind = this.mKind(); const v = parseMoney(this.mV1()); const v2 = kind === 'BLOOD_PRESSURE' ? parseMoney(this.mV2()) : null;
    if (!Number.isFinite(v) || (v2 !== null && !Number.isFinite(v2))) { this.error.set(kind === 'BLOOD_PRESSURE' ? 'La tensión son dos números: la alta y la baja.' : 'Indica un valor válido.'); return; }
    if (kind === 'CUSTOM' && (!this.mLabel().trim() || !this.mUnit().trim())) { this.error.set('Indica qué mides y en qué unidad.'); return; }
    await this.run(async () => {
      await this.api.health('POST', '/measures', { date: this.mDate(), kind, label: kind === 'CUSTOM' ? this.mLabel().trim() : null, value: v, value2: v2, unit: this.mUnit().trim(), note: null });
      this.view.set(kind); this.tab.set('mediciones'); this.sheet.set(null); await this.loadAll();
    }, 'Medida guardada.');
  }
  protected async delMeasure(m: HMeasure): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar ${this.valueOf(m)} ${m.unit} del ${shortDate(m.date)}?`)) return;
    await this.run(async () => { await this.api.health('DELETE', `/measures/${m.id}`); await this.loadAll(); }, 'Medida borrada.');
  }
  protected readonly warnPhoto = (v: Values): string => {
    if (v['kind'] === 'SLEEP') { const s = this.sleepList().find((x) => x.date === v['date']); return s ? `Esa noche ya está anotada (${s.bed} a ${s.wake}). Si la marcas, se sustituye.` : ''; }
    const n = parseMoney(v['value'] ?? ''); const m = this.measures().find((x) => x.kind === v['kind'] && x.date === v['date'] && x.value === n);
    return m ? 'Esta medida ya está guardada. Márcala solo si es otra.' : '';
  };
  protected readonly savePhoto = (v: Values): Promise<unknown> => {
    if (v['kind'] === 'SLEEP') { const s = this.sleepList().find((x) => x.date === v['date']); return this.api.health('PUT', '/sleep', { date: v['date'], bed: v['bed'], wake: v['wake'], quality: s?.quality ?? null, awakenings: v['awakenings'] ? parseMoney(v['awakenings']) : null, note: s?.note ?? null }); }
    const k = MEASURE_KINDS.find((x) => x[0] === v['kind'])!;
    return this.api.health('POST', '/measures', { date: v['date'], kind: k[0], label: k[0] === 'CUSTOM' ? v['label'].trim() : null, value: parseMoney(v['value']), value2: k[0] === 'BLOOD_PRESSURE' ? parseMoney(v['value2']) : null, unit: k[0] === 'CUSTOM' ? v['unit'].trim() || '—' : k[2], note: null });
  };

  // --- citas ---
  protected openAppt(a?: HAppt): void {
    this.appt.set(a ?? null); this.aSpec.set(a?.specialty ?? ''); this.aDate.set(a?.date ?? this.today); this.aTime.set(a?.time ?? ''); this.aProv.set(a?.provider ?? ''); this.aReason.set(a?.reason ?? ''); this.aQ.set(a?.questions ?? ''); this.aRes.set(a?.result ?? ''); this.aDone.set(a ? a.done || a.date < this.today : false); this.open('cita');
  }
  protected async saveAppt(): Promise<void> {
    if (!this.aSpec().trim()) { this.error.set('Indica la especialidad.'); return; }
    const a = this.appt(); const body = { date: this.aDate(), time: this.aTime() || null, specialty: this.aSpec().trim(), provider: this.aProv() || null, reason: this.aReason() || null, questions: this.aQ() || null, result: this.aRes() || null, nextReview: a?.nextReview ?? null, done: this.aDone() };
    await this.run(async () => { await (a ? this.api.health('PUT', `/appts/${a.id}`, body) : this.api.health('POST', '/appts', body)); this.sheet.set(null); await this.loadAll(); }, 'Cita guardada.');
  }
  protected async delAppt(a: HAppt): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar la cita de ${a.specialty}?`)) return;
    await this.run(async () => { await this.api.health('DELETE', `/appts/${a.id}`); this.sheet.set(null); await this.loadAll(); }, 'Cita borrada.');
  }

  // --- historial, ciclo e informe ---
  protected openRec(): void { this.rTitle.set(''); this.rDetail.set(''); this.open('historial'); }
  protected async addRec(): Promise<void> {
    if (!this.rTitle().trim()) { this.error.set('Escribe un título.'); return; }
    await this.run(async () => { await this.api.health('POST', '/records', { kind: this.rKind(), title: this.rTitle().trim(), detail: this.rDetail() || null, date: null }); this.sheet.set(null); await this.loadAll(); }, 'Anotación guardada.');
  }
  protected async delRec(r: HRec): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar «${r.title}»?`)) return;
    await this.run(async () => { await this.api.health('DELETE', `/records/${r.id}`); await this.loadAll(); }, 'Anotación borrada.');
  }
  protected async setCycle(on: boolean): Promise<void> { await this.run(async () => { this.cycle.set(await this.api.health<Cycle>('PUT', '/settings', { cycleEnabled: on })); }); }
  protected readonly flows = FLOWS; protected readonly shift = shiftDate; protected readonly cDay = signal(this.today);
  protected readonly cycleEntry = computed((): CycleDay => this.cycle()?.days.find((d) => d.date === this.cDay()) ?? { date: this.cDay(), flow: null, note: null });
  protected readonly cycleSymptoms = computed(() => this.symptoms().filter((s) => s.date === this.cDay()));
  protected readonly cycleNow = computed(() => this.cycleOn(this.date()));
  protected cycleOn(date: string): number | null { return cycleDay(this.cycle()?.periods ?? [], date); }
  protected flowText(d: CycleDay): string { return [FLOWS.find((f) => f[0] === d.flow)?.[1], d.note].filter(Boolean).join('. '); }
  protected pickCycleDay(d: string): void { if (d && d <= this.today) this.cDay.set(d); }
  protected async saveCycleDay(c: Partial<CycleDay>): Promise<void> {
    const body = { ...this.cycleEntry(), ...c };
    await this.run(async () => { this.cycle.set(await this.api.health<Cycle>('PUT', '/cycle/days', body)); });
  }
  protected readonly parts = [['health', 'Salud'], ['cycle', 'Ciclo'], ['food', 'Comida'], ['sport', 'Deporte'], ['work', 'Trabajo'], ['care', 'Cuidado personal']] as const;
  protected readonly include = signal(new Set<string>(this.parts.map((p) => p[0])));
  protected togglePart(p: string): void { this.include.update((s) => { const n = new Set(s); if (!n.delete(p)) n.add(p); return n; }); }
  protected async addPeriod(): Promise<void> {
    await this.run(async () => { this.cycle.set(await this.api.health<Cycle>('POST', '/cycle', { startDate: this.cStart(), endDate: this.cEnd() || null, note: this.cNote() || null })); this.cEnd.set(''); this.cNote.set(''); }, 'Periodo guardado.');
  }
  protected async delPeriod(id: string): Promise<void> {
    if (!await this.ui.confirm('¿Borrar este periodo?')) return;
    await this.run(async () => { await this.api.health('DELETE', `/cycle/${id}`); this.cycle.set(await this.api.health<Cycle>('GET', '/cycle')); }, 'Periodo borrado.');
  }
  protected async makeReport(): Promise<void> { await this.run(async () => { this.report.set((await this.api.raw<{ text: string }>('GET', '/report', undefined, { from: this.repFrom(), to: this.repTo(), include: [...this.include()].join(',') })).text); }); }
  protected async copyReport(): Promise<void> { try { await navigator.clipboard.writeText(this.report()); this.ui.ok('Informe copiado.'); } catch { this.error.set('No he podido copiar: selecciona el texto y cópialo a mano.'); } }
  protected printReport(): void { window.print(); }
}
