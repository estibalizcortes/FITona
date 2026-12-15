import { Film } from './film';

/** Avanza el guion a 30 fotogramas por segundo comprobando que ningún fotograma contiene valores no finitos. */
function run(film: Film, seconds: number): void {
  for (let i = 0; i < seconds * 30; i++) {
    film.step(1 / 30);
    const f = film.frame();
    const numbers = [...f.cam.p, ...f.cam.t, ...f.sprites, ...Object.values(f.pose), ...f.islands.flatMap((s) => Object.values(s))];
    if (!numbers.every(Number.isFinite)) throw new Error(`Valor no finito en ${film.beat} (${film.t.toFixed(2)} s)`);
  }
}

describe('Film', () => {
  it('cuenta la historia completa a base de toques', () => {
    const film = new Film();
    expect(film.tap()).toBe(false); // todavía está entrando el plano
    expect(film.beat).toBe('night');
    run(film, 4); film.tap(); expect(film.beat).toBe('snooze');
    run(film, 3); film.tap(); expect(film.beat).toBe('wake');
    run(film, 9); film.tap(); expect(film.beat).toBe('flight');
    run(film, 5); expect(film.tap()).toBe(true); expect(film.beat).toBe('flight'); // pirueta, no avance
    run(film, 10); expect(film.beat).toBe('storm');
    run(film, 3);
    for (const left of [2, 1, 0]) { film.tap(); run(film, 0.6); expect(film.beat).toBe(left ? 'storm' : 'clear'); }
    run(film, 5); expect(film.beat).toBe('worlds');
    film.visit(3); run(film, 4); expect(film.island).toBe(3);
    film.tap(); expect(film.island).toBe(-1); expect([...film.visited]).toEqual([3]);
    film.go('finale'); run(film, 4); film.go('leave'); run(film, 1.5); expect(film.beat).toBe('done');
  });

  it('«Ver otra vez» empieza de cero', () => {
    const film = new Film();
    film.go('worlds'); film.visit(1); film.go('finale'); film.go('night');
    expect([film.beat, film.hits, film.island, film.visited.size]).toEqual(['night', 0, -1, 0]);
  });

  it('con movimiento reducido cada toque pasa a la imagen siguiente', () => {
    const film = new Film(), beats = [];
    film.settle();
    for (let i = 0; i < 6; i++) { film.tapStill(); beats.push(film.beat); expect(film.caption).not.toBe(''); }
    expect(beats).toEqual(['snooze', 'wake', 'flight', 'storm', 'clear', 'worlds']);
  });
});
