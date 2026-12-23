import { ChangeDetectionStrategy, Component, OnInit, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { EnergyTargetResult, NutritionProfile } from '../core/models';

/** Mensajes (sin culpa) para los avisos que devuelve el motor de cálculo. */
const NOTES: Record<string, string> = {
  FLOOR_APPLIED: 'Para no que no te falte energía, el objetivo no baja del mínimo de seguridad (1.200 kcal en mujeres, 1.500 en hombres).',
  LOW_BMI_NO_DEFICIT: 'Con tu peso y altura actuales no se recomienda un déficit: el objetivo es de mantenimiento. Si te preocupa tu peso, habla con un profesional sanitario.',
  TARGET_NOT_BELOW: 'Tu peso objetivo no es menor que el actual, así que no se aplica déficit.',
  TARGET_BELOW_HEALTHY_BMI: 'Tu peso objetivo queda por debajo de un rango saludable (IMC < 18,5). Conviene hablarlo con un profesional sanitario.',
};

@Component({
  selector: 'app-nutrition-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Perfil nutricional</h1></div>
      <p class="muted">Con estos datos FITona estima cuántas calorías te orientan cada día. Es una referencia, no una obligación.</p>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      <form (submit)="save($event)" [attr.inert]="loading() ? '' : null" [attr.aria-busy]="loading()">
        <div class="row">
          <label class="field"><span>Sexo</span>
            <select aria-label="Sexo" [value]="p().sex" (change)="set('sex', $any($event.target).value)">
              <option value="F" [selected]="p().sex === 'F'">Mujer</option><option value="M" [selected]="p().sex === 'M'">Hombre</option>
            </select></label>
          <label class="field"><span>Edad (años)</span>
            <input type="number" inputmode="numeric" min="18" max="100" required [value]="p().ageYears" (input)="setNum('ageYears', $event)" /></label>
        </div>
        <div class="row">
          <label class="field"><span>Altura (cm)</span>
            <input type="number" inputmode="decimal" step="any" min="120" max="230" required [value]="p().heightCm" (input)="setNum('heightCm', $event)" /></label>
          <label class="field"><span>Peso actual (kg)</span>
            <input type="number" inputmode="decimal" step="any" min="30" max="300" required [value]="p().weightKg" (input)="setNum('weightKg', $event)" /></label>
        </div>
        <label class="field"><span>Peso objetivo (kg)</span>
          <input type="number" inputmode="decimal" step="any" min="30" max="300" required [value]="p().targetWeightKg" (input)="setNum('targetWeightKg', $event)" /></label>
        <label class="field"><span>Actividad diaria (fuera del trabajo y el deporte)</span>
          <select aria-label="Actividad diaria" [value]="p().dailyActivity" (change)="set('dailyActivity', $any($event.target).value)">
            <option value="LOW" [selected]="p().dailyActivity === 'LOW'">Baja: pocos desplazamientos</option>
            <option value="MODERATE" [selected]="p().dailyActivity === 'MODERATE'">Moderada: camino y me muevo a diario</option>
            <option value="HIGH" [selected]="p().dailyActivity === 'HIGH'">Alta: casi siempre en movimiento</option>
          </select></label>
        <label class="field"><span>Tipo de trabajo</span>
          <select aria-label="Tipo de trabajo" [value]="p().jobType" (change)="set('jobType', $any($event.target).value)">
            <option value="DESK" [selected]="p().jobType === 'DESK'">De escritorio (casi siempre en una silla)</option>
            <option value="ON_FEET" [selected]="p().jobType === 'ON_FEET'">De pie o con movimiento ligero</option>
            <option value="PHYSICAL" [selected]="p().jobType === 'PHYSICAL'">Físico (esfuerzo)</option>
          </select></label>
        <label class="field"><span>Deporte semanal (horas)</span>
          <input type="number" inputmode="decimal" step="any" min="0" max="40" required [value]="p().sportHoursWeek" (input)="setNum('sportHoursWeek', $event)" /></label>
        <label class="field"><span>Modo</span>
          <select aria-label="Modo" [value]="p().mode" (change)="set('mode', $any($event.target).value)">
            <option value="MAINTAIN" [selected]="p().mode === 'MAINTAIN'">Mantenimiento</option>
            <option value="DEFICIT" [selected]="p().mode === 'DEFICIT'">Déficit moderado (≈ 15 % menos)</option>
          </select></label>
        <div class="actions"><button type="submit" class="btn primary big" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar perfil' }}</button></div>
      </form>

      @if (result(); as r) {
        <article class="card" aria-live="polite">
          <h2>Tu objetivo orientativo</h2>
          <p><strong class="huge">≈ {{ r.target }} kcal</strong> al día</p>
          <ul class="cats">
            <li><span>Metabolismo basal</span><span>≈ {{ r.bmr }} kcal</span></li>
            <li><span>Mantenimiento (con tu actividad)</span><span>≈ {{ r.maintenance }} kcal</span></li>
            @if (r.deficit > 0) { <li><span>Déficit aplicado</span><span>≈ {{ r.deficit }} kcal</span></li> }
            <li><span>IMC actual</span><span>{{ r.bmi }}</span></li>
          </ul>
          @for (n of r.notes; track n) { <p class="warn" role="note">{{ noteText(n) }}</p> }
          <p class="muted small">Estimación con la fórmula de Mifflin-St Jeor y tu actividad, el trabajo y el deporte como promedio semanal (no se «compensa» día a día). No es consejo médico ni dietético.</p>
          <a class="btn" routerLink="/hoy">Ver «Hoy»</a> <a class="btn" routerLink="/plan">Hacer el plan del día</a>
        </article>
      }
      <article class="card">
        <h2>Mis objetivos diarios</h2>
        @if (tg(); as t) {
          <ul class="small">@for (x of t.explanation; track $index) { <li>{{ x }}</li> }</ul>
          <p>Ahora uso: <strong>{{ t.effective.kcal ?? '—' }} kcal, proteínas {{ t.effective.proteinG ?? '—' }} g, hidratos {{ t.effective.carbsG ?? '—' }} g, grasas {{ t.effective.fatG ?? '—' }} g</strong></p>
          <p class="muted small">Si cambias algo a mano, queda fijado hasta que pulses «Volver al cálculo automático». No se sobrescribe solo.</p>
          <div class="row">
            <label class="field"><span>Energía (kcal)</span><input type="text" inputmode="numeric" aria-label="Objetivo de energía" [value]="gK()" (input)="gK.set($any($event.target).value)" /></label>
            <label class="field"><span>Proteínas (g)</span><input type="text" inputmode="numeric" aria-label="Objetivo de proteínas" [value]="gP()" (input)="gP.set($any($event.target).value)" /></label>
            <label class="field"><span>Hidratos (g)</span><input type="text" inputmode="numeric" aria-label="Objetivo de hidratos" [value]="gC()" (input)="gC.set($any($event.target).value)" /></label>
            <label class="field"><span>Grasas (g)</span><input type="text" inputmode="numeric" aria-label="Objetivo de grasas" [value]="gF()" (input)="gF.set($any($event.target).value)" /></label>
          </div>
          <div class="actions"><button type="button" class="btn primary" [disabled]="saving()" (click)="saveTargets()">Fijar mis objetivos</button><button type="button" class="btn" [disabled]="saving()" (click)="resetTargets()">Volver al cálculo automático</button></div>
        }
        @if (tgMsg()) { <p class="ok" role="status">{{ tgMsg() }}</p> }
        <button type="button" class="btn" (click)="useHealthWeight()">Usar mi último peso de Salud</button>
      </article>
    </section>
  `,
})
export class NutritionProfilePage implements OnInit {
  private readonly api = inject(Api);
  protected readonly p = signal<NutritionProfile>({ sex: 'F', ageYears: 30, heightCm: 165, weightKg: 65, targetWeightKg: 62, dailyActivity: 'MODERATE', jobType: 'DESK', sportHoursWeek: 2, mode: 'MAINTAIN' });
  protected readonly result = signal<EnergyTargetResult | null>(null);
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  /** Mientras llegan los datos guardados no se puede escribir ni guardar: se pisarían entre sí. */
  protected readonly loading = signal(true);
  protected readonly tg = signal<{ explanation: string[]; effective: { kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null }; manual: { kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null } } | null>(null);
  protected readonly gK = signal(''); protected readonly gP = signal(''); protected readonly gC = signal(''); protected readonly gF = signal('');
  protected readonly tgMsg = signal('');

  async ngOnInit(): Promise<void> {
    void this.loadTargets();
    try {
      const saved = await this.api.nutritionProfile();
      if (saved) { const { target, ...profile } = saved; this.p.set(profile); this.result.set(target); }
      this.loading.set(false);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected set<K extends keyof NutritionProfile>(k: K, v: NutritionProfile[K]): void { this.p.update((x) => ({ ...x, [k]: v })); }
  protected setNum(k: 'ageYears' | 'heightCm' | 'weightKg' | 'targetWeightKg' | 'sportHoursWeek', ev: Event): void {
    this.set(k, Number((ev.target as HTMLInputElement).value));
  }
  protected noteText(code: string): string { return NOTES[code] ?? code; }

  protected async save(ev: Event): Promise<void> {
    ev.preventDefault();
    this.saving.set(true); this.error.set('');
    try { this.result.set((await this.api.saveNutritionProfile(this.p())).target); await this.loadTargets(false); } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }

  /** Guardar el perfil no cambia lo fijado a mano: entonces no se tocan los campos, que pueden estar a medio escribir. */
  private async loadTargets(fields = true): Promise<void> {
    try {
      const t = await this.api.raw<NonNullable<ReturnType<typeof this.tg>>>('GET', '/nutrition/targets');
      this.tg.set(t);
      if (!fields) return;
      const m = t.manual; this.gK.set(m.kcal?.toString() ?? ''); this.gP.set(m.proteinG?.toString() ?? ''); this.gC.set(m.carbsG?.toString() ?? ''); this.gF.set(m.fatG?.toString() ?? '');
    } catch { /* sin objetivos: la pantalla sigue con el perfil */ }
  }
  protected async saveTargets(): Promise<void> {
    const n = (v: string): number | null => (v.trim() === '' ? null : Number(v));
    const body = { kcal: n(this.gK()), proteinG: n(this.gP()), carbsG: n(this.gC()), fatG: n(this.gF()) };
    if (Object.values(body).some((v) => v !== null && !Number.isInteger(v))) { this.error.set('Escribe números enteros en los objetivos.'); return; }
    this.saving.set(true); this.error.set(''); this.tgMsg.set('');
    try { await this.api.raw('PUT', '/nutrition/targets', body); await this.loadTargets(); this.tgMsg.set('Objetivos guardados.'); } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
  protected async resetTargets(): Promise<void> {
    this.saving.set(true); this.error.set(''); this.tgMsg.set('');
    try { await this.api.raw('DELETE', '/nutrition/targets'); await this.loadTargets(); this.tgMsg.set('Vuelves al cálculo automático.'); } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
  /** El peso se anota una vez (en Salud) y aquí solo se propone: no se guarda hasta que pulses «Guardar». */
  protected async useHealthWeight(): Promise<void> {
    this.error.set(''); this.tgMsg.set('');
    try {
      const w = await this.api.raw<{ value: number; date: string } | null>('GET', '/health/measures/latest-weight');
      if (!w) { this.tgMsg.set('Aún no has anotado ningún peso en Salud.'); return; }
      this.set('weightKg', w.value); this.tgMsg.set(`Peso de Salud (${w.date}): ${w.value} kg. Revisa tu perfil y pulsa Guardar para recalcular; los objetivos fijados a mano no cambian.`);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
}
