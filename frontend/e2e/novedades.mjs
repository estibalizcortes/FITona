// Pantalla principal («Tu día»), «Tu semana», registro rápido, pestañas en la dirección y «Reintentar», en navegador real.
// Uso: BASE_URL=http://localhost:4200 node e2e/novedades.mjs (requiere backend + BD con V023)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
p.setDefaultTimeout(10000);
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const wide = () => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`; };
const api = (method, path, body) => p.evaluate(async ([m, u, d]) => {
  const r = await fetch('/api/v1' + u, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + JSON.parse(localStorage.getItem('fitona.session')).token }, body: JSON.stringify(d) });
  if (!r.ok) throw new Error(`${m} ${u}: ${r.status}`);
}, [method, path, body]);
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`n${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module'); await p.waitForTimeout(800);
  check('sin nada previsto, «Tu día» no aparece', (await p.locator('.agenda').count()) === 0 && (await p.locator('.hint').count()) === 0);
  await p.getByRole('link', { name: /Tu semana/ }).click(); await p.waitForSelector('text=Aquí no hay nada anotado');
  check('la semana vacía lo dice sin reproches ni ceros', !/\b0\b/.test(await p.locator('.week-facts').innerText()));

  await api('POST', '/workspace/tasks', { title: 'Informe', dueDate: day(0) }); await api('POST', '/workspace/tasks', { title: 'Atrasada', dueDate: day(-2) });
  await api('POST', '/workspace/meetings', { title: 'Seguimiento', date: day(0), time: '23:50' });
  await api('POST', '/health/appts', { specialty: 'Dentista', date: day(3), time: '10:15' });
  await api('POST', '/health/meds', { name: 'Vitamina', schedule: '00:05', active: true });
  await api('POST', '/sport/sessions', { date: day(0), status: 'DONE', type: 'RUN', durationMin: 30, distanceKm: 5.2, sets: [] });
  await api('POST', '/sport/sessions', { date: day(1), status: 'PLANNED', type: 'RUN', sets: [] });
  await api('PUT', '/health/sleep', { date: day(0), bed: '23:30', wake: '07:00' });
  await p.goto(BASE + '/inicio'); await p.waitForSelector('.agenda'); const a = (await p.locator('.agenda').innerText()).replace(/\s+/g, ' ');
  check('«Tu día» ordena por hora y conserva la tarea anterior', /00:05.*Vitamina.*23:50.*Seguimiento/.test(a) && /Atrasada.*era para/.test(a), a.slice(0, 200));
  check('lo siguiente aparece con nombres legibles', /mañana.*Carrera/.test(a) && /Dentista/.test(a) && !/RUN/.test(a));
  check('Fiona avisa del número de cosas', /Tienes 4 cosas previstas/.test(await p.locator('.hint').innerText()));
  await p.getByRole('button', { name: /Marcar como tomada: Vitamina/ }).click(); await p.waitForFunction(() => !document.querySelector('.agenda')?.textContent.includes('Vitamina'));
  await p.reload(); await p.waitForSelector('.agenda'); check('la toma queda guardada', !/Vitamina/.test(await p.locator('.agenda').innerText()) && /3 cosas/.test(await p.locator('.hint').innerText()));
  check('sin desbordamiento horizontal en Inicio', (await wide()) <= 0);
  await p.getByRole('link', { name: /Dentista/ }).click(); await p.waitForSelector('text=Dentista'); check('la cita abre su pestaña', p.url().endsWith('/salud?tab=citas'));

  await p.goto(BASE + '/semana'); await p.waitForSelector('.fact'); const w = await text();
  check('la semana suma lo anotado', /30 min/.test(w) && /5,2 km/.test(w) && /7 h 30 min/.test(w), w.slice(0, 200));
  await p.getByRole('button', { name: 'Semana anterior' }).click(); await p.waitForSelector('text=Aquí no hay nada anotado'); check('se puede ver la semana anterior', true);
  check('sin desbordamiento horizontal en Semana', (await wide()) <= 0);

  await p.goto(BASE + '/economia'); await p.waitForSelector('text=Balance del mes');
  await p.getByRole('button', { name: '＋ Registrar' }).click(); await p.keyboard.press('Escape'); check('Escape cierra el registro rápido', !(await p.locator('#quick-sheet').isVisible()));
  await p.getByRole('button', { name: '＋ Registrar' }).click(); await p.mouse.click(195, 60); check('tocar fuera lo cierra', !(await p.locator('#quick-sheet').isVisible()));
  await p.getByRole('button', { name: '＋ Registrar' }).click(); await p.locator('#quick-sheet').getByText('Gasto o ingreso').click(); await p.waitForSelector('text=Concepto');
  check('el registro rápido cambia de pestaña en la misma pantalla', p.url().endsWith('?tab=movs') && !(await p.locator('#quick-sheet').isVisible()));

  // Falla un guardado: «Reintentar» no borra lo escrito
  await p.getByLabel('Concepto').fill('Sin perder'); await p.getByLabel('Importe', { exact: true }).fill('5');
  await p.route('**/api/v1/money/**', (r) => r.abort()); await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForSelector('text=Reintentar');
  await p.unroute('**/api/v1/money/**'); await p.getByRole('button', { name: 'Reintentar' }).click(); await p.waitForTimeout(500);
  check('tras un guardado fallido, «Reintentar» conserva el formulario', (await p.getByLabel('Concepto').inputValue()) === 'Sin perder');

  // Servidor lento: un formulario de edición no se deja tocar hasta tener los datos guardados
  await p.route('**/api/v1/nutrition/profile', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await p.goto(BASE + '/yo/perfil'); await p.waitForSelector('form[inert]'); check('el perfil espera a los datos guardados antes de dejar escribir', true);
  await p.waitForSelector('form:not([inert])'); check('y después se puede usar', true);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 220)); }
await b.close(); process.exit(bad);
