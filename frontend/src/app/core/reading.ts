export type ReadStatus = 'READ' | 'READING' | 'WANT' | 'ABANDONED';
/** Lo que Mistbook no dice llega como null, nunca como 0. */
export interface Book {
  id: string; cover: boolean; isbn: string | null; title: string; authors: string[]; status: ReadStatus | null; rating: number | null; review: string | null; spoilers: boolean;
  series: string | null; seriesNumber: number | null; pages: number | null; genres: string[]; lists: string[]; synopsis: string | null; year: number | null; publisher: string | null;
  started: string | null; finished: string | null; percent: number | null; readSeconds: number | null;
}
export interface Library { books: Book[]; exportedAt: string | null; coversPending: number }
export interface Changes { saved: boolean; exportedAt: string; added: string[]; changed: string[]; same: number; missing: string[]; repeated: string[] }
export interface CoverStep { found: number; pending: number; down: boolean }
export type Order = 'title' | 'rating' | 'author';

export const STATUSES: { id: ReadStatus; name: string; one: string }[] = [
  { id: 'READING', name: 'Leyendo', one: 'Leyendo' }, { id: 'WANT', name: 'Quiero leer', one: 'Quiero leer' }, { id: 'READ', name: 'Leídos', one: 'Leído' }, { id: 'ABANDONED', name: 'Dejados', one: 'Lo dejé' },
];
export const statusName = (s: ReadStatus | null): string => STATUSES.find((x) => x.id === s)?.one ?? 'Sin estado';

const plain = (s: string): string => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
export function matches(b: Book, q: string): boolean {
  const all = plain([b.title, ...b.authors, b.series, ...b.genres, ...b.lists].filter(Boolean).join(' '));
  return plain(q).split(/\s+/).every((w) => all.includes(w));
}

/** Lo que se está leyendo va siempre delante. */
export function sorted(books: Book[], order: Order): Book[] {
  const by = (a: Book, b: Book): number => order === 'rating' ? (b.rating ?? -1) - (a.rating ?? -1) : order === 'author' ? (a.authors[0] ?? 'zz').localeCompare(b.authors[0] ?? 'zz', 'es') : 0;
  return [...books].sort((a, b) => Number(b.status === 'READING') - Number(a.status === 'READING') || by(a, b) || a.title.localeCompare(b.title, 'es', { numeric: true }));
}

/** Color fijo de cada libro sin portada. */
export const hue = (title: string): number => [...title].reduce((h, c) => (h * 31 + c.charCodeAt(0)) % 360, 7);

export interface ReadingStats {
  read: number; pages: number; withPages: number; average: number | null; rated: number; stars: { star: number; n: number }[];
  years: { year: string; n: number }[]; undated: number; authors: { name: string; n: number }[]; genres: { name: string; n: number }[]; ungenred: number;
}
/** Solo cuenta libros terminados, y dice de cuántos falta cada dato en vez de estimarlo. */
export function statsOf(books: Book[]): ReadingStats {
  const read = books.filter((b) => b.status === 'READ'), rated = read.filter((b) => b.rating !== null), paged = read.filter((b) => b.pages !== null), dated = read.filter((b) => b.finished);
  const tally = (names: string[]): { name: string; n: number }[] => {
    const m = new Map<string, number>();
    for (const n of names) m.set(n, (m.get(n) ?? 0) + 1);
    return [...m].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name, 'es'));
  };
  return {
    read: read.length, pages: paged.reduce((s, b) => s + b.pages!, 0), withPages: paged.length,
    average: rated.length ? rated.reduce((s, b) => s + b.rating!, 0) / rated.length : null, rated: rated.length,
    stars: [1, 2, 3, 4, 5].map((star) => ({ star, n: rated.filter((b) => Math.max(1, Math.floor(b.rating!)) === star).length })),
    years: tally(dated.map((b) => b.finished!.slice(0, 4))).map((y) => ({ year: y.name, n: y.n })).sort((a, b) => a.year.localeCompare(b.year)), undated: read.length - dated.length,
    authors: tally(read.flatMap((b) => b.authors.slice(0, 1))).filter((a) => a.n > 1).slice(0, 5), genres: tally(read.flatMap((b) => [...new Set(b.genres)])).slice(0, 6), ungenred: read.filter((b) => !b.genres.length).length,
  };
}
