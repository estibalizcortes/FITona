/** Agrupa por apartado en el orden del catálogo («Otros», al final), conservando el orden de llegada dentro de cada uno. */
export function bySection<T extends { category: string; icon: string; order: number }>(items: readonly T[]): { name: string; icon: string; items: T[] }[] {
  const out = new Map<string, { name: string; icon: string; order: number; items: T[] }>();
  for (const i of items) {
    const s = out.get(i.category) ?? { name: i.category, icon: i.icon, order: i.order, items: [] };
    s.items.push(i); out.set(i.category, s);
  }
  return [...out.values()].sort((a, b) => a.order - b.order);
}

/** Cabecera que WhatsApp pone delante al copiar varios mensajes: «[23/12/26, 10:15:33] Mamá: » o «23/12/26, 10:15 - Mamá: ». */
const HEADER = /^\u200e?\[?\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4},? \d{1,2}:\d{2}(?::\d{2})?(?: ?[ap]\.? ?m\.?)?\]?(?: -)? (?:[^:]{1,60}: )?/i;
/** Productos de un texto pegado: uno por línea o separados por comas, sin viñetas, cabeceras de WhatsApp ni repetidos. Como mucho 50. */
export function parsePasted(text: string): string[] {
  const out = new Map<string, string>();
  for (const line of text.replace(/\r/g, '').split('\n')) {
    for (const part of line.trim().replace(HEADER, '').split(/[,;](?=\s)|[,;]$/)) {
      const name = part.replace(/^[\s\-–•*·▪☐☑✅✔️]+/u, '').replace(/^\d{1,2}[.)]\s+/, '').replace(/[\s.]+$/, '').slice(0, 150);
      if (name && !/^<.*>$|omitid[ao]$/i.test(name) && !out.has(name.toLowerCase())) out.set(name.toLowerCase(), name[0].toUpperCase() + name.slice(1));
    }
  }
  return [...out.values()].slice(0, 50);
}

/** Resumen para mandar al grupo: lo comprado y lo que falta. */
export function listSummary(items: readonly { name: string; checked: boolean }[]): string {
  const part = (title: string, checked: boolean) => { const l = items.filter((i) => i.checked === checked); return l.length ? `${title}:\n${l.map((i) => `${checked ? '✅' : '▫️'} ${i.name}`).join('\n')}` : ''; };
  return ['🛒 Lista de la compra', part('Falta', false), part('Comprado', true)].filter(Boolean).join('\n\n');
}
