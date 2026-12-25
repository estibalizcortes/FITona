import { ChangeDetectionStrategy, Component, OnDestroy, OnInit, computed, inject, input, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Api, errorMessage } from '../core/api';
import { shortDate } from '../core/format';
import { ICONS } from '../core/icons';
import { CATEGORIES, Card, Category, Fact, Found, Idea, PLATFORMS, ReadState, WORK_TYPES, Work, categoryOf, fromLines, hasContent, isPending, minuteLink, originOf, recovered, toLines, toRecipe } from '../core/ideas';
import { shrinkImage } from '../core/image';
import { eur } from '../core/money';
import { Ui } from '../core/ui';
import { Fiona } from '../shared/fiona';
import { Icon } from '../shared/icon';
import { Sheet } from '../shared/sheet';

interface Shot { mimeType: string; data: string }
interface Draft { title: string; author: string; category: Category | ''; summary: string; servings: string; items: string; steps: string; points: string; works: Work[] }
const MAX_SHOTS = 4, MAX_VIDEO = 80_000_000, PART = 2_000_000;

/** Ficha de una inspiración: lo que se sabe y de dónde sale, lo que falta y cómo completarlo. */
@Component({
  selector: 'app-idea-page',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Fiona, Icon, RouterLink, Sheet],
  template: `
    <section class="idea-page">
      <a class="link back-link" routerLink="/inspiracion"><app-icon [d]="icons.back" /> Inspiración</a>
      @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
      @if (idea(); as i) {
        <div class="idea-cover" [attr.data-cat]="i.category">@if (i.cover) { <img [src]="'data:image/jpeg;base64,' + i.cover" alt="" /> } @else { <span aria-hidden="true">{{ cat().icon }}</span> }</div>
        <h1>{{ i.title }}</h1>
        <p class="muted">{{ cat().name }} · {{ platforms[i.platform] }}{{ i.author ? ' · ' + i.author : '' }}</p>
        <div class="actions">
          @if (i.url) { <a class="btn" [href]="i.url" target="_blank" rel="noopener noreferrer">Ver original</a> }
          @if (i.category === 'RECIPE' && i.card.items.length) { <button type="button" class="btn" (click)="cook(i)">Pasar a Recetas</button> }
          <span class="idea-tools"><button type="button" class="round" (click)="edit(i)" aria-label="Editar la ficha"><app-icon [d]="icons.pen" /></button>
          <button type="button" class="round" (click)="remove(i)" aria-label="Borrar"><app-icon [d]="icons.trash" /></button></span>
        </div>

        @switch (state().status) {
          @case ('WORKING') { <div class="tip" role="status"><app-fiona pose="thinking" [size]="84" /><div><strong>{{ progress() || 'Leyendo…' }}</strong><br />{{ progress() ? 'No cierres la app hasta que termine de subir.' : 'Un vídeo puede tardar un par de minutos. Puedes salir y volver.' }}</div></div> }
          @case ('DONE') { <div class="tip"><app-fiona pose="greeting" [size]="84" /><div><strong>Ya lo he leído</strong><br />Revísalo antes de guardarlo. <button type="button" class="btn" (click)="review()">Revisar</button></div></div> }
          @case ('ERROR') { <p class="warn" role="alert">{{ state().error }}</p> }
        }

        @if (i.card.summary; as s) { <article class="card"><p>{{ s.text }}</p><small class="origin">{{ origin(s) }}</small></article> }
        @for (g of groups(); track g.name) {
          <article class="card"><h2>{{ g.name }}</h2>
            @if (g.name === cat().items && i.category === 'RECIPE') { <p>@if (i.card.servings; as s) { <strong>Raciones: {{ s.text }}</strong> <small class="origin">{{ origin(s) }}</small> } @else { <span class="muted">Raciones: no lo dice</span> }</p> }
            @if (g.ordered) { <ol class="idea-facts">@for (f of g.facts; track $index) { <li>{{ f.text }} @if (link(i, f.at); as l) { <a class="origin" [href]="l" target="_blank" rel="noopener noreferrer">{{ origin(f) }}</a> } @else { <small class="origin">{{ origin(f) }}</small> }</li> }</ol> }
            @else { <ul class="idea-facts">@for (f of g.facts; track $index) { <li>{{ f.text }} @if (link(i, f.at); as l) { <a class="origin" [href]="l" target="_blank" rel="noopener noreferrer">{{ origin(f) }}</a> } @else { <small class="origin">{{ origin(f) }}</small> }</li> }</ul> }
          </article>
        }
        @if (i.category === 'RECIPE' && hasContent(i.card) && !i.card.steps.length) { <p class="muted">Pasos: no los dice.</p> }

        @if (i.card.works.length) {
          <h2>Títulos</h2>
          @for (w of i.card.works; track $index; let n = $index) {
            <article class="card" [attr.aria-label]="w.title"><h3>{{ w.title }}</h3>
              <p class="muted">{{ typeName(w.type) }} · {{ w.creator || 'Autor: no lo dice' }}</p>
              @if (w.note) { <p>{{ w.note }}</p> }
              @if (link(i, w.at); as l) { <a class="origin" [href]="l" target="_blank" rel="noopener noreferrer">{{ origin(w) }}</a> } @else { <small class="origin">{{ origin(w) }}</small> }
              @if (w.found; as f) {
                <div class="found">@if (f.cover) { <img [src]="f.cover" alt="" /> }<span><strong>{{ f.title }}</strong>@if (f.info) { <br />{{ f.info }} }@if (f.price !== null) { <br />Libro electrónico: {{ eur(f.price) }} }
                  <a class="origin" [href]="f.url" target="_blank" rel="noopener noreferrer">Buscado fuera: {{ f.source }}, {{ shortDate(f.seenOn) }}</a></span></div>
              }
              <button type="button" class="link" (click)="look(n)">{{ w.found ? 'Buscar otra vez' : 'Buscar más datos' }}</button>
            </article>
          }
        }

        <article class="card"><h2>{{ hasContent(i.card) ? 'De dónde sale' : 'Qué he podido recuperar' }}</h2>
          <ul class="got">@for (r of got(); track r.name) { <li><span aria-hidden="true">{{ r.ok ? '✓' : '–' }}</span><span><strong>{{ r.name }}</strong><small>{{ r.text }}</small></span></li> } @empty { <li>{{ hasContent(i.card) ? 'Lo has escrito tú.' : 'Nada todavía: añade lo que tengas.' }}</li> }</ul>
          @if (state().status !== 'WORKING') { <button type="button" class="btn primary" (click)="openAdd(i)">{{ hasContent(i.card) ? 'Añadir más' : 'Completar' }}</button> }
          @if (pending() && state().status === 'NONE') { <button type="button" class="link" (click)="done(i)">Dejarla así</button> }
          @for (t of texts(); track t[0]) { <details><summary>{{ t[0] }}</summary><p class="raw-text">{{ t[1] }}</p></details> }
        </article>
      } @else if (!error()) { <div class="skeleton skel-card" aria-label="Cargando"></div> }
    </section>

    @switch (sheet()) {
      @case ('add') {
        <app-sheet heading="Completar la ficha" (closed)="sheet.set(null)">
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          @if (ai()?.available === false) { <p class="warn">La lectura con IA no está activada en este servidor. Puedes escribir la ficha a mano.</p> }
          @else {
            <p>Dame lo que tengas y preparo la ficha. Solo pondré lo que aparezca ahí.</p>
            @if (idea()!.platform === 'YOUTUBE' && idea()!.ref) { <label class="check"><input type="checkbox" [checked]="watch()" (change)="watch.set($any($event.target).checked)" /> <span>Ver el vídeo de YouTube</span></label> }
            @if (!watch()) {
              @if (video(); as v) { <p class="between"><span>🎞️ {{ v.name }}</span><button type="button" class="link" (click)="video.set(null)">Quitar</button></p> }
              @else { <label class="pick small"><app-icon [d]="icons.file" /><span>Subir el vídeo (hasta 80 MB)</span><input type="file" accept="video/*" aria-label="Elegir el vídeo" (change)="pickVideo($event)" /></label> }
            }
            @if (shots().length) { <ul class="shots">@for (s of shots(); track $index; let n = $index) { <li><img [src]="'data:' + s.mimeType + ';base64,' + s.data" [alt]="'Captura ' + (n + 1)" /><button type="button" class="round" (click)="dropShot(n)" [attr.aria-label]="'Quitar captura ' + (n + 1)"><app-icon [d]="icons.close" /></button></li> }</ul> }
            @if (shots().length < max) { <label class="pick small"><app-icon [d]="icons.image" /><span>{{ shots().length ? 'Añadir otra captura' : 'Añadir capturas' }}</span><input type="file" multiple accept="image/*" aria-label="Elegir capturas" (change)="pickShots($event)" /></label> }
            <label class="field"><span>Texto</span><textarea rows="5" maxlength="20000" placeholder="Pega la descripción, comentarios o lo que recuerdes" [value]="own()" (input)="own.set($any($event.target).value)"></textarea></label>
            <div class="sends"><strong>Qué se envía</strong>
              <p>Lo que elijas aquí y los textos ya recuperados viajan a Google (Gemini) para leerlos. Con su versión gratuita, Google puede usarlos para mejorar sus productos: no envíes nada privado. Los vídeos que subas se borran al terminar.</p>
              @if (ai()?.consent === false) { <label class="check"><input type="checkbox" [checked]="agree()" (change)="agree.set($any($event.target).checked)" /> <span>Doy permiso para enviarlo</span></label> }
            </div>
          }
          <button type="button" class="link" (click)="edit(idea()!)">Escribirla a mano</button>
          @if (ai()?.available) { <button sheet-foot type="button" class="btn primary" [disabled]="busy() || (!ai()!.consent && !agree())" (click)="read()">Leer y preparar la ficha</button> }
        </app-sheet>
      }
      @case ('edit') {
        <app-sheet [heading]="reviewing() ? 'Revisa lo que he leído' : 'Editar la ficha'" (closed)="sheet.set(null)">
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          @if (reviewing()) { <p class="muted">Todavía no se ha guardado nada. Corrige lo que haga falta: lo que cambies quedará como «Añadido por ti».</p> @if (state().proposal?.partial) { <p class="warn">El vídeo es muy largo: solo he visto los primeros 40 minutos.</p> } }
          <label class="field"><span>Título</span><input type="text" maxlength="200" [value]="form().title" (input)="set('title', $any($event.target).value)" /></label>
          <label class="field"><span>Categoría</span><select (change)="set('category', $any($event.target).value)"><option value="">Sin clasificar</option>@for (c of categories; track c.id) { <option [value]="c.id" [selected]="c.id === form().category">{{ c.name }}</option> }</select></label>
          <label class="field"><span>De quién es</span><input type="text" maxlength="120" placeholder="Si lo sabes" [value]="form().author" (input)="set('author', $any($event.target).value)" /></label>
          <label class="field"><span>Resumen</span><textarea rows="3" maxlength="600" [value]="form().summary" (input)="set('summary', $any($event.target).value)"></textarea></label>
          @if (form().category === 'RECIPE') { <label class="field"><span>Raciones</span><input type="text" inputmode="decimal" maxlength="6" placeholder="No lo dice" [value]="form().servings" (input)="set('servings', $any($event.target).value)" /></label> }
          <label class="field"><span>{{ formCat().items }} (uno por línea)</span><textarea rows="6" [value]="form().items" (input)="set('items', $any($event.target).value)"></textarea></label>
          <label class="field"><span>Pasos (uno por línea)</span><textarea rows="6" [value]="form().steps" (input)="set('steps', $any($event.target).value)"></textarea></label>
          <label class="field"><span>Ideas clave (una por línea)</span><textarea rows="4" [value]="form().points" (input)="set('points', $any($event.target).value)"></textarea></label>
          <h3>Libros, películas, series y anime</h3>
          @for (w of form().works; track $index; let n = $index) {
            <div class="card"><label class="field"><span>Título</span><input type="text" maxlength="200" [value]="w.title" (input)="setWork(n, { title: $any($event.target).value })" /></label>
              <div class="row"><label class="field"><span>Autor o director</span><input type="text" maxlength="160" placeholder="No lo dice" [value]="w.creator ?? ''" (input)="setWork(n, { creator: $any($event.target).value })" /></label>
                <label class="field"><span>Tipo</span><select (change)="setWork(n, { type: $any($event.target).value })">@for (t of types; track t[0]) { <option [value]="t[0]" [selected]="t[0] === w.type">{{ t[1] }}</option> }</select></label></div>
              <button type="button" class="link danger" (click)="dropWork(n)">Quitar</button></div>
          }
          <button type="button" class="btn" (click)="addWork()">Añadir un título</button>
          <button sheet-foot type="button" class="btn primary" [disabled]="busy()" (click)="save()">{{ busy() ? 'Guardando…' : 'Guardar' }}</button>
        </app-sheet>
      }
      @case ('look') {
        <app-sheet heading="Buscar más datos" (closed)="sheet.set(null)">
          @if (formError()) { <p class="error" role="alert">{{ formError() }}</p> }
          <p class="muted">Esto no sale del vídeo: lo busco en webs públicas. Elige el que sea, si está.</p>
          @if (results(); as list) {
            @for (f of list; track f.url) { <button type="button" class="found" [disabled]="busy()" (click)="choose(f)">@if (f.cover) { <img [src]="f.cover" alt="" /> }<span><strong>{{ f.title }}</strong>@if (f.info) { <br />{{ f.info }} }@if (f.price !== null) { <br />Libro electrónico: {{ eur(f.price) }} }<small class="origin">{{ f.source }}</small></span></button> }
            @empty { <p role="status">No he encontrado nada con ese título.</p> }
          } @else if (!formError()) { <p class="muted" role="status">Buscando «{{ idea()!.card.works[working].title }}»…</p><div class="skeleton skel-card"></div> }
        </app-sheet>
      }
    }
  `,
})
export class IdeaPage implements OnInit, OnDestroy {
  readonly id = input.required<string>();
  private readonly api = inject(Api); private readonly ui = inject(Ui); private readonly router = inject(Router);
  protected readonly icons = ICONS; protected readonly platforms = PLATFORMS; protected readonly categories = CATEGORIES; protected readonly types = WORK_TYPES; protected readonly max = MAX_SHOTS;
  protected readonly origin = originOf; protected readonly link = minuteLink; protected readonly eur = eur; protected readonly shortDate = shortDate; protected readonly hasContent = hasContent;
  protected readonly idea = signal<Idea | null>(null); protected readonly error = signal(''); protected readonly formError = signal(''); protected readonly busy = signal(false);
  protected readonly state = signal<ReadState>({ status: 'NONE', proposal: null, error: null }); protected readonly progress = signal('');
  protected readonly ai = signal<{ available: boolean; consent: boolean } | null>(null);
  protected readonly sheet = signal<'add' | 'edit' | 'look' | null>(null); protected readonly reviewing = signal(false);
  protected readonly watch = signal(false); protected readonly video = signal<File | null>(null); protected readonly shots = signal<Shot[]>([]); protected readonly own = signal(''); protected readonly agree = signal(false);
  protected readonly form = signal<Draft>({ title: '', author: '', category: '', summary: '', servings: '', items: '', steps: '', points: '', works: [] });
  protected readonly results = signal<Found[] | null>(null); protected working = 0;
  /** Ficha de la que sale el formulario: para que lo no tocado conserve su origen. */
  private base: Card | null = null;
  private cover: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private gone = false;

  protected readonly cat = computed(() => categoryOf(this.idea()?.category ?? null));
  protected readonly formCat = computed(() => categoryOf(this.form().category || null));
  protected readonly pending = computed(() => { const i = this.idea(); return !!i && isPending(i); });
  protected readonly got = computed(() => { const i = this.idea(); return i ? recovered(i) : []; });
  protected readonly groups = computed(() => {
    const c = this.idea()?.card;
    return c ? [{ name: this.cat().items, facts: c.items, ordered: false }, { name: 'Pasos', facts: c.steps, ordered: true }, { name: 'Ideas clave', facts: c.points, ordered: false }].filter((g) => g.facts.length) : [];
  });
  protected readonly texts = computed(() => {
    const t = this.idea()?.texts ?? {};
    return ([['Descripción', t.DESCRIPTION], ['Texto de la página', t.PAGE], ['Comentarios', t.COMMENT], ['Transcripción', t.VIDEO], ['Tu texto', t.TEXT]] as [string, string | undefined][]).filter((x): x is [string, string] => !!x[1]);
  });
  protected typeName(t: Work['type']): string { return WORK_TYPES.find((x) => x[0] === t)?.[1] ?? ''; }

  async ngOnInit(): Promise<void> {
    try { this.idea.set(await this.api.raw<Idea>('GET', `/ideas/${this.id()}`)); await this.poll(); } catch (e) { this.error.set(errorMessage(e)); }
  }
  ngOnDestroy(): void { this.gone = true; if (this.timer) clearTimeout(this.timer); }

  private async poll(): Promise<void> {
    if (this.gone) return;
    const was = this.state().status;
    try {
      const s = await this.api.raw<ReadState>('GET', `/ideas/${this.id()}/read`);
      // El servidor gratuito puede reiniciarse a media lectura: se dice, en vez de esperar para siempre.
      this.state.set(s.status === 'NONE' && was === 'WORKING' ? { status: 'ERROR', proposal: null, error: 'La lectura se ha interrumpido. Vuelve a intentarlo.' } : s);
    } catch { /* Un fallo de red suelto: se vuelve a preguntar. */ }
    if (this.state().status === 'WORKING' && !this.gone) this.timer = setTimeout(() => void this.poll(), 4000);
  }

  // ---------- Completar ----------
  protected async openAdd(i: Idea): Promise<void> {
    this.formError.set(''); this.watch.set(i.platform === 'YOUTUBE' && !!i.ref && !i.card.sources.includes('VIDEO')); this.video.set(null); this.shots.set([]); this.own.set(i.texts?.TEXT ?? ''); this.cover = null;
    this.sheet.set('add');
    try { this.ai.set(await this.api.raw('GET', '/ideas/ai/status')); } catch (e) { this.formError.set(errorMessage(e)); }
  }
  protected pickVideo(ev: Event): void {
    const el = ev.target as HTMLInputElement, f = el.files?.[0]; el.value = '';
    if (!f) return;
    if (f.size > MAX_VIDEO) { this.formError.set('El vídeo pesa más de 80 MB. Recórtalo o usa capturas.'); return; }
    this.formError.set(''); this.video.set(f);
  }
  protected async pickShots(ev: Event): Promise<void> {
    const el = ev.target as HTMLInputElement, files = Array.from(el.files ?? []).slice(0, MAX_SHOTS - this.shots().length); el.value = '';
    this.formError.set('');
    try {
      for (const f of files) {
        const shot = await shrinkImage(f, 1600);
        if (!this.shots().length && !this.idea()!.cover) { const c = (await shrinkImage(f, 320)).data; this.cover = c.length <= 60_000 ? c : null; }
        this.shots.update((s) => [...s, shot]);
      }
    } catch { this.formError.set('No he podido abrir esa imagen. Prueba con otra.'); }
  }
  protected dropShot(n: number): void { this.shots.update((s) => s.filter((_, k) => k !== n)); if (!this.shots().length) this.cover = null; }

  protected async read(): Promise<void> {
    if (this.busy()) return;
    const file = this.watch() ? null : this.video();
    this.busy.set(true); this.formError.set('');
    try {
      if (!this.ai()!.consent) this.ai.set(await this.api.raw('POST', '/ideas/ai/consent', {}));
      const cover = this.cover;
      if (file) { this.progress.set('Subiendo el vídeo…'); this.sheet.set(null); this.state.set({ status: 'WORKING', proposal: null, error: null }); }
      const upload = file ? await this.upload(file) : null;
      this.state.set(await this.api.raw<ReadState>('POST', `/ideas/${this.id()}/read`, { video: this.watch(), upload, text: this.own().trim() || null, images: this.shots() }));
      this.sheet.set(null);
      this.idea.set(await this.api.raw<Idea>('GET', `/ideas/${this.id()}`));
      this.cover = cover;
      this.timer = setTimeout(() => void this.poll(), 3000);
    } catch (e) {
      this.formError.set(errorMessage(e)); this.sheet.set('add');
      this.state.set({ status: 'NONE', proposal: null, error: null });
    } finally { this.busy.set(false); this.progress.set(''); }
  }
  /** Por trozos: con mala cobertura solo se repite el último, y el servidor gratuito no se queda sin memoria. */
  private async upload(file: File): Promise<string> {
    const { id } = await this.api.raw<{ id: string }>('POST', '/ideas/uploads', {});
    for (let at = 0; at < file.size; at += PART) {
      this.progress.set(`Subiendo el vídeo: ${Math.round((at / file.size) * 100)} %`);
      const part = file.slice(at, at + PART, 'application/octet-stream');
      for (let tries = 1; ; tries++) {
        try { await this.api.raw('PUT', `/ideas/uploads/${id}?offset=${at}`, part); break; } catch (e) { if (tries === 3 || (e as { status?: number }).status) throw e; }
      }
    }
    return id;
  }

  // ---------- Revisar y editar ----------
  protected review(): void {
    const p = this.state().proposal!;
    this.fill(p.title, p.category, p.card); this.reviewing.set(true);
  }
  protected edit(i: Idea): void { this.fill(i.title, i.category, i.card); this.reviewing.set(false); }
  private fill(title: string, category: Category | null, c: Card): void {
    this.base = c; this.formError.set('');
    this.form.set({ title, author: this.idea()!.author ?? '', category: category ?? '', summary: c.summary?.text ?? '', servings: c.servings?.text ?? '', items: toLines(c.items), steps: toLines(c.steps), points: toLines(c.points), works: c.works });
    this.sheet.set('edit');
  }
  protected set<K extends keyof Draft>(k: K, v: Draft[K]): void { this.form.update((f) => ({ ...f, [k]: v })); }
  /** Al cambiar el título, los datos buscados fuera eran de otra obra. */
  protected setWork(n: number, x: Partial<Work>): void { this.set('works', this.form().works.map((w, k) => (k === n ? { ...w, ...x, from: 'USER' as const, at: null, found: x.title === undefined ? w.found : null } : w))); }
  protected dropWork(n: number): void { this.set('works', this.form().works.filter((_, k) => k !== n)); }
  protected addWork(): void { this.set('works', [...this.form().works, { title: '', creator: null, type: this.form().category === 'ANIME' ? 'ANIME' : this.form().category === 'SCREEN' ? 'MOVIE' : 'BOOK', note: null, from: 'USER', at: null, found: null }]); }

  protected async save(): Promise<void> {
    const f = this.form(), b = this.base!, reviewing = this.reviewing();
    if (!f.title.trim()) { this.formError.set('Ponle un título.'); return; }
    const one = (v: string, old: Fact | null): Fact | null => (!v.trim() ? null : v.trim() === old?.text ? old : { text: v.trim(), from: 'USER', at: null });
    const card: Card = {
      summary: one(f.summary, b.summary), servings: f.category === 'RECIPE' ? one(f.servings, b.servings) : null, items: fromLines(f.items, b.items, 80), steps: fromLines(f.steps, b.steps, 60), points: fromLines(f.points, b.points, 40),
      works: f.works.filter((w) => w.title.trim()).map((w) => ({ ...w, title: w.title.trim(), creator: w.creator?.trim() || null })), sources: b.sources, done: this.idea()!.card.done,
    };
    await this.put({ title: f.title.trim(), author: f.author.trim() || null, category: f.category || null, card, transcript: reviewing ? this.state().proposal?.transcript : null, cover: reviewing ? this.cover : null },
      () => { this.sheet.set(null); if (reviewing) { this.state.set({ status: 'NONE', proposal: null, error: null }); this.cover = null; } this.ui.ok('Ficha guardada'); });
  }
  protected done(i: Idea): Promise<void> { return this.put({ title: i.title, author: i.author, category: i.category, card: { ...i.card, done: true } }, () => this.ui.ok('Ya no sale en «Por completar»')); }
  private async put(body: object, then: () => void): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true); this.formError.set('');
    try { this.idea.set(await this.api.raw<Idea>('PUT', `/ideas/${this.id()}`, body)); then(); }
    catch (e) { if (this.sheet()) this.formError.set(errorMessage(e)); else this.ui.error(errorMessage(e)); } finally { this.busy.set(false); }
  }

  // ---------- Datos de fuera ----------
  protected async look(n: number): Promise<void> {
    const w = this.idea()!.card.works[n];
    this.working = n; this.results.set(null); this.formError.set(''); this.sheet.set('look');
    try { this.results.set(await this.api.raw<Found[]>('GET', '/ideas/search', undefined, { type: w.type, q: w.type === 'ANIME' ? w.title : [w.title, w.creator].filter(Boolean).join(' ').slice(0, 200) })); }
    catch (e) { this.formError.set(errorMessage(e)); }
  }
  protected choose(found: Found): Promise<void> {
    const i = this.idea()!;
    return this.put({ title: i.title, author: i.author, category: i.category, card: { ...i.card, works: i.card.works.map((w, k) => (k === this.working ? { ...w, found } : w)) } }, () => { this.sheet.set(null); this.ui.ok('Datos añadidos'); });
  }

  protected cook(i: Idea): void { void this.router.navigate(['/recetas/nueva'], { state: { receta: toRecipe(i) } }); }
  protected async remove(i: Idea): Promise<void> {
    if (!(await this.ui.confirm(`¿Borrar «${i.title}»? No se puede deshacer.`))) return;
    try { await this.api.raw('DELETE', `/ideas/${i.id}`); this.ui.ok('Borrada'); await this.router.navigate(['/inspiracion']); } catch (e) { this.ui.error(errorMessage(e)); }
  }
}
