// Lectura de fotos con la IA simulada: permiso previo, revisión editable, duplicados, traspasos, medicación confirmada y fallos.
// La lectura real la prueban los tests del servidor (PhotoReaderTest y RecognitionAiTest); aquí no se envía nada a Google.
import { day, run } from './lib.mjs';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
await run('fotos', async ({ p, check, text, go, btn, nav, sheet, closed, api, fits }) => {
  let reply = null, sent = 0, consent = {}, fail = 0;
  await p.route('**/api/v1/photos/**', async (r) => {
    const [, kind, sub] = /photos\/(\w+)\/?(\w*)/.exec(r.request().url()), m = r.request().method();
    if (sub === 'consent') consent[kind] = m === 'POST';
    if (sub) return r.fulfill({ json: { available: true, consent: !!consent[kind] } });
    sent++; if (fail) return r.fulfill({ status: fail, json: { detail: 'Has llegado al límite de hoy. Mañana podrás leer más fotos.' } });
    await new Promise((x) => setTimeout(x, 150)); return r.fulfill({ json: reply });
  });
  const item = (fields, doubtful = []) => ({ fields, doubtful });
  const abrir = async (path, que, menu) => { await go(path, 'nav.tabbar'); await nav(menu); await sheet().getByText(que).click(); await sheet().getByLabel('Elegir fotos').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }]); await sheet().locator('img, .shots').first().waitFor(); };
  const leer = async (items) => { reply = { items, unreadable: false }; const c = sheet().getByLabel(/Doy permiso/); if (await c.count()) await c.check(); await btn('Enviar y leer').click(); await sheet().getByRole('button', { name: /^Guardar|^Usar/ }).waitFor(); };
  const guardar = async () => { await sheet().getByRole('button', { name: /^Guardar|^Usar/ }).click(); await closed(); };

  await abrir('/deporte', 'Leer una captura', 'Entrenar'); check('sin permiso no se puede enviar', await btn('Enviar y leer').isDisabled()); check('se dice qué datos viajan', /pulsaciones/.test(await text('dialog.sheet[open]')) && /Google/.test(await text('dialog.sheet[open]')), await text('dialog.sheet[open]')); check('no se envía nada al elegir la foto', sent === 0); await fits('permiso');
  await leer([item({ type: 'RUN', label: null, date: day(), seconds: 1830, distanceKm: 5.2, avgHr: 150, maxHr: null, kcal: 320, elevationM: null }, ['avgHr'])]);
  check('se rellena y se puede corregir; lo que no se ve queda vacío', (await sheet().getByLabel('Duración (min)').inputValue()) === '31' && (await sheet().getByLabel('Pulso máximo').inputValue()) === ''); await fits('deporte');
  await sheet().getByLabel('Distancia (km)').fill('5,3'); await guardar(); const [s] = await api('GET', `/sport/sessions?from=${day()}&to=${day()}`); check('se guarda lo corregido, no lo leído', s.distanceKm === 5.3 && s.avgHr === 150 && s.maxHr == null, JSON.stringify(s));
  await abrir('/deporte', 'Leer una captura', 'Entrenar'); check('el permiso no se vuelve a pedir', (await sheet().getByLabel(/Doy permiso/).count()) === 0); await leer([item({ type: 'RUN', date: day(), seconds: 1860, distanceKm: 5.3 })]).catch(() => {}); check('avisa de un entrenamiento repetido', /[Yy]a (tienes|está|hay)|parece/.test(await text('dialog.sheet[open]')), await text('dialog.sheet[open]')); await btn('Cerrar', true).click();

  const a = await api('POST', '/money/accounts', { name: 'Banco', openingBalance: 100 }).catch((e) => String(e)), b = await api('POST', '/money/accounts', { name: 'Efectivo', openingBalance: 0 }).catch((e) => String(e)); if (typeof a === 'string') console.log(a);
  await api('POST', '/money/tx', { date: day(-1), kind: 'EXPENSE', amount: 23.4, category: 'Alimentación', title: 'Mercadona', fixed: false });
  await abrir('/economia', /Leer tique/, 'Añadir'); await leer([item({ kind: 'EXPENSE', title: 'MERCADONA VALENCIA', amount: 23.4, date: day(), category: null }), item({ kind: 'EXPENSE', title: 'Farmacia', amount: 8.15, date: day(), category: 'Salud' }), item({ kind: 'TRANSFER', title: 'Traspaso', amount: 50, date: day(), category: null })]);
  check('un movimiento que ya estaba sale desmarcado', /Guardar 2/.test(await text('dialog.sheet[open]')), await text('dialog.sheet[open]')); await fits('economia');
  await sheet().getByRole('button', { name: /^Guardar/ }).click(); await p.waitForTimeout(400); check('un traspaso sin cuentas no se guarda a ciegas', (await sheet().count()) === 1 && /dos cuentas/.test(await text('dialog.sheet[open]')), await text('dialog.sheet[open]'));
  const filas = sheet().locator('article, .read-row, fieldset').filter({ has: p.getByLabel('Hacia') }).last(); await filas.getByLabel('Cuenta', { exact: true }).selectOption({ label: 'Banco' }); await filas.getByLabel('Hacia').selectOption({ label: 'Efectivo' }); await guardar();
  const m = await api('GET', '/money/summary?month=' + day().slice(0, 7)); const extra = day(-1).slice(0, 7) === day().slice(0, 7) ? 23.4 : 0; check('ni duplicados ni traspasos inflan el gasto', Math.abs(m.expense - 8.15 - extra) < 0.001, JSON.stringify(m).slice(0, 200));

  await abrir('/cuidado', /Fotografiar el envase/, 'Producto'); await leer([item({ name: 'Crema de día', brand: 'Acme', category: 'Crema hidratante', size: '50 ml', paoMonths: 12, expiresOn: null })]); await fits('cuidado'); await guardar(); await p.waitForSelector('main >> text=Crema de día'); check('un producto se crea desde la foto', true);

  await abrir('/salud', /Leer sueño/, 'Anotar'); await leer([item({ kind: 'SLEEP', date: day(), bed: '23:40', wake: null, awakenings: null })]); await sheet().getByRole('button', { name: /^Guardar/ }).click(); await p.waitForTimeout(300); check('una hora que no se leyó se pide, no se inventa', /Falta: me levanté/i.test(await text('dialog.sheet[open]')), await text('dialog.sheet[open]')); await fits('salud');
  await sheet().getByLabel('Me levanté').fill('07:10'); await guardar(); await p.waitForSelector('main >> text=7 h 30 min'); check('el sueño se guarda al completarlo', true);
  await abrir('/salud', /Leer medicamento/, 'Anotar'); check('la medicación pide su propio permiso', (await sheet().getByLabel(/Doy permiso/).count()) === 1); await leer([item({ name: 'Paracetamol 1 g', dose: null, frequency: null, times: null })]);
  const g = sheet().getByRole('button', { name: /^Guardar/ }); if (await g.isEnabled()) { await g.click(); await p.waitForTimeout(300); } check('un medicamento no se guarda sin confirmar', (await sheet().count()) === 1 && (await api('GET', '/health/meds')).length === 0); check('la pauta que no aparece queda vacía', (await sheet().getByLabel('Cada cuánto').inputValue()) === ''); await fits('medicamento');
  await sheet().getByLabel(/He comparado/).check(); await guardar(); check('y se guarda al confirmarlo', (await api('GET', '/health/meds')).length === 1);

  await abrir('/trabajo', /Leer un documento/, 'Añadir'); await leer([item({ kind: 'TASK', title: 'Cambiar certificado', date: day(2), priority: 'HIGH' }), item({ kind: 'MEETING', title: 'Demo', date: day(1), time: '10:00' }), item({ kind: 'NOTE', title: 'Idea', body: 'Texto' })]); await fits('trabajo'); await guardar(); check('de un documento salen tarea, reunión y nota', (await api('GET', '/workspace/tasks')).some((t) => t.title === 'Cambiar certificado' && t.priority === 'HIGH'));

  await go('/alimentos/nuevo?foto=1', 'dialog.sheet[open]'); await sheet().getByLabel('Elegir fotos').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }]); await leer([item({ name: 'Yogur', brand: 'Acme', kcal: null, kj: 260, protein: 3.4, carbs: 4.7, sugars: 4.7, fat: 3.1, satFat: null, fiber: null, salt: 0.1, servingG: 125 })]); check('kJ se convierte a kcal', (await sheet().getByLabel('Energía (kcal)').inputValue()) === '62,1'); await guardar();
  check('la etiqueta rellena el formulario sin guardar nada aún', (await p.getByLabel('Nombre', { exact: true }).inputValue()) === 'Yogur, Acme' && (await p.getByLabel('Fibra (g)').inputValue()) === ''); await fits('etiqueta');

  await abrir('/deporte', 'Leer una captura', 'Entrenar'); reply = { items: [], unreadable: true }; await btn('Enviar y leer').click(); await sheet().getByRole('alert').waitFor(); check('una imagen ilegible se dice, sin inventar', /No he podido leer/.test(await text('dialog.sheet[open]')));
  fail = 429; await btn('Enviar y leer').click(); await p.waitForSelector('dialog.sheet[open] >> text=/límite|Mañana/'); check('el límite diario se explica', true);
  await go('/ajustes', 'text=/[Pp]ermiso/'); await fits('permisos');
});
