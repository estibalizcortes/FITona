// La compra: lista por apartados, lo que más se usa según el diario y cambios según lo que come la persona.
import { day, run } from './lib.mjs';
await run('compra', async ({ p, check, text, go, btn, nav, toast, api, fits }) => {
  await go('/hoy', 'app-hero'); await nav('Compra'); await p.waitForSelector('text=La lista está vacía'); check('sin diario se explica qué hacer', /Apunta lo que comes/.test(await text())); await fits('vacia');
  const id = async (q) => (await api('GET', '/foods?q=' + encodeURIComponent(q))).find((f) => f.name === q).variantId;
  const eat = async (n, name, g) => api('POST', '/diary/entries', { date: day(-n), mealSlot: 'LUNCH', items: [{ variantId: await id(name), quantity: g, unitCode: 'G' }] });
  for (const n of [0, 1, 2]) { await eat(n, 'Arroz blanco (cocido)', 200); await eat(n, 'Pechuga de pollo (cocinada)', 150); if (n) await eat(n, 'Lentejas cocidas', 40); }
  await go('/compra', '.usual'); const t = await text(); check('lo que más usa sale por apartados', /Legumbres/.test(t) && /Arroz y cereales/.test(t) && /Carne de ave/.test(t), t);
  check('propone arroz integral y explica por qué con cifras', /Prueba con arroz integral Suma fibra: 1,8 g por 100 g, frente a 0,4/.test(t), t); await fits('usual');
  await btn('Añadir Arroz blanco').click(); await toast('Arroz blanco: en la lista'); await btn('Cambiar por Arroz integral').click(); await toast('Arroz integral: en la lista'); check('el cambio sustituye al original y lleva su nota', /En lugar de arroz blanco/.test(await text()) && /1 por comprar/.test(await text('app-hero')), await text('app-hero'));
  await btn('Añadir Pechuga de pollo').click(); await toast('Pechuga de pollo: en la lista'); await p.getByLabel('Añadir a la lista').fill('Papel de horno'); await btn('Añadir', true).click(); await p.waitForSelector('main >> text=Papel de horno');
  check('cuenta lo que falta', /3 por comprar/.test(await text('app-hero')), await text('app-hero'));
  await p.getByLabel('Añadir a la lista').fill('papel de horno'); await btn('Añadir', true).click(); await p.waitForTimeout(500); check('repetir un producto no lo duplica', /3 por comprar/.test(await text('app-hero')));
  await p.getByRole('checkbox', { name: 'Comprado: Arroz integral' }).click(); await p.waitForSelector('app-hero >> text=2 por comprar'); await fits('lista'); await p.reload(); await p.waitForSelector('.task.done'); check('lo marcado sigue tras recargar', true);
  await btn('Quitar Papel de horno de la lista').click(); await toast('Papel de horno'); await btn('Deshacer').click(); await p.waitForSelector('main >> text=Papel de horno'); check('quitar se puede deshacer', true);
  await btn('Quitar lo comprado').click(); await p.waitForFunction(() => !document.querySelector('.task.done')); check('quitar lo comprado deja lo pendiente', /2 por comprar/.test(await text('app-hero')));
  await p.getByRole('link', { name: /Ver todos los alimentos/ }).click(); await p.waitForSelector('text=Fotografiar una etiqueta'); check('el catálogo sigue a mano', (await p.locator('nav.tabbar [aria-current]').innerText()).includes('Compra'));
});
