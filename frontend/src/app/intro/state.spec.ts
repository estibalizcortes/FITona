import { describe, expect, it } from 'vitest';
import { likelyAsleep } from './state';

describe('vídeo de Fiona', () => {
  const now = 1_800_000_000_000; const min = 60_000;
  it('sale la primera vez y tras 15 minutos sin contacto', () => {
    expect(likelyAsleep(null, now)).toBe(true);
    expect(likelyAsleep(String(now - 15 * min), now)).toBe(true);
    expect(likelyAsleep('basura', now)).toBe(true);
  });
  it('no sale si el servidor acaba de contestar', () => {
    expect(likelyAsleep(String(now - 14 * min), now)).toBe(false);
    expect(likelyAsleep(String(now), now)).toBe(false);
  });
});
