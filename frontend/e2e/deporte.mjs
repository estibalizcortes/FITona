// Deporte: registrar, planificar y completar, rutina de fuerza en vivo, borrador, GPX, progreso y borrado.
import { day, run } from './lib.mjs';
await run('deporte', async ({ p, check, text, go, btn, nav, sheet, closed, yes, api, fits }) => {
  const nuevo = async (que) => { await nav('Entrenar'); await sheet().getByText(que, { exact: true }).click(); };
  await go('/deporte', 'text=Aún sin entrenamientos'); await fits('vacio');
  await nuevo('Escribirlo'); await p.getByLabel('Duración en minutos').fill('50'); await p.getByLabel('Distancia en km').fill('10');
  check('el ritmo se calcula solo (5:00 /km)', /5:00/.test(await text('dialog.sheet[open]'))); await fits('formulario');
  await btn('Guardar entrenamiento').click(); await closed(); await p.waitForSelector('text=Llevas 1 entrenamiento');
  check('la semana cuenta el entrenamiento', /50 min/.test(await text()) && /10 km/.test(await text()), await text());
  await nuevo('Escribirlo'); await sheet().getByRole('button', { name: /Bachata/ }).click(); await p.getByLabel('Distancia en km').waitFor({ state: 'detached' }); check('bachata no pide distancia', true);
  await p.getByLabel('Duración en minutos').fill('abc'); await btn('Guardar entrenamiento').click(); check('una duración que no es un número no se guarda', await sheet().isVisible());
  await p.getByLabel('Duración en minutos').fill('90'); await btn('Guardar entrenamiento').click(); await closed(); await p.waitForSelector('text=Llevas 2 entrenamientos');
  await nuevo('Planificar'); await p.getByLabel('Fecha del entrenamiento').fill(day(1)); await p.getByLabel('Duración en minutos').fill('40'); await btn('Guardar plan').click(); await closed();
  await p.waitForSelector('text=Lo próximo'); check('lo planificado no cuenta como hecho', /Llevas 2 entrenamientos.*planificado/.test(await text()), await text());
  await btn(/Marcar como hecho/).first().click(); await sheet().waitFor(); await btn('Guardar entrenamiento').click(); await closed(); await p.waitForFunction(() => !document.body.innerText.includes('Lo próximo'));
  check('un plan pasa a hecho', true);
  await nav('Rutinas'); await btn(/Crear una rutina|Nueva/).first().click(); await p.getByLabel('Nombre de la rutina').fill('Rutina A'); await p.getByLabel('Nombre del paso').fill('Sentadilla'); await p.getByLabel('Series', { exact: true }).fill('2'); await p.getByLabel('Repeticiones', { exact: true }).fill('8'); await p.getByLabel('Peso en kg').fill('40');
  await btn('Añadir paso').click(); await fits('rutina'); await btn('Guardar rutina').click(); await closed(); await btn('Empezar Rutina A').click();
  await p.getByLabel('Serie 1 de Sentadilla hecha').click(); await p.getByLabel('Peso Sentadilla serie 2').fill('42,5'); await p.getByLabel('Serie 2 de Sentadilla hecha').click(); await fits('en-vivo');
  await p.reload(); await go('/deporte', 'text=Entrenamiento a medias'); await btn('Seguir', true).click(); check('el entrenamiento a medias se recupera', (await p.getByLabel('Peso Sentadilla serie 2').inputValue()) === '42,5');
  await btn('Guardar entrenamiento').click(); await closed(); await p.waitForFunction(() => !document.body.innerText.includes('a medias'));
  await nav('Progreso'); await p.waitForSelector('h2:has-text("Fuerza")'); const r = await text(); check('récords y peso máximo', /10 km/.test(r) && /5:00/.test(r) && /42,5 kg/.test(r), r); await fits('progreso');
  const gpx = '<gpx><trk><trkseg><trkpt lat="40.00" lon="-3.00"><time>2026-05-01T08:00:00Z</time></trkpt><trkpt lat="40.045" lon="-3.00"><time>2026-05-01T08:25:00Z</time></trkpt></trkseg></trk></gpx>';
  await nav('Entrenar'); await p.getByLabel('Importar archivo GPX o TCX').setInputFiles({ name: 'carrera.gpx', mimeType: 'application/gpx+xml', buffer: Buffer.from(gpx) });
  await p.waitForFunction(() => document.querySelector('[aria-label="Duración en minutos"]')?.value === '25'); check('un GPX rellena fecha, duración y distancia', (await p.getByLabel('Fecha del entrenamiento').inputValue()) === '2026-05-01' && /^5([.,]\d+)?$/.test(await p.getByLabel('Distancia en km').inputValue()));
  await btn('Cerrar', true).click(); await closed();
  await nav('Calendario'); await p.waitForSelector('app-month'); await fits('calendario'); await p.locator('main .group .open').first().click(); await btn('Borrar entrenamiento').click(); await yes(); await closed().catch(() => {});
  check('un entrenamiento se borra tras confirmarlo', (await api('GET', '/sport/sessions?from=' + day(-1) + '&to=' + day(2))).length === 3);
});
