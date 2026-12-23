import { ChangeDetectionStrategy, Component, ElementRef, afterNextRender, input, output, viewChild } from '@angular/core';
import { ICONS } from '../core/icons';
import { Icon } from './icon';

/**
 * Hoja inferior para formularios y detalles. Es un <dialog> nativo (foco, Escape y fondo los pone el navegador): existe mientras se pinta,
 * se cierra con la ✕, tocando fuera o arrastrando la cabecera, y se apoya sobre el teclado del iPhone (--kb).
 * Lo marcado con «sheet-foot» queda fijo abajo.
 */
@Component({
  selector: 'app-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon],
  template: `
    <dialog #box class="sheet" [attr.aria-label]="heading()" (cancel)="$event.preventDefault(); close()" (click)="outside($event)">
      <div class="sheet-box">
        <header (pointerdown)="down($event)" (pointermove)="move($event)" (pointerup)="up($event)" (pointercancel)="up($event)">
          <h2 tabindex="-1" autofocus>{{ heading() }}</h2>
          <button type="button" class="round" (click)="close()" aria-label="Cerrar"><app-icon [d]="icons.close" /></button>
        </header>
        <div class="sheet-body"><ng-content /></div>
        <div class="sheet-foot"><ng-content select="[sheet-foot]" /></div>
      </div>
    </dialog>
  `,
})
export class Sheet {
  readonly heading = input.required<string>();
  readonly closed = output<void>();
  protected readonly icons = ICONS;
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');
  private from: number | null = null;

  constructor() { afterNextRender(() => this.box().nativeElement.showModal()); }

  close(): void { this.box().nativeElement.close(); this.closed.emit(); }
  protected outside(e: Event): void { if (e.target === e.currentTarget) this.close(); }

  protected down(e: PointerEvent): void {
    if ((e.target as HTMLElement).closest('button')) return;
    this.from = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  protected move(e: PointerEvent): void {
    if (this.from !== null) this.box().nativeElement.style.translate = `0 ${Math.max(0, e.clientY - this.from)}px`;
  }
  protected up(e: PointerEvent): void {
    if (this.from === null) return;
    const far = e.clientY - this.from > 110;
    this.from = null; this.box().nativeElement.style.translate = '';
    if (far) this.close();
  }
}
