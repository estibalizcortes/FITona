import { parseQty } from './format';
import { Food, ItemRequest, Recognition } from './models';

/** Elemento listo para calcular y guardar en el diario (lo usa «Registrar comida»). */
export interface DraftItem { label: string; req: ItemRequest }

/** Fila editable de la propuesta. `variantId === null` = «apuntar sin cifras». */
export interface ProposalRow {
  name: string;
  candidates: Food[];
  variantId: number | null;
  grams: string;
  /** Cantidad estimada por la IA (se avisa de que hay que revisarla). */
  estimated: boolean;
}

/** De la propuesta del servidor a filas editables. Gramos desconocidos = campo vacío: nunca se rellena con un número inventado. */
export function rowsFromProposal(r: Recognition): ProposalRow[] {
  return r.items.map((it) => ({
    name: it.name,
    candidates: it.candidates,
    variantId: it.candidates[0]?.variantId ?? null,
    grams: it.grams ? String(it.grams) : '',
    estimated: r.source === 'AI' && !!it.grams,
  }));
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
    items.push({ label: `${food.displayName} · ${g} g`, req: { variantId: food.variantId, quantity: g, unitCode: 'G' } });
  }
  return { items, error: '' };
}
