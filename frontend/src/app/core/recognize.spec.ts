import { describe, expect, it } from 'vitest';
import { Food, Recognition } from './models';
import { gramsFromMeasure, measureText, rowsFromProposal, rowsToDraft, withFood, withGrams } from './recognize';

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
    { name: 'guisantes', grams: 150, candidates: [food(1, 'Guisantes')], quantity: null, unitCode: null, status: source === 'AI' ? 'ESTIMATED' : 'CONFIRMED', basis: source === 'AI' ? 'AI' : 'TEXT_GRAMS' },
    { name: 'taquitos de jamón', grams: null, candidates: [food(2, 'Jamón cocido'), food(3, 'Jamón serrano')], quantity: null, unitCode: null, status: 'UNKNOWN', basis: null },
    { name: 'algo raro', grams: null, candidates: [], quantity: null, unitCode: null, status: 'UNKNOWN', basis: null },
  ],
});

describe('recognize', () => {
  it('propone el primer candidato y deja vacía la cantidad desconocida', () => {
    const rows = rowsFromProposal(proposal('AI'));
    expect(rows.map((r) => r.variantId)).toEqual([1, 2, null]);
    expect(rows.map((r) => r.grams)).toEqual(['150', '', '']);
    expect(rows.map((r) => r.status)).toEqual(['ESTIMATED', 'UNKNOWN', 'UNKNOWN']);
    expect(rowsFromProposal(proposal('LOCAL'))[0].status).toBe('CONFIRMED');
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

  it('una medida casera se convierte con la porción del alimento y se guarda como medida', () => {
    const miel = { ...food(9, 'Miel'), portions: [{ unitCode: 'TBSP', grams: 21, precision: 'APPROXIMATE' }] };
    const r: Recognition = { source: 'LOCAL', items: [{ name: 'miel', grams: 42, candidates: [miel], quantity: 2, unitCode: 'TBSP', status: 'ESTIMATED', basis: 'HOUSEHOLD' }] };
    const rows = rowsFromProposal(r);
    expect(measureText(2, 'TBSP')).toBe('2 cucharadas');
    expect(rowsToDraft(rows).items[0].req).toEqual({ variantId: 9, quantity: 2, unitCode: 'TBSP' });
    // Cambiar a un alimento sin esa medida: desconocido, no se adivina.
    const sin = withFood({ ...rows[0], candidates: [miel, food(10, 'Sirope')] }, 10);
    expect(sin.status).toBe('UNKNOWN');
    expect(sin.grams).toBe('');
    expect(gramsFromMeasure(food(10, 'Sirope'), 2, 'TBSP')).toBeNull();
    // Escribir gramos confirma la fila y se guarda en gramos.
    const confirmed = withGrams(rows[0], '30');
    expect(confirmed.status).toBe('CONFIRMED');
    expect(rowsToDraft([confirmed]).items[0].req).toEqual({ variantId: 9, quantity: 30, unitCode: 'G' });
    expect(withGrams(rows[0], '').status).toBe('UNKNOWN');
  });
});
