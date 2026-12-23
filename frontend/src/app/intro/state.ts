import { Injectable, signal } from '@angular/core';

const KEY = 'fitona.intro.seen';

/** Estado de la intro: se muestra solo la primera vez que se abre la app en este dispositivo. */
@Injectable({ providedIn: 'root' })
export class Intro {
  /** `?intro=0` la oculta, `?intro=1` la fuerza; los navegadores automatizados (pruebas e2e) no la ven por defecto. */
  readonly visible = signal(show());
  close(): void {
    this.visible.set(false);
    try {
      localStorage.setItem(KEY, '1');
    } catch {
      /* Sin almacenamiento (modo privado): volverá a salir. */
    }
  }
}

function show(): boolean {
  const q = new URLSearchParams(location.search).get('intro');
  if (q === '1') return true;
  if (q === '0' || navigator.webdriver) return false;
  try {
    return !localStorage.getItem(KEY);
  } catch {
    return true;
  }
}
