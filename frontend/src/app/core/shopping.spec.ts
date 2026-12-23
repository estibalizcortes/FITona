import { bySection, listSummary, parsePasted } from './shopping';

describe('apartados de la compra', () => {
  const it1 = (name: string, category: string, order: number) => ({ name, category, order, icon: '' });
  it('ordena los apartados como el catálogo y deja «Otros» al final', () => {
    const s = bySection([it1('Pilas', 'Otros', 9999), it1('Arroz', 'Arroz y cereales', 130), it1('Lentejas', 'Legumbres', 120), it1('Avena', 'Arroz y cereales', 130)]);
    expect(s.map((x) => x.name)).toEqual(['Legumbres', 'Arroz y cereales', 'Otros']);
    expect(s[1].items.map((x) => x.name)).toEqual(['Arroz', 'Avena']);
  });
  it('sin nada no hay apartados', () => expect(bySection([])).toEqual([]));
});

describe('lista pegada de WhatsApp', () => {
  it('quita fecha y nombre en los formatos de iPhone y Android', () => {
    expect(parsePasted('[23/12/26, 10:15:33] Mamá: Leche\n[23/12/26, 10:16:02] Mamá: mermelada de melocotón')).toEqual(['Leche', 'Mermelada de melocotón']);
    expect(parsePasted('23/12/26, 10:15 - Hermano: huevos, pan\n23/12/2026, 9:05 - Mamá: <Multimedia omitido>')).toEqual(['Huevos', 'Pan']);
  });
  it('entiende viñetas, comas y repetidos, sin romper cantidades', () => {
    expect(parsePasted('- Leche\n• leche\n1. Pan\n2 kg de patatas\nAceite 1,5 l, sal,')).toEqual(['Leche', 'Pan', '2 kg de patatas', 'Aceite 1,5 l', 'Sal']);
    expect(parsePasted('  \n')).toEqual([]);
  });
  it('resume lo comprado y lo que falta', () => {
    expect(listSummary([{ name: 'Pan', checked: true }, { name: 'Leche', checked: false }])).toBe('🛒 Lista de la compra\n\nFalta:\n▫️ Leche\n\nComprado:\n✅ Pan');
    expect(listSummary([{ name: 'Pan', checked: true }])).not.toContain('Falta');
  });
});
