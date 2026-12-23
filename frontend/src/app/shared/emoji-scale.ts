import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

/** Escala de cinco caras: un toque elige y otro toque en la misma la quita (vuelve a «sin dato», nunca a cero). */
@Component({
  selector: 'app-emoji-scale',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="field"><span>{{ label() }}@if (value(); as v) { <em>{{ options()[v - 1][1] }}</em> }</span>
      <div class="emoji-scale" role="group" [attr.aria-label]="label()">
        @for (e of options(); track $index) { <button type="button" class="emoji-pick" [attr.aria-pressed]="value() === $index + 1" [attr.aria-label]="e[1]" (click)="picked.emit(value() === $index + 1 ? null : $index + 1)">{{ e[0] }}</button> }
      </div></div>`,
})
export class EmojiScale {
  readonly label = input.required<string>(); readonly options = input.required<[string, string][]>(); readonly value = input<number | null>(null);
  readonly picked = output<number | null>();
}
