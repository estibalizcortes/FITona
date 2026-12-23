import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { Fiona, FionaPose } from './fiona';

/** Cabecera de color de cada módulo: Fiona en su papel, el dato que manda y una silueta propia (la dibuja el CSS según el módulo). */
@Component({
  selector: 'app-hero',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona],
  template: `<div class="hero-in"><div class="hero-text"><h1>{{ heading() }}</h1><ng-content /></div>@if (pose(); as p) { <app-fiona [pose]="p" [size]="size()" /> }</div>`,
  host: { class: 'hero' },
})
export class Hero {
  readonly heading = input.required<string>();
  readonly pose = input<FionaPose | null>(null);
  readonly size = input(104);
}
