import { bySection } from './shopping';

describe('apartados de la compra', () => {
  const it1 = (name: string, category: string, order: number) => ({ name, category, order, icon: '' });
  it('ordena los apartados como el catálogo y deja «Otros» al final', () => {
    const s = bySection([it1('Pilas', 'Otros', 9999), it1('Arroz', 'Arroz y cereales', 130), it1('Lentejas', 'Legumbres', 120), it1('Avena', 'Arroz y cereales', 130)]);
    expect(s.map((x) => x.name)).toEqual(['Legumbres', 'Arroz y cereales', 'Otros']);
    expect(s[1].items.map((x) => x.name)).toEqual(['Arroz', 'Avena']);
  });
  it('sin nada no hay apartados', () => expect(bySection([])).toEqual([]));
});
