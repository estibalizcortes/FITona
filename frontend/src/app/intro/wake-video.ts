import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, inject, viewChild } from '@angular/core';
import { ServerStatus } from '../core/server-status';
import { Intro } from './state';

/** Vídeo de Fiona a pantalla completa, tal cual, mientras el servidor despierta. Al acabar se cierra solo; si el servidor aún no está, vuelve a empezar. */
@Component({
  selector: 'app-wake-video',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dialog #dlg aria-label="Vídeo de Fiona" (cancel)="$event.preventDefault(); intro.close()">
      <div class="stage">
      <!-- ngsw-bypass: el iPhone pide los vídeos a trozos y el service worker no sabe servirlos. -->
      <video #v src="/video/fiona.mp4?ngsw-bypass=true" playsinline preload="auto" (ended)="ended()" (error)="intro.close()"></video>
      <div class="foot">
        <p role="status">{{ status.waking() ? 'El servidor se está despertando…' : 'FITona ya está lista.' }}</p>
        <button type="button" (click)="intro.close()">{{ status.waking() ? 'Saltar' : 'Entrar' }}</button>
      </div>
      </div>
    </dialog>
  `,
  styles: `
    dialog { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: hidden; background: #000; color: #fff; container-type: size; }
    .stage { position: absolute; top: 50%; left: 50%; width: 100cqw; height: 100cqh; transform: translate(-50%, -50%); overflow: hidden; --l: env(safe-area-inset-left); --r: env(safe-area-inset-right); --b: env(safe-area-inset-bottom); }
    /* Móvil en vertical: todo sale girado para verlo a lo ancho al tumbar el móvil (el iPhone no deja girar la pantalla desde la web). La muesca queda a la izquierda. */
    @media (orientation: portrait) and (pointer: coarse) {
      .stage { width: 100cqh; height: 100cqw; transform: translate(-50%, -50%) rotate(90deg); --l: env(safe-area-inset-top); --r: env(safe-area-inset-bottom); --b: env(safe-area-inset-left); }
    }
    /* Ocupa todo el ancho sin deformarse: en pantallas más alargadas que el vídeo se recorta un poco arriba y abajo. */
    video { position: absolute; top: 50%; width: 100%; aspect-ratio: 16 / 9; transform: translateY(-50%); }
    .foot { position: absolute; inset: auto 0 0; display: flex; align-items: center; justify-content: flex-end; gap: .6rem; padding: 1rem calc(1rem + var(--r)) calc(1rem + var(--b)) calc(1rem + var(--l)); }
    p { flex: 1 1 12rem; margin: 0; font-weight: 700; text-shadow: 0 1px 4px #000; }
    button { min-height: 44px; padding: 0 1.2rem; border: 0; border-radius: 22px; background: rgb(0 0 0 / .65); color: #fff; font: inherit; font-weight: 800; cursor: pointer; }
    button:focus-visible { outline: 3px solid #fff; }
  `,
})
export class WakeVideo {
  protected readonly intro = inject(Intro); protected readonly status = inject(ServerStatus);
  private readonly dlg = viewChild.required<ElementRef<HTMLDialogElement>>('dlg');
  private readonly v = viewChild.required<ElementRef<HTMLVideoElement>>('v');

  constructor() {
    afterNextRender(() => { this.dlg().nativeElement.showModal(); void this.play(); });
  }

  /** El vídeo no lleva sonido: en silencio, el móvil deja que empiece solo. En ahorro de batería ni así, y se arranca a mano con los controles. */
  private async play(): Promise<void> {
    const v = this.v().nativeElement;
    v.muted = true;
    try { await v.play(); } catch (e) { if (e instanceof DOMException && e.name === 'NotAllowedError') v.controls = true; }
  }
  protected ended(): void { if (this.status.waking()) void this.play(); else this.intro.close(); }
}
