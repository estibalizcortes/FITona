// Viajes, Agenda, Conexiones, Mundo 3D y comparación de meses, en navegador real.
// Uso: BASE_URL=http://localhost:4200 node e2e/atlas.mjs (requiere backend + BD con V025)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
p.setDefaultTimeout(10000); p.on('dialog', (d) => d.accept());
const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const fits = async (n) => { if (process.env.SHOTS_DIR) await p.screenshot({ path: `${process.env.SHOTS_DIR}/atlas-${n}.png` }); check(`${n}: sin desbordamiento horizontal`, await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); };
const d = new Date(), iso = (x) => `${x.getFullYear()}-${`${x.getMonth() + 1}`.padStart(2, '0')}-${`${x.getDate()}`.padStart(2, '0')}`, today = iso(d);
const api = (m, u, body) => p.evaluate(async ([m, u, body]) => { const r = await fetch('/api/v1' + u, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + JSON.parse(localStorage.getItem('fitona.session')).token }, body: JSON.stringify(body) }); if (!r.ok) throw new Error(`${m} ${u}: ${r.status}`); }, [m, u, body]);
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`a${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('.explore'); await fits('inicio');

  await p.locator('a.module', { hasText: 'Viajes' }).click(); await p.waitForSelector('.worldmap');
  await p.locator('label:has-text("País") select').selectOption('JP'); await p.getByLabel('Ciudad (opcional)').fill('Kioto'); await p.getByRole('button', { name: /He estado/ }).click();
  await p.waitForSelector('text=Kioto, Japón'); check('un viaje se guarda y pinta el mapa', (await p.locator('.worldmap .visited').count()) === 1); await fits('viajes');
  await p.getByRole('button', { name: '🏘️ España' }).click(); await p.locator('.spain path', { hasText: 'Sevilla' }).click(); await p.locator('.spain path', { hasText: 'Carmona' }).click();
  await p.waitForSelector('.spain .outline', { state: 'attached' }); check('tocar el mapa elige provincia y pueblo', (await p.getByLabel('Pueblo o ciudad (opcional)').inputValue()) === 'Carmona');
  await p.getByRole('button', { name: 'Varios días' }).click(); await p.getByLabel('Desde').fill('2025-08-04'); await p.getByLabel('Hasta').fill('2025-08-01');
  check('no deja volver antes de salir', await p.getByRole('button', { name: /He estado/ }).isDisabled());
  await p.getByLabel('Hasta').fill('2025-08-12'); await p.getByLabel('Descripción (opcional)').fill('Me faltó la necrópolis'); await p.getByRole('button', { name: /He estado/ }).click();
  await p.waitForSelector('text=4 ago – 12 ago 2025 · 9 días'); check('el pueblo queda pintado', (await p.locator('.spain path.visited').count()) === 1); await fits('viajes-sevilla');
  await p.reload(); await p.getByRole('button', { name: '🏘️ España' }).click(); await p.waitForSelector('text=Me faltó la necrópolis'); check('al recargar sigue guardado y pinta la provincia', (await p.locator('.spain path.visited').count()) === 1); await fits('viajes-espana');
  await p.getByRole('button', { name: 'Editar Carmona, Sevilla' }).click(); await p.getByRole('button', { name: 'No me acuerdo' }).click(); await p.waitForFunction(() => document.querySelectorAll('#towns option').length > 100); await p.getByRole('button', { name: /He estado/ }).click();
  await p.waitForSelector('.trips :text("Sin fecha")'); check('se edita a «No me acuerdo» sin perder el pueblo', (await p.locator('.spain path.visited').count()) === 1);
  await p.getByRole('button', { name: 'Borrar Carmona, Sevilla' }).click(); await p.waitForSelector('text=Aún no hay viajes en Sevilla');

  await api('POST', '/workspace/tasks', { title: 'Reservar en Kioto', dueDate: today, priority: 'HIGH' });
  await p.goto(BASE + '/agenda'); await p.getByLabel('Qué quieres hacer').fill('Leer un rato'); await p.getByRole('button', { name: 'Añadir hábito' }).click();
  const box = p.locator('.agenda-day.today').getByLabel('Hecho: Leer un rato'); await box.click(); await p.waitForSelector('text=1 de 7 hechos');
  await p.reload(); await p.waitForSelector('text=1 de 7 hechos'); check('el hábito marcado se conserva', await box.isChecked()); await fits('agenda');
  await p.locator('.agenda-day.today').getByLabel('Hecho: Reservar en Kioto').click(); await p.waitForSelector('.agenda-day.today .done:has-text("Reservar en Kioto")'); check('una tarea se completa desde la agenda', true);

  await api('POST', '/workspace/tasks', { title: 'Hotel en Kioto' });
  await p.goto(BASE + '/conexiones'); await p.getByRole('button', { name: 'Tarea: Hotel en Kioto' }).click(); check('la red une una tarea con su viaje', /2 conexiones/.test(await p.locator('.card[role=status]').innerText())); await fits('conexiones');

  const last = new Date(d.getFullYear(), d.getMonth() - 1, 5);
  await api('POST', '/money/tx', { date: today, kind: 'EXPENSE', amount: 30, category: 'Ocio', title: 'Cine', fixed: false }); await api('POST', '/money/tx', { date: iso(last), kind: 'EXPENSE', amount: 12.5, category: 'Ocio', title: 'Cine', fixed: false });
  await p.goto(BASE + '/economia?tab=comparar'); await p.waitForSelector('text=/12,50.*€/'); const t = await p.locator('main').innerText(); check('la comparación de meses resta bien', /\+\s?17,50/.test(t), t.replace(/\s+/g, ' ').slice(0, 160)); await fits('comparar');

  await p.goto(BASE + '/mundo'); await p.waitForSelector('.stage canvas'); await p.waitForTimeout(1500); check('el mundo 3D carga', !(await p.locator('[role=alert]').count()));
  await p.locator('.chips').getByRole('button', { name: /Viajes/ }).click(); await p.waitForSelector('.near:has-text("Viajes")', { timeout: 25000 }); await fits('mundo');
  await p.locator('.near').getByRole('link', { name: 'Entrar' }).click(); await p.waitForURL('**/viajes'); check('Fiona vuela a un edificio y se puede entrar', true);
  await p.getByRole('button', { name: 'Borrar Kioto, Japón' }).click(); await p.waitForSelector('text=Aún no hay viajes'); check('un viaje se borra', true);
  check('ninguna pantalla lanza errores', errors.length === 0, errors.join().slice(0, 200));
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 260)); }
await b.close(); process.exit(bad);
