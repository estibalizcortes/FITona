import { shiftDate } from './format';
import { EXPENSE_CATEGORIES, INCOME_CATEGORIES } from './money';
import { CARE_CATEGORIES } from './care';
import { parseTimes } from './health';

export type PhotoKind = 'SPORT' | 'MONEY' | 'CARE' | 'HEALTH' | 'MEDICINE' | 'WORK' | 'LABEL' | 'WISH';
/** Lo leído (y corregido) de un elemento: siempre texto, tal y como se ve en el formulario; '' = sin dato. */
export type Values = Record<string, string>;
export interface PhotoItem { fields: Record<string, string | number | null>; doubtful: string[] }
export interface PhotoReading { items: PhotoItem[]; unreadable: boolean }
export interface PhotoField {
  key: string; label: string; type: 'text' | 'long' | 'num' | 'date' | 'time' | 'select';
  options?: [string, string][]; required?: boolean; show?: (v: Values) => boolean;
}
export interface PhotoConfig {
  title: string; ask: string; one: string; many: string;
  /** Qué viaja en la imagen: se dice antes de cada envío. */
  sends: string;
  /** Texto del botón cuando lo leído no se guarda aún, sino que pasa a un formulario. */
  action?: string;
  /** Datos delicados: además hay que marcar que se han comprobado antes de guardar. */
  check?: string;
  pdf?: boolean; fields: PhotoField[];
}
const pairs = (l: string[]): [string, string][] => l.map((x) => [x, x]);
const kindIs = (...k: string[]) => (v: Values): boolean => k.includes(v['kind']);

export const PHOTO: Record<PhotoKind, PhotoConfig> = {
  SPORT: {
    title: 'Leer captura de entreno', ask: 'Sube capturas de Garmin Connect, Strava o cualquier otra aplicación. Si un entreno ocupa varias, súbelas juntas.', one: 'entrenamiento', many: 'entrenamientos',
    sends: 'la actividad, la fecha y tus pulsaciones',
    fields: [
      { key: 'type', label: 'Actividad', type: 'select', required: true, options: [['RUN', 'Carrera'], ['STRENGTH', 'Fuerza'], ['BACHATA', 'Bachata'], ['WALK', 'Caminata'], ['CUSTOM', 'Otra']] },
      { key: 'label', label: 'Nombre de la actividad', type: 'text', required: true, show: (v) => v['type'] === 'CUSTOM' },
      { key: 'date', label: 'Fecha', type: 'date', required: true }, { key: 'durationMin', label: 'Duración (min)', type: 'num', required: true },
      { key: 'distanceKm', label: 'Distancia (km)', type: 'num', show: (v) => v['type'] !== 'STRENGTH' && v['type'] !== 'BACHATA' }, { key: 'avgHr', label: 'Pulso medio', type: 'num' },
      { key: 'maxHr', label: 'Pulso máximo', type: 'num' }, { key: 'kcal', label: 'Calorías del reloj', type: 'num' }, { key: 'elevationM', label: 'Desnivel (m)', type: 'num', show: (v) => v['type'] !== 'STRENGTH' && v['type'] !== 'BACHATA' }, { key: 'steps', label: 'Pasos', type: 'num', show: (v) => v['type'] === 'RUN' || v['type'] === 'WALK' },
    ],
  },
  MONEY: {
    title: 'Leer tique o movimientos', ask: 'Un tique, una factura o una captura de los movimientos del banco.', one: 'movimiento', many: 'movimientos', pdf: true,
    sends: 'comercios, importes y fechas. Tapa o recorta el número de cuenta y el nombre si salen',
    fields: [
      { key: 'kind', label: 'Tipo', type: 'select', required: true, options: [['EXPENSE', 'Gasto'], ['INCOME', 'Ingreso'], ['TRANSFER', 'Traspaso entre mis cuentas']] },
      { key: 'title', label: 'Concepto', type: 'text', required: true }, { key: 'amount', label: 'Importe (€)', type: 'num', required: true }, { key: 'date', label: 'Fecha', type: 'date', required: true },
      { key: 'category', label: 'Categoría', type: 'select', show: kindIs('EXPENSE', 'INCOME'), options: pairs([...new Set([...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES])]) },
      { key: 'accountId', label: 'Cuenta', type: 'select', options: [] }, { key: 'toAccountId', label: 'Hacia', type: 'select', options: [], show: kindIs('TRANSFER') },
    ],
  },
  CARE: {
    title: 'Fotografiar un producto', ask: 'Haz una foto por delante y otra por detrás. Con eso se rellena la ficha.', one: 'producto', many: 'productos', sends: 'solo el envase',
    fields: [
      { key: 'name', label: 'Nombre', type: 'text', required: true }, { key: 'brand', label: 'Marca', type: 'text' }, { key: 'category', label: 'Categoría', type: 'select', options: pairs(CARE_CATEGORIES) },
      { key: 'size', label: 'Cantidad', type: 'text' }, { key: 'paoMonths', label: 'Meses una vez abierto', type: 'num' }, { key: 'expiresOn', label: 'Caducidad impresa', type: 'date' },
    ],
  },
  HEALTH: {
    title: 'Leer sueño o medidas', ask: 'Captura del sueño de Garmin, o foto de la báscula, el termómetro o el tensiómetro.', one: 'dato', many: 'datos', sends: 'datos de tu salud (sueño, peso, pulso…)',
    fields: [
      { key: 'kind', label: 'Qué es', type: 'select', required: true, options: [['SLEEP', 'Sueño'], ['WEIGHT', 'Peso (kg)'], ['TEMPERATURE', 'Temperatura (°C)'], ['HEART_RATE', 'Pulso (lpm)'], ['BLOOD_PRESSURE', 'Tensión (mmHg)'], ['CUSTOM', 'Otra medida']] },
      { key: 'label', label: 'Nombre de la medida', type: 'text', required: true, show: kindIs('CUSTOM') }, { key: 'date', label: 'Fecha', type: 'date', required: true },
      { key: 'bed', label: 'Me acosté', type: 'time', required: true, show: kindIs('SLEEP') }, { key: 'wake', label: 'Me levanté', type: 'time', required: true, show: kindIs('SLEEP') },
      { key: 'awakenings', label: 'Despertares', type: 'num', show: kindIs('SLEEP') },
      { key: 'value', label: 'Valor', type: 'num', required: true, show: (v) => !!v['kind'] && v['kind'] !== 'SLEEP' }, { key: 'value2', label: 'Diastólica (la baja)', type: 'num', required: true, show: kindIs('BLOOD_PRESSURE') },
      { key: 'unit', label: 'Unidad', type: 'text', show: kindIs('CUSTOM') },
    ],
  },
  MEDICINE: {
    title: 'Leer un medicamento', ask: 'Foto de la caja, la receta o la etiqueta de la farmacia. La pauta solo se rellena si está escrita para ti.', one: 'medicamento', many: 'medicamentos', pdf: true,
    sends: 'el medicamento y, si sale, tu receta. Tapa tu nombre y tu número de tarjeta sanitaria', check: 'He comparado estos datos con la caja o la receta y son correctos',
    fields: [
      { key: 'name', label: 'Medicamento', type: 'text', required: true }, { key: 'dose', label: 'Dosis', type: 'text' }, { key: 'frequency', label: 'Cada cuánto', type: 'text' }, { key: 'times', label: 'Horas (09:00, 21:00)', type: 'text' },
    ],
  },
  WORK: {
    title: 'Leer documento o captura', ask: 'Un correo, una pizarra, tu libreta o un PDF. De ahí salen tareas, reuniones y notas.', one: 'elemento', many: 'elementos', pdf: true,
    sends: 'todo lo que se lea en la imagen. No subas documentos que tu empresa no permita sacar',
    fields: [
      { key: 'kind', label: 'Tipo', type: 'select', required: true, options: [['TASK', 'Tarea'], ['INCIDENT', 'Incidencia'], ['MEETING', 'Reunión'], ['NOTE', 'Nota']] }, { key: 'title', label: 'Título', type: 'text', required: true },
      { key: 'date', label: 'Fecha', type: 'date', show: kindIs('TASK', 'INCIDENT', 'NOTE') }, { key: 'day', label: 'Día de la reunión', type: 'date', required: true, show: kindIs('MEETING') }, { key: 'time', label: 'Hora', type: 'time', show: kindIs('MEETING') },
      { key: 'priority', label: 'Prioridad', type: 'select', options: [['NORMAL', 'Normal'], ['HIGH', 'Alta'], ['LOW', 'Baja']], show: kindIs('TASK', 'INCIDENT') }, { key: 'body', label: 'Detalle', type: 'long' },
    ],
  },
  WISH: {
    title: 'Leer captura del producto', ask: 'Una captura de la tienda donde se vean el producto, la talla elegida y el precio. El enlace se añade después.', one: 'producto', many: 'productos', action: 'Usar estos datos',
    sends: 'el producto, la talla y el precio. Recorta tu nombre o tu dirección si salen',
    fields: [{ key: 'title', label: 'Producto', type: 'text' }, { key: 'variant', label: 'Talla o modelo', type: 'text' }, { key: 'price', label: 'Precio (€)', type: 'num' }],
  },
  LABEL: {
    title: 'Leer etiqueta', ask: 'Foto de la tabla nutricional y, si quieres, otra del frontal.', one: 'alimento', many: 'alimentos', sends: 'solo la etiqueta', action: 'Usar estos valores',
    fields: [
      { key: 'name', label: 'Nombre', type: 'text' }, { key: 'brand', label: 'Marca', type: 'text' }, { key: 'kcal', label: 'Energía (kcal)', type: 'num' }, { key: 'protein', label: 'Proteínas (g)', type: 'num' },
      { key: 'carbs', label: 'Hidratos (g)', type: 'num' }, { key: 'sugars', label: 'Azúcares (g)', type: 'num' }, { key: 'fat', label: 'Grasas (g)', type: 'num' }, { key: 'satFat', label: 'Saturadas (g)', type: 'num' },
      { key: 'fiber', label: 'Fibra (g)', type: 'num' }, { key: 'salt', label: 'Sal (g)', type: 'num' }, { key: 'servingG', label: 'Gramos por ración', type: 'num' },
    ],
  },
};

const text = (v: unknown): string => (v === null || v === undefined ? '' : typeof v === 'number' ? String(v).replace('.', ',') : String(v));

/** De lo que devuelve el servidor a los textos del formulario. Lo que no se leyó queda vacío: nunca se rellena con un valor supuesto. */
export function toValues(kind: PhotoKind, item: PhotoItem): Values {
  const f = { ...item.fields };
  if (kind === 'SPORT') f['durationMin'] = typeof f['seconds'] === 'number' ? Math.max(1, Math.round(f['seconds'] / 60)) : null;
  if (kind === 'WORK') f['day'] = f['date'];
  // Conversión exacta de unidades (1 kcal = 4,184 kJ), no una estimación.
  if (kind === 'LABEL' && f['kcal'] === null && typeof f['kj'] === 'number') f['kcal'] = Math.round((f['kj'] / 4.184) * 10) / 10;
  return Object.fromEntries(PHOTO[kind].fields.map((x) => [x.key, text(f[x.key])]));
}
/** Número escrito con coma o punto; null si está vacío y NaN si no es un número. */
export function numOf(v: string | undefined): number | null {
  const s = (v ?? '').trim();
  return s === '' ? null : /^\d+([.,]\d+)?$/.test(s) ? Number(s.replace(',', '.')) : NaN;
}
/** Primer problema que impide guardar, o null. */
export function problemOf(kind: PhotoKind, v: Values): string | null {
  for (const f of PHOTO[kind].fields) {
    if (f.show && !f.show(v)) continue;
    if (f.required && !(v[f.key] ?? '').trim()) return `Falta: ${f.label.toLowerCase()}`;
    if (f.type === 'num' && Number.isNaN(numOf(v[f.key]))) return `${f.label}: escribe un número`;
  }
  if (kind === 'MEDICINE' && !parseTimes(v['times'] ?? '')) return 'Escribe las horas así: 09:00, 21:00';
  if (kind !== 'MONEY' || v['kind'] !== 'TRANSFER') return null;
  return !v['accountId'] || !v['toAccountId'] ? 'Elige las dos cuentas del traspaso' : v['accountId'] === v['toAccountId'] ? 'Las dos cuentas del traspaso son la misma' : null;
}

const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** Movimiento ya guardado que parece el mismo: igual importe y tipo, y fecha igual o a un día (el banco suele apuntar al día siguiente). */
export function sameTx<T extends { date: string; amount: number; kind: string; title: string }>(t: { date: string; amount: number; kind: string; title: string }, saved: T[]): T | null {
  const near = saved.filter((s) => s.kind === t.kind && Math.abs(s.amount - t.amount) < 0.005 && s.date >= shiftDate(t.date, -1) && s.date <= shiftDate(t.date, 1));
  const words = new Set(plain(t.title).split(' ').filter((w) => w.length > 2));
  return near.find((s) => plain(s.title).split(' ').some((w) => words.has(w))) ?? near.find((s) => s.date === t.date) ?? null;
}
export { plain };
