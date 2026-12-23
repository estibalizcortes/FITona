import { describe, expect, it } from 'vitest';
import { numOf, problemOf, sameTx, toValues } from './photo';

describe('lectura de fotos', () => {
  it('lo que no se leyó queda vacío, nunca en cero', () => {
    const v = toValues('SPORT', { fields: { type: 'RUN', date: '2026-12-01', seconds: 1830, distanceKm: 5.2, avgHr: null }, doubtful: [] });
    expect([v['durationMin'], v['distanceKm'], v['avgHr'], v['kcal']]).toEqual(['31', '5,2', '', '']);
    expect(toValues('LABEL', { fields: { kcal: null, kj: 418.4 }, doubtful: [] })['kcal']).toBe('100');
  });
  it('entiende coma y punto y distingue vacío de inválido', () => {
    expect([numOf('5,3'), numOf('5.3'), numOf(' ')]).toEqual([5.3, 5.3, null]);
    expect(numOf('5 km')).toBeNaN();
  });
  it('pide lo obligatorio, solo si el campo se ve', () => {
    expect(problemOf('HEALTH', { kind: 'SLEEP', date: '2026-12-01', bed: '23:00', wake: '' })).toBe('Falta: me levanté');
    expect(problemOf('HEALTH', { kind: 'WEIGHT', date: '2026-12-01', value: '64,5' })).toBeNull();
    expect(problemOf('MEDICINE', { name: 'X', times: 'a veces' })).toContain('09:00');
  });
  it('un traspaso exige dos cuentas distintas', () => {
    const t = { kind: 'TRANSFER', title: 'x', amount: '5', date: '2026-12-01' };
    expect(problemOf('MONEY', t)).toContain('dos cuentas');
    expect(problemOf('MONEY', { ...t, accountId: 'a', toAccountId: 'a' })).toContain('la misma');
    expect(problemOf('MONEY', { ...t, accountId: 'a', toAccountId: 'b' })).toBeNull();
  });
  it('reconoce un movimiento repetido por importe, tipo y fecha cercana', () => {
    const saved = [{ date: '2026-12-01', amount: 23.4, kind: 'EXPENSE', title: 'Mercadona' }];
    const t = { date: '2026-12-02', amount: 23.4, kind: 'EXPENSE', title: 'MERCADONA VALENCIA' };
    expect(sameTx(t, saved)).toBe(saved[0]);
    expect(sameTx({ ...t, date: '2026-12-05' }, saved)).toBeNull();
    expect(sameTx({ ...t, amount: 23.5 }, saved)).toBeNull();
    expect(sameTx({ ...t, kind: 'INCOME' }, saved)).toBeNull();
  });
});
