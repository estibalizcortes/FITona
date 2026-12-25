import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { ICONS } from '../core/icons';
import { CATEGORIES, Category, Idea, PLATFORMS, categoryOf, isPending, matches } from '../core/ideas';
import { linkOf } from '../core/wishes';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';

/** Inspiración: galería de vídeos y enlaces guardados. */
@Component({
  selector: 'app-ideas-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Hero, Icon, RouterLink],
  template: `
    <section>
      <app-hero heading="Inspiración" pose="thinking"><p>Pega un vídeo que te guste y te lo ordeno en una ficha.</p></app-hero>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <form class="idea-add" (submit)="$event.preventDefault(); add()">
        <label class="field"><span>Enlace de YouTube, TikTok, Instagram u otra web</span>
          <input type="text" inputmode="url" autocapitalize="off" autocomplete="off" maxlength="2500" placeholder="https://…" [value]="text()" (input)="text.set($any($event.target).value)" /></label>
        <div class="actions">
          <button type="submit" class="btn primary" [disabled]="busy() || !text().trim()">{{ busy() ? 'Mirando qué hay…' : 'Guardar' }}</button>
          @if (!text() && canPaste) { <button type="button" class="btn" [disabled]="busy()" (click)="paste()"><app-icon [d]="icons.copy" /> Pegar</button> }
        </div>
        @if (!text()) { <button type="button" class="link" [disabled]="busy()" (click)="blank()">Crear una sin enlace</button> }
      </form>

      @if (ideas(); as all) {
        @if (all.length) {
          @if (all.length > 5) { <label class="field"><span>Buscar</span><input type="search" maxlength="80" placeholder="Título, ingrediente, autor…" [value]="query()" (input)="query.set($any($event.target).value)" /></label> }
          <div class="chips scroll" role="group" aria-label="Filtrar">
            <button type="button" class="chip" [attr.aria-pressed]="filter() === null" (click)="filter.set(null)">Todas</button>
            @if (pending(); as n) { <button type="button" class="chip" [attr.aria-pressed]="filter() === 'PENDING'" (click)="filter.set('PENDING')">Por completar ({{ n }})</button> }
            @for (c of used(); track c.id) { <button type="button" class="chip" [attr.aria-pressed]="filter() === c.id" (click)="filter.set(c.id)">{{ c.icon }} {{ c.name }}</button> }
          </div>
          <ul class="idea-grid">
            @for (i of shown(); track i.id) {
              <li><a [routerLink]="['/inspiracion', i.id]">
                <span class="idea-cover" [attr.data-cat]="i.category">@if (i.cover) { <img [src]="'data:image/jpeg;base64,' + i.cover" alt="" loading="lazy" /> } @else { <span aria-hidden="true">{{ cat(i.category).icon }}</span> }
                  @if (isPending(i)) { <span class="idea-flag">Por completar</span> }</span>
                <strong>{{ i.title }}</strong><small>{{ cat(i.category).name }} · {{ platforms[i.platform] }}</small></a></li>
            }
          </ul>
          @if (!shown().length) { <p class="muted" role="status">No hay ninguna así.</p> }
        } @else { <div class="empty"><app-fiona pose="greeting" [size]="140" /><p>Aún no has guardado nada. En el vídeo, pulsa Compartir, copia el enlace y pégalo aquí.</p></div> }
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>
  `,
})
export class IdeasPage implements OnInit {
  private readonly api = inject(Api); private readonly router = inject(Router);
  protected readonly icons = ICONS; protected readonly cat = categoryOf; protected readonly platforms = PLATFORMS; protected readonly isPending = isPending;
  protected readonly canPaste = !!navigator.clipboard?.readText;
  protected readonly ideas = signal<Idea[] | null>(null); protected readonly error = signal(''); protected readonly busy = signal(false);
  protected readonly text = signal(''); protected readonly query = signal(''); protected readonly filter = signal<Category | 'PENDING' | null>(null);
  protected readonly pending = computed(() => (this.ideas() ?? []).filter(isPending).length);
  protected readonly used = computed(() => CATEGORIES.filter((c) => this.ideas()?.some((i) => i.category === c.id)));
  protected readonly shown = computed(() => {
    const f = this.filter(), q = this.query().trim();
    return (this.ideas() ?? []).filter((i) => (f === null || (f === 'PENDING' ? isPending(i) : i.category === f)) && (!q || matches(i, q)));
  });

  async ngOnInit(): Promise<void> {
    try { this.ideas.set(await this.api.raw<Idea[]>('GET', '/ideas')); } catch (e) { this.error.set(errorMessage(e)); }
  }
  /** Si el iPhone no da permiso para leer lo copiado, se puede pegar a mano. */
  protected async paste(): Promise<void> {
    try { this.text.set((await navigator.clipboard.readText()).trim().slice(0, 2500)); } catch { return; }
    if (/https:\/\//i.test(this.text())) await this.add();
  }
  protected add(): Promise<void> { return this.create({ url: linkOf(this.text()) }); }
  protected blank(): Promise<void> { return this.create({ title: 'Nueva inspiración' }); }

  private async create(body: { url: string } | { title: string }): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.error.set('');
    try { await this.router.navigate(['/inspiracion', (await this.api.raw<Idea>('POST', '/ideas', body)).id]); }
    catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }
}
