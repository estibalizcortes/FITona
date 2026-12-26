import { describe, expect, it } from 'vitest';
import { Book, matches, sorted, statsOf } from './reading';

const book = (x: Partial<Book> = {}): Book => ({ id: '1', cover: false, isbn: null, title: 'El faro', authors: ['Ana Prueba'], status: 'READ', rating: null, review: null, spoilers: false, series: null, seriesNumber: null,
  pages: null, genres: [], lists: [], synopsis: null, year: null, publisher: null, started: null, finished: null, percent: null, readSeconds: null, ...x });

describe('lectura', () => {
  it('busca sin tildes por título, autor, saga y género', () => {
    const b = book({ title: 'La Canción', series: 'Mareas', genres: ['Fantasía'] });
    expect(matches(b, 'cancion ana')).toBe(true);
    expect(matches(b, 'fantasia mareas')).toBe(true);
    expect(matches(b, 'cancion pepe')).toBe(false);
  });
  it('pone delante lo que se está leyendo y deja al final lo que no tiene estrellas', () => {
    const l = [book({ title: 'A' }), book({ title: 'Tomo 10', rating: 5 }), book({ title: 'Tomo 2', rating: 5 }), book({ title: 'Z', status: 'READING' })];
    expect(sorted(l, 'rating').map((b) => b.title)).toEqual(['Z', 'Tomo 2', 'Tomo 10', 'A']);
  });
  it('las estadísticas cuentan solo lo leído y dicen qué falta', () => {
    const s = statsOf([book({ rating: 4.75, pages: 300, finished: '2026-01-02', genres: ['Romance', 'Romance'] }), book({ rating: 0.25 }), book(), book({ status: 'WANT', rating: 5, pages: 900 })]);
    expect(s).toMatchObject({ read: 3, pages: 300, withPages: 1, average: 2.5, rated: 2, years: [{ year: '2026', n: 1 }], undated: 2, authors: [{ name: 'Ana Prueba', n: 3 }], genres: [{ name: 'Romance', n: 1 }], ungenred: 2 });
    expect(s.stars.map((x) => x.n)).toEqual([1, 0, 0, 1, 0]);
    expect(statsOf([]).average).toBeNull();
  });
});
