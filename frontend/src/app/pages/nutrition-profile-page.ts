import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { dec } from '../core/format';
import { NutritionProfileResponse } from '../core/models';
import { Ui } from '../core/ui';
import { Hero } from '../shared/hero';

/** Mensajes (sin culpa) para los avisos que devuelve el motor de cálculo. */
const NOTES: Record<string, string> = {
  FLOOR_APPLIED: 'Para que no te falte energía, el objetivo no baja del mínimo de seguridad (1.200 kcal en mujeres; 1.500 en hombres o si prefieres no decirlo).',
  LOW_BMI_NO_DEFICIT: 'Con tu peso y altura actuales no se recomienda un déficit: el objetivo es de mantenimiento. Si te preocupa tu peso, habla con un profesional sanitario.',
  TARGET_NOT_BELOW: 'Tu peso objetivo no es menor que el actual, así que no se aplica déficit.',
  TARGET_BELOW_HEALTHY_BMI: 'Tu peso objetivo queda por debajo de un rango saludable (IMC < 18,5). Conviene hablarlo con un profesional sanitario.',
};
interface Macros { kcal: number | null; proteinG: number | null; carbsG: number | null; fatG: number | null }
interface Targets { explanation: string[]; auto: Macros; manual: Macros; effective: Macros }
type Key = keyof Macros;

/** Perfil nutricional: qué busca la persona, su referencia calculada (con el déficit editable) y sus objetivos propios. */
@Component({
  selector: 'app-nutrition-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Hero, RouterLink],
  template: `
    <app-hero heading="Perfil nutricional" pose="cooking">
      @if (tg()?.effective?.kcal; as k) { <p>Tu referencia de cada día</p><strong class="huge">{{ dec(k) }} kcal</strong> } @else { <p>Una referencia para cada día, sin obligaciones.</p> }
    </app-hero>
    <section>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (loaded() && !p()) {
        <div class="empty"><p>Con tu edad, altura, peso y actividad calculo una referencia de energía y proteína.</p><a class="btn primary" routerLink="/yo/perfil">Rellenar mi perfil</a></div>
      }
      @if (p(); as x) {
        <h2>Qué buscas</h2>
        <div class="seg" role="group" aria-label="Qué buscas">
          <button type="button" [attr.aria-pressed]="x.mode === 'MAINTAIN'" [disabled]="saving()" (click)="change({ mode: 'MAINTAIN' })">Mantenerme</button>
          <button type="button" [attr.aria-pressed]="x.mode === 'DEFICIT'" [disabled]="saving()" (click)="change({ mode: 'DEFICIT' })">Perder grasa</button>
        </div>
        @if (x.mode === 'DEFICIT') {
          <article class="card">
            <div class="between"><h2>Déficit diario</h2><span class="muted">{{ x.deficitKcal === null ? 'Moderado, automático' : 'Elegido por ti' }}</span></div>
            <div class="stepper">
              <button type="button" class="round" aria-label="50 kcal menos de déficit" [disabled]="saving() || deficit() <= 50" (click)="setDeficit(deficit() - 50)">−</button>
              <label><input type="text" inputmode="numeric" aria-label="Déficit diario en kcal" [value]="deficit()" (change)="setDeficit(+$any($event.target).value, $any($event.target))" /><span>kcal</span></label>
              <button type="button" class="round" aria-label="50 kcal más de déficit" [disabled]="saving() || deficit() >= 700" (click)="setDeficit(deficit() + 50)">+</button>
            </div>
            <p class="muted small">Moderado quiere decir alrededor de un 15 % menos que tu mantenimiento. Puedes elegir entre 50 y 700 kcal.</p>
            @if (x.deficitKcal !== null) { <button type="button" class="link" [disabled]="saving()" (click)="change({ deficitKcal: null })">Volver al moderado automático</button> }
          </article>
        }

        <h2>De dónde sale</h2>
        <article class="card" aria-live="polite">
          <ul class="cats">
            <li><span>Metabolismo basal</span><strong>{{ dec(x.target.bmr) }} kcal</strong></li>
            <li><span>Mantenimiento, con tu actividad</span><strong>{{ dec(x.target.maintenance) }} kcal</strong></li>
            <li><span>Déficit aplicado</span><strong>{{ x.target.deficit ? '−' + dec(x.target.deficit) + ' kcal' : 'Ninguno' }}</strong></li>
            <li><span>Objetivo calculado</span><strong>{{ dec(x.target.target) }} kcal</strong></li>
            <li><span>IMC actual</span><strong>{{ dec(x.target.bmi) }}</strong></li>
          </ul>
          @for (n of x.target.notes; track n) { <p class="warn" role="note">{{ noteText(n) }}</p> }
          <a class="btn" routerLink="/yo/perfil">Cambiar mis datos</a>
        </article>
      }

      @if (tg(); as t) {
        <h2>Tus objetivos diarios</h2>
        <article class="card">
          <p class="muted">En cada hueco puedes fijar el tuyo. Los que dejes vacíos usan el valor calculado.</p>
          @for (m of macros; track m[0]) {
            <label class="macro"><span><strong>{{ m[1] }}</strong><small>{{ t.auto[m[0]] === null ? 'Sin calcular' : 'Calculado: ' + dec(t.auto[m[0]]!) + ' ' + m[2] }}</small></span>
              <input type="text" inputmode="numeric" [attr.aria-label]="'Objetivo de ' + m[1].toLowerCase()" [placeholder]="t.auto[m[0]] ?? ''" [value]="own()[m[0]]" (input)="type(m[0], $any($event.target).value)" /><em>{{ m[2] }}</em></label>
          }
          <div class="actions"><button type="button" class="btn primary" [disabled]="saving()" (click)="saveTargets()">Guardar mis objetivos</button>
            @if (fixed()) { <button type="button" class="btn" [disabled]="saving()" (click)="resetTargets()">Usar los calculados</button> }</div>
          <details><summary>Cómo se calcula</summary><ul class="small">@for (e of t.explanation; track $index) { <li>{{ e }}</li> }</ul>
            <p class="muted small">Estimación con la fórmula de Mifflin-St Jeor. El movimiento entra como promedio semanal: no se compensa día a día. No es consejo médico ni dietético.</p></details>
        </article>
        <div class="quick-grid"><a class="quick" routerLink="/compra"><span aria-hidden="true">🛒</span><span>Compra<small>Ideas para tu proteína</small></span></a><a class="quick" routerLink="/plan"><span aria-hidden="true">📋</span><span>Plan del día<small>Qué comer hoy</small></span></a></div>
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>
  `,
})
export class NutritionProfilePage implements OnInit {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly dec = dec;
  protected readonly macros: [Key, string, string][] = [['kcal', 'Energía', 'kcal'], ['proteinG', 'Proteínas', 'g'], ['carbsG', 'Hidratos', 'g'], ['fatG', 'Grasas', 'g']];
  protected readonly p = signal<NutritionProfileResponse | null>(null);
  protected readonly tg = signal<Targets | null>(null);
  protected readonly own = signal<Record<Key, string>>({ kcal: '', proteinG: '', carbsG: '', fatG: '' });
  protected readonly fixed = computed(() => Object.values(this.tg()?.manual ?? {}).some((v) => v !== null));
  protected readonly deficit = computed(() => { const x = this.p(); return x ? x.deficitKcal ?? Math.max(50, x.target.deficit) : 0; });
  protected readonly loaded = signal(false); protected readonly saving = signal(false); protected readonly error = signal('');

  async ngOnInit(): Promise<void> {
    try { const [p] = await Promise.all([this.api.nutritionProfile(), this.loadTargets()]); this.p.set(p); this.loaded.set(true); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected noteText(code: string): string { return NOTES[code] ?? code; }
  protected type(k: Key, v: string): void { this.own.update((o) => ({ ...o, [k]: v })); }

  protected async change(c: Partial<NutritionProfileResponse>): Promise<void> {
    const { target, ...profile } = this.p()!; void target;
    await this.run(async () => { this.p.set(await this.api.saveNutritionProfile({ ...profile, ...c })); await this.loadTargets(false); });
  }
  protected setDeficit(v: number, box?: HTMLInputElement): void {
    if (!Number.isInteger(v) || v < 50 || v > 700) { this.ui.error('El déficit va de 50 a 700 kcal al día.'); if (box) box.value = String(this.deficit()); return; }
    void this.change({ deficitKcal: v });
  }

  /** Cambiar el perfil no toca lo fijado a mano: entonces los campos se quedan como están, que pueden estar a medio escribir. */
  private async loadTargets(fields = true): Promise<void> {
    const t = await this.api.raw<Targets>('GET', '/nutrition/targets'); this.tg.set(t);
    const s = (n: number | null): string => n?.toString() ?? '';
    if (fields) this.own.set({ kcal: s(t.manual.kcal), proteinG: s(t.manual.proteinG), carbsG: s(t.manual.carbsG), fatG: s(t.manual.fatG) });
  }
  protected async saveTargets(): Promise<void> {
    const n = (v: string): number | null => (v.trim() === '' ? null : Number(v)); const o = this.own();
    const body = { kcal: n(o.kcal), proteinG: n(o.proteinG), carbsG: n(o.carbsG), fatG: n(o.fatG) };
    if (Object.values(body).some((v) => v !== null && !Number.isInteger(v))) { this.error.set('Escribe números enteros en los objetivos.'); return; }
    await this.run(async () => { await this.api.raw('PUT', '/nutrition/targets', body); await this.loadTargets(); this.ui.ok('Objetivos guardados.'); });
  }
  protected async resetTargets(): Promise<void> {
    await this.run(async () => { await this.api.raw('DELETE', '/nutrition/targets'); await this.loadTargets(); this.ui.ok('Vuelves a los objetivos calculados.'); });
  }
  private async run(f: () => Promise<void>): Promise<void> {
    if (this.saving()) return;
    this.saving.set(true); this.error.set('');
    try { await f(); } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
}
