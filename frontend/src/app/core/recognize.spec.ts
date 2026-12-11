import { describe, expect, it } from 'vitest';
import { Food, Recognition } from './models';
import { rowsFromProposal, rowsToDraft } from './recognize';

function food(variantId: number, displayName: string): Food {
  return {
    variantId, foodId: variantId, name: displayName, displayName, quality: 'ESTIMATE', basis: 'PER_100G', per100: {},
    densityGPerMl: null, portions: [], editable: false, source: 'FITONA_EDITORIAL', icon: null, categoryCode: null,
    categoryName: null, hasNutrients: true, overridesCatalog: false,
  };
}

const proposal = (source: 'AI' | 'LOCAL'): Recognition => ({
  source,
  items: [
    { name: 'guisantes', grams: 150, candidates: [food(1, 'Guisantes')] },
    { name: 'taquitos de jamón', grams: null, candidates: [food(2, 'Jamón cocido'), food(3, 'Jamón serrano')] },
    { name: 'algo raro', grams: null, candidates: [] },
  ],
});

describe('recognize', () => {
  it('propone el primer candidato y deja vacía la cantidad desconocida', () => {
    const rows = rowsFromProposal(proposal('AI'));
    expect(rows.map((r) => r.variantId)).toEqual([1, 2, null]);
    expect(rows.map((r) => r.grams)).toEqual(['150', '', '']);
    expect(rows.map((r) => r.estimated)).toEqual([true, false, false]);
    expect(rowsFromProposal(proposal('LOCAL'))[0].estimated).toBe(false);
  });

  it('exige gramos para un alimento elegido y apunta el resto sin cifras', () => {
    const rows = rowsFromProposal(proposal('AI'));
    expect(rowsToDraft(rows).error).toContain('taquitos de jamón');
    rows[1] = { ...rows[1], grams: '30', variantId: 3 };
    const { items, error } = rowsToDraft(rows);
    expect(error).toBe('');
    expect(items.map((i) => i.req)).toEqual([
      { variantId: 1, quantity: 150, unitCode: 'G' },
      { variantId: 3, quantity: 30, unitCode: 'G' },
      { freeText: 'algo raro' },
    ]);
    expect(items[2].label).toBe('algo raro (sin cifras)');
  });

  it('elegir «sin cifras» no pide gramos', () => {
    const rows = rowsFromProposal(proposal('LOCAL')).map((r) => ({ ...r, variantId: null }));
    const { items, error } = rowsToDraft(rows);
    expect(error).toBe('');
    expect(items.every((i) => i.req.freeText !== undefined)).toBe(true);
  });
});
