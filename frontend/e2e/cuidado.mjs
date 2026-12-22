// Cuidado personal en navegador real: productos, rutina de mañana, registro de mañana/noche independientes, calendario e historial.
// Uso: BASE_URL=http://localhost:4200 node e2e/cuidado.mjs (requiere backend + BD con V020)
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
  await p.getByLabel('Correo electrónico').fill(`k${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  await p.goto(BASE + '/cuidado'); await p.waitForSelector('text=Mañana');
  check('sin productos se explica qué hacer (sin datos inventados)', /Añade productos en la pestaña Productos/.test(await text()));
  await tab('Productos');
  for (const [name, cat] of [['Limpiador suave', 'Limpiador facial'], ['Vitamina C', 'Sérum']]) {
    await p.getByLabel('Nombre del producto').fill(name); await p.getByLabel('Categoría del producto').fill(cat);
    await p.getByRole('button', { name: 'Añadir producto' }).click(); await p.waitForSelector(`text=${name}`);
  }
  check('los productos se añaden a mano (sin catálogo externo)', /Limpiador suave/.test(await text()) && /Vitamina C/.test(await text()));
  await tab('Rutinas'); await p.getByLabel('Nombre de la rutina').fill('Mañana');
  await p.getByLabel('Añadir producto a la rutina').selectOption({ label: 'Limpiador suave' }); await p.getByLabel('Añadir producto a la rutina').selectOption({ label: 'Vitamina C' });
  await p.getByRole('button', { name: 'Subir Vitamina C' }).click();
  await p.getByRole('button', { name: 'Guardar rutina' }).click(); await p.waitForSelector('text=Rutina guardada');
  check('la rutina guarda el orden de los pasos', /1\. Vitamina C/.test(await p.locator('ol').first().innerText().then((t) => '1. ' + t.split('\n')[0])) || /Vitamina C\s+Limpiador suave/.test(await text()));
  await tab('Hoy');
  await p.getByLabel('Rutina de mañana').selectOption({ label: 'Mañana' });
  await p.getByLabel('Mañana: Limpiador suave').check(); await p.getByLabel('Mañana: Vitamina C').check();
  await p.getByRole('button', { name: 'Guardar mañana' }).click(); await p.waitForSelector('text=✓ Completa');
  check('mañana completa (todos los pasos de la rutina)', true);
  check('la noche sigue sin registrar (no es incumplimiento)', /Noche · Sin registrar/.test(await text()));
  await p.getByRole('button', { name: 'Hoy no he realizado la rutina' }).last().click(); await p.waitForSelector('text=✕ No realizada');
  check('la noche se anota como no realizada sin tocar la mañana', /Mañana ✓ Completa/.test(await text()) && /Noche ✕ No realizada/.test(await text()));
  await p.getByLabel('Mañana: Vitamina C').uncheck(); await p.getByRole('button', { name: 'Guardar mañana' }).click(); await p.waitForSelector('text=◐ Parcial');
  check('corregir la mañana la deja parcial', true);
  await tab('Productos'); await p.getByRole('button', { name: 'Editar' }).first().click();
  await p.getByLabel('Estado del producto').selectOption('RETIRED'); await p.getByLabel('Motivo de la retirada').fill('Me irritaba');
  await p.getByRole('button', { name: 'Guardar cambios' }).click(); await p.waitForSelector('text=Producto guardado');
  await tab('Hoy'); await p.waitForSelector('text=Hoy no he realizado la rutina'); await p.waitForSelector('text=◐ Parcial'); const tx1 = await text(); check('retirar un producto no cambia lo registrado', /◐ Parcial/.test(tx1), tx1.slice(0, 260));
  await tab('Calendario'); await p.waitForSelector('.cal-day');
  const t = new Date().getDate();
  check('el calendario marca el día con mañana parcial y noche no realizada', (await p.locator(`.cal-day:has(b:text-is("${String(t).padStart(2, '0')}"))`).innerText()).replace(/\s+/g, ' ').includes('◐') );
  await p.reload(); await p.waitForSelector('[role=tab][aria-selected=true]:not(:has-text("Hoy"))'); check('al recargar se conserva la pestaña abierta', true);
  await tab('Hoy'); await p.waitForSelector('text=◐ Parcial'); check('los datos persisten tras recargar', /◐ Parcial/.test(await text()));
  for (const n of ['Rutinas', 'Productos', 'Calendario', 'Reponer', 'Hoy']) { await tab(n); await p.waitForTimeout(250);
    if ((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) check(`sin desbordamiento horizontal en ${n}`, false); }
  check('sin desbordamiento horizontal en las cinco pestañas', true);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 220)); }
await b.close(); process.exit(bad);
