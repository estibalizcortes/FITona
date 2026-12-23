import { Injectable, effect, inject, signal, untracked } from '@angular/core';
import { ServerStatus } from '../core/server-status';

/** El servidor gratuito se duerme a los 15 minutos sin uso. */
const SLEEPS_AFTER_MS = 15 * 60 * 1000;
const KEY = 'fitona.server.last';

/** ¿Lleva el servidor tiempo de sobra sin contestar a este dispositivo como para estar dormido? */
export function likelyAsleep(last: string | null, now: number): boolean { return !(now - Number(last ?? NaN) < SLEEPS_AFTER_MS); }

/** Vídeo de Fiona: sale mientras el servidor despierta (al abrir, al volver o al entrar) y también a petición. */
@Injectable({ providedIn: 'root' })
export class Intro {
  private readonly status = inject(ServerStatus);
  /** `?intro=0` lo oculta y `?intro=1` lo fuerza. No sale solo en pruebas automáticas, sin conexión ni con «reducir movimiento». */
  private readonly param = new URLSearchParams(location.search).get('intro');
  readonly visible = signal(this.param === '1');

  constructor() {
    this.ifAsleep();
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') this.ifAsleep(); });
    effect(() => { if (this.status.notice() === 'waking') untracked(() => this.show()); });
    effect(() => { if (this.status.contact()) try { localStorage.setItem(KEY, String(this.status.contact())); } catch { /* modo privado: saldrá cada vez que se abra */ } });
  }

  /** Al entrar con la contraseña: solo si el servidor aún no ha contestado. */
  whileWaking(): void { if (this.status.waking()) this.show(); }
  close(): void { this.visible.set(false); }

  private ifAsleep(): void {
    let last: string | null = null;
    try { last = localStorage.getItem(KEY); } catch { /* sin almacenamiento */ }
    if (likelyAsleep(last, Date.now())) this.show();
  }
  private show(): void {
    if (this.param !== '0' && !navigator.webdriver && navigator.onLine && !matchMedia('(prefers-reduced-motion: reduce)').matches) this.visible.set(true);
  }
}
