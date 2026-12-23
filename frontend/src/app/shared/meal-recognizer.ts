import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { shrinkImage } from '../core/image';
import { DraftItem, ProposalRow, measureText, rowsFromProposal, rowsToDraft, withFood, withGrams } from '../core/recognize';
import { RecognitionStatus } from '../core/models';
import { ICONS } from '../core/icons';
import { Fiona } from './fiona';
import { Icon } from './icon';

/**
 * «¿Qué has comido?»: la persona escribe o hace una foto, la app PROPONE alimentos de su catálogo con cantidades y ella
 * corrige y confirma. Al pulsar «Registrar comida» los guarda directamente (el motor calcula los nutrientes en el servidor).
 */
@Component({
  selector: 'app-meal-recognizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon],
  template: `
    @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
    @if (!proposed()) {
      @if (busy()) { <div class="empty" role="status"><app-fiona pose="thinking" [size]="140" /><p><strong>Pensando…</strong></p></div> }
      @else {
        @if (file(); as f) { <div class="tip"><app-icon [d]="icons.image" /><div><strong>Foto lista</strong><br />{{ f.name }}</div><button type="button" class="link" (click)="file.set(null)">Quitar foto</button></div> }
        @else if (status()?.available) {
          <div class="photo-pick">
            <label class="pick"><app-icon [d]="icons.camera" /><span>Hacer foto</span><input type="file" accept="image/*" capture="environment" aria-label="Hacer foto del plato" (change)="onFile($event)" /></label>
            <label class="pick alt"><app-icon [d]="icons.image" /><span>Galería</span><input type="file" accept="image/*" aria-label="Elegir foto de la galería" (change)="onFile($event)" /></label>
          </div>
        }
        <label class="field"><span>{{ file() ? 'Añade algún detalle (opcional)' : status()?.available ? 'O escríbelo' : 'Escríbelo como te salga' }}</span>
          <textarea rows="2" maxlength="500" autocomplete="off" [value]="text()" (input)="text.set($any($event.target).value)" placeholder="Guisantes con jamón y un yogur"></textarea></label>
        @if (status(); as s) {
          @if (s.available && !s.consent) {
            <div class="sends"><strong>Antes de usar la IA</strong><p>Tu texto o tu foto se envían a Google (Gemini) para interpretarlos; en el nivel gratuito puede usarlos para mejorar sus productos. FITona no guarda la foto. Sin permiso, el texto se interpreta aquí con tu catálogo.</p>
              <button type="button" class="btn" (click)="setConsent(true)">Doy mi permiso</button></div>
          }
        }
        <button type="button" class="btn primary big" [disabled]="!canSend()" (click)="interpret()">Proponer alimentos</button>
        @if (status()?.available && status()?.consent) { <button type="button" class="link" (click)="setConsent(false)">Retirar el permiso de IA</button> }
      }
    } @else {
      <h2>¿Es esto?</h2>
      <p class="muted">{{ source() === 'AI' ? 'Las cantidades las ha calculado la IA a ojo: revísalas.' : 'Lo que no sé lo dejo en blanco.' }}</p>
      @if (rows().length === 0) { <div class="empty"><p>No he reconocido ningún alimento. Prueba a escribirlo de otra forma.</p></div> }
      <ul class="proposal" aria-live="polite">
        @for (r of rows(); track $index) {
          <li class="proposal-row">
            <div class="between">
              <strong>{{ r.name }}</strong>
              <button type="button" class="round" (click)="remove($index)" [attr.aria-label]="'Quitar ' + r.name"><app-icon [d]="icons.close" /></button>
            </div>
            <div class="food-line">
              <select [attr.aria-label]="'Alimento para ' + r.name" (change)="setFood($index, $any($event.target).value)">
                @for (c of r.candidates; track c.variantId) { <option [value]="c.variantId" [selected]="c.variantId === r.variantId">{{ c.icon || '🍽️' }} {{ c.displayName }}</option> }
                <option value="" [selected]="r.variantId === null">Apuntar sin cifras</option>
              </select>
              @if (r.variantId !== null) { <label class="grams"><input type="text" inputmode="decimal" [attr.aria-label]="'Gramos de ' + r.name" placeholder="?" [value]="r.grams" (input)="setGrams($index, $any($event.target).value)" /><span>g</span></label> }
            </div>
            <p class="small muted"><span class="badge" [class.estimated]="r.status === 'ESTIMATED'" [class.unknown]="r.status === 'UNKNOWN'">{{ statusLabel(r) }}</span>
              @if (r.quantity && r.unitCode) { Has dicho {{ measure(r) }}. }
              @if (r.candidates.length === 0) { No está en tu catálogo. } @else if (r.variantId !== null && r.status === 'UNKNOWN') { Pon tú los gramos. }</p>
          </li>
        }
      </ul>
      <button type="button" class="btn primary big" [disabled]="rows().length === 0 || busy()" (click)="accept()">{{ busy() ? 'Guardando…' : 'Registrar comida' }}</button>
      <button type="button" class="link" (click)="discard()">Empezar de nuevo</button>
    }
  `,
})
export class MealRecognizer implements OnInit {
  /** Guarda los elementos confirmados (la página decide cuándo y dónde). Debe lanzar si el servidor no confirma. */
  readonly register = input.required<(items: DraftItem[]) => Promise<void>>();
  /** Texto con el que arranca el campo (p. ej. el alimento desde el que se llegó). */
  readonly initialText = input('');

  private readonly api = inject(Api);
  protected readonly icons = ICONS;

  protected readonly status = signal<RecognitionStatus | null>(null);
  protected readonly text = signal('');
  protected readonly file = signal<File | null>(null);
  protected readonly busy = signal(false);
  protected readonly error = signal('');
  protected readonly proposed = signal(false);
  protected readonly source = signal<'AI' | 'LOCAL'>('LOCAL');
  protected readonly rows = signal<ProposalRow[]>([]);

  protected readonly canPhoto = computed(() => !!this.status()?.available && !!this.status()?.consent);
  protected readonly canSend = computed(() => (this.file() ? this.canPhoto() : this.text().trim() !== ''));

  constructor() {
    // El texto inicial puede llegar después (se carga la ficha del alimento): solo se aplica si la persona aún no ha escrito.
    effect(() => { const t = this.initialText(); if (t && !untracked(() => this.text())) this.text.set(t); });
  }

  async ngOnInit(): Promise<void> {
    try { this.status.set(await this.api.recognitionStatus()); } catch { /* sin estado: solo texto local */ }
  }

  protected onFile(e: Event): void {
    const input = e.target as HTMLInputElement;
    this.file.set(input.files?.[0] ?? null);
    input.value = '';
  }

  protected async setConsent(grant: boolean): Promise<void> {
    this.busy.set(true);
    this.error.set('');
    try {
      this.status.set(await this.api.setRecognitionConsent(grant));
      if (!grant) this.file.set(null);
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected async interpret(): Promise<void> {
    this.error.set('');
    this.busy.set(true);
    try {
      const body: { text?: string; image?: string; mimeType?: string } = {};
      const t = this.text().trim();
      if (t) body.text = t;
      const f = this.file();
      if (f) {
        try {
          const img = await shrinkImage(f);
          body.image = img.data;
          body.mimeType = img.mimeType;
        } catch {
          this.error.set('No he podido leer esa foto. Prueba con otra.');
          return;
        }
      }
      const res = await this.api.recognize(body);
      this.source.set(res.source);
      this.rows.set(rowsFromProposal(res));
      this.proposed.set(true);
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected setFood(i: number, value: string): void {
    this.rows.update((r) => r.map((row, idx) => (idx === i ? withFood(row, value === '' ? null : Number(value)) : row)));
  }

  protected setGrams(i: number, value: string): void {
    this.rows.update((r) => r.map((row, idx) => (idx === i ? withGrams(row, value) : row)));
  }

  protected remove(i: number): void {
    this.rows.update((r) => r.filter((_, idx) => idx !== i));
  }

  protected async accept(): Promise<void> {
    if (this.busy()) return; // evita duplicados por pulsaciones repetidas
    const { items, error } = rowsToDraft(this.rows());
    if (error) { this.error.set(error); return; }
    this.error.set('');
    this.busy.set(true);
    try { await this.register()(items); } catch (e) { this.error.set(e instanceof Error ? e.message : errorMessage(e)); } finally { this.busy.set(false); }
  }

  protected discard(): void {
    this.rows.set([]);
    this.proposed.set(false);
    this.text.set('');
    this.file.set(null);
    this.error.set('');
  }

  protected statusLabel(r: ProposalRow): string {
    return r.variantId === null ? 'Sin cifras' : r.status === 'CONFIRMED' ? 'Gramos tuyos' : r.status === 'ESTIMATED' ? 'Estimado, revísalo' : 'Falta la cantidad';
  }

  protected measure(r: ProposalRow): string {
    return measureText(r.quantity ?? 0, r.unitCode ?? '');
  }
}
