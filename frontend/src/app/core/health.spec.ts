import { describe, expect, it } from 'vitest';
import { hoursText, sleepMinutes } from './health';

describe('health', () => {
  it('calcula el sueño cruzando la medianoche', () => {
    expect(sleepMinutes('23:30', '07:00')).toBe(450);
    expect(sleepMinutes('01:00', '08:30')).toBe(450);
    expect(sleepMinutes('07:00', '07:00')).toBeNull();
    expect(sleepMinutes('25:00', '07:00')).toBeNull();
  });
  it('muestra horas legibles y sin dato cuando falta', () => {
    expect(hoursText(450)).toBe('7 h 30 min');
    expect(hoursText(null)).toBe('—');
  });
});
