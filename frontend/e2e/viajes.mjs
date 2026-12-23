// Viajes: mundo, España por provincias y pueblos, fechas, edición, borrado y edificio en el mundo 3D.
import { run } from './lib.mjs';
await run('viajes', async ({ p, check, text, go, btn, yes, fits }) => {
  const estado = () => btn(/He estado/).click(); await go('/viajes', '.worldmap');
  await p.locator('label:has-text("País") select').selectOption('JP'); await p.locator('#trip-form input[type=text]').first().fill('Kioto'); await estado(); await p.waitForSelector('text=Kioto, Japón'); check('un viaje se guarda y pinta el mapa', (await p.locator('.worldmap .visited').count()) === 1); await fits('mundo');
  await btn(/España$/).click(); await p.locator('.spain path', { hasText: 'Sevilla' }).click(); await p.locator('.spain path', { hasText: 'Carmona' }).click(); await p.waitForTimeout(400); check('tocar el mapa elige provincia y pueblo', (await p.locator('#trip-form input[list=towns]').inputValue()) === 'Carmona');
  await btn('Varios días').click(); await p.getByLabel('Desde').fill('2025-08-04'); await p.getByLabel('Hasta').fill('2025-08-01'); check('no deja volver antes de salir', await btn(/He estado/).isDisabled()); await p.getByLabel('Hasta').fill('2025-08-12'); await p.locator('#trip-form textarea').fill('Me faltó la necrópolis'); await fits('formulario'); await estado();
  await p.waitForSelector('text=/9 días/'); check('el pueblo queda pintado con sus días', (await p.locator('.spain path.visited').count()) === 1); await fits('sevilla'); await p.reload(); await p.waitForSelector('.worldmap, .spain'); await btn(/España$/).click(); await p.waitForSelector('text=Me faltó la necrópolis'); check('al recargar sigue', true); await fits('espana');
  await btn('Editar Carmona, Sevilla').click(); await btn('No me acuerdo').click(); await p.waitForFunction(() => document.querySelectorAll('#towns option').length > 100); await estado(); await p.waitForSelector('main >> text=Sin fecha'); check('se puede dejar sin fecha', true);
  await btn('Borrar Carmona, Sevilla').click(); await yes(); await p.waitForFunction(() => !document.querySelector('[aria-label="Borrar Carmona, Sevilla"]')); check('borrar un viaje tras confirmarlo', true);
});
