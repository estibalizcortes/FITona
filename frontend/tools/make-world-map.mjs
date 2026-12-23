// Genera src/app/core/world-map.ts (silueta de cada país) a partir de Natural Earth 1:50m (dominio público), paquete world-atlas (ISC).
// No hace falta para compilar. Uso, en una carpeta aparte: npm i world-atlas@2 topojson-client@3 i18n-iso-countries@7
//   node tools/make-world-map.mjs /ruta/a/esa/carpeta/node_modules
import { readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const dir = process.argv[2], req = createRequire(import.meta.url), json = (p) => JSON.parse(readFileSync(join(dir, p), 'utf8'));
const { feature } = req(join(dir, 'topojson-client/dist/topojson-client.js'));
const topo = json('world-atlas/countries-50m.json');
const alpha2 = new Map(json('i18n-iso-countries/codes.json').map(([a2, , num]) => [num, a2]));
const TOLERANCE = 0.22, MIN_AREA = 0.12; // grados: detalle suficiente para acercar un continente

// Simplifica por arcos compartidos: las fronteras vecinas siguen encajando sin huecos.
function simplify(p) {
  if (p.length < 3) return p;
  const [ax, ay] = p[0], [bx, by] = p.at(-1), dx = bx - ax, dy = by - ay, len = Math.hypot(dx, dy);
  let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) {
    const d = len ? Math.abs(dy * (p[i][0] - ax) - dx * (p[i][1] - ay)) / len : Math.hypot(p[i][0] - ax, p[i][1] - ay);
    if (d > far) { far = d; at = i; }
  }
  return far <= TOLERANCE ? [p[0], p.at(-1)] : [...simplify(p.slice(0, at + 1)).slice(0, -1), ...simplify(p.slice(at))];
}
const { scale: [kx, ky], translate: [tx, ty] } = topo.transform;
topo.arcs = topo.arcs.map((arc) => { let x = 0, y = 0; return simplify(arc.map(([dx, dy]) => [(x += dx) * kx + tx, (y += dy) * ky + ty])); });
delete topo.transform;

const D = 180 / Math.PI, miller = (lat) => 1.25 * Math.log(Math.tan(Math.PI / 4 + (0.4 * lat) / D)) * D;
const point = ([lon, lat]) => [Math.round((lon + 180) * 10), Math.round((miller(84) - miller(lat)) * 10)]; // igual que mapPoint() en atlas.ts
const area = (r) => Math.abs(r.reduce((s, [x, y], i) => { const [u, v] = r[(i + 1) % r.length]; return s + x * v - u * y; }, 0)) / 2;
function path(ring) {
  let [x, y] = point(ring[0]), out = `M${x},${y}l`, n = 0;
  for (const q of ring.slice(1, -1)) { const [u, v] = point(q); if (u === x && v === y) continue; out += `${n++ ? ' ' : ''}${u - x},${v - y}`; [x, y] = [u, v]; }
  return n > 1 ? out + 'z' : '';
}
// Un anillo que cruza el meridiano 180 (Rusia, Fiyi) se dibuja entero a cada lado: el recorte lo hace el propio mapa.
function unwrap(ring) {
  let turn = 0;
  const out = ring.map(([lon, lat], i) => { if (i) { const d = lon - ring[i - 1][0]; if (d > 180) turn -= 360; else if (d < -180) turn += 360; } return [lon + turn, lat]; });
  const lons = out.map((q) => q[0]), copy = (k) => out.map(([lon, lat]) => [lon + k, lat]);
  return Math.max(...lons) > 180.05 ? [out, copy(-360)] : Math.min(...lons) < -180.05 ? [out, copy(360)] : [out];
}
const shapes = {}; let rest = '';
for (const g of topo.objects.countries.geometries) {
  if (g.id === '010') continue; // Antártida
  const geo = feature(topo, g).geometry, rings = (geo.type === 'Polygon' ? [geo.coordinates] : geo.coordinates).flatMap((p) => unwrap(p[0])).filter((r) => area(r) >= MIN_AREA);
  const d = rings.map(path).join(''), code = alpha2.get(g.id);
  if (code && d) shapes[code] = d; else rest += d;
}
writeFileSync(new URL('../src/app/core/world-map.ts', import.meta.url), `/** Generado con tools/make-world-map.mjs. Natural Earth 1:50m (dominio público). Coordenadas: ver mapPoint() en atlas.ts. */
export const SHAPES: Record<string, string> = ${JSON.stringify(shapes)};
/** Tierra sin código propio en la lista de países: solo se dibuja. */
export const OTHER_LAND = ${JSON.stringify(rest)};
`);
