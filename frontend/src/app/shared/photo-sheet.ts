import { ChangeDetectionStrategy, Component, OnInit, computed, inject, input, output, signal } from '@angular/core';
import { Api, errorMessage } from '../core/api';
import { count } from '../core/format';
import { ICONS } from '../core/icons';
import { shrinkImage } from '../core/image';
import { PHOTO, PhotoField, PhotoKind, PhotoReading, Values, problemOf, toValues } from '../core/photo';
import { Ui } from '../core/ui';
import { Fiona } from './fiona';
import { Icon } from './icon';
import { Sheet } from './sheet';

interface Shot { mimeType: string; data: string; name: string }
interface Row { id: number; v: Values; doubtful: string[]; on: boolean; checked: boolean; error: string; note: string }
const MAX_SHOTS = 4;
const MAX_PDF = 3_000_000;

/**
 * Lectura de fotos común a todos los módulos: elegir imágenes → saber qué se envía → leer → revisar y corregir → guardar.
 * No guarda nada por su cuenta: cada módulo pasa `save` (cómo se guarda un elemento) y, si quiere, `warn` (aviso, p. ej. duplicado).
 */
@Component({
  selector: 'app-photo-sheet',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon, Sheet],
  template: `
    <app-sheet [heading]="rows() ? 'Revisa lo que he leído' : cfg().title" (closed)="closed.emit()">
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (rows(); as list) {
        <p class="muted">Todavía no se ha guardado nada. Corrige lo que haga falta; lo que no se leía está vacío.</p>
        @for (r of list; track r.id; let i = $index) {
          <article class="read" [class.off]="!r.on" [attr.aria-label]="cfg().one + ' ' + (i + 1)">
            @if (list.length > 1 || r.note) {
              <label class="check"><input type="checkbox" [checked]="r.on" (change)="patch(r, { on: !r.on })" /> <strong>{{ r.v['title'] || r.v['name'] || cfg().one + ' ' + (i + 1) }}</strong></label>
            }
            @if (r.note) { <p class="warn">{{ r.note }}</p> }
            @if (r.on) {
              <div class="read-fields">
                @for (f of visible(r); track f.key) {
                  <label class="field" [class.wide]="f.type === 'long' || f.key === 'title' || f.key === 'name'"><span>{{ f.label }}@if (r.doubtful.includes(f.key)) { <em>compruébalo</em> }</span>
                    @switch (f.type) {
                      @case ('select') {
                        <select [attr.aria-label]="f.label" (change)="set(r, f.key, $any($event.target).value)"><option value="">{{ f.required ? 'Elige…' : 'Sin indicar' }}</option>
                          @for (o of options()[f.key] ?? f.options ?? []; track o[0]) { <option [value]="o[0]" [selected]="o[0] === r.v[f.key]">{{ o[1] }}</option> }</select>
                      }
                      @case ('long') { <textarea rows="3" maxlength="1000" [attr.aria-label]="f.label" [value]="r.v[f.key]" (input)="set(r, f.key, $any($event.target).value)"></textarea> }
                      @default {
                        <input [type]="f.type === 'date' || f.type === 'time' ? f.type : 'text'" [attr.inputmode]="f.type === 'num' ? 'decimal' : null" maxlength="160" [attr.aria-label]="f.label"
                          [value]="r.v[f.key]" (input)="set(r, f.key, $any($event.target).value)" [placeholder]="f.type === 'num' || f.type === 'text' ? 'No se lee' : ''" />
                      }
                    }</label>
                }
              </div>
              @if (cfg().check; as c) { <label class="check"><input type="checkbox" [checked]="r.checked" (change)="patch(r, { checked: !r.checked })" /> <span>{{ c }}</span></label> }
              @if (r.error) { <p class="error" role="alert">{{ r.error }}</p> }
            }
          </article>
        }
        <button type="button" class="link" (click)="rows.set(null)">Probar con otra foto</button>
      } @else if (reading()) {
        <div class="empty" role="status"><app-fiona pose="thinking" [size]="150" /><p><strong>Leyendo…</strong></p><p class="muted">Suele tardar unos segundos.</p></div>
      } @else if (status() === null) { <div class="skeleton" aria-label="Cargando"></div> }
      @else if (!status()!.available) {
        <div class="empty"><app-fiona pose="resting" [size]="120" /><p>La lectura de fotos no está activada en este servidor. Puedes escribirlo a mano.</p></div>
      } @else {
        <p>{{ cfg().ask }}</p>
        @if (shots().length) {
          <ul class="shots">
            @for (s of shots(); track $index; let i = $index) {
              <li>@if (s.mimeType === 'application/pdf') { <span class="pdf"><app-icon [d]="icons.file" />{{ s.name }}</span> } @else { <img [src]="'data:' + s.mimeType + ';base64,' + s.data" [alt]="'Foto ' + (i + 1)" /> }
                <button type="button" class="round" (click)="remove(i)" [attr.aria-label]="'Quitar foto ' + (i + 1)"><app-icon [d]="icons.close" /></button></li>
            }
          </ul>
        }
        @if (shots().length < max) {
          <label class="pick" [class.small]="shots().length"><app-icon [d]="icons.camera" /><span>{{ preparing() ? 'Preparando…' : shots().length ? 'Añadir otra' : 'Hacer o elegir fotos' }}</span>
            <input type="file" multiple [accept]="cfg().pdf ? 'image/*,application/pdf' : 'image/*'" aria-label="Elegir fotos" [disabled]="preparing()" (change)="add($event)" /></label>
        }
        <div class="sends"><strong>Qué se envía</strong>
          <p>Las imágenes viajan a Google (Gemini) para leerlas, con {{ cfg().sends }}. FITona no guarda las fotos. Google las trata según sus condiciones de la API.</p>
          @if (!status()!.consent) { <label class="check"><input type="checkbox" [checked]="agree()" (change)="agree.set($any($event.target).checked)" /> <span>Doy permiso para enviar este tipo de imágenes</span></label> }
          @else { <button type="button" class="link" (click)="withdraw()">Retirar mi permiso</button> }
        </div>
      }
      <div sheet-foot>
        @if (rows()) { <button type="button" class="btn primary" [disabled]="busy() || !chosen()" (click)="saveAll()">{{ busy() ? 'Guardando…' : chosen() ? cfg().action ?? 'Guardar ' + count(chosen(), cfg().one, cfg().many) : 'Nada elegido' }}</button> }
        @else if (status()?.available && !reading()) { <button type="button" class="btn primary" [disabled]="!shots().length || preparing() || (!status()!.consent && !agree())" (click)="read()">Enviar y leer</button> }
        @else if (status() && !reading()) { <button type="button" class="btn primary" (click)="closed.emit()">Entendido</button> }
      </div>
    </app-sheet>
  `,
})
export class PhotoSheet implements OnInit {
  readonly kind = input.required<PhotoKind>();
  /** Opciones que dependen de los datos de la persona (sus cuentas, sus proyectos…). */
  readonly options = input<Record<string, [string, string][]>>({});
  readonly save = input.required<(v: Values) => Promise<unknown>>();
  readonly warn = input<(v: Values) => string>(() => '');
  /** Completa lo leído con lo que ya sabe la aplicación (p. ej. la categoría habitual de un comercio). */
  readonly fill = input<(v: Values) => Values>((v) => v);
  readonly closed = output<void>();
  /** Se ha guardado al menos un elemento. */
  readonly saved = output<void>();

  private readonly api = inject(Api);
  private readonly ui = inject(Ui);
  protected readonly icons = ICONS; protected readonly max = MAX_SHOTS; protected readonly count = count;
  protected readonly cfg = computed(() => PHOTO[this.kind()]);
  protected readonly status = signal<{ available: boolean; consent: boolean } | null>(null);
  protected readonly shots = signal<Shot[]>([]); protected readonly rows = signal<Row[] | null>(null);
  protected readonly agree = signal(false); protected readonly preparing = signal(false); protected readonly reading = signal(false); protected readonly busy = signal(false); protected readonly error = signal('');
  protected readonly chosen = computed(() => this.rows()?.filter((r) => r.on).length ?? 0);
  private path(): string { return `/photos/${this.kind().toLowerCase()}`; }

  async ngOnInit(): Promise<void> {
    try { this.status.set(await this.api.raw('GET', this.path() + '/status')); } catch (e) { this.error.set(errorMessage(e)); }
  }
  protected visible(r: Row): PhotoField[] { return this.cfg().fields.filter((f) => (!f.show || f.show(r.v)) && (!f.options || f.options.length > 0 || (this.options()[f.key]?.length ?? 0) > 0)); }

  protected async add(ev: Event): Promise<void> {
    const el = ev.target as HTMLInputElement;
    const files = [...(el.files ?? [])];
    el.value = '';
    this.error.set(files.length + this.shots().length > MAX_SHOTS ? `Caben ${MAX_SHOTS} fotos cada vez: me quedo con las primeras.` : '');
    this.preparing.set(true);
    for (const f of files.slice(0, MAX_SHOTS - this.shots().length)) {
      try {
        if (f.type === 'application/pdf') {
          if (f.size > MAX_PDF) { this.error.set('El PDF pesa más de 3 MB. Haz una captura de la página que te interese.'); continue; }
          const url = await new Promise<string>((ok, bad) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => bad(r.error); r.readAsDataURL(f); });
          this.shots.update((s) => [...s, { mimeType: f.type, data: url.split(',')[1] ?? '', name: f.name }]);
        } else {
          // 2000 px: una captura del iPhone sigue siendo legible y pesa unos cientos de KB. Redibujarla quita además la ubicación de la foto.
          const img = await shrinkImage(f, 2000);
          this.shots.update((s) => [...s, { ...img, name: f.name }]);
        }
      } catch { this.error.set('No he podido abrir una de las imágenes. Prueba con una captura o una foto en JPG o PNG.'); }
    }
    this.preparing.set(false);
  }
  protected remove(i: number): void { this.shots.update((s) => s.filter((_, x) => x !== i)); }
  protected async withdraw(): Promise<void> {
    try { this.status.set(await this.api.raw('DELETE', this.path() + '/consent')); this.agree.set(false); } catch (e) { this.error.set(errorMessage(e)); }
  }

  protected async read(): Promise<void> {
    this.error.set(''); this.reading.set(true);
    try {
      if (!this.status()!.consent) this.status.set(await this.api.raw('POST', this.path() + '/consent'));
      const r = await this.api.raw<PhotoReading>('POST', this.path(), { images: this.shots().map(({ data, mimeType }) => ({ data, mimeType })) });
      if (!r.items.length) { this.error.set('No he podido leer datos claros en esa imagen. Prueba con otra más nítida o escríbelo a mano.'); return; }
      this.rows.set(r.items.map((it, id) => {
        const v = this.fill()(toValues(this.kind(), it)); const note = this.warn()(v);
        return { id, v, doubtful: it.doubtful, on: !note, checked: false, error: '', note };
      }));
    } catch (e) { this.error.set(errorMessage(e)); } finally { this.reading.set(false); }
  }
  protected patch(r: Row, p: Partial<Row>): void { this.rows.update((l) => l!.map((x) => (x.id === r.id ? { ...x, ...p } : x))); }
  protected set(r: Row, k: string, val: string): void {
    const v = { ...r.v, [k]: val };
    // Si se corrigen los datos hay que volver a confirmar que se han comprobado.
    this.patch(r, { v, error: '', checked: false, note: this.warn()(v) });
  }

  protected async saveAll(): Promise<void> {
    let bad = 0;
    for (const r of this.rows()!) {
      const error = !r.on ? '' : problemOf(this.kind(), r.v) ?? (this.cfg().check && !r.checked ? 'Marca la casilla cuando lo hayas comprobado.' : '');
      if (error) bad++;
      this.patch(r, { error });
    }
    if (bad) { this.error.set(bad === 1 ? 'Hay un dato por revisar.' : `Hay ${bad} elementos por revisar.`); return; }
    this.busy.set(true); this.error.set('');
    let done = 0;
    for (const r of this.rows()!.filter((x) => x.on)) {
      try { await this.save()(r.v); done++; this.rows.update((l) => l!.filter((x) => x.id !== r.id)); } catch (e) { this.patch(r, { error: errorMessage(e) }); }
    }
    this.busy.set(false);
    if (done) this.saved.emit();
    if (this.chosen()) { this.error.set('Algún elemento no se ha guardado. El resto sí.'); return; }
    this.ui.ok(this.cfg().action ? 'Valores copiados. Revísalos y guarda.' : `${done === 1 ? 'Guardado' : 'Guardados'}: ${count(done, this.cfg().one, this.cfg().many)}`);
    this.closed.emit();
  }
}
