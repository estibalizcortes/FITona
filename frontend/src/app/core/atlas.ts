/** Lógica pura (sin Angular) de Viajes, Agenda y Conexiones. */
import { shortDate } from './format';
import { PROVINCES } from './spain-map';

// ---------- Viajes ----------
export interface Visit { id: string; country: string; city: string | null; date: string | null; endDate?: string | null; note: string | null; wish: boolean; place?: string | null }
export interface Country { code: string; name: string; lat: number; lon: number; continent: string }
export const CONTINENTS: Record<string, string> = { E: 'Europa', A: 'Asia', F: 'África', N: 'América del Norte', S: 'América del Sur', O: 'Oceanía' };

/** «código:latitud,longitud» aproximados del centro de cada país, por continente. */
const RAW: Record<string, string> = {
  E: 'AD:42.5,1.5 AL:41,20 AT:47.5,14.5 BA:44,18 BE:50.6,4.7 BG:42.7,25.3 BY:53.5,28 CH:46.8,8.2 CY:35,33 CZ:49.8,15.5 DE:51,10 DK:56,9.5 EE:58.8,25.8 ES:40,-3.7 FI:64,26 FR:46.5,2.5 GB:53,-1.8 GR:39,22 HR:45.3,15.8 HU:47.2,19.4 IE:53.2,-8 IS:65,-18.5 IT:42.8,12.6 LI:47.1,9.55 LT:55.3,23.9 LU:49.8,6.1 LV:56.9,24.9 MC:43.7,7.4 MD:47.2,28.5 ME:42.7,19.3 MK:41.6,21.7 MT:35.9,14.4 NL:52.2,5.5 NO:61,9 PL:52,19.4 PT:39.6,-8 RO:45.9,25 RS:44.2,20.8 RU:58,55 SE:62,15 SI:46.1,14.8 SK:48.7,19.5 SM:43.9,12.45 UA:49,32 VA:41.9,12.45',
  A: 'AE:24,54 AF:34,66 AM:40.2,45 AZ:40.3,47.7 BD:24,90 BH:26,50.5 BN:4.5,114.7 BT:27.5,90.5 CN:35,103 GE:42,43.5 ID:-2,118 IL:31.4,35 IN:22,79 IQ:33,44 IR:32,54 JO:31,36.5 JP:36,138 KG:41.5,74.5 KH:12.5,105 KP:40,127 KR:36.5,128 KW:29.3,47.7 KZ:48,67 LA:18,103 LB:33.9,35.8 LK:7.5,80.7 MM:21,96 MN:46.8,103 MV:3.2,73 MY:4,102 NP:28.2,84 OM:21,57 PH:12.5,122 PK:30,70 PS:31.9,35.2 QA:25.3,51.2 SA:24,45 SG:1.35,103.8 SY:35,38.5 TH:15.5,101 TJ:38.8,71 TL:-8.8,125.9 TM:39,59.5 TR:39,35 TW:23.7,121 UZ:41.5,64 VN:16,107.5 YE:15.5,47.5',
  F: 'AO:-12,17.5 BF:12.3,-1.6 BI:-3.4,29.9 BJ:9.5,2.3 BW:-22,24 CD:-3,23.5 CF:6.5,20.5 CG:-0.8,15.5 CI:7.5,-5.5 CM:5.5,12.5 CV:16,-24 DJ:11.8,42.6 DZ:28,2.5 EG:26.5,30 ER:15.2,39 ET:9,39.5 GA:-0.6,11.6 GH:7.9,-1.2 GM:13.4,-15.4 GN:10.5,-11 GQ:1.7,10.3 GW:12,-15 KE:0.5,38 KM:-11.7,43.4 LR:6.4,-9.4 LS:-29.6,28.2 LY:27,17 MA:31.8,-7 MG:-19.5,46.7 ML:17,-3.5 MR:20,-10.5 MU:-20.3,57.6 MW:-13.3,34 MZ:-17.5,36 NA:-22,17 NE:17,9 NG:9.5,8 RW:-2,30 SC:-4.6,55.5 SD:15.5,30 SL:8.5,-11.8 SN:14.5,-14.5 SO:5,46 SS:7.5,30 ST:0.3,6.7 SZ:-26.5,31.5 TD:15,19 TG:8.5,1 TN:34,9.5 TZ:-6.3,35 UG:1.3,32.4 ZA:-30,25 ZM:-14,27.8 ZW:-19,29.8',
  N: 'AG:17.1,-61.8 BB:13.2,-59.5 BS:24.5,-77 BZ:17.2,-88.7 CA:58,-105 CR:10,-84 CU:21.7,-79.5 DM:15.4,-61.35 DO:19,-70.4 GD:12.1,-61.7 GT:15.6,-90.3 HN:14.8,-86.5 HT:19,-72.7 JM:18.1,-77.3 KN:17.3,-62.7 LC:13.9,-61 MX:23.5,-102 NI:13,-85 PA:8.5,-80 SV:13.7,-88.9 TT:10.5,-61.3 US:39,-98 VC:13.2,-61.2',
  S: 'AR:-35,-65 BO:-16.7,-64.7 BR:-10,-52 CL:-31,-71 CO:4,-73 EC:-1.5,-78.5 GY:5,-59 PE:-9.5,-75.5 PY:-23.3,-58 SR:4,-56 UY:-32.8,-56 VE:7.5,-66',
  O: 'AU:-25,134 FJ:-17.8,178 FM:6.9,158.2 KI:1.4,173 MH:7.1,171 NR:-0.5,166.9 NZ:-42,173 PG:-6.5,145 PW:7.5,134.6 SB:-9.6,160 TO:-20,-175 TV:-8,178 VU:-16,167 WS:-13.8,-172',
};
/** Proyección de Miller en décimas de grado desde 180° O, 84° N: la misma con la que se generó world-map.ts. */
export function mapPoint(lon: number, lat: number): [number, number] {
  const miller = (l: number) => (225 / Math.PI) * Math.log(Math.tan(Math.PI / 4 + (l * Math.PI) / 450));
  return [Math.round((lon + 180) * 10), Math.round((miller(84) - miller(lat)) * 10)];
}
let names: Intl.DisplayNames | null = null;
export function countryName(code: string): string {
  names ??= new Intl.DisplayNames(['es'], { type: 'region' });
  return names.of(code) ?? code;
}
export const COUNTRIES: Country[] = Object.entries(RAW).flatMap(([continent, list]) =>
  list.split(' ').map((s) => {
    const [code, ll] = s.split(':');
    const [lat, lon] = ll.split(',').map(Number);
    return { code, name: countryName(code), lat, lon, continent };
  })).sort((a, b) => a.name.localeCompare(b.name, 'es'));

export function travelStats(visits: Visit[]) {
  const visited = new Set(visits.filter((v) => !v.wish).map((v) => v.country));
  const wished = new Set(visits.filter((v) => v.wish && !visited.has(v.country)).map((v) => v.country));
  const cities = new Set(visits.filter((v) => !v.wish && v.city).map((v) => `${v.country}|${v.city!.toLocaleLowerCase('es')}`)).size;
  const byContinent = Object.entries(CONTINENTS).map(([id, name]) => {
    const all = COUNTRIES.filter((c) => c.continent === id);
    return { id, name, total: all.length, visited: all.filter((c) => visited.has(c.code)).length };
  });
  return { visited, wished, cities, byContinent, percent: Math.round((visited.size / COUNTRIES.length) * 1000) / 10 };
}

// ---------- Viajes por España ----------
export interface Town { id: string; name: string; at: [number, number]; d: string }
/** Municipios de una provincia: `size` es el ancho y alto del mapa; `top`, los más habitados. */
export interface ProvinceMap { size: [number, number]; top: string[]; towns: Town[] }
const provinceMaps = new Map<string, Promise<ProvinceMap>>();
export function provinceMap(code: string): Promise<ProvinceMap> {
  let map = provinceMaps.get(code);
  if (!map) {
    map = fetch(`/spain/${code}.json`).then((r) => { if (!r.ok) throw new Error(`Provincia ${code}: ${r.status}`); return r.json() as Promise<ProvinceMap>; });
    map.catch(() => provinceMaps.delete(code));
    provinceMaps.set(code, map);
  }
  return map;
}
export const provinceName = (place?: string | null): string => PROVINCES.find((p) => p.code === place?.slice(0, 2))?.name ?? '';

/** Los códigos de municipio (5 cifras) empiezan por el de su provincia (2). */
export function spainStats(visits: Visit[]) {
  const own = visits.filter((v) => v.country === 'ES' && v.place);
  const codes = (wish: boolean) => new Set(own.filter((v) => v.wish === wish).flatMap((v) => [v.place!, v.place!.slice(0, 2)]));
  const visited = codes(false), wished = new Set([...codes(true)].filter((c) => !visited.has(c)));
  const size = (s: Set<string>, n: number) => [...s].filter((c) => c.length === n).length;
  const regions = [...new Set(PROVINCES.map((p) => p.region))].map((name) => {
    const inside = PROVINCES.filter((p) => p.region === name);
    return { name, total: inside.reduce((n, p) => n + p.towns, 0), visited: [...visited].filter((c) => c.length === 5 && inside.some((p) => c.startsWith(p.code))).length };
  }).filter((r) => r.visited).sort((a, b) => b.visited - a.visited);
  const wishes = new Set(own.filter((v) => v.wish && wished.has(v.place!)).map((v) => v.place)).size;
  return { visited, wished, provinces: size(visited, 2), towns: size(visited, 5), wishes, regions };
}

export function visitTitle(v: Visit): string {
  const area = provinceName(v.place) || countryName(v.country);
  return !v.city || v.city === area ? area : `${v.city}, ${area}`;
}
/** «4 ago – 12 ago 2025 · 9 días». Sin fecha, los viajes hechos lo dicen con naturalidad. */
export function visitDates(v: Visit): string {
  if (!v.date) return v.wish ? '' : 'Sin fecha';
  if (!v.endDate || v.endDate === v.date) return shortDate(v.date);
  const from = v.date.slice(0, 4) === v.endDate.slice(0, 4) ? shortDate(v.date).replace(/ \d{4}$/, '') : shortDate(v.date);
  return `${from} – ${shortDate(v.endDate)} · ${Math.round((Date.parse(v.endDate) - Date.parse(v.date)) / 864e5) + 1} días`;
}

// ---------- Agenda ----------
export interface Habit { id: string; title: string; module: string; days: string; priority: Priority; done: string[] }
export type Priority = 'LOW' | 'NORMAL' | 'HIGH';
export interface AgendaTask { id: string; title: string; status: string; priority: Priority; dueDate: string | null; recurrence: string; projectId: string | null; projectName: string | null; parentId: string | null }
export interface CalItem { module: string; kind: string; date: string; time: string | null; title: string; route: string }
export interface Entry { type: 'habit' | 'task' | 'event'; id: string; title: string; module: string; time: string | null; priority: Priority; done: boolean; recurring: boolean; kind: string; route: string }

export function addDays(iso: string, n: number): string {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** 0 = lunes … 6 = domingo. */
export const weekday = (iso: string): number => (new Date(iso + 'T00:00:00Z').getUTCDay() + 6) % 7;
export function weekOf(iso: string): string[] {
  const monday = addDays(iso, -weekday(iso));
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
const RANK: Record<Priority, number> = { HIGH: 0, NORMAL: 1, LOW: 2 };
const taskEntry = (t: AgendaTask): Entry => ({ type: 'task', id: t.id, title: t.title, module: 'work', time: null, priority: t.priority, done: t.status === 'DONE', recurring: t.recurrence !== 'NONE', kind: 'Tarea', route: '/trabajo/tareas' });

/** Junta calendario, tareas y hábitos por día. Las tareas salen de su propia lista (con prioridad), no del calendario. */
export function buildWeek(days: string[], events: CalItem[], tasks: AgendaTask[], habits: Habit[]): { date: string; entries: Entry[] }[] {
  return days.map((date) => ({
    date,
    entries: [
      ...events.filter((e) => e.date === date && e.kind !== 'Tarea').map((e, i): Entry => ({ type: 'event', id: `${date}-${i}`, title: e.title, module: e.module, time: e.time, priority: 'NORMAL', done: false, recurring: false, kind: e.kind, route: e.route })),
      ...tasks.filter((t) => t.dueDate === date).map(taskEntry),
      ...habits.filter((h) => h.days[weekday(date)] === '1').map((h): Entry => ({ type: 'habit', id: h.id, title: h.title, module: h.module, time: null, priority: h.priority, done: h.done.includes(date), recurring: true, kind: 'Hábito', route: '/agenda' })),
    ].sort((a, b) => Number(a.done) - Number(b.done) || (a.time ?? '99').localeCompare(b.time ?? '99') || RANK[a.priority] - RANK[b.priority]),
  }));
}
/** Lo que pide atención: tareas abiertas vencidas o de prioridad alta. */
export function priorities(tasks: AgendaTask[], today: string): (Entry & { due: string | null; overdue: boolean })[] {
  return tasks.filter((t) => t.status !== 'DONE' && (t.priority === 'HIGH' || (!!t.dueDate && t.dueDate < today)))
    .sort((a, b) => (a.dueDate ?? '9999').localeCompare(b.dueDate ?? '9999'))
    .map((t) => ({ ...taskEntry(t), due: t.dueDate, overdue: !!t.dueDate && t.dueDate < today }));
}

// ---------- Conexiones ----------
export interface GNode { id: string; label: string; module: string; kind: string; route: string }
export interface Graph { nodes: (GNode & { x: number; y: number })[]; edges: [string, string][] }
export interface GraphInput {
  modules: { id: string; name: string; home: string }[];
  tasks: AgendaTask[];
  habits: Habit[];
  goals: { id: string; name: string; percent: number }[];
  visits: Visit[];
  events: CalItem[];
}

const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function buildGraph(d: GraphInput): Graph {
  const nodes: GNode[] = [], edges: [string, string][] = [];
  const add = (n: GNode, parent: string) => { if (!nodes.some((x) => x.id === n.id)) { nodes.push(n); edges.push([parent, n.id]); } };
  nodes.push({ id: 'me', label: 'Tú', module: 'me', kind: 'Centro', route: '/inicio' });
  for (const m of d.modules) add({ id: `m:${m.id}`, label: m.name, module: m.id, kind: 'Módulo', route: m.home }, 'me');
  const hub = (m: string) => (nodes.some((n) => n.id === `m:${m}`) ? `m:${m}` : 'me');
  const open = d.tasks.filter((t) => t.status !== 'DONE').slice(0, 30);
  for (const t of open) if (t.projectId) add({ id: `p:${t.projectId}`, label: t.projectName ?? 'Proyecto', module: 'work', kind: 'Proyecto', route: '/trabajo/tareas' }, hub('work'));
  for (const t of open) {
    const parent = t.parentId && open.some((x) => x.id === t.parentId) ? `t:${t.parentId}` : t.projectId ? `p:${t.projectId}` : hub('work');
    add({ id: `t:${t.id}`, label: t.title, module: 'work', kind: 'Tarea', route: '/trabajo/tareas' }, parent);
  }
  for (const h of d.habits) add({ id: `h:${h.id}`, label: h.title, module: h.module, kind: 'Hábito', route: '/agenda' }, hub(h.module));
  for (const g of d.goals) add({ id: `g:${g.id}`, label: `${g.name} (${Math.round(g.percent)} %)`, module: 'money', kind: 'Objetivo de ahorro', route: '/economia' }, hub('money'));
  for (const v of d.visits) add({ id: `v:${v.country}`, label: countryName(v.country), module: 'travel', kind: v.wish ? 'Viaje deseado' : 'País visitado', route: '/viajes' }, hub('travel'));
  for (const e of d.events.filter((x) => x.kind !== 'Tarea').slice(0, 20)) add({ id: `e:${e.module}:${norm(e.title)}`, label: e.title, module: e.module, kind: e.kind, route: e.route }, hub(e.module));
  // Relaciones reales entre módulos: algo que nombra un país o una ciudad de tus viajes queda unido a ese viaje.
  for (const v of d.visits) {
    const words = [countryName(v.country), v.city].filter((w): w is string => !!w && w.length > 2).map((w) => new RegExp(`\\b${norm(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`));
    for (const n of nodes) {
      if (n.module !== 'travel' && n.kind !== 'Módulo' && n.id !== 'me' && words.some((re) => re.test(norm(n.label))) && !edges.some(([a, b]) => a === n.id && b === `v:${v.country}`)) edges.push([n.id, `v:${v.country}`]);
    }
  }
  return { nodes: layout(nodes), edges };
}

/** Disposición determinista: centro, módulos en círculo y sus elementos en abanico hacia fuera. */
function layout(nodes: GNode[]): Graph['nodes'] {
  const hubs = nodes.filter((n) => n.kind === 'Módulo');
  return nodes.map((n) => {
    if (n.id === 'me') return { ...n, x: 0, y: 0 };
    const h = Math.max(0, hubs.findIndex((x) => x.module === n.module));
    const sector = (2 * Math.PI) / Math.max(1, hubs.length), base = h * sector - Math.PI / 2;
    if (n.kind === 'Módulo') return { ...n, x: Math.cos(base) * 140, y: Math.sin(base) * 140 };
    const kids = nodes.filter((x) => x.kind !== 'Módulo' && x.id !== 'me' && x.module === n.module);
    const i = kids.indexOf(n), perRing = 4, ring = Math.floor(i / perRing), inRing = Math.min(perRing, kids.length - ring * perRing);
    const a = base + (((i % perRing) + 0.5) / inRing - 0.5) * sector * 0.95 + (ring % 2 ? 0.05 : 0);
    const r = 215 + ring * 95 + ((i % perRing) % 2) * 48; // alterno: que los nombres no se pisen
    return { ...n, x: Math.cos(a) * r, y: Math.sin(a) * r };
  });
}
