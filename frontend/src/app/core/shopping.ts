/** Agrupa por apartado en el orden del catálogo («Otros», al final), conservando el orden de llegada dentro de cada uno. */
export function bySection<T extends { category: string; icon: string; order: number }>(items: readonly T[]): { name: string; icon: string; items: T[] }[] {
  const out = new Map<string, { name: string; icon: string; order: number; items: T[] }>();
  for (const i of items) {
    const s = out.get(i.category) ?? { name: i.category, icon: i.icon, order: i.order, items: [] };
    s.items.push(i); out.set(i.category, s);
  }
  return [...out.values()].sort((a, b) => a.order - b.order);
}
