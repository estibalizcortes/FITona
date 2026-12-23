import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { Ui } from '../core/ui';
import { newUuid } from '../core/identity';
import { count, dec, formatValue, hasFigures, shiftDate, shortDate, SLOT_NAMES, todayIso, unitLabel } from '../core/format';
import { ICONS } from '../core/icons';
import { weekday } from '../core/insights';
import { Diary, DiaryEntry, Dinner, DinnerIdea, MealStats, NutritionProfileResponse, RecentMeal, Totals, Unit, WaterDay } from '../core/models';
import { Prefs } from '../core/prefs';
import { Fiona } from '../shared/fiona';
import { Hero } from '../shared/hero';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';
import { TotalsView } from '../shared/totals-view';

const SLOT_ICONS: Record<string, string> = { BREAKFAST: '☕', MID_MORNING: '🍎', LUNCH: '🍲', AFTERNOON_SNACK: '🥪', DINNER: '🌙', OTHER: '🍽️' };
const WATER_GOAL = 2000, GLASS = 250;
type SheetId = 'comida' | 'favorita' | 'cena' | 'evolucion';

/** «Hoy» de Comida: el día entero de un vistazo. Un hueco vacío ofrece repetir lo de la última vez; tocar una comida abre su detalle. */
@Component({
  selector: 'app-diary-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, TotalsView, Hero, Icon, Sheet, Fiona],
  template: `
    <app-hero [heading]="date() === today ? 'Hoy comes' : 'Ese día'" [pose]="diary()?.entries?.length ? 'celebrating' : 'cooking'" [size]="112">
      @if (diary(); as d) {
        @if (prefs.mode() === 'SIMPLE' || !d.entries.length) { <p>{{ d.entries.length ? count(d.entries.length, 'comida apuntada', 'comidas apuntadas') + '.' : 'Nada apuntado todavía. Hazle una foto al plato o cuéntamelo.' }}</p> }
        @else {
          <strong class="huge">{{ kcalText() }}</strong>
          @if (goal(); as g) { <p>{{ remainingText(g.target.target) }}</p> }
        }
      } @else { <p>Un momento…</p> }
    </app-hero>

    <div class="datebar">
      <button type="button" class="ghost" (click)="go(-1)" aria-label="Día anterior"><app-icon [d]="icons.back" /></button>
      <div class="date"><strong>{{ title() }}</strong><input type="date" [value]="date()" (change)="pick($event)" aria-label="Elegir fecha" /></div>
      <button type="button" class="ghost" (click)="go(1)" aria-label="Día siguiente"><app-icon [d]="icons.next" /></button>
    </div>
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

    @if (diary(); as d) {
      <ul class="group day-plan" aria-label="Comidas del día">
        @for (r of rows(); track r.key) {
          <li [class.bare]="!r.entry">
            <span class="blob" aria-hidden="true">{{ icon[r.slot] }}</span>
            @if (r.entry; as e) {
              <button type="button" class="open" (click)="openMeal(e)" [attr.aria-label]="'Ver ' + names[r.slot] + ': ' + foods(e)"><small>{{ names[r.slot] }}</small>{{ foods(e) }}</button>
              @if (prefs.mode() !== 'SIMPLE') { <span class="side">{{ energy(e.totals) }}</span> }
            } @else {
              <a class="open" routerLink="/registrar" [queryParams]="{ date: date(), slot: r.slot }" [attr.aria-label]="'Registrar ' + names[r.slot]"><span>{{ names[r.slot] }}</span>@if (r.last) { <small>La última vez: {{ r.last.summary }}</small> }</a>
              @if (r.last; as l) { <button type="button" class="chip" [disabled]="busy()" (click)="repeat(l, r.slot)" [attr.aria-label]="'Repetir en ' + names[r.slot] + ': ' + l.summary">Repetir</button> }
              @else { <a class="round" routerLink="/registrar" [queryParams]="{ date: date(), slot: r.slot }" tabindex="-1" aria-hidden="true"><app-icon [d]="icons.plus" /></a> }
            }
          </li>
        }
      </ul>

      @if (prefs.mode() !== 'SIMPLE' && d.entries.length) {
        <article class="card">
          <h2>Total del día</h2>
          <div class="macros">
            @for (m of macros(); track m.name) {
              <div><strong>{{ m.value }}<small>{{ m.value === '—' ? '' : ' g' }}</small></strong><span>{{ m.name }}</span><i aria-hidden="true"><b [style.width.%]="m.pct"></b></i><small>{{ m.goal ? 'de ' + m.goal + ' g' : 'sin referencia' }}</small></div>
            }
          </div>
          <p class="muted small">{{ d.totals.quality === 'VERIFIED' ? '' : 'Son cifras aproximadas. ' }}Las referencias orientan, no hay nada que compensar.</p>
        </article>
      }
      @if (prefs.mode() !== 'SIMPLE' && goalLoaded() && !goal()) {
        <div class="tip"><div>¿Quieres una referencia de calorías? Se calcula con tu perfil.</div><a class="btn" routerLink="/yo/perfil">Rellenar</a></div>
      }
    } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }

    @if (water(); as w) {
      <article class="card water">
        <div class="between"><h2>Agua</h2><strong>{{ litres(w.totalMl) }}</strong></div>
        <div class="glasses" aria-hidden="true">@for (g of glasses(); track $index) { <i [style.--fill.%]="g"></i> }</div>
        <div class="actions">
          <button type="button" class="btn" [disabled]="waterBusy()" (click)="addWater(250)">＋ Vaso (250 ml)</button>
          <button type="button" class="btn" [disabled]="waterBusy()" (click)="addWater(500)">＋ Botella (500 ml)</button>
          @if (w.intakes.length > 0) { <button type="button" class="link" [disabled]="waterBusy()" (click)="undoWater()">Deshacer la última</button> }
        </div>
      </article>
    }

    <div class="quick-grid">
      <button type="button" class="quick" (click)="loadDinner()"><span aria-hidden="true">🍳</span><span>¿Qué ceno hoy?</span></button>
      <button type="button" class="quick" (click)="openStats()"><span aria-hidden="true">📊</span><span>Tu evolución</span></button>
    </div>

    @switch (sheet()) {
      @case ('comida') {
        @if (meal(); as e) {
          <app-sheet [heading]="slotName(e)" (closed)="sheet.set(null)">
            <ul class="group">
              @for (i of e.items; track i.id) {
                <li><div class="open"><span>{{ i.displayName }}</span>
                  <small>@if (i.quantity !== null) { {{ dec(i.quantity) }} {{ unitName(i.unitCode, i.quantity) }}@if (i.grams !== null && i.unitCode !== 'G') { ({{ dec(i.grams) }} g) } } @if (i.servings !== null) { {{ count(i.servings, 'ración', 'raciones') }} }</small>
                  <app-totals [totals]="i.totals" /></div></li>
              }
            </ul>
            @if (e.items.length > 1 && prefs.mode() !== 'SIMPLE') { <div class="tip"><div><strong>En total</strong><app-totals [totals]="e.totals" /></div></div> }
            <div class="actions">
              <button type="button" class="btn" (click)="favName.set(slotName(e)); sheet.set('favorita')">Guardar como favorita</button>
              <button type="button" class="link danger" (click)="remove(e)" [attr.aria-label]="'Borrar ' + slotName(e)">Borrar</button>
            </div>
            <div sheet-foot><a class="btn primary" [routerLink]="['/comida', e.id, 'editar']" [attr.aria-label]="'Editar ' + slotName(e)">Cambiar cantidades</a></div>
          </app-sheet>
        }
      }
      @case ('favorita') {
        <app-sheet heading="Guardar como favorita" (closed)="sheet.set(null)">
          <p class="muted">La tendrás en «Registrar» para apuntarla con un toque.</p>
          <label class="field"><span>Nombre</span><input type="text" maxlength="80" [value]="favName()" (input)="favName.set($any($event.target).value)" /></label>
          <div sheet-foot><button type="button" class="btn primary" [disabled]="busy() || !favName().trim()" (click)="favorite()">Guardar favorita</button></div>
        </app-sheet>
      }
      @case ('cena') {
        <app-sheet heading="¿Qué ceno hoy?" (closed)="sheet.set(null)">
          @if (dinner(); as n) {
            <p>@if (n.consumedKcal !== null && prefs.mode() !== 'SIMPLE') { Llevas {{ n.consumedKcal }} kcal{{ n.consumedComplete ? '' : ' (como mínimo)' }}{{ n.targetKcal !== null ? ' de ≈ ' + n.targetKcal : '' }}. } {{ n.note }}</p>
            @if (n.targetKcal === null) { <div class="actions"><a class="btn primary" routerLink="/yo/perfil">Rellenar mi perfil</a></div> }
            @for (i of n.ideas; track i.title) {
              <article class="card">
                <div class="between"><strong>{{ i.title }}</strong><span class="muted">≈ {{ i.kcal }} kcal</span></div>
                <p class="muted small">{{ ideaText(i) }}</p>
                <button type="button" class="btn" [disabled]="dinnerBusy()" (click)="addIdea(i)">Registrar en Cena</button>
              </article>
            }
            @if (n.suggestions.length) {
              <h3>De tus recetas</h3>
              <ul class="group">@for (s of n.suggestions; track s.recipeId) { <li><a class="open" [routerLink]="['/recetas', s.recipeId]"><span>{{ s.title }}</span><small>≈ {{ s.kcalPerServing }} kcal por ración{{ s.completeness === 'COMPLETE' ? '' : ' (faltan datos)' }}</small></a><app-icon [d]="icons.next" /></li> }</ul>
            }
          } @else { <div class="empty" role="status"><app-fiona pose="thinking" [size]="130" /><p>Mirando qué tienes…</p></div> }
        </app-sheet>
      }
      @case ('evolucion') {
        <app-sheet heading="Tu evolución" (closed)="sheet.set(null)">
          <div class="seg" role="group" aria-label="Periodo">@for (r of ranges; track r[0]) { <button type="button" [attr.aria-pressed]="range() === r[0]" (click)="setRange(r[0])">{{ r[1] }}</button> }</div>
          @if (stats(); as st) {
            @if (st.days.length === 0) { <div class="empty"><p>Sin registros en estos días. Un día sin apuntar no es un día sin comer.</p></div> }
            @else {
              @if (prefs.mode() !== 'SIMPLE') {
                <strong class="huge">{{ st.avgKcal === null ? '—' : dec(st.avgKcal) }} kcal</strong>
                <p>De media, en {{ count(st.days.length, 'día apuntado', 'días apuntados') }} de {{ range() }}.</p>
                <div class="bars" [class.thin]="range() > 7" role="img" aria-label="Calorías de cada día apuntado">
                  @for (b of bars(); track b.date) { <span><em>{{ range() === 7 && b.kcal !== null ? b.kcal : '' }}</em>@if (b.kcal !== null) { <i [style.height.%]="b.h"></i> } @else { <div></div> }<small>{{ range() === 7 ? b.letter : '' }}</small></span> }
                </div>
                <p class="muted small">Los huecos son días sin apuntar, no cuentan como cero.</p>
                <ul class="nums"><li><strong>{{ avg('proteinG') }} g</strong>proteínas</li><li><strong>{{ avg('carbsG') }} g</strong>hidratos</li><li><strong>{{ avg('fatG') }} g</strong>grasas</li></ul>
              }
              <h3>Día a día</h3>
              <ul class="group">@for (x of recentDays(); track x.date) { <li><button type="button" class="open" (click)="jump(x.date)"><span>{{ shortDate(x.date) }}</span><small>{{ count(x.entries, 'comida', 'comidas') }}</small></button>@if (prefs.mode() !== 'SIMPLE') { <span class="side">{{ x.incompleteItems > 0 ? '≥ ' : '' }}{{ x.kcal ?? '—' }} kcal</span> }</li> }</ul>
            }
          } @else { <div class="skeleton skel-card"></div> }
        </app-sheet>
      }
    }
  `,
})
export class DiaryPage implements OnInit {
  protected readonly count = count; protected readonly dec = dec; protected readonly shortDate = shortDate; protected readonly icons = ICONS; protected readonly icon = SLOT_ICONS; protected readonly names = SLOT_NAMES;
  protected readonly today = todayIso();
  protected readonly sheet = signal<SheetId | null>(null); protected readonly meal = signal<DiaryEntry | null>(null); protected readonly favName = signal(''); protected readonly busy = signal(false);
  private readonly recent = signal<RecentMeal[]>([]);
  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  protected readonly prefs = inject(Prefs);
  readonly dateParam = input<string | undefined>(undefined, { alias: 'date' });
  readonly date = signal(todayIso());
  readonly diary = signal<Diary | null>(null);
  protected readonly goal = signal<NutritionProfileResponse | null>(null);
  protected readonly goalLoaded = signal(false);
  protected readonly dinner = signal<Dinner | null>(null);
  protected readonly dinnerBusy = signal(false);
  protected readonly water = signal<WaterDay | null>(null);
  protected readonly waterBusy = signal(false);
  protected readonly stats = signal<MealStats | null>(null);
  protected readonly ranges: [number, string][] = [[7, '7 días'], [30, '30 días'], [90, '3 meses']];
  protected readonly range = signal(7);
  protected readonly tg = signal<{ effective: { proteinG: number | null; carbsG: number | null; fatG: number | null } } | null>(null);
  /** Todos los días del periodo: los que no tienen registro quedan como hueco, nunca como cero. */
  protected readonly bars = computed(() => {
    const by = new Map((this.stats()?.days ?? []).map((x) => [x.date, x.kcal]));
    const max = Math.max(1, ...[...by.values()].map((k) => k ?? 0));
    return Array.from({ length: this.range() }, (_, i) => { const date = shiftDate(this.date(), i - this.range() + 1); const kcal = by.get(date) ?? null; return { date, kcal, h: ((kcal ?? 0) / max) * 100, letter: 'LMXJVSD'[weekday(date)] }; });
  });
  protected readonly recentDays = computed(() => [...(this.stats()?.days ?? [])].reverse().slice(0, 14));
  /** Los cinco momentos del día en orden: lo apuntado o, si está vacío, la última vez que se comió algo en ese momento. */
  protected readonly rows = computed(() => {
    const entries = this.diary()?.entries ?? [];
    return Object.keys(SLOT_NAMES).flatMap((slot): { key: string; slot: string; entry?: DiaryEntry; last?: RecentMeal }[] => {
      const own = entries.filter((e) => e.mealSlot === slot);
      if (own.length) return own.map((entry) => ({ key: entry.id, slot, entry }));
      return slot === 'OTHER' ? [] : [{ key: slot, slot, last: this.date() <= this.today ? this.recent().find((r) => r.mealSlot === slot) : undefined }];
    });
  });
  protected readonly macros = computed(() => {
    const t = this.tg()?.effective;
    return ([['Proteínas', 'proteinG', t?.proteinG], ['Hidratos', 'carbsG', t?.carbsG], ['Grasas', 'fatG', t?.fatG]] as const).map(([name, k, goal]) => { const value = this.macro(k); return { name, value, goal: goal ? Math.round(goal) : null, pct: goal && value !== '—' ? Math.min(100, (Number(value) / goal) * 100) : 0 }; });
  });
  protected readonly glasses = computed(() => Array.from({ length: WATER_GOAL / GLASS }, (_, i) => Math.max(0, Math.min(100, (((this.water()?.totalMl ?? 0) - i * GLASS) / GLASS) * 100))));
  readonly error = signal('');
  private units: Unit[] = [];

  ngOnInit(): void {
    if (this.dateParam()) this.date.set(this.dateParam()!);
    void this.api.reference().then((r) => { this.units = r.units; this.diary.update((d) => (d ? { ...d } : d)); }).catch(() => undefined);
    void this.load();
    this.api.recentMeals().then((r) => this.recent.set(r)).catch(() => undefined);
    this.api.nutritionProfile().then((g) => this.goal.set(g)).catch(() => undefined).finally(() => this.goalLoaded.set(true));
  }

  /** kcal del día (si hay algo desconocido es un mínimo; el total completo se ve más abajo). */
  protected eaten(): number {
    const e = this.diary()?.totals.nutrients['energyKcal'];
    return Math.round(e?.value ?? 0);
  }
  protected kcalText(): string { return formatValue(this.diary()!.totals, 'energyKcal', 'kcal'); }
  protected energy(t: Totals): string { return hasFigures(t) ? formatValue(t, 'energyKcal', 'kcal') : 'Sin cifras'; }
  protected foods(e: DiaryEntry): string { return e.items.map((i) => i.displayName).join(', '); }
  protected litres(ml: number): string { return `${dec(ml / 1000)} l`; }
  /** Texto neutro: ni «te has pasado» ni colores de alarma; es solo una referencia. */
  protected remainingText(target: number): string {
    const left = target - this.eaten();
    return left >= 0 ? `Tu referencia es ≈ ${dec(target)} kcal: quedan unas ${dec(left)}.` : `Tu referencia es ≈ ${dec(target)} kcal. Es orientativa, no hay nada que compensar.`;
  }

  protected ideaText(i: DinnerIdea): string { return i.items.map((x) => `${x.name} ${x.grams} g`).join(', '); }

  protected async addIdea(i: DinnerIdea): Promise<void> {
    this.dinnerBusy.set(true);
    try {
      await this.api.createEntry({ id: newUuid(), date: this.date(), mealSlot: 'DINNER', items: i.items.map((x) => ({ variantId: x.variantId, quantity: x.grams, unitCode: 'G' })) });
      this.sheet.set(null); this.ui.ok('Apuntado en la cena.');
      await this.load();
    } catch (e) { this.ui.error(errorMessage(e)); } finally { this.dinnerBusy.set(false); }
  }

  protected async addWater(ml: number): Promise<void> {
    this.waterBusy.set(true);
    try { this.water.set(await this.api.addWater(this.date(), ml)); } catch (e) { this.error.set(errorMessage(e)); } finally { this.waterBusy.set(false); }
  }

  protected async undoWater(): Promise<void> {
    const last = this.water()?.intakes.at(-1);
    if (!last) return;
    this.waterBusy.set(true);
    try { await this.api.undoWater(last.id); this.water.set(await this.api.water(this.date())); } catch (e) { this.error.set(errorMessage(e)); } finally { this.waterBusy.set(false); }
  }

  protected openStats(): void { this.sheet.set('evolucion'); void this.fetchStats(); }
  protected jump(d: string): void { this.sheet.set(null); this.date.set(d); void this.load(); }
  protected setRange(n: number): void { this.range.set(n); void this.fetchStats(); }
  private async fetchStats(): Promise<void> {
    try { this.stats.set(await this.api.mealStats(shiftDate(this.date(), -(this.range() - 1)), this.date())); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected macro(k: 'proteinG' | 'carbsG' | 'fatG' | 'fiberG'): string {
    const v = this.diary()?.totals.nutrients[k]?.value;
    return v === null || v === undefined ? '—' : String(Math.round(v));
  }
  protected avg(k: 'proteinG' | 'carbsG' | 'fatG'): string {
    const v = (this.stats()?.days ?? []).map((d) => d[k]).filter((x): x is number => x !== null);
    return v.length ? String(Math.round(v.reduce((a, b) => a + b, 0) / v.length)) : '—';
  }
  protected openMeal(e: DiaryEntry): void { this.meal.set(e); this.sheet.set('comida'); }
  protected async favorite(): Promise<void> {
    this.busy.set(true);
    try { await this.api.raw('POST', '/meals/favorites', { entryId: this.meal()!.id, name: this.favName().trim() }); this.sheet.set(null); this.ui.ok('Guardada en tus favoritas.'); } catch (err) { this.ui.error(errorMessage(err)); } finally { this.busy.set(false); }
  }
  protected async repeat(r: RecentMeal, slot: string): Promise<void> {
    this.busy.set(true);
    try {
      const { id } = await this.api.repeatMeal(r.id, this.date(), slot);
      await this.load();
      this.ui.ok(`${SLOT_NAMES[slot]}: apuntado.`, () => { void this.api.deleteEntry(id).then(() => this.load(), (e) => this.ui.error(errorMessage(e))); });
    } catch (e) { this.ui.error(errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected async loadDinner(): Promise<void> {
    this.sheet.set('cena'); this.dinner.set(null);
    try { this.dinner.set(await this.api.dinner(this.date())); } catch (e) { this.sheet.set(null); this.ui.error(errorMessage(e)); }
  }

  protected unitName(code: string | null, qty: number | null): string { return unitLabel(this.units, code, qty); }

  protected title(): string {
    const [y, m, d] = this.date().split('-').map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long' });
    const cap = label.charAt(0).toUpperCase() + label.slice(1);
    return cap;
  }

  protected slotName(e: DiaryEntry): string { return SLOT_NAMES[e.mealSlot] ?? e.mealSlot; }

  protected go(days: number): void { this.date.set(shiftDate(this.date(), days)); void this.load(); }

  protected pick(ev: Event): void {
    const v = (ev.target as HTMLInputElement).value;
    if (v) { this.date.set(v); void this.load(); }
  }

  private async load(): Promise<void> {
    this.error.set('');
    const date = this.date();
    if (this.diary()?.date !== date) this.diary.set(null);
    this.api.raw<{ effective: { proteinG: number | null; carbsG: number | null; fatG: number | null } }>('GET', '/nutrition/targets').then((t) => this.tg.set(t)).catch(() => undefined);
    this.api.water(date).then((w) => { if (date === this.date()) this.water.set(w); }).catch(() => this.water.set(null));
    try { const d = await this.api.diary(date); if (date === this.date()) this.diary.set(d); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected async remove(e: DiaryEntry): Promise<void> {
    if (!await this.ui.confirm(`¿Borrar «${this.slotName(e)}» de este día?`)) return;
    try { await this.api.deleteEntry(e.id); this.sheet.set(null); this.ui.ok('Comida borrada.'); await this.load(); } catch (err) { this.error.set(errorMessage(err)); }
  }
}
