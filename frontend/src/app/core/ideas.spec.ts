import { describe, expect, it } from 'vitest';
import { Card, Idea, fromLines, isPending, matches, minuteLink, recovered, toRecipe } from './ideas';

const CARD: Card = { summary: null, servings: null, items: [], steps: [], points: [], works: [], sources: [], done: false };
const idea = (x: Partial<Idea> = {}): Idea => ({ id: '1', title: 'Tortilla', author: null, url: 'https://www.youtube.com/watch?v=abc', platform: 'YOUTUBE', ref: 'abc', category: null, cover: null, card: CARD, createdAt: '', texts: {}, seconds: null, ...x });

describe('inspiración', () => {
  it('una línea sin tocar conserva su origen y la cambiada pasa a ser de la persona', () => {
    expect(fromLines('4 huevos\n\n Sal gorda \n4 huevos', [{ text: '4 huevos', from: 'VIDEO', at: '00:10' }, { text: 'Sal', from: 'VIDEO' }], 80)).toEqual([
      { text: '4 huevos', from: 'VIDEO', at: '00:10' }, { text: 'Sal gorda', from: 'USER', at: null }, { text: '4 huevos', from: 'USER', at: null }]);
  });
  it('lleva al minuto solo en YouTube', () => {
    expect(minuteLink(idea(), '01:02:03')).toBe('https://www.youtube.com/watch?v=abc&t=3723s');
    expect(minuteLink(idea({ platform: 'TIKTOK' }), '00:10')).toBeNull();
  });
  it('está por completar hasta que tiene contenido o la persona la da por buena', () => {
    expect(isPending(idea())).toBe(true);
    expect(isPending(idea({ category: 'RECIPE', card: { ...CARD, items: [{ text: 'Sal', from: 'USER' }] } }))).toBe(false);
    expect(isPending(idea({ card: { ...CARD, done: true } }))).toBe(false);
  });
  it('dice qué falta y por qué', () => {
    const r = recovered(idea({ platform: 'INSTAGRAM' }));
    expect(r.every((x) => !x.ok)).toBe(true);
    expect(r[0].text).toContain('Instagram no deja');
    expect(recovered(idea({ texts: { DESCRIPTION: 'x' } })).find((x) => x.name === 'Descripción')?.ok).toBe(true);
  });
  it('no inventa las raciones al pasarla a Recetas', () => expect(toRecipe(idea()).servings).toBe(''));
  it('busca sin tildes y en el contenido', () => {
    const i = idea({ card: { ...CARD, items: [{ text: 'Azafrán', from: 'VIDEO' }] } });
    expect(matches(i, 'azafran tortilla')).toBe(true);
    expect(matches(i, 'pollo')).toBe(false);
  });
});
