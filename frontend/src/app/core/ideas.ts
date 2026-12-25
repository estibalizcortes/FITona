/** De dónde sale cada dato de una ficha. AI: redactado por la IA. USER: escrito o corregido por la persona. */
export type From = 'VIDEO' | 'IMAGE' | 'DESCRIPTION' | 'COMMENT' | 'PAGE' | 'TEXT' | 'USER' | 'AI';
export type Category = 'RECIPE' | 'BOOKS' | 'SCREEN' | 'ANIME' | 'CRAFT' | 'TUTORIAL' | 'OTHER';
export type WorkType = 'BOOK' | 'MOVIE' | 'SERIES' | 'ANIME' | 'OTHER';
export interface Fact { text: string; from: From; at?: string | null }
/** Datos buscados fuera del original: siempre con la web y el día. */
export interface Found { source: string; url: string; title: string; info: string | null; cover: string | null; price: number | null; seenOn: string }
export interface Work { title: string; creator: string | null; type: WorkType; note: string | null; from: From; at?: string | null; found: Found | null }
export interface Card { summary: Fact | null; servings: Fact | null; items: Fact[]; steps: Fact[]; points: Fact[]; works: Work[]; sources: From[]; done: boolean }
export interface Idea {
  id: string; title: string; author: string | null; url: string | null; platform: 'YOUTUBE' | 'TIKTOK' | 'INSTAGRAM' | 'WEB' | 'NONE'; ref: string | null; category: Category | null;
  cover: string | null; card: Card; createdAt: string; texts: Partial<Record<From, string>> | null; seconds: number | null;
}
export interface Proposal { title: string; category: Category; card: Card; transcript: string | null; partial: boolean }
export interface ReadState { status: 'NONE' | 'WORKING' | 'DONE' | 'ERROR'; proposal: Proposal | null; error: string | null }

export const CATEGORIES: { id: Category; name: string; icon: string; items: string }[] = [
  { id: 'RECIPE', name: 'Recetas', icon: '🍳', items: 'Ingredientes' }, { id: 'BOOKS', name: 'Libros', icon: '📚', items: 'Materiales' }, { id: 'SCREEN', name: 'Cine y series', icon: '🎬', items: 'Materiales' },
  { id: 'ANIME', name: 'Anime', icon: '🌸', items: 'Materiales' }, { id: 'CRAFT', name: 'Manualidades', icon: '✂️', items: 'Materiales' }, { id: 'TUTORIAL', name: 'Tutoriales', icon: '🛠️', items: 'Qué hace falta' },
  { id: 'OTHER', name: 'Otras ideas', icon: '💡', items: 'Qué hace falta' },
];
export const categoryOf = (c: Category | null) => CATEGORIES.find((x) => x.id === c) ?? { id: null, name: 'Sin clasificar', icon: '✨', items: 'Qué hace falta' };
export const PLATFORMS: Record<Idea['platform'], string> = { YOUTUBE: 'YouTube', TIKTOK: 'TikTok', INSTAGRAM: 'Instagram', WEB: 'Web', NONE: 'Tuya' };
export const WORK_TYPES: [WorkType, string][] = [['BOOK', 'Libro'], ['MOVIE', 'Película'], ['SERIES', 'Serie'], ['ANIME', 'Anime'], ['OTHER', 'Otro']];
const ORIGIN: Record<From, string> = { VIDEO: 'Del vídeo', IMAGE: 'De tus capturas', DESCRIPTION: 'De la descripción', COMMENT: 'De un comentario', PAGE: 'De la página', TEXT: 'De tu texto', USER: 'Añadido por ti', AI: 'Resumen de la IA' };

export const originOf = (f: { from: From; at?: string | null }): string => ORIGIN[f.from] + (f.at ? `, ${f.at}` : '');

/** Enlace al minuto exacto, para comprobar el dato en el original. Solo YouTube lo permite. */
export function minuteLink(i: Idea, at: string | null | undefined): string | null {
  if (i.platform !== 'YOUTUBE' || !i.ref || !at) return null;
  return `https://www.youtube.com/watch?v=${i.ref}&t=${at.split(':').reduce((s, p) => s * 60 + Number(p), 0)}s`;
}

export const hasContent = (c: Card): boolean => !!(c.items.length || c.steps.length || c.points.length || c.works.length);
export const isPending = (i: Idea): boolean => !i.card.done && (!i.category || !hasContent(i.card));

export function matches(i: Idea, q: string): boolean {
  const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const c = i.card, all = [i.title, i.author, c.summary?.text, ...[...c.items, ...c.steps, ...c.points].map((f) => f.text), ...c.works.flatMap((w) => [w.title, w.creator])].filter(Boolean).join(' ');
  return plain(q).split(/\s+/).every((w) => plain(all).includes(w));
}

/** Lo que se ha podido recuperar y lo que no, con el motivo. */
export function recovered(i: Idea): { name: string; ok: boolean; text: string }[] {
  const t = i.texts ?? {}, seen = i.card.sources.includes('VIDEO'), out: { name: string; ok: boolean; text: string }[] = [];
  if (i.platform === 'WEB') return [{ name: 'Texto de la página', ok: !!t.PAGE, text: t.PAGE ? 'Recuperado' : 'La página no lo publica o no deja leerlo. Puedes pegarlo tú.' }];
  if (i.platform !== 'NONE') {
    const app = PLATFORMS[i.platform], yt = i.platform === 'YOUTUBE';
    out.push({ name: 'Vídeo', ok: seen, text: seen ? 'Leído por la IA' : yt ? 'La IA puede verlo si le das permiso' : `${app} no deja que otras apps lo lean. Súbelo tú o añade capturas.` });
    const no = yt ? 'No la tengo. Puedes pegarla tú.' : `${app} no la da a otras apps. Puedes pegarla tú.`;
    out.push({ name: 'Descripción', ok: !!t.DESCRIPTION, text: t.DESCRIPTION ? 'Recuperada' : no });
    out.push({ name: 'Comentarios', ok: !!t.COMMENT, text: t.COMMENT ? 'Los más destacados' : no.replace('la tengo', 'los tengo').replace('la da', 'los da').replace('pegarla', 'pegar los que te interesen') });
    out.push({ name: 'Transcripción', ok: !!t.VIDEO, text: t.VIDEO ? 'Escrita por la IA: puede tener errores' : seen ? 'No se habla o el vídeo es largo' : 'Sale al leer el vídeo' });
  }
  if (t.TEXT) out.push({ name: 'Tu texto', ok: true, text: 'Guardado' });
  return out;
}

export const toLines = (f: Fact[]): string => f.map((x) => x.text.replace(/\s*\n\s*/g, ' ')).join('\n');

/** Una línea por dato. La que no se toca conserva su origen; la nueva o cambiada pasa a ser de la persona. */
export function fromLines(text: string, before: Fact[], max: number): Fact[] {
  const left = before.map((f) => ({ ...f, text: f.text.replace(/\s*\n\s*/g, ' ') }));
  return text.split('\n').map((l) => l.trim().slice(0, 1000)).filter(Boolean).slice(0, max).map((l) => {
    const i = left.findIndex((f) => f.text === l);
    return i < 0 ? { text: l, from: 'USER' as const, at: null } : left.splice(i, 1)[0];
  });
}

export interface RecipeDraft { title: string; servings: string; ingredients: string[]; steps: string }
/** Para pasarla a Recetas. Las raciones que no se saben van vacías: las pone la persona. */
export function toRecipe(i: Idea): RecipeDraft {
  return { title: i.title, servings: i.card.servings?.text ?? '', ingredients: i.card.items.map((f) => f.text.slice(0, 200)), steps: toLines(i.card.steps) };
}
