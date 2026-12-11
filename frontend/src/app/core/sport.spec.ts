import { describe, expect, it } from 'vitest';
import { durationText, paceFrom, paceText } from './sport';

describe('sport', () => {
  it('calcula y muestra el ritmo solo si hay distancia y duración', () => {
    expect(paceFrom(50, 10)).toBe(300);
    expect(paceText(300)).toBe('5:00 /km');
    expect(paceText(315)).toBe('5:15 /km');
    expect(paceFrom(30, 0)).toBeNull();
    expect(paceText(null)).toBe('—');
  });
  it('formatea duraciones', () => {
    expect(durationText(45)).toBe('45 min');
    expect(durationText(90)).toBe('1 h 30 min');
    expect(durationText(null)).toBe('—');
  });
});
