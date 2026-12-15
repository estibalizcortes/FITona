import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM });
try {
  for (const width of [390, 1200]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 390 ? 844 : 675 },
      serviceWorkers: 'block',
    });
    page.setDefaultTimeout(5000);
    let count = 0;
    await page.route('**/api/v1/status', (route) => {
      count++;
      return width === 390 && count === 1
        ? route.abort()
        : route.fulfill({ json: { db: 'ok', uptimeSeconds: 3, dbMs: 1 } });
    });
    page.on('pageerror', console.error);
    if (width === 1200)
      await page.addInitScript(() => {
        const raf = window.requestAnimationFrame.bind(window);
        window.requestAnimationFrame = (fn) => raf((t) => fn(t * 8));
      });
    await page.goto('http://localhost:4300/?intro=1');
    const intro = page.locator('app-intro');
    await intro.getByText('Hola, soy Fiona').waitFor();
    if (width === 390) await intro.getByText('Reintentar').click();
    await intro.getByText('Todo listo').waitFor();
    await intro.getByText('Pausa').click();
    await intro.getByText('Reproducir').click();
    await intro.locator('.fly').click();
    await page.waitForTimeout(720);
    await page.screenshot({ path: '../' + width + '.jpg' });
    assert.equal(count, width === 390 ? 2 : 1);
    if (width === 390) await page.keyboard.press('Escape');
    else {
      for (const name of [
        'Comida',
        'Trabajo',
        'Deporte',
        'Salud',
        'Economía',
        'Cuidado personal',
        'FITona',
      ]) {
        await intro.getByRole('heading', { name, exact: true }).waitFor({ timeout: 15000 });
        console.log(name);
      }
      await intro.waitFor({ state: 'detached', timeout: 15000 });
    }
    await intro.waitFor({ state: 'detached' });
    console.log('OK', width);
    await page.close();
  }
} finally {
  await browser.close();
}
