import { Injectable, signal } from '@angular/core';

/** Estado de la intro: vive en la raíz, así que se muestra una vez por apertura y no se repite al navegar entre módulos. */
@Injectable({ providedIn: 'root' })
export class Intro {
  /** `?intro=0` la oculta, `?intro=1` la fuerza; los navegadores automatizados (pruebas e2e) no la ven por defecto. */
  readonly visible = signal(show());
  close(): void { this.visible.set(false); }
}

function show(): boolean {
  const q = new URLSearchParams(location.search).get('intro');
  return q === '1' || (q !== '0' && !navigator.webdriver);
}
