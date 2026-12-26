import type { FionaPose } from '../shared/fiona';
import { ICONS } from './icons';

/** Registro único de módulos de FITona: pantalla principal, color, menú inferior y rutas salen de aquí. Añadir un módulo = añadir una entrada. */
export type ModuleId = 'food' | 'work' | 'health' | 'money' | 'sport' | 'care' | 'travel' | 'wishes' | 'ideas' | 'reading';

/** {@code tab}: pestaña dentro de la pantalla. {@code also}: otras pestañas o rutas que dejan encendido el mismo botón. */
export interface ModuleNavItem { path: string; label: string; icon: string; tab?: string; nuevo?: string; also?: string[]; add?: boolean; aria?: string }

export interface FitModule {
  id: ModuleId;
  name: string;
  description: string;
  /** Trazo SVG 24×24 (icono lineal, hereda el color del texto). */
  icon: string;
  /** Gesto de Fiona que ilustra la tarjeta del módulo. */
  pose: FionaPose;
  /** false = aún no construido: se muestra como «Próximamente» y no se puede abrir. */
  available: boolean;
  home: string;
  /** Rutas (prefijos) que pertenecen al módulo; deciden el menú inferior y el color. */
  owns: string[];
  /** Pantalla «Yo» del módulo. */
  me: string;
  nav: ModuleNavItem[];
}

export const MODULES: readonly FitModule[] = [
  {
    id: 'food', pose: 'cooking', name: 'Comida', description: 'Diario, recetas y plan del día', available: true, home: '/hoy', me: '/yo',
    icon: 'M4 11h16a8 8 0 0 1-16 0z M9 7c0-2 2-2 2-4 M14 7c0-2 2-2 2-4',
    owns: ['/hoy', '/plan', '/registrar', '/recetas', '/alimentos', '/compra', '/nutricion'],
    nav: [
      { path: '/hoy', label: 'Hoy', icon: ICONS.plate },
      { path: '/alimentos', label: 'Alimentos', icon: ICONS.carrot, also: ['/compra'] },
      { path: '/registrar', label: 'Registrar', icon: ICONS.plus, add: true, aria: 'Registrar comida' },
      { path: '/nutricion', label: 'Nutrición', icon: ICONS.target, aria: 'Perfil nutricional', also: ['/plan'] },
      { path: '/recetas', label: 'Recetas', icon: ICONS.recipe },
    ],
  },
  {
    id: 'work', pose: 'working', name: 'Trabajo', description: 'Tareas, reuniones y cuaderno', available: true, home: '/trabajo', me: '/trabajo/yo',
    icon: 'M3 8h18v11H3z M9 8V5h6v3 M3 13h18',
    owns: ['/trabajo'],
    nav: [
      { path: '/trabajo', label: 'Hoy', icon: ICONS.today },
      { path: '/trabajo/tareas', label: 'Tareas', icon: ICONS.tasks },
      { path: '/trabajo', label: 'Añadir', icon: ICONS.plus, nuevo: 'elige', add: true, aria: 'Añadir tarea, nota o reunión' },
      { path: '/trabajo/calendario', label: 'Calendario', icon: ICONS.calendar },
      { path: '/trabajo/historial', label: 'Cuaderno', icon: ICONS.book, also: ['/trabajo/registrar'] },
    ],
  },
  { id: 'health', pose: 'resting', name: 'Salud', description: 'Sueño, medicación y medidas', available: true, home: '/salud', me: '/ajustes', owns: ['/salud'], nav: [
      { path: '/salud', label: 'Hoy', icon: ICONS.today },
      { path: '/salud', label: 'Medicación', icon: ICONS.pill, tab: 'medicacion' },
      { path: '/salud', label: 'Anotar', icon: ICONS.plus, nuevo: 'elige', add: true, aria: 'Anotar algo de salud' },
      { path: '/salud', label: 'Medidas', icon: ICONS.measure, tab: 'mediciones' },
      { path: '/salud', label: 'Más', icon: ICONS.more, tab: 'mas', also: ['sintomas', 'citas', 'ciclo', 'informe'] },
    ],
    icon: 'M12 20s-7-4.5-7-10a4 4 0 0 1 7-2 4 4 0 0 1 7 2c0 5.5-7 10-7 10z' },
  { id: 'money', pose: 'saving', name: 'Economía', description: 'Gastos, ingresos y ahorro', available: true, home: '/economia', me: '/ajustes', owns: ['/economia'], nav: [
      { path: '/economia', label: 'Resumen', icon: ICONS.today },
      { path: '/economia', label: 'Movimientos', icon: ICONS.list, tab: 'movs' },
      { path: '/economia', label: 'Añadir', icon: ICONS.plus, nuevo: 'elige', add: true, aria: 'Añadir gasto o ingreso' },
      { path: '/economia', label: 'Ahorro', icon: ICONS.piggy, tab: 'ahorro' },
      { path: '/economia', label: 'Comparar', icon: ICONS.compare, tab: 'comparar' },
    ],
    icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M14.5 9.5c-.5-1-1.5-1.5-2.5-1.5-1.5 0-2.5.8-2.5 2s1 1.7 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5 M12 6v2 M12 16v2' },
  { id: 'sport', pose: 'sport', name: 'Deporte', description: 'Carreras, fuerza y progreso', available: true, home: '/deporte', me: '/ajustes', owns: ['/deporte'], nav: [
      { path: '/deporte', label: 'Semana', icon: ICONS.today },
      { path: '/deporte', label: 'Calendario', icon: ICONS.calendar, tab: 'calendario' },
      { path: '/deporte', label: 'Entrenar', icon: ICONS.plus, nuevo: 'elige', add: true, aria: 'Registrar o planificar un entrenamiento' },
      { path: '/deporte', label: 'Progreso', icon: ICONS.trend, tab: 'progreso' },
      { path: '/deporte', label: 'Estadísticas', icon: ICONS.compare, tab: 'estadisticas' },
    ],
    icon: 'M5 13a7 7 0 1 0 14 0a7 7 0 1 0-14 0 M12 13V9 M9 3h6 M12 6V3' },
  { id: 'care', pose: 'care', name: 'Cuidado personal', description: 'Rutinas y productos', available: true, home: '/cuidado', me: '/ajustes', owns: ['/cuidado'], nav: [
      { path: '/cuidado', label: 'Hoy', icon: ICONS.today },
      { path: '/cuidado', label: 'Calendario', icon: ICONS.calendar, tab: 'calendario' },
      { path: '/cuidado', label: 'Producto', icon: ICONS.plus, tab: 'productos', nuevo: 'elige', add: true, aria: 'Añadir un producto' },
      { path: '/cuidado', label: 'Productos', icon: ICONS.bottle, tab: 'productos', also: ['reponer'] },
      { path: '/cuidado', label: 'Rutinas', icon: ICONS.steps, tab: 'rutinas' },
    ],
    icon: 'M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z' },
  { id: 'travel', pose: 'thinking', name: 'Viajes', description: 'Mapa y lugares visitados', available: true, home: '/viajes', me: '/ajustes', owns: ['/viajes'], nav: [],
    icon: 'M3 12a9 9 0 1 0 18 0a9 9 0 1 0-18 0 M3 12h18 M12 3c3 3 3 15 0 18 M12 3c-3 3-3 15 0 18' },
  { id: 'wishes', pose: 'saving', name: 'Deseos', description: 'Precios de lo que quieres comprar', available: true, home: '/deseos', me: '/ajustes', owns: ['/deseos'], nav: [],
    icon: 'M4 12V4h8l8 8-8 8z M8 8h.01' },
  { id: 'ideas', pose: 'thinking', name: 'Inspiración', description: 'Vídeos convertidos en fichas', available: true, home: '/inspiracion', me: '/ajustes', owns: ['/inspiracion'], nav: [],
    icon: 'M9.5 18h5 M10.5 21h3 M12 3a6 6 0 0 0-3.6 10.8c.7.6 1.1 1.3 1.1 2.2h5c0-.9.4-1.6 1.1-2.2A6 6 0 0 0 12 3z' },
  { id: 'reading', pose: 'resting', name: 'Lectura', description: 'Tu biblioteca y lo que has leído', available: true, home: '/lectura', me: '/ajustes', owns: ['/lectura'], nav: [],
    icon: ICONS.recipe },
];

/** Menú de las pantallas generales (inicio, agenda, buscar, ajustes…) y de los módulos sin menú propio. El ＋ abre el registro rápido. */
export const GLOBAL_NAV: ModuleNavItem[] = [
  { path: '/inicio', label: 'Inicio', icon: ICONS.home },
  { path: '/agenda', label: 'Agenda', icon: ICONS.calendar, also: ['/semana'] },
  { path: '', label: 'Registrar', icon: ICONS.plus, add: true, aria: 'Registrar en cualquier módulo' },
  { path: '/buscar', label: 'Buscar', icon: ICONS.search },
  { path: '/ajustes', label: 'Yo', icon: ICONS.person, also: ['/mi-fiona', '/yo/perfil'] },
];

/** ¿Está encendido este botón del menú en la dirección actual? */
export function navActive(n: ModuleNavItem, url: string): boolean {
  if (n.add) return false;
  const [path, query] = url.split('#')[0].split('?');
  const tab = new URLSearchParams(query ?? '').get('tab');
  if (n.also?.some((a) => (a.startsWith('/') ? path.startsWith(a) : path === n.path && tab === a))) return true;
  // Las pantallas con pestañas distinguen por ?tab=; las demás, por la ruta (con sus subrutas, salvo la portada del módulo).
  if (path !== n.path) return n.path !== '/trabajo' && n.path !== '' && path.startsWith(n.path + '/');
  return n.path.startsWith('/trabajo/') || (n.tab ?? null) === tab;
}

/** Módulo al que pertenece una URL (null: inicio, entrar, privacidad…). */
export function moduleOf(url: string): FitModule | null {
  const u = url.split('?')[0].split('#')[0];
  return MODULES.find((m) => m.available && m.owns.some((p) => u === p || u.startsWith(p + '/'))) ?? null;
}
