import { ChangeDetectionStrategy, Component, ElementRef, computed, inject, signal, viewChild } from '@angular/core';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { Mode } from './core/models';
import { Prefs } from './core/prefs';
import { Install } from './core/install';
import { ServerStatus } from './core/server-status';
import { Session } from './core/session';
import { Updates } from './core/updates';
import { FitModule, ModuleId, moduleOf } from './core/modules';
import { Theme } from './core/theme';
import { Icon } from './shared/icon';
import { ConnectionBanner } from './shared/connection-banner';
import { Intro } from './intro/state';
import { FilmPage } from './fiona-film/film-page';

@Component({
  selector: 'app-root',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Icon, ConnectionBanner, FilmPage],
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
  /** El menú del módulo ya tiene su botón central «Registrar»: el registro rápido se reduce para no repetirlo ni tapar contenido. */
  protected readonly hasAdd = computed(() => !!this.module()?.nav.some((n) => n.add));
  /** Hoja de «Registrar» rápido (accesible desde cualquier pantalla). <dialog> nativo: fondo, Escape y foco los pone el navegador. */
  private readonly sheet = viewChild<ElementRef<HTMLDialogElement>>('sheet');
  protected readonly quickItems: { module: ModuleId; label: string; icon: string; path: string; tab?: string }[] = [
    { module: 'food', label: 'Comida', icon: '🥗', path: '/registrar' }, { module: 'work', label: 'Tarea de trabajo', icon: '💼', path: '/trabajo/tareas' },
    { module: 'health', label: 'Síntoma o dato de salud', icon: '❤️', path: '/salud', tab: 'sintomas' }, { module: 'money', label: 'Gasto o ingreso', icon: '💶', path: '/economia', tab: 'movs' },
    { module: 'sport', label: 'Entrenamiento', icon: '🏃', path: '/deporte', tab: 'registrar' }, { module: 'care', label: 'Rutina de cuidado personal', icon: '🧴', path: '/cuidado', tab: 'hoy' },
    { module: 'travel', label: 'Viaje', icon: '✈️', path: '/viajes' },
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
  }

  protected openQuick(): void { this.sheet()?.nativeElement.showModal(); }
  /** Tocar fuera de la hoja (el fondo del <dialog>) la cierra. */
  protected closeQuick(e: Event): void { if (e.target === e.currentTarget) (e.currentTarget as HTMLDialogElement).close(); }

  protected setMode(event: Event): void {
    this.prefs.set((event.target as HTMLSelectElement).value as Mode);
  }
}
