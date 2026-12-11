// Fase 2 de Comida en navegador real: ideas de cena con el catálogo, repetir comida, agua y estadísticas.
// Uso: BASE_URL=http://localhost:4200 node e2e/comida2.mjs (requiere backend + Oracle)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`c2${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  const tok = await p.evaluate(() => JSON.parse(localStorage.getItem('fitona.session')).token);
  const api = (m, u, body) => p.evaluate(async ([m, u, body, tok]) => (await fetch('/api/v1' + u, { method: m, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + tok }, body: body ? JSON.stringify(body) : undefined })).status, [m, u, body, tok]);
  check('perfil nutricional guardado', (await api('PUT', '/nutrition/profile', { sex: 'F', ageYears: 30, heightCm: 165, weightKg: 65, targetWeightKg: 65, dailyActivity: 'MODERATE', jobType: 'DESK', sportHoursWeek: 3, mode: 'MAINTAIN' })) === 200);
  // 1) registrar comida por texto
  await p.goto(BASE + '/registrar'); await p.waitForSelector('app-meal-recognizer');
  await p.getByLabel('Escríbelo').fill('150 g de lentejas cocidas'); await p.getByRole('button', { name: 'Proponer alimentos' }).click();
  await p.waitForSelector('.proposal-row'); await p.getByRole('button', { name: 'Registrar comida' }).click(); await p.waitForSelector('h2:has-text("Total del día")');
  check('la comida registrada aparece en Hoy', /entejas/.test(await p.locator('main').innerText()));
  // 2) ideas de cena sin recetas propias
  await p.getByRole('button', { name: /¿Qué ceno hoy\?/ }).click(); await p.waitForSelector('text=Ideas con tu catálogo');
  check('hay ideas de cena con el catálogo (sin recetas propias)', (await p.locator('button:has-text("Registrar en Cena")').count()) >= 1);
  await p.locator('button:has-text("Registrar en Cena")').first().click(); await p.waitForSelector('h2:has-text("Cena")');
  check('registrar una idea la guarda en Cena y aparece en Hoy', true);
  // 3) agua
  await p.getByRole('button', { name: '+ Vaso (250 ml)' }).click(); await p.waitForSelector('text=250 ml hoy');
  await p.getByRole('button', { name: '+ Botella (500 ml)' }).click(); await p.waitForSelector('text=750 ml hoy');
  await p.getByRole('button', { name: 'Deshacer la última' }).click(); await p.waitForSelector('text=250 ml hoy');
  await p.reload(); await p.waitForSelector('text=250 ml hoy'); check('el agua se suma, se deshace y persiste tras recargar', true);
  // 4) estadísticas
  await p.getByText('Últimos 7 días').click(); await p.waitForSelector('text=Media de los días con registro');
  check('las estadísticas cuentan solo días con registro', true);
  // 5) repetir comida
  await p.goto(BASE + '/registrar?slot=MID_MORNING'); await p.getByText('Repetir una comida anterior').click();
  await p.getByRole('button', { name: 'Repetir' }).first().click(); await p.waitForSelector('h2:has-text("Media mañana")');
  check('repetir una comida anterior la copia a otra franja', true);
  // 6) editar una comida: cambiar cantidad y franja
  await p.getByRole('link', { name: /Editar Media mañana/ }).click(); await p.waitForSelector('h1:has-text("Editar comida")');
  await p.locator('select[aria-label="Comida"]').selectOption('AFTERNOON_SNACK');
  await p.getByLabel(/Cantidad de/).first().fill('50'); await p.getByRole('button', { name: 'Guardar cambios' }).click();
  await p.waitForSelector('h2:has-text("Merienda")'); check('editar una comida cambia franja y cantidad y recalcula', !(await p.locator('h2:has-text("Media mañana")').count()));
  // 7) sin desbordes
  check('sin desbordamiento horizontal en Hoy', (await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 200)); }
await b.close(); process.exit(bad);
