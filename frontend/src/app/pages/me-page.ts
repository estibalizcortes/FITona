import { ChangeDetectionStrategy, Component, computed, inject, input, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { Router, RouterLink } from '@angular/router';
import { ICONS } from '../core/icons';
import { Mode } from '../core/models';
import { Prefs } from '../core/prefs';
import { Fiona } from '../shared/fiona';
import { Icon } from '../shared/icon';
import { Install } from '../core/install';
import { Push } from '../core/push';
import { Session } from '../core/session';
import { Intro } from '../intro/state';
import { ServerStatus } from '../core/server-status';

interface AiPermit { name: string; icon: string; path: string; on: boolean }
/** Los permisos de IA del servidor: uno por tipo de dato (las etiquetas comparten el de la comida; los medicamentos, el de salud). */
const AI: Omit<AiPermit, 'on'>[] = [
  { name: 'Platos y etiquetas', icon: '🍽️', path: '/diary/recognize' }, { name: 'Salud y medicamentos', icon: '❤️', path: '/photos/health' }, { name: 'Economía', icon: '💶', path: '/photos/money' },
  { name: 'Deporte', icon: '🏃', path: '/photos/sport' }, { name: 'Trabajo', icon: '💼', path: '/photos/work' }, { name: 'Cuidado personal', icon: '🧴', path: '/photos/care' }, { name: 'Deseos', icon: '🏷️', path: '/photos/wish' }, { name: 'Inspiración', icon: '💡', path: '/ideas/ai' },
];

@Component({
  selector: 'app-me-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon, RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Yo</h1></div>
      <div class="tip"><app-fiona pose="greeting" [size]="76" /><div><strong>{{ session.email() }}</strong><br />Tu cuenta de FITona</div></div>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <ul class="group"><li><span class="blob" aria-hidden="true">👤</span><a class="open" routerLink="/yo/perfil"><span>Mi perfil</span><small>Nombre, correo, contraseña, medidas y actividad</small></a><app-icon [d]="icons.next" /></li></ul>

      @if (module() !== 'work') {
        <h2>Cuántas cifras quieres ver</h2>
        <div class="seg" role="group" aria-label="Modo de uso">@for (m of modes; track m.id) { <button type="button" [attr.aria-pressed]="prefs.mode() === m.id" (click)="prefs.set(m.id)">{{ m.name }}</button> }</div>
        <p class="muted small">{{ modeText() }} Cambiarlo no borra nada.</p>
      }

      <h2>Fotos e inteligencia artificial</h2>
      <p class="muted small">Leer una foto la envía a Google (Gemini). Solo pasa con los permisos que actives aquí, y puedes quitarlos cuando quieras. FITona no guarda las imágenes.</p>
      @if (ai(); as list) {
        <ul class="group">
          @for (c of list; track c.path) {
            <li><span class="blob" aria-hidden="true">{{ c.icon }}</span><span class="open"><span>{{ c.name }}</span><small>{{ c.on ? 'Con permiso' : 'Sin permiso: no se envía nada' }}</small></span>
              @if (c.on) { <button type="button" class="chip" (click)="revoke(c)" [attr.aria-label]="'Quitar permiso: ' + c.name">Quitar</button> }</li>
          }
        </ul>
        <p class="muted small">El permiso se da la primera vez que uses una foto en cada sitio.{{ aiOff() ? ' Ahora mismo la lectura de fotos no está activada en el servidor.' : '' }}</p>
      } @else { <div class="skeleton skel-card" aria-label="Cargando"></div> }

      <h2>Tu app</h2>
      <ul class="group">
        <li><span class="blob" aria-hidden="true">🦜</span><a class="open" routerLink="/mi-fiona"><span>Mi Fiona</span></a><app-icon [d]="icons.next" /></li>
        <li><span class="blob" aria-hidden="true">🎬</span><button type="button" class="open" (click)="intro.visible.set(true)"><span>Ver el vídeo de bienvenida</span><small>También tocando dos veces el nombre FITona, en Inicio</small></button></li>
        @if (!install.standalone()) {
          <li><span class="blob" aria-hidden="true">📲</span>
            <div class="open"><span>Instalar en tu móvil</span><small>
              @if (install.canPrompt()) { A pantalla completa y con su icono. }
              @else if (install.ios) { En Safari, pulsa Compartir y elige «Añadir a pantalla de inicio». }
              @else { En el menú de Chrome (⋮), «Instalar aplicación» o «Añadir a pantalla de inicio». }</small></div>
            @if (install.canPrompt()) { <button type="button" class="chip" (click)="install.prompt()">Instalar</button> }</li>
        }
        <li><span class="blob" aria-hidden="true">📡</span>
          <div class="open"><span>Servidor</span><small>@if (status.info(); as i) { {{ i.upToDate === false ? 'A la base de datos le falta una actualización. ' : '' }}Responde en {{ i.rttMs }} ms, encendido desde hace {{ uptimeText(i.uptimeSeconds) }}. Base de datos: {{ i.db === 'ok' ? 'bien' : i.db === 'slow' ? 'despertando' : 'no responde' }}. } @else { Sin comprobar en esta sesión. }</small></div>
          <button type="button" class="chip" (click)="status.wake()">Comprobar</button></li>
      </ul>

      <h2>Tus datos</h2>
      <ul class="group">
        <li><span class="blob" aria-hidden="true">📦</span><button type="button" class="open" (click)="download()"><span>Descargar mis datos</span><small>Un archivo JSON con todo lo tuyo</small></button></li>
        <li><span class="blob" aria-hidden="true">🔒</span><a class="open" routerLink="/privacidad"><span>Política de privacidad</span></a><app-icon [d]="icons.next" /></li>
        <li><span class="blob" aria-hidden="true">👋</span><button type="button" class="open" (click)="signOut()"><span>Cerrar sesión</span></button></li>
      </ul>
      <p class="muted small">Es una versión de pruebas. Si olvidas la contraseña, pide otra a quien administra FITona, y descarga tus datos de vez en cuando.</p>
      <div class="actions"><button type="button" class="link danger" (click)="deleteAll()">Borrar mi cuenta y todos mis datos</button></div>
    </section>
  `,
})
export class MePage {
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  private readonly push = inject(Push);
  /** 'work' desde /trabajo/yo (route data): oculta lo que es solo del módulo Comida. */
  readonly module = input<string | undefined>();
  protected readonly status = inject(ServerStatus);
  protected uptimeText(s: number): string { return s < 90 ? `${s} s` : s < 5400 ? `${Math.round(s / 60)} min` : `${Math.round(s / 3600)} h`; }
  protected readonly session = inject(Session); protected readonly intro = inject(Intro);
  protected readonly install = inject(Install);
  private readonly router = inject(Router);
  protected readonly error = signal('');
  protected readonly icons = ICONS;
  protected readonly prefs = inject(Prefs);
  protected readonly modes: { id: Mode; name: string; text: string }[] = [
    { id: 'SIMPLE', name: 'Sencillo', text: 'Sin cifras: solo qué has comido.' }, { id: 'BALANCED', name: 'Equilibrado', text: 'Energía aproximada.' }, { id: 'ADVANCED', name: 'Avanzado', text: 'Energía y macros.' }];
  protected readonly modeText = computed(() => this.modes.find((m) => m.id === this.prefs.mode())?.text ?? '');
  protected readonly ai = signal<AiPermit[] | null>(null);
  protected readonly aiOff = signal(false);

  constructor() { void this.loadAi(); }

  /** Un permiso por cada tipo de dato; los que no se pueden consultar se quedan como «sin permiso» y con aviso. */
  private async loadAi(): Promise<void> {
    const res = await Promise.allSettled(AI.map((c) => this.api.raw<{ available: boolean; consent: boolean }>('GET', c.path + '/status')));
    this.ai.set(AI.map((c, i) => { const r = res[i]; return { ...c, on: r.status === 'fulfilled' && r.value.consent }; }));
    this.aiOff.set(res.some((r) => r.status === 'fulfilled' && !r.value.available));
    if (res.some((r) => r.status === 'rejected')) this.error.set('No he podido consultar todos tus permisos de fotos. Prueba más tarde.');
  }
  protected async revoke(c: AiPermit): Promise<void> {
    this.error.set('');
    try { await this.api.raw('DELETE', c.path + '/consent'); this.ai.update((l) => l!.map((x) => (x.path === c.path ? { ...x, on: false } : x))); this.ui.ok('Permiso retirado.'); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected async download(): Promise<void> {
    this.error.set('');
    try {
      const data = await this.api.exportData();
      const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url; a.download = 'fitona-mis-datos.json'; a.click();
      URL.revokeObjectURL(url);
      this.ui.ok('Descarga iniciada.');
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected async signOut(): Promise<void> {
    try { await this.push.disable(); } catch { /* sin red, el aviso se retira al volver a entrar */ }
    try { await this.api.logout(); } catch { /* aunque falle la red, se cierra en este dispositivo */ }
    this.session.close();
    await this.router.navigate(['/entrar']);
  }

  protected async deleteAll(): Promise<void> {
    if (!await this.ui.confirm('Se borrarán TODOS tus alimentos, recetas y registros. No se puede deshacer. ¿Continuar?')) return;
    this.error.set('');
    try { await this.api.deleteAccount(); this.session.close(); await this.router.navigate(['/entrar']); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
