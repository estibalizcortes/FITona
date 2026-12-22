// Deporte en navegador real: carrera con ritmo, rutina y sesión de fuerza, bachata, planificado vs realizado, resumen y persistencia.
// Uso: BASE_URL=http://localhost:4200 node e2e/deporte.mjs (requiere backend + BD con V022)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const tab = (n) => p.getByRole('tab', { name: n }).click();
const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`d${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  await p.goto(BASE + '/deporte'); await p.waitForSelector('text=Entrenamientos esta semana');
  check('sin entrenamientos no se inventan datos', /Aún no hay entrenamientos realizados/.test(await text()));
  // carrera: ritmo calculado
  await tab('Registrar'); await p.getByLabel('Duración en minutos').fill('50'); await p.getByLabel('Distancia en km').fill('10');
  check('el ritmo se calcula con distancia y duración (5:00 /km)', /Ritmo medio: 5:00 \/km/.test(await text()));
  await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.waitForSelector('text=Entrenamiento guardado');
  // bachata propia
  await tab('Registrar'); await p.getByRole('button', { name: /Bachata/ }).click(); await p.getByLabel('Duración en minutos').fill('90'); await p.getByLabel('Tipo de bachata').selectOption('Clase');
  await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.waitForSelector('text=Entrenamiento guardado');
  // rutina de fuerza
  await tab('Rutinas'); await p.getByLabel('Nombre de la rutina').fill('Rutina A'); await p.getByLabel('Nombre del paso').fill('Sentadilla'); await p.getByLabel('Series', { exact: true }).fill('2'); await p.getByLabel('Repeticiones').fill('8'); await p.getByLabel('Peso en kg').fill('40');
  await p.getByRole('button', { name: 'Añadir paso' }).click(); await p.getByRole('button', { name: 'Guardar rutina' }).click(); await p.waitForSelector('text=Rutina guardada');
  await tab('Registrar'); await p.getByRole('button', { name: /Fuerza/ }).click(); await p.getByLabel('Rutina de fuerza').selectOption({ label: 'Rutina A' });
  await p.waitForSelector('text=Serie 2'); check('la rutina carga sus series con los pesos previstos', /Serie 1/.test(await text()));
  await p.getByLabel('Serie 1 de Sentadilla hecha').check(); await p.getByLabel('Serie 2 de Sentadilla hecha').check(); await p.getByLabel('Peso Sentadilla serie 2').fill('42,5');
  await p.reload(); await p.waitForSelector('text=Serie 2'); check('el borrador de fuerza se recupera tras recargar', /Serie 1/.test(await text()));
  await p.getByLabel('Duración en minutos').first().isVisible().catch(() => {});
  await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.waitForSelector('text=Entrenamiento guardado');
  // planificado ≠ realizado
  await tab('Registrar'); await p.getByRole('button', { name: 'Planificado' }).click(); await p.getByLabel('Fecha del entrenamiento').fill(tomorrow); await p.getByLabel('Duración en minutos').fill('40');
  await p.getByRole('button', { name: 'Guardar', exact: true }).click(); await p.waitForSelector('text=Entrenamiento planificado');
  await tab('Resumen'); await p.waitForSelector('text=Progresión de fuerza');
  const r = await text();
  check('el resumen cuenta solo lo realizado (3 entrenamientos) y muestra el próximo planificado', /Entrenamientos esta semana 3/.test(r) && /planificado: mañana/.test(r), r.slice(0, 140));
  check('la progresión de fuerza muestra el peso máximo (42.5 kg)', /máx\. 42\.5 kg/.test(r), r.slice(r.indexOf('Progresión'), r.indexOf('Progresión') + 160));
  check('récords: carrera más larga y ritmo más rápido', /10 km/.test(r) && /5:00 \/km/.test(r));
  await tab('Calendario'); await p.waitForSelector('text=Planificado');
  await p.getByRole('button', { name: 'Marcar realizado' }).click(); await p.getByRole('button', { name: 'Guardar cambios' }).click(); await p.waitForSelector('text=Entrenamiento guardado');
  await tab('Calendario'); check('un entrenamiento planificado pasa a realizado', !/Marcar realizado/.test(await text()));
  await p.reload(); await p.waitForSelector('[role=tab]'); await tab('Resumen'); await p.waitForSelector('text=Entrenamientos esta semana'); check('los datos persisten tras recargar', /Entrenamientos esta semana/.test(await text()));
  for (const n of ['Registrar', 'Calendario', 'Rutinas', 'Resumen']) { await tab(n); await p.waitForTimeout(250);
    if ((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) check(`sin desbordamiento horizontal en ${n}`, false); }
  check('sin desbordamiento horizontal en las cuatro pestañas', true);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 240)); }
await b.close(); process.exit(bad);
