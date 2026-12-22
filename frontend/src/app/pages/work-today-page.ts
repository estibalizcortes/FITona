import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { count, shiftDate, todayIso } from '../core/format';
import { Item } from '../core/global';
import { WorkEntry } from '../core/models';
import { longDate } from '../core/work';
import { Agenda } from '../shared/agenda';
import { WorkEntryList } from '../shared/work-entry-list';

@Component({
  selector: 'app-work-today-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, Agenda, WorkEntryList],
  template: `
    <section>
      <h1>Hoy</h1>
      <p class="muted">{{ today }}</p>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (loaded()) {
        <article class="card day" aria-label="Resumen del día">
          <h2>Resumen del día</h2>
          <p>{{ count(summary().notes, 'nota', 'notas') }} · {{ count(summary().summaries, 'resumen', 'resúmenes') }} · {{ count(summary().prompts, 'texto o prompt', 'textos o prompts') }}</p>
        </article>
        <app-agenda heading="Tareas y reuniones" [items]="planned()" />
        @if (entries().length === 0) {
          <div class="empty">
            <p>Aún no has registrado nada hoy.</p>
            <a class="btn primary" routerLink="/trabajo/registrar">Registrar una nota</a>
          </div>
        } @else {
          <app-work-entry-list [entries]="entries()" />
          <a class="btn" routerLink="/trabajo/registrar">Añadir otro registro</a>
        }
      } @else if (!error()) { <p class="muted" aria-live="polite">Cargando…</p> }
    </section>
  `,
})
export class WorkTodayPage implements OnInit {
  private readonly api = inject(Api);
  protected readonly today = longDate(todayIso());
  protected readonly entries = signal<WorkEntry[]>([]);
  protected readonly planned = signal<Item[]>([]);
  protected readonly count = count;
  protected readonly loaded = signal(false);
  protected readonly error = signal('');
  protected readonly summary = computed(() => ({
    notes: this.entries().filter((e) => e.kind === 'NOTE').length,
    summaries: this.entries().filter((e) => e.kind === 'SUMMARY').length,
    prompts: this.entries().filter((e) => e.kind === 'PROMPT').length,
  }));

  async ngOnInit(): Promise<void> {
    // Complemento: si falla, el diario de trabajo sigue funcionando.
    this.api.raw<Item[]>('GET', '/calendar', undefined, { from: shiftDate(todayIso(), -30), to: shiftDate(todayIso(), 7) })
      .then((r) => this.planned.set(r.filter((i) => i.module === 'work')), () => undefined);
    try { this.entries.set(await this.api.workDay(todayIso())); this.loaded.set(true); } catch (e) { this.error.set(errorMessage(e)); }
  }
}
