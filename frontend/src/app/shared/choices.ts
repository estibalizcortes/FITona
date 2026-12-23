import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';

/** Elegir una opción tocando; «Escribir» abre un campo para escribir la propia. Con muchas opciones enseña las primeras y el resto bajo «Más». */
@Component({
  selector: 'app-choices',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="field"><span>{{ label() }}</span>
      <div class="chips" role="group" [attr.aria-label]="label()">
        @for (o of shown(); track o) { <button type="button" class="chip" [attr.aria-pressed]="o === value() && !own()" (click)="own.set(false); picked.emit(o)">{{ o }}</button> }
        @if (shown().length < options().length) { <button type="button" class="chip more" (click)="all.set(true)">Más</button> }
        <button type="button" class="chip more" [attr.aria-pressed]="own()" (click)="own.set(true); all.set(true)">Escribir</button>
      </div>
      @if (own()) { <input type="text" maxlength="40" [attr.aria-label]="label()" placeholder="Escribe la tuya" [value]="value()" (input)="picked.emit($any($event.target).value)" /> }
    </div>`,
})
export class Choices {
  readonly label = input.required<string>(); readonly options = input.required<string[]>(); readonly value = input('');
  readonly first = input(6);
  readonly picked = output<string>();
  protected readonly own = signal(false); protected readonly all = signal(false);
  /** Lo elegido siempre se ve, aunque sea una opción propia o esté más allá de las primeras. */
  protected readonly shown = computed(() => {
    const l = this.all() ? this.options() : this.options().slice(0, this.first());
    return this.own() || !this.value() || l.includes(this.value()) ? l : [this.value(), ...l];
  });
}
