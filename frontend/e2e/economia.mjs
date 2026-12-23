// Economía: cuentas, gasto, ingreso, traspaso (no cuenta), búsqueda, ahorro, comparación, repetir, deshacer y fallo de red.
import { day, run } from './lib.mjs';
await run('economia', async ({ p, check, text, go, btn, nav, sheet, closed, yes, api, fits }) => {
  const nuevo = async (que) => { await nav('Añadir'); await sheet().getByText(que, { exact: true }).click(); await p.getByLabel('Importe', { exact: true }).waitFor(); };
  const guarda = async () => { await btn('Guardar', true).click(); await closed(); };
  await go('/economia', 'app-hero'); await p.waitForTimeout(500); check('un mes vacío no inventa nada', !/NaN|undefined/.test(await text())); await fits('vacio');
  await nav('Ahorro'); for (const [n, s] of [['Banco', '1.000,50'], ['Efectivo', '0']]) { await btn('Nueva', true).click(); await p.getByLabel('Nombre de la cuenta').fill(n); await p.getByLabel('Saldo inicial').fill(s); await btn('Guardar cuenta').click(); await closed(); await p.waitForSelector(`main >> text=${n}`); }
  check('las cuentas guardan su saldo inicial', /1\.?000,50/.test(await text()));
  await nuevo('Ingreso'); await p.getByLabel('Importe', { exact: true }).fill('1500'); await p.getByLabel('Concepto').fill('Nómina'); await p.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Banco' }); await guarda();
  await nuevo('Gasto'); await p.getByLabel('Importe', { exact: true }).fill('400'); await p.getByLabel('Concepto').fill('Alquiler'); await sheet().getByRole('button', { name: 'Vivienda' }).click(); await p.getByLabel(/Gasto fijo/).check(); await p.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Banco' }); await fits('formulario'); await guarda();
  await nuevo('Gasto'); await p.getByLabel('Importe', { exact: true }).fill('60,25'); await p.getByLabel('Concepto').fill('Mercadona'); await guarda();
  await nuevo('Traspaso'); await p.getByLabel('Importe', { exact: true }).fill('100'); await p.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Banco' }); await p.getByLabel('Cuenta destino').selectOption({ label: 'Efectivo' }); await guarda();
  const s = await api('GET', '/money/summary?month=' + day().slice(0, 7)); check('el traspaso no cuenta como gasto ni ingreso', s.expense === 460.25 && s.income === 1500, JSON.stringify(s).slice(0, 200));
  await nav('Resumen'); await p.waitForSelector('text=En qué se ha ido'); check('el resumen enseña lo mismo que el servidor', /460,25/.test(await text()) && /1\.?500/.test(await text())); await fits('resumen');
  await nav('Movimientos'); await p.waitForSelector('text=Alquiler'); check('los movimientos salen por días, con el traspaso aparte', /Banco.*Efectivo/.test(await text())); await fits('movimientos');
  await p.getByLabel('Buscar movimientos').fill('merca'); await p.waitForFunction(() => !document.querySelector('main').innerText.includes('Alquiler')); check('buscar filtra', /Mercadona/.test(await text())); await p.getByLabel('Buscar movimientos').fill('');
  await p.getByText('Mercadona').first().click(); await p.getByLabel('Importe', { exact: true }).fill('70'); await btn('Guardar cambios').click(); await closed(); await p.waitForSelector('main >> text=/70,00/'); check('editar un movimiento cambia el total', true);
  await p.getByText('Mercadona').first().click(); await btn('Borrar', true).click(); await p.waitForTimeout(300); if (await p.locator('dialog.ask[open]').count()) await yes(); await p.waitForFunction(() => !document.querySelector('main').innerText.includes('Mercadona')); check('borrar un movimiento', true);
  await nav('Ahorro'); await btn('Nuevo', true).click(); await p.getByLabel('Nombre del objetivo').fill('Viaje'); await p.getByLabel('Importe objetivo').fill('500'); await btn('Crear objetivo').click(); await closed(); await btn('Aportar a Viaje').click(); await p.getByLabel('Aportación a Viaje').fill('125'); await btn('Aportar', true).last().click(); await closed(); await p.waitForSelector('text=25 %');
  check('aportar a un objetivo no es un gasto', (await api('GET', '/money/summary?month=' + day().slice(0, 7))).expense === 400); await fits('ahorro');
  await api('POST', '/money/tx', { date: day(-31).slice(0, 8) + '05', kind: 'EXPENSE', amount: 12.5, category: 'Vivienda', title: 'Bombilla', fixed: false });
  await go('/economia?tab=comparar', 'text=/12,50/'); check('comparar meses resta bien', /387,50/.test(await text()), await text()); await fits('comparar');
  await nuevo('Gasto'); await p.getByLabel('Concepto').fill('Sin perder'); await p.getByLabel('Importe', { exact: true }).fill('5'); await p.route('**/api/v1/money/**', (r) => r.abort()); await btn('Guardar', true).click(); await sheet().getByRole('alert').waitFor();
  check('si falla la red se avisa y no se pierde lo escrito', (await p.getByLabel('Concepto').inputValue()) === 'Sin perder'); await p.unroute('**/api/v1/money/**'); await guarda(); check('y se puede volver a guardar', true);
});
