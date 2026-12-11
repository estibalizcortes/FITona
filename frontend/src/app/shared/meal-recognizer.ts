import { ChangeDetectionStrategy, Component, OnInit, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { shrinkImage } from '../core/image';
import { DraftItem, ProposalRow, measureText, rowsFromProposal, rowsToDraft, withFood, withGrams } from '../core/recognize';
import { RecognitionStatus } from '../core/models';

/**
 * «¿Qué has comido?»: la persona escribe o hace una foto, la app PROPONE alimentos de su catálogo con cantidades y ella
 * corrige y confirma. Al pulsar «Registrar comida» los guarda directamente (el motor calcula los nutrientes en el servidor).
 */
@Component({
  selector: 'app-meal-recognizer',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <article class="card recognizer">
      <h2><span aria-hidden="true">✨</span> ¿Qué has comido?</h2>
      <p class="muted small">Cuéntalo o haz una foto del plato: te propongo los alimentos y tú ajustas y confirmas.</p>

      <label class="field">
        <span>Escríbelo</span>
        <input type="text" maxlength="500" autocomplete="off" [value]="text()" (input)="text.set($any($event.target).value)"
               placeholder="p. ej. guisantes con taquitos de jamón" />
      </label>

      <div class="photo-pick">
        <label class="btn photo-btn" [class.off]="!canPhoto()">
          <span aria-hidden="true">📷</span><span>Hacer foto</span>
          <input type="file" accept="image/*" capture="environment" aria-label="Hacer foto del plato" [disabled]="!canPhoto()" (change)="onFile($event)" />
        </label>
        <label class="btn photo-btn" [class.off]="!canPhoto()">
          <span aria-hidden="true">🖼️</span><span>Elegir de la galería</span>
          <input type="file" accept="image/*" aria-label="Elegir foto de la galería" [disabled]="!canPhoto()" (change)="onFile($event)" />
        </label>
        @if (file()) { <span class="muted small">{{ file()?.name }}</span> <button type="button" class="link" (click)="file.set(null)">Quitar foto</button> }
      </div>
      @if (!canPhoto() && status()) {
        <p class="muted small" role="note">{{ status()?.available ? 'Para usar fotos, da primero tu permiso más abajo.' : 'Fotos desactivadas: falta configurar la clave de IA en el servidor.' }}</p>
      }

      @if (status(); as s) {
        @if (!s.available) {
          <p class="muted small">Las fotos no están activadas en este servidor. El texto se interpreta con tu catálogo, sin inventar calorías.</p>
        } @else if (!s.consent) {
          <div class="consent-box">
            <p class="small"><strong>Permiso para usar IA.</strong> Para interpretar tu texto o tu foto, FITona los envía a Google
              (Gemini, nivel gratuito), que puede usarlos para mejorar sus productos. FITona no guarda la foto. Puedes retirar el permiso cuando quieras.</p>
            <button type="button" class="btn" [disabled]="busy()" (click)="setConsent(true)">Doy mi permiso</button>
          </div>
        } @else {
          <p class="muted small">IA activada para tus fotos y textos.
            <button type="button" class="link" [disabled]="busy()" (click)="setConsent(false)">Retirar permiso</button></p>
        }
      }

      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }

      <button type="button" class="btn primary big" [disabled]="busy() || !canSend()" (click)="interpret()">
        {{ busy() ? 'Pensando…' : 'Proponer alimentos' }}
      </button>

      @if (proposed()) {
        <h3>Propuesta</h3>
        @if (source() === 'AI') {
          <p class="warn small" role="note">Las cantidades las ha estimado la IA a ojo: revísalas, pueden fallar.</p>
        } @else {
          <p class="muted small">Interpretado sin IA. Las medidas caseras («2 cucharadas») se convierten con las medidas de tu catálogo; lo que no sé lo dejo en blanco.</p>
        }
        <p class="muted small" role="note"><strong>Confirmado</strong> = gramos que has escrito · <strong>Estimado</strong> = aproximado, revísalo · <strong>Desconocido</strong> = falta la cantidad.</p>
        @if (rows().length === 0) {
          <p class="muted">No he reconocido ningún alimento. Escríbelo de otra forma o búscalo más abajo.</p>
        }
        <ul class="proposal" aria-live="polite">
          @for (r of rows(); track $index) {
            <li class="proposal-row">
              <div class="between">
                <strong>{{ r.name }}</strong>
                <span class="badge" [class.estimated]="r.status === 'ESTIMATED'" [class.unknown]="r.status === 'UNKNOWN'">{{ statusLabel(r) }}</span>
                <button type="button" class="link danger" (click)="remove($index)" [attr.aria-label]="'Quitar ' + r.name">Quitar</button>
              </div>
              <div class="row">
                <label class="field">
                  <span>Alimento</span>
                  <select [attr.aria-label]="'Alimento para ' + r.name" (change)="setFood($index, $any($event.target).value)">
                    @for (c of r.candidates; track c.variantId) {
                      <option [value]="c.variantId" [selected]="c.variantId === r.variantId">{{ c.icon || '🍽️' }} {{ c.displayName }}</option>
                    }
                    <option value="" [selected]="r.variantId === null">Apuntar sin cifras</option>
                  </select>
                </label>
                @if (r.variantId !== null) {
                  <label class="field">
                    <span>Gramos{{ r.status === 'ESTIMATED' ? ' (estimados)' : '' }}</span>
                    <input type="text" inputmode="decimal" [attr.aria-label]="'Gramos de ' + r.name" [value]="r.grams"
                           (input)="setGrams($index, $any($event.target).value)" />
                  </label>
                }
              </div>
              @if (r.quantity && r.unitCode) {
                <p class="muted small">Dicho: {{ measure(r) }}{{ r.status === 'UNKNOWN' ? ' · este alimento no tiene esa medida en el catálogo: pon tú los gramos.' : '' }}</p>
              }
              @if (r.candidates.length === 0) {
                <p class="muted small">No está en tu catálogo: se apuntará sin cifras (también puedes buscarlo o crearlo más abajo).</p>
              }
            </li>
          }
        </ul>
        <div class="actions">
          <button type="button" class="btn primary" [disabled]="rows().length === 0 || busy()" (click)="accept()">{{ busy() ? 'Guardando…' : 'Registrar comida' }}</button>
          <button type="button" class="btn" (click)="discard()">Descartar</button>
        </div>
      }
    </article>
  `,
})
export class MealRecognizer implements OnInit {
  /** Guarda los elementos confirmados (la página decide cuándo y dónde). Debe lanzar si el servidor no confirma. */
  readonly register = input.required<(items: DraftItem[]) => Promise<void>>();
  /** Texto con el que arranca el campo (p. ej. el alimento desde el que se llegó). */
  readonly initialText = input('');

  private readonly api = inject(Api);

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
    return r.variantId === null ? 'Sin cifras' : r.status === 'CONFIRMED' ? 'Confirmado' : r.status === 'ESTIMATED' ? 'Estimado' : 'Desconocido';
  }

  protected measure(r: ProposalRow): string {
    return measureText(r.quantity ?? 0, r.unitCode ?? '');
  }
}
