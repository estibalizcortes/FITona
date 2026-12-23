import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { shortDate, todayIso } from '../core/format';
import { Item, MODULE_ICONS, agendaOf, itemLink, itemTitle } from '../core/global';
import { HSlot } from '../core/health';

/** «Tu día»: lo previsto para hoy en todos los módulos y lo siguiente. Solo lee; cada línea lleva a su módulo. Sin nada que contar, no ocupa sitio. */
@Component({
  selector: 'app-agenda',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (today().length + next().length) {
      <section class="agenda" [attr.aria-label]="heading()">
        <h2>{{ heading() }}</h2>
        @if (today().length) {
          <ul class="group">
            @for (r of today(); track $index) {
              <li>
                @if (r.slot; as s) {
                  <span class="blob" aria-hidden="true">💊</span>
                  <a class="open" routerLink="/salud" [queryParams]="{ tab: 'medicacion' }"><span>{{ s.name }}</span><small>{{ s.time }}{{ s.dose ? ', ' + s.dose : '' }}</small></a>
                  <button type="button" class="chip" [disabled]="busy()" (click)="taken.emit(s)" [attr.aria-label]="'Marcar como tomada: ' + s.name + ', ' + s.time">Tomada</button>
                } @else if (r.item; as i) {
                  <span class="blob" aria-hidden="true">{{ icon(i) }}</span>
                  <a class="open" [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><span>{{ title(i) }}</span><small>{{ i.kind }}{{ i.date < iso ? ', era para ' + day(i.date) : '' }}</small></a>
                  @if (r.time) { <span class="side">{{ r.time }}</span> }
                }
              </li>
            }
          </ul>
        } @else { <p class="muted">Hoy no hay nada previsto.</p> }
        @if (next().length) {
          <h3>Próximos días</h3>
          <ul class="group">
            @for (i of next(); track $index) {
              <li><span class="blob" aria-hidden="true">{{ icon(i) }}</span>
                <a class="open" [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><span>{{ title(i) }}</span><small>{{ i.kind }}</small></a>
                <span class="side per">{{ day(i.date) }}@if (i.time) { <small>{{ i.time }}</small> }</span></li>
            }
          </ul>
        }
      </section>
    }
  `,
})
export class Agenda {
  readonly items = input.required<Item[]>();
  readonly slots = input<HSlot[]>([]);
  readonly heading = input('Tu día');
  readonly busy = input(false);
  readonly taken = output<HSlot>();
  protected readonly iso = todayIso();
  private readonly split = computed(() => agendaOf(this.items(), this.slots(), this.iso));
  readonly today = computed(() => this.split().today);
  protected readonly next = computed(() => this.split().next);
  protected icon(i: Item): string { return MODULE_ICONS[i.module] ?? '•'; }
  protected title(i: Item): string { return itemTitle(i); }
  protected link(i: Item): [string, Record<string, string>] { return itemLink(i); }
  protected day(iso: string): string { return shortDate(iso, this.iso); }
}
