import { ChangeDetectionStrategy, Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { Mode } from './core/models';
import { Prefs } from './core/prefs';
import { Install } from './core/install';
import { ServerStatus } from './core/server-status';
import { Session } from './core/session';
import { Updates } from './core/updates';
import { FitModule, GLOBAL_NAV, ModuleId, ModuleNavItem, moduleOf, navActive } from './core/modules';
import { ICONS } from './core/icons';
import { Theme } from './core/theme';
import { Icon } from './shared/icon';
import { UiHost } from './shared/ui-host';
import { ConnectionBanner } from './shared/connection-banner';
import { Intro } from './intro/state';
import { WakeVideo } from './intro/wake-video';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, Icon, ConnectionBanner, WakeVideo, UiHost],
  host: { '[attr.data-module]': 'module()?.id ?? null' },
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App {
  protected readonly prefs = inject(Prefs);
  protected readonly session = inject(Session);
  protected readonly intro = inject(Intro);
  private readonly router = inject(Router);
  private readonly url = signal(this.router.url);
  /** Módulo en el que está la persona: define el menú inferior y el color (null = selector de módulos o pantallas sin menú). */
  protected readonly module = computed<FitModule | null>(() => this.session.token() ? moduleOf(this.url()) : null);
  protected readonly status = inject(ServerStatus);
  protected readonly icons = ICONS;
  /** Menú inferior: el del módulo o, si no tiene, el general. */
  protected readonly nav = computed<ModuleNavItem[]>(() => (this.module()?.nav.length ? this.module()!.nav : GLOBAL_NAV));
  /** Hoja de «Registrar» rápido (accesible desde cualquier pantalla). <dialog> nativo: fondo, Escape y foco los pone el navegador. */
  private readonly sheet = viewChild<ElementRef<HTMLDialogElement>>('sheet');
  protected readonly quickItems: { module: ModuleId; label: string; icon: string; path: string; tab?: string; nuevo?: string }[] = [
    { module: 'food', label: 'Comida', icon: '🥗', path: '/registrar' }, { module: 'work', label: 'Tarea de trabajo', icon: '💼', path: '/trabajo', nuevo: 'elige' },
    { module: 'health', label: 'Síntoma o dato de salud', icon: '❤️', path: '/salud', nuevo: 'elige' }, { module: 'money', label: 'Gasto o ingreso', icon: '💶', path: '/economia', nuevo: 'elige' },
    { module: 'sport', label: 'Entrenamiento', icon: '🏃', path: '/deporte', nuevo: 'elige' }, { module: 'care', label: 'Rutina de cuidado personal', icon: '🧴', path: '/cuidado' },
    { module: 'travel', label: 'Viaje', icon: '✈️', path: '/viajes' }, { module: 'wishes', label: 'Deseo', icon: '🏷️', path: '/deseos' }, { module: 'ideas', label: 'Idea', icon: '💡', path: '/inspiracion' },
  ];
  protected readonly updates = inject(Updates);
  /** Se crea al arrancar para no perder el evento «beforeinstallprompt». */
  private readonly install = inject(Install);
  /** Se crea al arrancar para aplicar el tema guardado. */
  private readonly theme = inject(Theme);
  protected readonly modes: { value: Mode; label: string }[] = [
    { value: 'SIMPLE', label: 'Sencillo' },
    { value: 'BALANCED', label: 'Equilibrado' },
    { value: 'ADVANCED', label: 'Avanzado' },
  ];

  constructor() {
    this.router.events.subscribe((e) => { if (e instanceof NavigationEnd) { this.url.set(e.urlAfterRedirects); this.sheet()?.nativeElement.close(); } });
    // El color del módulo tiñe también el fondo de la página y la barra de estado del móvil.
    effect(() => {
      const root = document.documentElement;
      const id = this.module()?.id;
      if (id) root.dataset['module'] = id; else delete root.dataset['module'];
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--sky').trim() || '#ffffff');
    });
    // Teclado en pantalla: iOS no encoge la página, así que se mide lo que tapa y las hojas se apoyan encima (--kb).
    const vv = window.visualViewport;
    const fit = (): void => {
      const kb = vv && vv.scale < 1.05 ? Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)) : 0;
      document.documentElement.style.setProperty('--kb', `${kb}px`);
      document.documentElement.classList.toggle('kb-open', kb > 120);
    };
    vv?.addEventListener('resize', fit); vv?.addEventListener('scroll', fit);
  }

  protected active(n: ModuleNavItem): boolean { return navActive(n, this.url()); }
  protected params(n: { tab?: string; nuevo?: string }): Record<string, string> | null { return n.tab || n.nuevo ? { ...(n.tab && { tab: n.tab }), ...(n.nuevo && { nuevo: n.nuevo }) } : null; }

  private lastTap = 0;
  /** Dos toques seguidos en el logotipo vuelven a poner el vídeo de apertura (en iPhone «dblclick» no siempre llega). */
  protected brandTap(): void {
    const now = Date.now();
    if (now - this.lastTap < 500) { this.lastTap = 0; this.intro.visible.set(true); } else this.lastTap = now;
  }

  protected openQuick(): void { this.sheet()?.nativeElement.showModal(); }
  /** Tocar fuera de la hoja (el fondo del <dialog>) la cierra. */
  protected closeQuick(e: Event): void { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); }

  protected setMode(event: Event): void {
    this.prefs.set((event.target as HTMLSelectElement).value as Mode);
  }
}
