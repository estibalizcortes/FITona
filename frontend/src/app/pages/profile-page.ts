import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { ICONS } from '../core/icons';
import { NutritionProfile } from '../core/models';
import { parseMoney } from '../core/money';
import { Session } from '../core/session';
import { Ui } from '../core/ui';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';

type Num = 'ageYears' | 'heightCm' | 'weightKg' | 'targetWeightKg';

/** Mi perfil: quién eres y tus datos de cuerpo y actividad. De aquí salen los cálculos de Comida, «Perfil nutricional». */
@Component({
  selector: 'app-profile-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, RouterLink, Sheet],
  template: `
    <section>
      <a class="link back-link" routerLink="/ajustes"><app-icon [d]="icons.back" /> Yo</a>
      <h1>Mi perfil</h1>
      @if (error() && !sheet()) { <p class="error" role="alert">{{ error() }}</p> }

      <h2>Tu cuenta</h2>
      <article class="card">
        <label class="field"><span>Nombre</span><input type="text" maxlength="60" autocomplete="given-name" [value]="name()" (change)="saveName($any($event.target).value)" placeholder="Cómo quieres que te llame" /></label>
      </article>
      <ul class="group">
        <li><button type="button" class="open" (click)="open('correo')"><span>Correo</span><small>{{ session.email() }}</small></button><button type="button" class="chip" (click)="open('correo')" aria-label="Cambiar el correo">Cambiar</button></li>
        <li><button type="button" class="open" (click)="open('clave')"><span>Contraseña</span><small aria-label="Oculta">••••••••</small></button><button type="button" class="chip" (click)="open('clave')" aria-label="Cambiar la contraseña">Cambiar</button></li>
      </ul>
      <p class="muted small">La contraseña guardada no la puede ver nadie, tampoco tú: FITona solo conserva una huella que no se puede deshacer. Si la olvidas, se pone otra.</p>

      <h2>Sobre ti</h2>
      <form (submit)="save($event)" [attr.inert]="loading() ? '' : null" [attr.aria-busy]="loading()">
        <div class="field"><span>Sexo</span><div class="chips" role="group" aria-label="Sexo">@for (o of sexes; track o[0]) { <button type="button" class="chip" [attr.aria-pressed]="p().sex === o[0]" (click)="set('sex', o[0])">{{ o[1] }}</button> }</div></div>
        <div class="row">
          <label class="field"><span>Edad</span><input type="text" inputmode="numeric" [value]="text().ageYears" (input)="type('ageYears', $event)" /></label>
          <label class="field"><span>Altura (cm)</span><input type="text" inputmode="decimal" [value]="text().heightCm" (input)="type('heightCm', $event)" /></label>
        </div>
        <div class="row">
          <label class="field"><span>Peso actual (kg)</span><input type="text" inputmode="decimal" [value]="text().weightKg" (input)="type('weightKg', $event)" /></label>
          <label class="field"><span>Peso objetivo (opcional)</span><input type="text" inputmode="decimal" [value]="text().targetWeightKg" (input)="type('targetWeightKg', $event)" /></label>
        </div>
        <button type="button" class="link" (click)="useHealthWeight()">Usar mi último peso de Salud</button>

        <h2>Cómo te mueves</h2>
        <div class="field"><span>Actividad diaria</span><div class="seg" role="group" aria-label="Actividad diaria">@for (o of activity; track o[0]) { <button type="button" [attr.aria-pressed]="p().dailyActivity === o[0]" (click)="set('dailyActivity', o[0])">{{ o[1] }}</button> }</div>
          <small class="muted">{{ activityText() }}</small></div>
        <div class="field"><span>Tu trabajo</span><div class="chips" role="group" aria-label="Tu trabajo">@for (o of jobs; track o[0]) { <button type="button" class="chip" [attr.aria-pressed]="p().jobType === o[0]" (click)="set('jobType', o[0])">{{ o[1] }}</button> }</div></div>
        <div class="field"><span>Días a la semana que sales a andar o haces algo de ejercicio</span>
          <div class="scale" role="group" aria-label="Días activos por semana">@for (n of [0, 1, 2, 3, 4, 5, 6, 7]; track n) { <button type="button" [attr.aria-pressed]="p().activeDays === n" [attr.aria-label]="n === 1 ? '1 día' : n + ' días'" (click)="set('activeDays', n)">{{ n }}</button> }</div></div>
        <div class="actions"><button type="submit" class="btn primary big" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar perfil' }}</button></div>
      </form>
      <a class="quick wide solo" routerLink="/nutricion"><span aria-hidden="true">🎯</span><span>Perfil nutricional<small>Tu referencia de energía y proteína, con estos datos</small></span></a>
    </section>

    @if (sheet(); as s) {
      <app-sheet [heading]="s === 'correo' ? 'Cambiar el correo' : 'Cambiar la contraseña'" (closed)="sheet.set(null)">
        <form id="account" (submit)="saveAccount($event)">
          @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
          @if (s === 'correo') { <label class="field"><span>Correo nuevo</span><input type="email" autocomplete="email" autocapitalize="none" maxlength="254" [value]="email()" (input)="email.set($any($event.target).value)" /></label> }
          <label class="field"><span>Contraseña actual</span><input [type]="shown() ? 'text' : 'password'" autocomplete="current-password" autocapitalize="none" maxlength="128" [value]="current()" (input)="current.set($any($event.target).value)" /></label>
          @if (s === 'clave') { <label class="field"><span>Contraseña nueva</span><input [type]="shown() ? 'text' : 'password'" autocomplete="new-password" autocapitalize="none" maxlength="128" [value]="next()" (input)="next.set($any($event.target).value)" /><small class="muted">Mejor con 8 caracteres o más. Al cambiarla se cierra la sesión en tus otros dispositivos.</small></label> }
          <label class="check"><input type="checkbox" [checked]="shown()" (change)="shown.set($any($event.target).checked)" /> <span>Ver lo que escribo</span></label>
        </form>
        <div sheet-foot><button type="submit" form="account" class="btn primary" [disabled]="saving()">{{ saving() ? 'Un momento…' : 'Guardar' }}</button></div>
      </app-sheet>
    }
  `,
})
export class ProfilePage {
  private readonly api = inject(Api); private readonly ui = inject(Ui);
  protected readonly session = inject(Session); protected readonly icons = ICONS;
  protected readonly sexes = [['F', 'Mujer'], ['M', 'Hombre'], ['X', 'Prefiero no decirlo']] as const;
  protected readonly activity = [['LOW', 'Baja'], ['MODERATE', 'Moderada'], ['HIGH', 'Alta']] as const;
  protected readonly jobs = [['DESK', 'Sentado: oficina, conductor…'], ['ON_FEET', 'De pie o con movimiento ligero'], ['PHYSICAL', 'Físico, con esfuerzo']] as const;
  protected readonly loading = signal(true); protected readonly saving = signal(false); protected readonly error = signal('');
  protected readonly name = signal('');
  /** Sin perfil guardado no se inventa ningún dato: la persona elige. */
  protected readonly p = signal<Partial<NutritionProfile>>({ mode: 'MAINTAIN' });
  protected readonly text = signal<Record<Num, string>>({ ageYears: '', heightCm: '', weightKg: '', targetWeightKg: '' });
  protected readonly sheet = signal<'correo' | 'clave' | null>(null);
  protected readonly email = signal(''); protected readonly current = signal(''); protected readonly next = signal(''); protected readonly shown = signal(false);

  constructor() { void this.load(); }

  private async load(): Promise<void> {
    try {
      const [me, saved] = await Promise.all([this.api.raw<{ name: string }>('GET', '/auth/me'), this.api.nutritionProfile()]);
      this.name.set(me.name);
      if (saved) {
        const { target, ...profile } = saved; void target; this.p.set(profile);
        const t = (n: number | null): string => (n === null ? '' : String(n).replace('.', ','));
        this.text.set({ ageYears: t(profile.ageYears), heightCm: t(profile.heightCm), weightKg: t(profile.weightKg), targetWeightKg: t(profile.targetWeightKg) });
      }
      this.loading.set(false);
    } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected set<K extends keyof NutritionProfile>(k: K, v: NutritionProfile[K]): void { this.p.update((x) => ({ ...x, [k]: v })); }
  protected type(k: Num, e: Event): void { const v = (e.target as HTMLInputElement).value; this.text.update((t) => ({ ...t, [k]: v })); }
  protected activityText(): string { return ({ LOW: 'Pocos desplazamientos.', MODERATE: 'Camino y me muevo a diario.', HIGH: 'Casi siempre en movimiento.' } as Record<string, string>)[this.p().dailyActivity ?? ''] ?? 'Sin contar el trabajo ni el ejercicio.'; }

  protected async saveName(v: string): Promise<void> {
    try { this.name.set((await this.api.raw<{ name: string }>('PUT', '/auth/name', { name: v })).name ?? ''); this.ui.ok('Nombre guardado.'); } catch (e) { this.ui.error(errorMessage(e)); }
  }

  protected async save(ev: Event): Promise<void> {
    ev.preventDefault(); this.error.set('');
    const p = this.p(); const t = this.text(); const num = (k: Num): number => parseMoney(t[k]);
    const missing = !p.sex ? 'tu sexo (o «Prefiero no decirlo»)' : !(num('ageYears') >= 18 && num('ageYears') <= 100) ? 'tu edad, entre 18 y 100 años' : !(num('heightCm') >= 120 && num('heightCm') <= 230) ? 'tu altura en centímetros'
      : !(num('weightKg') >= 30 && num('weightKg') <= 300) ? 'tu peso en kilos' : t.targetWeightKg.trim() && !(num('targetWeightKg') >= 30 && num('targetWeightKg') <= 300) ? 'un peso objetivo válido o deja el hueco vacío'
        : !p.dailyActivity ? 'tu actividad diaria' : !p.jobType ? 'cómo es tu trabajo' : p.activeDays == null && p.sportHoursWeek == null ? 'cuántos días te mueves' : '';
    if (missing) { this.error.set(`Falta ${missing}.`); window.scrollTo({ top: 0, behavior: 'smooth' }); return; }
    this.saving.set(true);
    try {
      await this.api.saveNutritionProfile({ ...p, ageYears: Math.round(num('ageYears')), heightCm: num('heightCm'), weightKg: num('weightKg'), targetWeightKg: t.targetWeightKg.trim() ? num('targetWeightKg') : null } as NutritionProfile);
      this.ui.ok('Perfil guardado.');
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
  /** El peso se anota una vez (en Salud) y aquí solo se propone: no se guarda hasta pulsar «Guardar perfil». */
  protected async useHealthWeight(): Promise<void> {
    try {
      const w = await this.api.raw<{ value: number; date: string } | null>('GET', '/health/measures/latest-weight');
      if (!w) { this.ui.ok('Aún no has anotado ningún peso en Salud.'); return; }
      this.text.update((t) => ({ ...t, weightKg: String(w.value).replace('.', ',') })); this.ui.ok('Peso puesto. Guarda el perfil para usarlo.');
    } catch (e) { this.ui.error(errorMessage(e)); }
  }

  protected open(s: 'correo' | 'clave'): void { this.error.set(''); this.email.set(''); this.current.set(''); this.next.set(''); this.shown.set(false); this.sheet.set(s); }
  protected async saveAccount(ev: Event): Promise<void> {
    ev.preventDefault();
    const mail = this.sheet() === 'correo';
    if (!this.current() || !(mail ? this.email().trim() : this.next())) { this.error.set('Rellena los dos campos.'); return; }
    this.saving.set(true); this.error.set('');
    try {
      const r = await this.api.raw<{ email: string }>('PUT', '/auth/credentials', { currentPassword: this.current(), email: mail ? this.email().trim() : null, newPassword: mail ? null : this.next() });
      this.session.open(this.session.token()!, r.email); this.sheet.set(null); this.ui.ok(mail ? 'Correo cambiado. Entra con él la próxima vez.' : 'Contraseña cambiada.');
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); }
  }
}
