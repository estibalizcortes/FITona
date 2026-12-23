// Vídeo de Fiona: sale mientras el servidor despierta (al abrir, al volver y al entrar), no estorba si está despierto y nunca bloquea la app.
import { BASE, conVideo, run } from './lib.mjs';
await run('vuelo', async ({ browser, mail, check }) => {
  // Una persona de verdad: sin la marca de navegador automático, que lo oculta en las demás pruebas.
  const abre = async ({ last, espera = 0, video = true } = {}) => {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', isMobile: true, hasTouch: true });
    await c.addInitScript((v) => { Object.defineProperty(navigator, 'webdriver', { get: () => false }); if (v !== null && !sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('fitona.server.last', v); } }, last ?? null);
    const p = await c.newPage(); p.setDefaultTimeout(9000); if (video) await conVideo(p); else await p.route('**/video/fiona.mp4**', (r) => r.fulfill({ status: 404 }));
    if (espera) await p.route('**/api/v1/status', async (r) => { await new Promise((ok) => setTimeout(ok, espera)); await r.continue().catch(() => {}); });
    await p.goto(BASE + '/entrar'); return p;
  };
  const v = (p) => p.locator('app-wake-video'); const hace = (min) => String(Date.now() - min * 60_000);
  let p = await abre({ espera: 3500 }); await p.locator('app-wake-video dialog[open]').waitFor(); check('sale al abrir la primera vez y dice que espera al servidor', /despertando/.test(await v(p).innerText()));
  // Móvil en vertical: el vídeo sale girado, con su ancho a lo largo de toda la pantalla y sin deformar.
  const caja = () => p.evaluate(() => { const v = document.querySelector('app-wake-video video'), r = v.getBoundingClientRect(), b = document.querySelector('app-wake-video button').getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), bx: b.x, by: b.y, vw: innerWidth, vh: innerHeight, forma: v.offsetWidth / v.offsetHeight }; });
  let k = await caja(); check('móvil en vertical: girado y a todo lo largo', k.h === k.vh && Math.abs(k.forma - 16 / 9) < .01, JSON.stringify(k)); check('móvil en vertical: el botón queda abajo a la derecha al tumbarlo', k.bx < k.vw / 3 && k.by > k.vh / 2);
  if (process.env.SHOTS_DIR) await p.screenshot({ path: `${process.env.SHOTS_DIR}/vuelo-video.png` });
  await p.setViewportSize({ width: 844, height: 390 }); k = await caja(); check('móvil en horizontal: a todo el ancho y botón abajo', k.w === k.vw && Math.abs(k.forma - 16 / 9) < .01 && k.by > k.vh / 2, JSON.stringify(k));
  await p.waitForTimeout(2600); check('si acaba y el servidor no está, vuelve a empezar', (await v(p).count()) === 1);
  await v(p).waitFor({ state: 'detached' }); check('con el servidor listo se cierra solo al acabar', true); await p.context().close();
  p = await abre({ last: hace(5) }); await p.waitForTimeout(700); check('no sale si se usó hace 5 minutos', (await v(p).count()) === 0);
  await p.evaluate((t) => { localStorage.setItem('fitona.server.last', t); document.dispatchEvent(new Event('visibilitychange')); }, hace(16)); await v(p).waitFor({ state: 'attached' }); check('al volver tras más de 15 minutos sale', true); await p.context().close();
  p = await abre({ last: hace(1), espera: 6000 }); await p.getByLabel('Correo electrónico').fill(mail); await p.getByLabel('Contraseña').fill('no-es-esta');
  if (await v(p).count()) { await v(p).getByRole('button', { name: 'Saltar' }).click(); await v(p).waitFor({ state: 'detached' }); }
  await p.route('**/api/v1/auth/login', async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await p.getByRole('button', { name: 'Entrar', exact: true }).click(); await v(p).waitFor({ state: 'attached' }); check('al entrar con el servidor dormido sale mientras carga', true);
  await v(p).waitFor({ state: 'detached', timeout: 15000 }); await p.waitForSelector('text=Correo o contraseña incorrectos'); check('después se ve el resultado de entrar', true); await p.context().close();
  p = await abre({ video: false }); await p.waitForTimeout(1500); check('si el vídeo no carga, la app se abre igual', (await v(p).count()) === 0 && await p.getByLabel('Correo electrónico').isVisible()); await p.context().close();
}, { account: false });
