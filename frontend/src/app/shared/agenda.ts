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
      <article class="card agenda" [attr.aria-label]="heading()">
        <h2>{{ heading() }}</h2>
        @if (today().length) {
          <ul class="items">
            @for (r of today(); track $index) {
              <li>
                <span class="when">{{ r.time ?? '—' }}</span>
                @if (r.slot; as s) {
                  <a routerLink="/salud" [queryParams]="{ tab: 'medicacion' }"><strong>💊 {{ s.name }}</strong>@if (s.dose) { <span class="muted small">{{ s.dose }}</span> }</a>
                  <button type="button" class="btn" [disabled]="busy()" (click)="taken.emit(s)" [attr.aria-label]="'Marcar como tomada: ' + s.name + ', ' + s.time">Tomada</button>
                } @else if (r.item; as i) {
                  <a [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><strong>{{ icon(i) }} {{ title(i) }}</strong> <span class="muted small">{{ i.kind }}{{ i.date < iso ? ' · era para ' + day(i.date) : '' }}</span></a>
                }
              </li>
            }
          </ul>
        } @else { <p class="muted small">Hoy no hay nada previsto.</p> }
        @if (next().length) {
          <h3>Próximos días</h3>
          <ul class="items">
            @for (i of next(); track $index) {
              <li><span class="when">{{ day(i.date) }}</span>
                <a [routerLink]="link(i)[0]" [queryParams]="link(i)[1]"><strong>{{ icon(i) }} {{ title(i) }}</strong> <span class="muted small">{{ i.kind }}{{ i.time ? ' · ' + i.time : '' }}</span></a></li>
            }
          </ul>
        }
      </article>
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
