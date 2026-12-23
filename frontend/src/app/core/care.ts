export interface CProduct { id: string; name: string; brand: string | null; category: string; status: string; favorite: boolean; reorder: boolean; price: number | null; boughtOn: string | null; openedOn: string | null; paoMonths: number | null; expiresOn: string | null; rating: number | null; note: string | null; retiredReason: string | null }
export interface CStep { productId: string; productName: string; active: boolean; note: string | null }
export interface CRoutine { id: string; name: string; period: 'AM' | 'PM' | 'ANY'; active: boolean; steps: CStep[] }
export interface CLog { period: 'AM' | 'PM'; status: 'DONE' | 'PARTIAL' | 'SKIPPED'; routineId: string | null; routineName: string | null; note: string | null; productIds: string[]; productNames: string[] }
export interface CSkin { date: string; dryness: number | null; sensitivity: number | null; irritation: number | null; oiliness: number | null; overall: number | null; note: string | null }
export interface CDay { date: string; am: CLog | null; pm: CLog | null; skin: CSkin | null }
export interface CCal { date: string; am: string | null; pm: string | null; skin: boolean }
export interface CStats { product: CProduct; uses: number; firstUsed: string | null; lastUsed: string | null; routines: string[] }

export const CARE_CATEGORIES = ['Limpiador facial', 'Sérum', 'Hidratante', 'Protector solar', 'Tratamiento', 'Contorno de ojos', 'Cuidado corporal', 'Cuidado capilar', 'Otros'];
export const STATUS_NAMES: Record<string, string> = { AVAILABLE: 'Disponible', IN_USE: 'En uso', UNOPENED: 'Pendiente de abrir', LOW: 'Agotándose', EMPTY: 'Agotado', RETIRED: 'Retirado' };
/** Texto del estado de una rutina: la ausencia de registro NO es incumplimiento. */
export function statusText(s: string | null | undefined): string {
  return s === 'DONE' ? 'Hecha' : s === 'PARTIAL' ? 'A medias' : s === 'SKIPPED' ? 'No la hiciste' : 'Sin apuntar';
}
/** Fecha de caducidad estimada por apertura + PAO (solo orientativa, no es una verificación de seguridad). */
export function paoDate(openedOn: string | null, pao: number | null): string | null {
  if (!openedOn || !pao) return null;
  const [y, m, d] = openedOn.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + pao, d));
  return t.toISOString().slice(0, 10);
}
export function moveStep<T>(items: T[], i: number, delta: -1 | 1): T[] {
  const j = i + delta;
  if (i < 0 || j < 0 || j >= items.length) return items;
  const out = [...items];
  [out[i], out[j]] = [out[j], out[i]];
  return out;
}

const EMOJI: Record<string, string> = { 'Limpiador facial': '🫧', 'Sérum': '💧', 'Hidratante': '🧴', 'Protector solar': '☀️', 'Tratamiento': '🧪', 'Contorno de ojos': '👁️', 'Cuidado corporal': '🛁', 'Cuidado capilar': '💇' };
export function careIcon(category: string): string { return EMOJI[category] ?? '🧴'; }
/** Fecha que manda para un producto: la impresa en el envase o, si no hay, apertura + meses. La que llegue antes. */
export function endOf(p: Pick<CProduct, 'openedOn' | 'paoMonths' | 'expiresOn'>): string | null {
  return [p.expiresOn, paoDate(p.openedOn, p.paoMonths)].filter((d): d is string => !!d).sort()[0] ?? null;
}
/** Rutina que se propone sin preguntar: la del momento y, si no hay, la que vale para cualquiera. */
export function defaultRoutine(routines: CRoutine[], p: 'AM' | 'PM'): CRoutine | null {
  const l = routines.filter((r) => r.active && r.steps.some((s) => s.active));
  return l.find((r) => r.period === p) ?? l.find((r) => r.period === 'ANY') ?? null;
}
