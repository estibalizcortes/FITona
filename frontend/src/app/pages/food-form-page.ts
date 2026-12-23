import { ChangeDetectionStrategy, Component, OnInit, inject, input, linkedSignal, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { Food, FoodCategory, FoodRequest, NutrientKey, Portion, Reference } from '../core/models';
import { per100, reliability } from '../core/format';
import { ICONS } from '../core/icons';
import { Values, numOf } from '../core/photo';
import { Icon } from '../shared/icon';
import { PhotoSheet } from '../shared/photo-sheet';

const comma = (n: number): string => String(n).replace('.', ',');
const FIELDS: { key: NutrientKey; label: string; unit: string; sub?: boolean }[] = [
  { key: 'energyKcal', label: 'Energía', unit: 'kcal' }, { key: 'fatG', label: 'Grasas', unit: 'g' }, { key: 'satFatG', label: 'de las cuales saturadas', unit: 'g', sub: true },
  { key: 'carbsG', label: 'Hidratos de carbono', unit: 'g' }, { key: 'sugarsG', label: 'de los cuales azúcares', unit: 'g', sub: true }, { key: 'fiberG', label: 'Fibra', unit: 'g' },
  { key: 'proteinG', label: 'Proteínas', unit: 'g' }, { key: 'saltG', label: 'Sal', unit: 'g' }, { key: 'alcoholG', label: 'Alcohol', unit: 'g' },
];
/** Qué campo de la etiqueta fotografiada va a cada nutriente. */
const FROM_LABEL: [string, NutrientKey][] = [['kcal', 'energyKcal'], ['protein', 'proteinG'], ['carbs', 'carbsG'], ['sugars', 'sugarsG'], ['fat', 'fatG'], ['satFat', 'satFatG'], ['fiber', 'fiberG'], ['salt', 'saltG']];

@Component({
  selector: 'app-food-form-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Icon, PhotoSheet, RouterLink],
  template: `
    <section>
      <div class="between head"><h1>{{ catalog() ? (catalog()!.icon || '🍽️') + ' ' + catalog()!.displayName : (editing() ? 'Editar alimento' : (basedOnFood() ? 'Tus valores para ' + basedOnFood()!.name : 'Crear alimento')) }}</h1></div>

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @for (w of warnings(); track w) { <p class="warn" role="status">{{ w }}</p> }
      @if (saved()) { <div class="tip" role="status"><div><strong>Alimento guardado.</strong></div><a class="btn" routerLink="/registrar" [queryParams]="{ food: savedId() }">Registrarlo</a></div> }

      @if (catalog(); as c) {
        @if (c.hasNutrients) {
          <article class="card label-card">
            <div class="between"><h2>Por 100 g</h2><strong class="huge">{{ value100(c, 'energyKcal') }} kcal</strong></div>
            <ul class="cats">@for (f of fields.slice(1); track f.key) { <li><span [class.sub]="f.sub">{{ f.label }}</span><strong>{{ value100(c, f.key) }} {{ c.per100[f.key] === null || c.per100[f.key] === undefined ? '' : f.unit }}</strong></li> }</ul>
          </article>
          <p class="muted">Valores aproximados, sin verificar ({{ reliabilityLabel(c) }}). Si el que compras es distinto, pon los suyos: se usarán solo para ti.</p>
        } @else { <p class="warn">Este alimento aún no tiene datos nutricionales. Puedes ponerle los tuyos o apuntarlo sin cifras.</p> }
        <a class="btn primary big" routerLink="/registrar" [queryParams]="{ food: c.variantId }">Registrar en el diario</a>
        <div class="actions"><a class="btn" routerLink="/alimentos/nuevo" [queryParams]="{ basedOn: c.variantId }">Poner mis valores</a><a class="link" routerLink="/alimentos">Volver</a></div>
      } @else {
      @if (editing() && id() && !saved()) { <a class="btn" routerLink="/registrar" [queryParams]="{ food: id() }">Registrar en el diario</a> }
      @if (basedOnFood()) { <p class="muted">Se usará <strong>en lugar del alimento del catálogo</strong>, solo para ti. Si luego borras el tuyo, vuelve el del catálogo.</p> }
      <button type="button" class="quick wide solo" (click)="photo.set(true)"><span aria-hidden="true">📸</span><span>Fotografiar la etiqueta<small>Relleno los valores y tú los revisas</small></span></button>
      <form (submit)="submit($event)" [attr.inert]="loading() ? '' : null" [attr.aria-busy]="loading()">
        <label class="field"><span>Nombre</span><input type="text" required maxlength="150" [value]="name()" (input)="name.set($any($event.target).value)" /></label>
        <label class="field"><span>Categoría</span>
          <select aria-label="Categoría" [value]="category()" (change)="category.set($any($event.target).value)">
            <option value="">Sin categoría</option>
            @for (c of categories(); track c.code) { <option [value]="c.code" [selected]="c.code === category()">{{ c.icon }} {{ c.name }}</option> }
          </select></label>

        <article class="card label-card">
          <h2>Por 100 g</h2>
          <p class="muted small">Deja vacío lo que no sepas: «sin dato» no es lo mismo que 0. Sin calorías, las calculo con los macros.</p>
          @for (f of fields; track f.key) {
            <label class="label-row"><span [class.sub]="f.sub">{{ f.label }}</span>
              <input type="text" inputmode="decimal" [attr.aria-label]="f.label + ' (' + f.unit + ')'" placeholder="—" [value]="values()[f.key] ?? ''" (input)="setValue(f.key, $any($event.target).value)" /><span>{{ f.unit }}</span></label>
          }
        </article>

        <details class="card" [open]="portions().length > 0 || !!density()">
          <summary>Medidas caseras y líquidos</summary>
          @for (p of portions(); track $index) {
            <div class="portion">
              <span>1</span>
              <select aria-label="Unidad de la medida" [value]="p.unitCode" (change)="setPortion($index, 'unitCode', $any($event.target).value)">
                @for (u of householdUnits(); track u.code) { <option [value]="u.code" [selected]="u.code === p.unitCode">{{ u.singular }}</option> }
              </select>
              <label class="grams"><input type="text" inputmode="decimal" aria-label="Gramos de 1 unidad" [value]="p.grams" (input)="setPortion($index, 'grams', $any($event.target).value)" /><span>g</span></label>
              <button type="button" class="icon-btn" (click)="removePortion($index)" aria-label="Quitar medida"><app-icon [d]="icons.close" /></button>
            </div>
          }
          <button type="button" class="btn" (click)="addPortion()">Añadir medida</button>
          <label class="field"><span>Densidad (g/ml), solo para líquidos</span><input type="text" inputmode="decimal" [value]="density()" (input)="density.set($any($event.target).value)" />
            <small class="muted">Permite apuntarlo en mililitros. Si no la sabes, déjala vacía.</small></label>
        </details>

        <button type="submit" class="btn primary big" [disabled]="saving()">{{ saving() ? 'Guardando…' : 'Guardar alimento' }}</button>
        @if (editing()) { <div class="actions"><button type="button" class="link danger" (click)="remove()">{{ overridesCatalog() ? 'Quitar mis valores (volver al catálogo)' : 'Borrar alimento' }}</button></div> }
      </form>
      }
    </section>
    @if (photo()) { <app-photo-sheet kind="LABEL" [save]="useLabel" (closed)="photo.set(false)" /> }
  `,
})
export class FoodFormPage implements OnInit {
  readonly id = input<string | undefined>();
  /** Variante del catálogo para la que se ponen valores propios (query param ?basedOn=). */
  readonly basedOn = input<string | undefined>();
  /** ?foto=1: entra directamente a fotografiar la etiqueta. */
  readonly foto = input<string | undefined>();
  protected readonly photo = linkedSignal(() => !!this.foto());
  protected readonly icons = ICONS;
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  private readonly router = inject(Router);

  protected readonly fields = FIELDS;
  protected readonly name = signal('');
  protected readonly values = signal<Partial<Record<NutrientKey, string>>>({});
  protected readonly density = signal('');
  protected readonly portions = signal<{ unitCode: string; grams: string }[]>([]);
  protected readonly householdUnits = signal<{ code: string; singular: string }[]>([]);
  protected readonly warnings = signal<string[]>([]);
  protected readonly error = signal('');
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly editing = signal(false);
  protected readonly catalog = signal<Food | null>(null);
  protected readonly basedOnFood = signal<Food | null>(null);
  protected readonly overridesCatalog = signal(false);
  protected readonly categories = signal<FoodCategory[]>([]);
  protected readonly category = signal('');
  /** Mientras llegan los datos guardados no se puede escribir ni guardar: se pisarían entre sí. */
  protected readonly loading = signal(false);
  private variantId: number | null = null;

  async ngOnInit(): Promise<void> {
    this.loading.set(!!(this.id() || this.basedOn()));
    try {
      const ref: Reference = await this.api.reference();
      this.householdUnits.set(ref.units.filter((u) => u.kind === 'HOUSEHOLD'));
      this.categories.set((await this.api.foodCategories()).filter((c) => c.code !== 'MINE'));
      if (this.id()) {
        const f = await this.api.getFood(Number(this.id()));
        if (!f.editable) { this.catalog.set(f); return; }
        this.variantId = f.variantId;
        this.editing.set(true);
        this.fill(f);
      } else if (this.basedOn()) {
        const base = await this.api.getFood(Number(this.basedOn()));
        this.basedOnFood.set(base);
        this.name.set(base.name);
        this.category.set(base.categoryCode ?? '');
        if (base.hasNutrients) this.fillValues(base);
      }
      this.loading.set(false);
    } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected reliabilityLabel(f: Food): string { return reliability(f.quality).label; }
  protected value100(f: Food, key: NutrientKey): string { return per100(f.per100, key, '').trim(); }

  private fill(f: Food): void {
    this.name.set(f.name);
    this.category.set(f.categoryCode ?? '');
    this.overridesCatalog.set(f.overridesCatalog);
    this.fillValues(f);
  }

  private fillValues(f: Food): void {
    const v: Partial<Record<NutrientKey, string>> = {};
    for (const k of FIELDS) { const x = f.per100[k.key]; if (x !== null && x !== undefined) v[k.key] = comma(x); }
    this.values.set(v);
    this.density.set(f.densityGPerMl ? comma(f.densityGPerMl) : '');
    this.portions.set(f.portions.map((p: Portion) => ({ unitCode: p.unitCode, grams: comma(p.grams) })));
  }

  protected setValue(key: NutrientKey, raw: string): void { this.values.update((v) => ({ ...v, [key]: raw })); }

  protected addPortion(): void {
    const first = this.householdUnits()[0]?.code ?? 'UNIT';
    this.portions.update((p) => [...p, { unitCode: first, grams: '' }]);
  }
  protected removePortion(i: number): void { this.portions.update((p) => p.filter((_, idx) => idx !== i)); }
  protected setPortion(i: number, field: 'unitCode' | 'grams', raw: string): void {
    this.portions.update((p) => p.map((x, idx) => (idx === i ? { ...x, [field]: raw } : x)));
  }

  protected savedId(): number | null { return this.variantId; }
  /** Pasa lo revisado de la foto al formulario. Lo que la etiqueta no traía no pisa lo que ya hubiera escrito. */
  protected readonly useLabel = async (l: Values): Promise<void> => {
    const read = Object.fromEntries(FROM_LABEL.filter(([k]) => l[k]?.trim()).map(([k, n]) => [n, l[k].trim()]));
    this.values.update((v) => ({ ...v, ...read }));
    if (!this.name() && l['name']?.trim()) this.name.set([l['name'].trim(), l['brand']?.trim()].filter(Boolean).join(', '));
    if (l['servingG']?.trim() && !this.portions().length) this.portions.set([{ unitCode: 'SERVING', grams: l['servingG'].trim() }]);
  };

  private request(): FoodRequest {
    const per100: FoodRequest['per100'] = {};
    for (const f of FIELDS) per100[f.key] = numOf(this.values()[f.key]);
    return {
      name: this.name().trim(),
      per100,
      categoryCode: this.category() || null,
      basedOnVariantId: this.variantId ? null : (this.basedOnFood()?.variantId ?? null),
      densityGPerMl: numOf(this.density()),
      portions: this.portions().filter((p) => numOf(p.grams) !== null)
        .map((p) => ({ unitCode: p.unitCode, grams: numOf(p.grams)!, precision: 'APPROXIMATE' })),
    };
  }

  protected async submit(ev: Event): Promise<void> {
    ev.preventDefault();
    const bad = [...FIELDS.filter((f) => Number.isNaN(numOf(this.values()[f.key]))).map((f) => f.label), ...(Number.isNaN(numOf(this.density())) ? ['Densidad'] : []), ...(this.portions().some((p) => Number.isNaN(numOf(p.grams))) ? ['Medidas caseras'] : [])];
    if (bad.length) { this.error.set(`Escribe solo números en: ${bad.join(', ').toLowerCase()}.`); window.scrollTo({ top: 0 }); return; }
    this.saving.set(true); this.error.set(''); this.warnings.set([]); this.saved.set(false);
    try {
      const r = this.variantId ? await this.api.updateFood(this.variantId, this.request()) : await this.api.createFood(this.request());
      this.variantId = r.food.variantId;
      this.editing.set(true);
      this.warnings.set(r.warnings);
      this.saved.set(true);
      this.fill(r.food);
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.saving.set(false); window.scrollTo({ top: 0 }); }
  }

  protected async remove(): Promise<void> {
    if (!this.variantId || !await this.ui.confirm('¿Borrar este alimento? Los registros del diario ya guardados no cambian.')) return;
    try { await this.api.deleteFood(this.variantId); await this.router.navigate(['/alimentos']); }
    catch (e) { this.error.set(errorMessage(e)); }
  }
}
