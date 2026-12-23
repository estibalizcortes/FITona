// Trabajo (tareas, proyectos, reuniones, informe), objetivos de macros, favoritas, ciclo opcional, importación GPX, búsqueda, calendario general, registro rápido y resúmenes.
// Uso: BASE_URL=http://localhost:4200 node e2e/fase8.mjs (requiere backend + BD con V023)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const tab = (n) => p.getByRole('tab', { name: n }).click();
const today = new Date().toISOString().slice(0, 10);
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`f${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  // --- Trabajo ---
  await p.goto(BASE + '/trabajo/tareas'); await p.waitForSelector('text=Nueva tarea');
  await tab('Proyectos'); await p.getByLabel('Nombre del proyecto').fill('SITUA2'); await p.getByRole('button', { name: 'Crear proyecto' }).click(); await p.waitForSelector('text=Proyecto creado');
  await tab('Tareas'); await p.getByLabel('Título de la tarea').fill('Revisar incidencias'); await p.getByLabel('Proyecto de la tarea').selectOption({ label: 'SITUA2' }); await p.getByLabel('Fecha límite').fill(today);
  await p.getByRole('button', { name: 'Añadir tarea' }).click(); await p.waitForSelector('li:has-text("Revisar incidencias")');
  check('la tarea se crea con proyecto y fecha límite', /SITUA2/.test(await text()));
  await p.getByRole('button', { name: '+ subtarea' }).first().click(); await p.getByLabel('Título de la tarea').fill('Subtarea uno'); await p.getByRole('button', { name: 'Añadir tarea' }).click(); await p.waitForSelector('li:has-text("↳ Subtarea uno")');
  await p.getByLabel('Completar Subtarea uno').check(); await p.waitForFunction(() => !document.body.innerText.includes('↳ Subtarea uno'));
  check('completar una tarea la saca de las abiertas', true);
  await tab('Reuniones'); await p.getByLabel('Título de la reunión').fill('Revisión semanal'); await p.getByLabel('Acuerdos').fill('Enviar el informe');
  await p.getByRole('button', { name: 'Guardar reunión' }).click(); await p.waitForSelector('text=Convertir en tarea'); await p.getByRole('button', { name: 'Convertir en tarea' }).click(); await p.waitForSelector('text=ya es una tarea');
  await tab('Informe'); await p.getByRole('button', { name: 'Generar informe' }).click(); await p.waitForSelector('pre.report');
  const rep = await p.locator('pre.report').innerText();
  check('el informe semanal usa solo lo registrado (terminado, pendiente, reunión, acuerdo)', /Subtarea uno/.test(rep) && /Enviar el informe/.test(rep) && /Revisión semanal/.test(rep), rep.slice(0, 50));
  // --- Comida: objetivos con macros y favoritos ---
  await p.goto(BASE + '/yo/perfil'); await p.waitForSelector('text=Mis objetivos diarios');
  await p.getByRole('button', { name: 'Guardar perfil' }).click(); await p.waitForSelector('text=Mifflin-St Jeor');
  check('los objetivos automáticos se explican (Mifflin-St Jeor, proteína por kg)', /Proteínas: 1,6 g por kg/.test(await text()));
  await p.getByLabel('Objetivo de energía').fill('2100'); await p.getByRole('button', { name: 'Fijar mis objetivos' }).click(); await p.waitForSelector('text=Objetivos guardados');
  check('un objetivo fijado a mano manda sobre el automático', /Ahora uso: 2100 kcal/.test(await text()));
  await p.getByLabel('Objetivo de energía').fill('900'); await p.getByRole('button', { name: 'Fijar mis objetivos' }).click(); await p.waitForSelector('[role=alert]');
  check('los objetivos extremos se rechazan', true);
  await p.getByRole('button', { name: 'Volver al cálculo automático' }).click(); await p.waitForSelector('text=Vuelves al cálculo automático');
  await p.goto(BASE + '/registrar'); await p.waitForSelector('app-meal-recognizer');
  await p.getByLabel('Escríbelo').fill('150 g de lentejas cocidas'); await p.getByRole('button', { name: 'Proponer alimentos' }).click(); await p.waitForSelector('.proposal-row'); await p.getByRole('button', { name: 'Registrar comida' }).click(); await p.waitForSelector('text=Total del día');
  p.once('dialog', (d) => d.accept('Mis lentejas')); await p.getByRole('button', { name: /Guardar .* como favorita/ }).first().click(); await p.waitForTimeout(500);
  await p.goto(BASE + '/registrar'); await p.getByText('Mis favoritas').click(); await p.getByRole('button', { name: 'Registrar', exact: true }).first().click(); await p.waitForSelector('text=Total del día');
  check('una comida favorita se registra de nuevo en un clic', (await p.locator('h2:has-text("Total de la comida"), .card-head').count()) >= 2);
  // --- Salud: ciclo opcional ---
  await p.goto(BASE + '/salud?tab=ciclo'); await p.waitForSelector('text=Seguimiento del ciclo');
  check('el ciclo es opcional y empieza desactivado', /Activar el seguimiento/.test(await text()));
  await p.getByRole('button', { name: 'Activar el seguimiento' }).click(); await p.waitForSelector('text=Anotar periodo'); check('al activarlo avisa de que la previsión no es anticonceptivo', /no sirve como método anticonceptivo/.test(await text()));
  // --- Deporte: GPX ---
  const gpx = '<gpx><trk><trkseg><trkpt lat="40.00" lon="-3.00"><time>2026-05-01T08:00:00Z</time></trkpt><trkpt lat="40.045" lon="-3.00"><time>2026-05-01T08:25:00Z</time></trkpt></trkseg></trk></gpx>';
  await p.goto(BASE + '/deporte?tab=registrar'); await p.waitForSelector('text=Nuevo entrenamiento');
  await p.getByLabel('Importar archivo GPX o TCX').setInputFiles({ name: 'carrera.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await p.waitForSelector('text=Importado de GPX'); check('importar un GPX rellena fecha, duración y distancia para revisar', /Ritmo medio: 5:\d\d \/km/.test(await text()));
  // --- Global: búsqueda, calendario, registro rápido, resúmenes ---
  await p.goto(BASE + '/buscar'); await p.getByLabel('Buscar en FITona').fill('incidencias'); await p.getByRole('button', { name: 'Buscar', exact: true }).click(); await p.waitForSelector('main >> text=Tarea');
  check('la búsqueda global agrupa por módulo', /Trabajo/.test(await text()) && /Revisar incidencias/.test(await text()));
  await tab('Calendario general'); await p.waitForSelector('text=Revisar incidencias'); check('el calendario general enseña tareas con fecha de su módulo de origen', /Revisar incidencias/.test(await text()));
  await p.goto(BASE + '/inicio'); await p.waitForSelector('a.module');
  await p.getByRole('button', { name: /Registrar/ }).first().click(); await p.waitForSelector('#quick-sheet'); check('el registro rápido ofrece los siete destinos', (await p.locator('#quick-sheet a').count()) === 7);
  await p.locator('#quick-sheet a', { hasText: 'Gasto o ingreso' }).click(); await p.waitForSelector('text=Nuevo movimiento'); check('el registro rápido abre la pestaña de movimientos', true);
  await p.goto(BASE + '/inicio'); await p.waitForSelector('a.module'); await p.waitForSelector('.stat:has-text("tarea")', { timeout: 8000 }).catch(() => {});
  check('las tarjetas muestran un resumen real (tareas pendientes)', /pendientes|tareas para hoy/.test(await p.locator('nav.modules').innerText()) || /tarea para hoy/.test(await p.locator('nav.modules').innerText()));
  if ((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) check('sin desbordamiento horizontal en Inicio', false);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 260)); }
await b.close(); process.exit(bad);
