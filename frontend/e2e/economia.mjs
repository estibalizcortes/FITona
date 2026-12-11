// Economía en navegador real: cuentas, movimientos, presupuesto, pago periódico, objetivo, gráficas y exportación.
// Uso: BASE_URL=http://localhost:4200 node e2e/economia.mjs (requiere backend + Oracle)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const tab = (n) => p.getByRole('tab', { name: n }).click();
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`m${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  await p.goto(BASE + '/economia'); await p.waitForSelector('text=Gastos por categoría');
  check('el resumen vacío se muestra sin datos inventados', /Sin gastos este mes/.test(await text()));
  // cuenta con saldo inicial
  await p.getByLabel('Nombre de la cuenta').fill('Banco'); await p.getByLabel('Saldo inicial').fill('1.000,50'); await p.getByRole('button', { name: 'Añadir cuenta' }).click();
  await p.waitForSelector('text=Cuenta añadida'); check('la cuenta con saldo inicial aparece', /Banco.*1\.?000,50/.test(await text()));
  // ingreso y gastos
  await tab('Movimientos');
  const add = async (kind, amount, title, cat, fixed) => {
    await p.getByRole('button', { name: kind, exact: true }).click(); await p.getByLabel('Importe', { exact: true }).fill(amount); await p.getByLabel('Concepto').fill(title);
    if (cat) await p.getByLabel('Categoría', { exact: true }).fill(cat);
    if (fixed) await p.getByLabel(/Gasto fijo/).check();
    await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForSelector(`text=${title}`);
  };
  await add('Ingreso', '1500', 'Nómina', 'Nómina');
  await add('Gasto', '400', 'Alquiler', 'Vivienda', true);
  await add('Gasto', '60,25', 'Súper', 'Alimentación');
  check('los movimientos se listan con su importe', /Nómina/.test(await text()) && /Súper/.test(await text()));
  await tab('Resumen'); await p.waitForSelector('text=Balance del mes');
  const r = await text();
  check('ingresos, gastos y balance calculados por el servidor', /Ingresos 1\.?500,00/.test(r) && /Gastos 460,25/.test(r) && /Balance del mes 1\.?039,75/.test(r), r.slice(0, 160));
  check('saldo disponible = saldo inicial + ingresos − gastos', /Saldo disponible 2\.?040,25/.test(r));
  check('gráfica de anillo con la categoría Vivienda', (await p.locator('svg.donut circle').count()) >= 3 && /Vivienda/.test(r));
  // presupuesto
  await tab('Presupuestos'); await p.getByLabel('Categoría del presupuesto').fill('Alimentación'); await p.getByLabel('Importe del presupuesto').fill('50');
  await p.getByRole('button', { name: 'Guardar presupuesto' }).click(); await p.waitForSelector('text=Presupuesto superado');
  check('presupuesto superado se indica con texto y porcentaje', /121 %/.test(await text()));
  // pago periódico: confirmar crea un gasto una sola vez
  await tab('Pagos'); await p.getByLabel('Nombre del pago').fill('Gimnasio'); await p.getByLabel('Importe del pago').fill('30');
  await p.getByRole('button', { name: 'Añadir pago' }).click(); await p.waitForSelector('text=Gimnasio');
  await p.getByRole('button', { name: 'Confirmar pago' }).click(); await p.waitForSelector('text=registrado como gasto');
  await tab('Resumen'); await p.waitForSelector('text=Balance del mes'); check('confirmar un pago lo convierte en gasto real', /Gastos 490,25/.test(await text()));
  // objetivo de ahorro
  await tab('Ahorro'); await p.getByLabel('Nombre del objetivo').fill('Viaje'); await p.getByLabel('Importe objetivo').fill('500'); await p.getByRole('button', { name: 'Crear objetivo' }).click();
  await p.waitForSelector('text=Viaje'); await p.getByLabel('Aportación a Viaje').fill('125'); await p.getByRole('button', { name: 'Registrar aportación' }).click();
  await p.waitForSelector('text=25 %'); await tab('Resumen'); await p.waitForSelector('text=Balance del mes');
  check('una aportación a un objetivo no cuenta como gasto', /Gastos 490,25/.test(await text()));
  // persistencia y sin desbordes
  await p.reload(); await p.waitForSelector('text=Balance del mes'); check('los datos persisten tras recargar', /Gastos 490,25/.test(await text()));
  for (const t of ['Movimientos', 'Presupuestos', 'Pagos', 'Ahorro', 'Resumen']) { await tab(t); await p.waitForTimeout(300);
    if ((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) check(`sin desbordamiento horizontal en ${t}`, false); }
  check('sin desbordamiento horizontal en las cinco pestañas', true);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 220)); }
await b.close(); process.exit(bad);
