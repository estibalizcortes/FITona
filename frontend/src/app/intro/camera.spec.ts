import { describe, expect, it } from 'vitest';
import { CAMERA_PATH, catmull, SCENE_COUNT, sceneAt, sceneProgress, textAlpha } from './camera';

describe('camera', () => {
  it('la curva pasa por cada punto de escena', () => {
    for (let i = 0; i < SCENE_COUNT; i++) {
      const p = catmull(CAMERA_PATH, sceneProgress(i));
      CAMERA_PATH[i].forEach((v, k) => expect(p[k]).toBeCloseTo(v, 6));
    }
  });
  it('el texto de una escena es visible en su centro y desaparece lejos', () => {
    expect(textAlpha(sceneProgress(3), 3)).toBe(1);
    expect(textAlpha(sceneProgress(3), 4)).toBe(0);
    expect(textAlpha(0.5 * (sceneProgress(3) + sceneProgress(4)), 3)).toBeLessThan(0.5);
  });
  it('sceneAt redondea al centro más cercano', () => {
    expect(sceneAt(0)).toBe(0);
    expect(sceneAt(1)).toBe(SCENE_COUNT - 1);
    expect(sceneAt(sceneProgress(5) + 0.01)).toBe(5);
  });
});
