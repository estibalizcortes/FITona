// Todas las pantallas en móvil pequeño, iPhone grande y ordenador: nada se sale, los toques miden 44 px y los campos no provocan zoom. Y las hojas con el teclado abierto.
import { day, run } from './lib.mjs';
const RUTAS = ['/inicio', '/agenda', '/buscar', '/semana', '/ajustes', '/mi-fiona', '/privacidad', '/hoy', '/registrar', '/alimentos', '/compra', '/alimentos/nuevo', '/recetas', '/recetas/nueva', '/plan', '/yo/perfil', '/nutricion', '/trabajo', '/trabajo/tareas', '/trabajo/calendario', '/trabajo/historial', '/trabajo/registrar', '/salud', '/salud?tab=medicacion', '/salud?tab=mediciones', '/salud?tab=mas', '/salud?tab=informe', '/salud?tab=ciclo', '/economia', '/economia?tab=movs', '/economia?tab=ahorro', '/economia?tab=comparar', '/deporte', '/deporte?tab=calendario', '/deporte?tab=progreso', '/deporte?tab=estadisticas', '/deporte?tab=rutinas', '/cuidado', '/cuidado?tab=productos', '/cuidado?tab=rutinas', '/cuidado?tab=calendario', '/viajes', '/deseos', '/inspiracion', '/lectura', '/lectura?tab=estadisticas'];
await run('pantallas', async ({ p, browser, check, go, nav, sheet, api, fits }) => {
  await api('POST', '/workspace/tasks', { title: 'Un título de tarea bastante largo que ocupa más de una línea en un móvil estrecho sinespaciosnipausasparaqueseparta', dueDate: day() });
  await api('POST', '/money/tx', { date: day(), kind: 'EXPENSE', amount: 123456.78, category: 'Vivienda', title: 'Comunidad de propietarios y derrama extraordinaria', fixed: true });
  const session = await p.evaluate(() => localStorage.getItem('fitona.session'));
  await Promise.all([[360, 640], [440, 956], [1280, 800]].flatMap(([w, h]) => [0, 1].map(async (half) => {
    const c = await browser.newContext({ viewport: { width: w, height: h }, locale: 'es-ES', isMobile: w < 700, hasTouch: w < 700 }); await c.addInitScript((s) => localStorage.setItem('fitona.session', s), session); const q = await c.newPage(); const mal = [];
    for (const r of RUTAS.filter((_, i) => i % 2 === half)) {
      await q.goto((process.env.BASE_URL ?? 'http://localhost:4200') + r); await q.waitForSelector('main h1, main app-hero', { timeout: 15000 }); await q.waitForTimeout(350);
      const m = await q.evaluate(() => {
        const vis = (s) => [...document.querySelectorAll(s)].filter((e) => e.offsetParent), out = [];
        if (document.documentElement.scrollWidth > innerWidth) out.push('se desborda');
        for (const e of vis('main button, main a.btn, main input:not([type=checkbox]):not([type=file]), main select, nav.tabbar a, header button, header a')) { const b = e.getBoundingClientRect(); if (b.width && (b.left < -1 || b.right > innerWidth + 1) && !e.closest('.scroll, .rail, [role=tablist], .chips')) out.push('fuera: ' + (e.ariaLabel || e.textContent).trim().slice(0, 30)); if (b.height && b.height < 43.5 && !e.closest('p')) out.push('pequeño: ' + (e.ariaLabel || e.textContent).trim().slice(0, 30)); }
        for (const e of vis('input, select, textarea')) if (parseFloat(getComputedStyle(e).fontSize) < 16) out.push('zoom en iPhone: ' + e.ariaLabel);
        return out;
      });
      if (m.length) mal.push(`${r}: ${m.slice(0, 3).join(', ')}`);
    }
    check(`${w}×${h}, mitad ${half + 1}: todo dentro, cómodo de tocar y sin zoom`, mal.length === 0, mal.join(' | ')); await c.close();
  })));
  // Teclado: iOS deja visibles unos 520 px de los 956. El campo enfocado y el botón de guardar tienen que seguir a la vista.
  for (const [ruta, menu, que, campo] of [['/salud', 'Anotar', 'Cita', 'Preguntas'], ['/economia', 'Añadir', 'Gasto', 'Concepto'], ['/trabajo', 'Añadir', 'Reunión', 'Acuerdos'], ['/deporte', 'Entrenar', 'Escribirlo', 'Distancia en km']]) {
    await p.setViewportSize({ width: 440, height: 956 }); await go(ruta, 'nav.tabbar'); await nav(menu); await sheet().getByText(que, { exact: true }).click(); const c = p.getByLabel(campo); await c.focus(); await p.setViewportSize({ width: 440, height: 520 }); await p.waitForTimeout(400); await c.scrollIntoViewIfNeeded();
    const v = await c.evaluate((e) => { const a = e.getBoundingClientRect(), f = e.closest('dialog').querySelector('[sheet-foot]').getBoundingClientRect(); return { campo: a.top >= 0 && a.bottom <= f.top + 1, guardar: f.bottom <= innerHeight + 1 }; });
    check(`${que}: con el teclado abierto se ven el campo y el botón`, v.campo && v.guardar, JSON.stringify(v)); await fits('teclado-' + que.toLowerCase());
  }
});
