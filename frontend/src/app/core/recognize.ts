import { parseQty } from './format';
import { Food, ItemRequest, QuantityStatus, Recognition, RecognitionItem } from './models';

/** Elemento listo para calcular y guardar en el diario (lo usa «Registrar comida»). */
export interface DraftItem { label: string; req: ItemRequest }

/** Fila editable de la propuesta. `variantId === null` = «apuntar sin cifras». */
export interface ProposalRow {
  name: string;
  candidates: Food[];
  variantId: number | null;
  grams: string;
  /** Estado de la cantidad: lo escrito por la persona, lo estimado (revisar) o lo desconocido (nunca se rellena). */
  status: QuantityStatus;
  /** Medida casera propuesta («2 cucharadas»); se pierde en cuanto la persona escribe sus propios gramos. */
  quantity: number | null;
  unitCode: string | null;
  basis: RecognitionItem['basis'];
}

const UNIT_NAMES: Record<string, [string, string]> = {
  TBSP: ['cucharada', 'cucharadas'], TSP: ['cucharadita', 'cucharaditas'], GLASS: ['vaso', 'vasos'], CUP: ['taza', 'tazas'],
  BOWL: ['bol', 'boles'], PLATE: ['plato', 'platos'], HANDFUL: ['puñado', 'puñados'], SLICE: ['rebanada', 'rebanadas'],
  PIECE: ['trozo', 'trozos'], SERVING: ['ración', 'raciones'], PORTION: ['porción', 'porciones'], CAN: ['lata', 'latas'],
  TUB: ['tarrina', 'tarrinas'], PACK: ['paquete', 'paquetes'], PINCH: ['pizca', 'pizcas'], SPLASH: ['chorrito', 'chorritos'],
  CLOVE: ['diente', 'dientes'], SQUARE: ['onza', 'onzas'], UNIT: ['unidad', 'unidades'],
};

/** «2 cucharadas», «1 bol», «medio» → texto para mostrar. */
export function measureText(quantity: number, unitCode: string): string {
  const n = UNIT_NAMES[unitCode];
  return `${quantity} ${n ? (quantity === 1 ? n[0] : n[1]) : unitCode}`;
}

/** Gramos de una medida casera según la porción que el alimento tiene en el catálogo, o null si no la tiene (no se adivina). */
export function gramsFromMeasure(food: Food | undefined, quantity: number | null, unitCode: string | null): number | null {
  const p = food?.portions.find((x) => x.unitCode === unitCode);
  return p && quantity ? Math.round(quantity * p.grams) : null;
}

/** De la propuesta del servidor a filas editables. Gramos desconocidos = campo vacío: nunca se rellena con un número inventado. */
export function rowsFromProposal(r: Recognition): ProposalRow[] {
  return r.items.map((it) => ({
    name: it.name,
    candidates: it.candidates,
    variantId: it.candidates[0]?.variantId ?? null,
    grams: it.grams ? String(it.grams) : '',
    status: it.status,
    quantity: it.quantity,
    unitCode: it.unitCode,
    basis: it.basis,
  }));
}

/** Cambia de alimento: una medida casera se recalcula con las porciones del nuevo (o queda desconocida si no las tiene). */
export function withFood(row: ProposalRow, variantId: number | null): ProposalRow {
  const next = { ...row, variantId };
  if (row.status === 'ESTIMATED' && row.quantity && row.unitCode && row.basis !== 'AI') {
    const g = gramsFromMeasure(row.candidates.find((c) => c.variantId === variantId), row.quantity, row.unitCode);
    next.grams = g === null ? '' : String(g);
    next.status = g === null ? 'UNKNOWN' : 'ESTIMATED';
  }
  return next;
}

/** Escribir gramos los confirma y descarta la medida casera. */
export function withGrams(row: ProposalRow, grams: string): ProposalRow {
  const typed = grams.trim() !== '';
  return { ...row, grams, status: typed ? 'CONFIRMED' : 'UNKNOWN', quantity: null, unitCode: null, basis: typed ? 'TEXT_GRAMS' : null };
}

/** De las filas confirmadas a elementos del diario. Un alimento elegido exige gramos; sin alimento se apunta como texto sin cifras. */
export function rowsToDraft(rows: ProposalRow[]): { items: DraftItem[]; error: string } {
  const items: DraftItem[] = [];
  for (const r of rows) {
    const food = r.candidates.find((c) => c.variantId === r.variantId);
    if (!food) {
      items.push({ label: `${r.name} (sin cifras)`, req: { freeText: r.name } });
      continue;
    }
    const g = parseQty(r.grams);
    if (!Number.isFinite(g) || g <= 0) {
      return { items: [], error: `Indica los gramos de «${r.name}» o elige «Apuntar sin cifras».` };
    }
    // La medida casera sin tocar se guarda como tal: el motor la convierte y deja constancia de que es aproximada.
    if (r.status === 'ESTIMATED' && r.quantity && r.unitCode && r.basis !== 'AI' && gramsFromMeasure(food, r.quantity, r.unitCode) !== null) {
      items.push({ label: `${food.displayName} · ${measureText(r.quantity, r.unitCode)}`, req: { variantId: food.variantId, quantity: r.quantity, unitCode: r.unitCode } });
      continue;
    }
    items.push({ label: `${food.displayName} · ${g} g`, req: { variantId: food.variantId, quantity: g, unitCode: 'G' } });
  }
  return { items, error: '' };
}
