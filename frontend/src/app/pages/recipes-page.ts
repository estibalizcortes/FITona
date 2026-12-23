import { ChangeDetectionStrategy, Component, OnInit, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { count } from '../core/format';
import { RecipeSummary, TemplateSummary } from '../core/models';
import { ICONS } from '../core/icons';
import { Prefs } from '../core/prefs';
import { Fiona } from '../shared/fiona';
import { Icon } from '../shared/icon';

/** Minúsculas y sin tildes, para buscar «platano» y encontrar «Plátano». */
const norm = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

@Component({
  selector: 'app-recipes-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon, RouterLink],
  template: `
    <section>
      <div class="between head"><h1>Recetas</h1><a class="btn primary" routerLink="/recetas/nueva">Nueva</a></div>
      <div class="seg" role="group" aria-label="Qué recetas ver">
        <button type="button" [attr.aria-pressed]="tab() === 'mine'" (click)="tab.set('mine')">Mis recetas ({{ recipes().length }})</button>
        <button type="button" [attr.aria-pressed]="tab() === 'typical'" (click)="tab.set('typical')">Típicas ({{ templates().length }})</button>
      </div>
      <label class="field"><span class="sr-only">Buscar</span><input type="search" aria-label="Buscar receta" [placeholder]="tab() === 'mine' ? 'Buscar por nombre' : 'Buscar por nombre o ingrediente'" [value]="query()" (input)="query.set($any($event.target).value)" /></label>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      @if (!loaded() && !error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
      @else if (tab() === 'mine') {
        @if (recipes().length === 0) {
          <div class="empty"><app-fiona pose="cooking" [size]="130" /><p><strong>Aún no tienes recetas propias.</strong></p><p class="muted">Abre una típica y adáptala a tu forma de cocinar.</p><button type="button" class="btn primary" (click)="tab.set('typical')">Ver recetas típicas</button></div>
        } @else {
          @if (myList().length === 0) { <p class="empty">Ninguna de tus recetas coincide con «{{ query() }}».</p> }
          <ul class="group">
            @for (r of myList(); track r.id) {
              <li><a class="open" [routerLink]="['/recetas', r.id]"><span>{{ r.title }}</span><small>{{ count(r.servings, 'ración', 'raciones') }}{{ r.completeness !== 'COMPLETE' ? ', faltan datos' : '' }}</small></a>
                @if (prefs.mode() !== 'SIMPLE' && r.energyKcalPerServing !== null) { <span class="side per">{{ r.completeness === 'COMPLETE' ? '≈' : '≥' }} {{ r.energyKcalPerServing }} kcal<small>por ración</small></span> }<app-icon [d]="icons.next" /></li>
            }
          </ul>
        }
      } @else {
        @if (typicalList().length === 0) { <p class="empty">Ninguna receta típica coincide con «{{ query() }}».</p> }
        <ul class="group">
          @for (t of typicalList(); track t.key) {
            <li><a class="open" [routerLink]="['/recetas/tipicas', t.key]"><span>{{ t.title }}</span><small>{{ t.ingredientNames.join(', ') }}</small></a><app-icon [d]="icons.next" /></li>
          }
        </ul>
      }
    </section>
  `,
})
export class RecipesPage implements OnInit {
  protected readonly count = count; protected readonly icons = ICONS;
  private readonly api = inject(Api);
  protected readonly prefs = inject(Prefs);
  protected readonly recipes = signal<RecipeSummary[]>([]);
  protected readonly templates = signal<TemplateSummary[]>([]);
  protected readonly loaded = signal(false);
  protected readonly tab = signal<'mine' | 'typical'>('mine');
  protected readonly query = signal('');
  protected readonly error = signal('');

  protected readonly myList = computed(() => {
    const q = norm(this.query().trim());
    return this.recipes().filter((r) => !q || norm(r.title).includes(q));
  });
  protected readonly typicalList = computed(() => {
    const q = norm(this.query().trim());
    return this.templates().filter((t) => !q || norm(t.title).includes(q) || t.ingredientNames.some((n) => norm(n).includes(q)));
  });

  async ngOnInit(): Promise<void> {
    try {
      this.recipes.set(await this.api.recipes());
      this.templates.set(await this.api.recipeTemplates());
      this.loaded.set(true);
      if (this.recipes().length === 0) this.tab.set('typical');
    } catch (e) { this.error.set(errorMessage(e)); }
  }
}
