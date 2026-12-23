// Película de Fiona: se ve al abrir, se puede recorrer entera a toques y no se repite. Uso: BASE_URL=http://localhost:4200 node e2e/vuelo.mjs
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
for (const [name, viewport] of [['móvil', { width: 390, height: 844 }], ['escritorio', { width: 1200, height: 675 }]]) {
  try {
    // Con «reducir movimiento» cada toque pasa a la escena siguiente: recorrido completo sin esperas.
    const p = await (await b.newContext({ viewport, locale: 'es-ES', reducedMotion: 'reduce' })).newPage();
    const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.setDefaultTimeout(15000);
    await p.goto(BASE + '/?intro=1'); const film = p.locator('app-film-page dialog'); await p.waitForSelector('app-film-page canvas.on');
    for (const beat of ['snooze', 'wake', 'flight', 'storm', 'clear', 'worlds']) { await film.locator('.touch').click(); await p.waitForSelector(`dialog[data-beat=${beat}]`); }
    const tags = await film.locator('.tag').allInnerTexts();
    check(`${name}: una etiqueta por isla`, tags.length === 6 && !tags.includes('Viajes'), tags.join(' · '));
    if (process.env.SHOTS_DIR) await p.screenshot({ path: `${process.env.SHOTS_DIR}/film-${viewport.width}.png` });
    for (let i = 0; i < 6; i++) { await film.locator('.tag').nth(i).dispatchEvent('click'); await p.waitForSelector('.world h2'); await film.locator('.touch').click(); await p.waitForSelector('.world h2', { state: 'detached' }); }
    await film.getByRole('button', { name: 'Seguir volando' }).click(); await film.getByRole('button', { name: 'Entrar en FITona' }).click();
    await film.waitFor({ state: 'detached' }); check(`${name}: se recorre entera y sin errores`, errors.length === 0, errors.join().slice(0, 200));
    check(`${name}: queda anotada como vista`, (await p.evaluate(() => localStorage.getItem('fitona.intro.seen'))) === '1');
  } catch (e) { check(`${name}: se recorre entera`, false, String(e).slice(0, 220)); }
}
await b.close(); process.exit(bad);
