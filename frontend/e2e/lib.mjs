// Base común de los recorridos: navegador del tamaño de un iPhone grande, cuenta nueva y ayudas. BASE_URL cambia el servidor; SHOTS_DIR guarda capturas.
import { chromium } from 'playwright';
import { mkdirSync } from 'node:fs';
export const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
export const PASS = 'una-frase-larga-segura';
export const day = (n = 0) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${`${d.getMonth() + 1}`.padStart(2, '0')}-${`${d.getDate()}`.padStart(2, '0')}`; };

export async function run(name, steps, { account = true, viewport = { width: 440, height: 956 }, args = [] } = {}) {
  const shots = process.env.SHOTS_DIR; if (shots) mkdirSync(shots, { recursive: true });
  const b = await chromium.launch({ args, ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}) });
  const ctx = await b.newContext({ viewport, locale: 'es-ES', timezoneId: 'Europe/Madrid', isMobile: viewport.width < 700, hasTouch: viewport.width < 700 });
  const p = await ctx.newPage(); p.setDefaultTimeout(8000);
  const errors = []; p.on('pageerror', (e) => errors.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' && !/status of \d|net::ERR/.test(m.text())) errors.push(m.text()); });
  // Los avisos nativos rompen la experiencia en el iPhone: si aparece uno, la prueba falla.
  p.on('dialog', (d) => { errors.push('diálogo nativo: ' + d.message()); d.accept(); });
  let ok = 0, bad = 0;
  const t = {
    p, ctx, browser: b, mail: `${name}${Date.now()}@example.com`,
    check: (n, pass, d = '') => { console.log(`${pass ? 'OK  ' : 'FALLO'} ${n}${pass || !d ? '' : ' — ' + String(d).slice(0, 700)}`); if (pass) ok++; else bad++; },
    text: async (sel = 'main') => (await p.locator(sel).first().innerText()).replace(/\s+/g, ' '),
    go: async (path, wait) => { await p.goto(BASE + path); if (wait) await p.waitForSelector(wait); },
    btn: (n, exact = false) => p.getByRole('button', { name: n, exact }),
    nav: async (n) => { await p.locator('nav.tabbar').getByText(n, { exact: true }).click(); },
    sheet: () => p.locator('dialog.sheet[open]'),
    closed: () => p.waitForFunction(() => !document.querySelector('dialog.sheet[open]')),
    toast: (s) => p.waitForSelector(`.toast:popover-open:has-text("${s}")`),
    yes: async () => { await p.locator('dialog.ask[open] .ask-actions button').last().click(); await p.waitForFunction(() => !document.querySelector('dialog.ask[open]')); },
    api: (method, path, body) => p.evaluate(async ([m, u, d]) => {
      const r = await fetch('/api/v1' + u, { method: m, headers: { 'content-type': 'application/json', authorization: 'Bearer ' + JSON.parse(localStorage.getItem('fitona.session')).token }, body: d && JSON.stringify(d) });
      if (!r.ok) throw new Error(`${m} ${u}: ${r.status} ${await r.text()}`);
      return r.status === 204 ? null : r.json().catch(() => null);
    }, [method, path, body]),
    fits: async (n) => {
      if (shots) await p.screenshot({ path: `${shots}/${name}-${n}.png` });
      const w = await p.evaluate(() => { const box = document.querySelector('dialog[open]') ?? document.documentElement; return Math.max(document.documentElement.scrollWidth - innerWidth, box.scrollWidth - box.clientWidth); });
      t.check(`${n}: nada se sale de la pantalla`, w <= 0, `${w} px`);
    },
  };
  try {
    if (account) {
      await t.go('/entrar', 'form'); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
      await p.getByLabel('Correo electrónico').fill(t.mail); await p.getByLabel('Contraseña').fill(PASS);
      await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
      await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module', { timeout: 30000 });
    }
    await steps(t);
    t.check('sin errores ni avisos nativos en el navegador', errors.length === 0, errors.join(' | '));
  } catch (e) {
    t.check('el recorrido se completa', false, `${e.stack?.split('\n').find((l) => /e2e\/(?!lib)/.test(l))?.trim() ?? ''} ${String(e).split('\n').slice(0, 9).join(' ')} ${errors.join(' | ')}`);
    if (shots) await p.screenshot({ path: `${shots}/${name}-error.png` }).catch(() => {});
  }
  await b.close();
  console.log(`\n${ok}/${ok + bad} comprobaciones superadas`);
  process.exit(bad ? 1 : 0);
}
