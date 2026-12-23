/**
 * Genera src/app/core/spain-map.ts (provincias) y public/spain/NN.json (municipios de cada provincia, se descargan al abrirla).
 * Datos: límites del Instituto Geográfico Nacional (CC BY 4.0) vía es-atlas; población aproximada de GeoNames (CC BY 4.0) vía all-the-cities.
 * Uso: en una carpeta temporal, `npm i es-atlas@0.6 topojson-client@3 all-the-cities@3`; después `node tools/make-spain-map.mjs <esa carpeta>/node_modules`.
 */
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const nm = resolve(process.argv[2]), require = createRequire(nm + '/x.js');
const { feature } = require('topojson-client');
const cities = require('all-the-cities').filter((c) => c.country === 'ES' && c.featureCode !== 'PPLX');
const WRONG = ['Sorihuela del Guadalimar', 'Golmés']; // su población está mal en GeoNames
const front = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(readFileSync(`${nm}/es-atlas/es/${f}.json`, 'utf8'));
const REGIONS = {
  Andalucía: '04 11 14 18 21 23 29 41', Aragón: '22 44 50', Asturias: '33', 'Islas Baleares': '07', Canarias: '35 38', Cantabria: '39',
  'Castilla y León': '05 09 24 34 37 40 42 47 49', 'Castilla-La Mancha': '02 13 16 19 45', Cataluña: '08 17 25 43', 'Comunidad Valenciana': '03 12 46',
  Extremadura: '06 10', Galicia: '15 27 32 36', Madrid: '28', Murcia: '30', Navarra: '31', 'País Vasco': '01 20 48', 'La Rioja': '26', Ceuta: '51', Melilla: '52',
};
const NAMES = { '01': 'Álava', '03': 'Alicante', '07': 'Islas Baleares', 12: 'Castellón', 46: 'Valencia' };
const regionOf = (id) => Object.keys(REGIONS).find((r) => REGIONS[r].split(' ').includes(id));

const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [a, b] = r[(i + 1) % r.length]; return s + x * b - a * y; }, 0) / 2);
const inside = ([x, y], ring) => ring.reduce((c, [ax, ay], i) => { const [bx, by] = ring.at(i - 1); return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !c : c; }, false);
/** Trazo relativo con enteros; descarta puntos repetidos tras redondear. */
function path(rings) {
  return rings.map((ring) => {
    const p = ring.filter(([x, y], i) => !i || x !== ring[i - 1][0] || y !== ring[i - 1][1]);
    if (p.length < 4) return '';
    return `M${p[0]}l${p.slice(1, -1).map(([x, y], i) => `${x - p[i][0]},${y - p[i][1]}`).join(' ')}z`;
  }).join('');
}
const box = (pts) => { const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; };
const mid = (pts) => { const [a, b, c, d] = box(pts); return [Math.round((a + c) / 2), Math.round((b + d) / 2)]; };
const biggest = (g) => polys(g).map((p) => p[0]).sort((a, b) => area(b) - area(a))[0];

// ---------- Municipios, un fichero por provincia (milésimas de grado) ----------
const muni = read('municipalities'), towns = feature(muni, muni.objects.municipalities).features;
const provinces = read('provinces'), shapes = feature(provinces, provinces.objects.provinces).features.filter((f) => regionOf(f.id)).sort((a, b) => a.id.localeCompare(b.id));
mkdirSync(`${front}/public/spain`, { recursive: true });
const count = {};
for (const { id } of shapes) {
  const own = towns.filter((t) => t.id.startsWith(id)).sort((a, b) => a.properties.name.localeCompare(b.properties.name, 'es'));
  const [w, s, e, n] = box(own.flatMap((t) => polys(t.geometry).flat(2))), k = Math.cos(((s + n) / 2) * (Math.PI / 180)) * 1000;
  const pt = ([lon, lat]) => [Math.round((lon - w) * k), Math.round((n - lat) * 1000)];
  const near = cities.filter(({ loc: { coordinates: [x, y] } }) => x >= w && x <= e && y >= s && y <= n);
  const people = (t) => Math.max(0, ...near.filter((c) => polys(t.geometry).some((p) => inside(c.loc.coordinates, p[0]))).map((c) => c.population));
  const pop = new Map(own.map((t) => [t.id, people(t)]));
  count[id] = own.length;
  writeFileSync(`${front}/public/spain/${id}.json`, JSON.stringify({
    size: pt([e, s]),
    top: own.filter((t) => !WRONG.includes(t.properties.name)).sort((a, b) => pop.get(b.id) - pop.get(a.id)).slice(0, 10).map((t) => t.id),
    towns: own.map((t) => ({ id: t.id, name: t.properties.name, at: mid(biggest(t.geometry).map(pt)), d: path(polys(t.geometry).flat().map((r) => r.map(pt))) || `M${mid(biggest(t.geometry).map(pt))}m-6,0l6,-6 6,6 -6,6z` })), // los más pequeños, un rombo
  }));
}

// ---------- Provincias (centésimas de grado; Canarias se acerca a la península, como en los mapas del tiempo) ----------
const K = Math.cos((40 * Math.PI) / 180) * 100;
const list = shapes.map((f) => {
  const far = regionOf(f.id) === 'Canarias', pt = ([lon, lat]) => [Math.round((lon + (far ? 5 : 0) + 13.6) * K * 2), Math.round((44 - lat - (far ? 6.6 : 0)) * 200)];
  const rings = polys(f.geometry).map((p) => p[0].map(pt)).filter((r) => area(r) > 3);
  const [x, y] = mid(biggest(f.geometry).map(pt));
  return { code: f.id, name: NAMES[f.id] ?? f.properties.name, region: regionOf(f.id), towns: count[f.id], x, y, d: path(rings) };
}).sort((a, b) => a.name.localeCompare(b.name, 'es'));
writeFileSync(`${front}/src/app/core/spain-map.ts`, `/** Generado con tools/make-spain-map.mjs. Límites © Instituto Geográfico Nacional (CC BY 4.0). Los municipios están en public/spain. */
export interface Province { code: string; name: string; region: string; towns: number; x: number; y: number; d: string }
export const PROVINCES: Province[] = ${JSON.stringify(list)};
`);
console.log(list.length, 'provincias;', Object.values(count).reduce((a, b) => a + b), 'municipios; marco', box(list.map((p) => [p.x, p.y])));
