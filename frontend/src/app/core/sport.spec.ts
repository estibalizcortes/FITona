import { describe, expect, it } from 'vitest';
import { clockText, durationText, paceFrom, paceText, paceTrend, parseTrack } from './sport';

describe('sport', () => {
  it('calcula y muestra el ritmo solo si hay distancia y duración', () => {
    expect(paceFrom(50, 10)).toBe(300);
    expect(paceText(300)).toBe('5:00 /km');
    expect(paceText(315)).toBe('5:15 /km');
    expect(paceFrom(30, 0)).toBeNull();
    expect(paceText(null)).toBe('—');
  });
  it('resume el ritmo por meses según la distancia y, con poco historial, carrera a carrera', () => {
    const run = (date: string, durationMin: number, distanceKm: number | null) => ({ date, durationMin, distanceKm, paceSecPerKm: distanceKm ? paceFrom(durationMin, distanceKm) : null });
    const two = [run('2024-01-02', 30, 5), run('2024-01-09', 70, 10), run('2024-02-01', 20, null)];
    expect(paceTrend(two)).toMatchObject({ paces: [360, 420], monthly: false, skipped: 0 });
    expect(paceTrend([...two, run('2024-02-03', 25, 5), run('2025-03-01', 50, 10), run('2025-04-01', 145, 2.17)])).toMatchObject({ paces: [400, 300, 300], at: ['2024-01', '2024-02', '2025-03'], monthly: true, skipped: 1 });
    expect(paceTrend([]).paces).toEqual([]);
    expect([clockText(308), clockText(4049)]).toEqual(['5:08', '1:07:29']);
  });
  it('formatea duraciones', () => {
    expect(durationText(45)).toBe('45 min');
    expect(durationText(90)).toBe('1 h 30 min');
    expect(durationText(null)).toBe('—');
  });
  it('resume un GPX con la distancia real entre puntos y la duración', () => {
    // ≈ 1,11 km al norte (0,01° de latitud) en 6 minutos
    const gpx = `<gpx><trk><trkseg><trkpt lat="40.00" lon="-3.00"><time>2026-05-01T08:00:00Z</time></trkpt><trkpt lat="40.01" lon="-3.00"><time>2026-05-01T08:06:00Z</time></trkpt></trkseg></trk></gpx>`;
    const t = parseTrack(gpx)!;
    expect(t.durationMin).toBe(6);
    expect(t.distanceKm).toBeGreaterThan(1.1);
    expect(t.distanceKm).toBeLessThan(1.12);
    expect(t.date).toBe('2026-05-01');
  });
  it('lee la distancia de un TCX y rechaza lo que no tiene datos', () => {
    const tcx = `<Trackpoint><Time>2026-05-01T08:00:00Z</Time><DistanceMeters>0</DistanceMeters></Trackpoint><Trackpoint><Time>2026-05-01T08:30:00Z</Time><DistanceMeters>5200.5</DistanceMeters></Trackpoint>`;
    expect(parseTrack(tcx)).toEqual({ date: '2026-05-01', durationMin: 30, distanceKm: 5.2, format: 'TCX' });
    expect(parseTrack('<gpx></gpx>')).toBeNull();
    expect(parseTrack('hola')).toBeNull();
  });
});
