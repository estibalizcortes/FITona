import { describe, expect, it } from 'vitest';
import { PersonalEntry, parseAmount, spentOn, sum } from './personal';

const e = (kind: string, title: string, amount: number) => ({ kind, title, amount }) as PersonalEntry;

describe('personal', () => {
  it('suma en céntimos', () => expect(sum([{ amount: 0.1 }, { amount: 0.2 }, { amount: null }])).toBe(0.3));
  it('gasto por categoría', () => expect(spentOn([e('EXPENSE', 'Comida ', 3), e('INCOME', 'comida', 9)], 'comida')).toBe(3));
  it('lee importes', () => {
    expect(parseAmount('5,25')).toBe(5.25);
    expect(parseAmount('')).toBeNull();
    expect(parseAmount('-1')).toBeNaN();
    expect(parseAmount('1,234')).toBeNaN();
  });
});
