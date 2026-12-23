import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { Ui } from '../core/ui';

/** Pinta los avisos y las confirmaciones por encima de todo (también de las hojas abiertas: usa la capa superior del navegador). */
@Component({
  selector: 'app-ui-host',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div #toast popover="manual" class="toast" [class.bad]="ui.toasts()?.kind === 'error'">
      <span [attr.role]="ui.toasts()?.kind === 'error' ? 'alert' : 'status'">{{ ui.toasts()?.text }}</span>
      @if (ui.toasts()?.undo; as undo) { <button type="button" (click)="undo(); ui.dismiss()">Deshacer</button> }
      <button type="button" (click)="ui.dismiss()" aria-label="Cerrar aviso">✕</button>
    </div>
    <dialog #ask class="ask" role="alertdialog" aria-labelledby="ask-title" (cancel)="$event.preventDefault(); ui.question()?.answer(false)" (click)="outside($event)">
      @if (ui.question(); as q) {
        <strong id="ask-title">{{ q.title }}</strong>
        @if (q.text) { <p>{{ q.text }}</p> }
        <div class="ask-actions">
          <button type="button" class="btn" (click)="q.answer(false)">Cancelar</button>
          <button type="button" class="btn" [class.danger-fill]="q.danger" [class.primary]="!q.danger" (click)="q.answer(true)">{{ q.yes }}</button>
        </div>
      }
    </dialog>
  `,
})
export class UiHost {
  protected readonly ui = inject(Ui);
  private readonly toast = viewChild.required<ElementRef<HTMLElement>>('toast');
  private readonly ask = viewChild.required<ElementRef<HTMLDialogElement>>('ask');

  constructor() {
    effect(() => {
      const el = this.toast().nativeElement;
      if (el.matches(':popover-open')) el.hidePopover();
      if (this.ui.toasts()) el.showPopover();
    });
    effect(() => {
      const el = this.ask().nativeElement;
      if (this.ui.question()) { if (!el.open) el.showModal(); } else if (el.open) el.close();
    });
  }
  protected outside(e: Event): void { if (e.target === e.currentTarget) this.ui.question()?.answer(false); }
}
