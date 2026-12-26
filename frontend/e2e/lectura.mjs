// Lectura: subir la exportación de Mistbook, ver qué cambia antes de guardar, no duplicar al repetirla, portadas (simuladas), filtros, ficha y estadísticas. Libros inventados.
import { run } from './lib.mjs';
const libro = (n, more = {}) => ({ id: `978840000${1000 + n}`, isbn: `978840000${1000 + n}`, title: `Libro ${n}`, authors: [`Autora ${n % 5}`], readingStatus: 'read', pages: 300, rating: 1 + (n % 5), ...more });
const base = [libro(1, { title: 'El faro', review: { text: 'Final inesperado', hasSpoilers: true }, synopsis: '<p>Una torre &amp; el mar.</p>', series: 'Mareas', seriesNumber: 1, dateFinished: '2026-03-01T23:00:00Z', genres: ['Misterio'] }), libro(2, { title: 'Niebla', readingStatus: 'wantToRead', rating: null }), libro(3, { title: 'Sal', readingStatus: 'reading', progressPercent: 40, rating: null }), ...Array.from({ length: 30 }, (_, i) => libro(i + 10))];
const archivo = (day, books) => ({ name: 'mistbook.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'mistbook-library-export', version: 3, exportedAt: `${day}T10:00:00Z`, books })) });
await run('lectura', async ({ p, check, text, go, btn, sheet, closed, yes, toast, api, fits }) => {
  await go('/inicio', 'a.module'); await p.locator('a.module', { hasText: 'Lectura' }).click(); await p.waitForSelector('text=/exporta tu biblioteca/'); await fits('vacio');
  const subir = (f) => p.getByLabel('Elegir la exportación de Mistbook').setInputFiles(f);
  await subir({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{roto') }); await p.waitForSelector('text=/No puedo leer ese archivo/'); check('un archivo roto se explica', true);
  await subir(archivo('2026-12-01', base)); await sheet().waitFor(); check('enseña qué cambia antes de guardar', /33 nuevos/.test(await text('dialog.sheet[open]')) && (await api('GET', '/reading')).books.length === 0); await fits('cambios');
  await btn('Guardar en FITona').click(); await closed(); await toast('33 libros nuevos'); await p.waitForSelector('.book-grid'); check('muestra 24 y deja ver más', (await p.locator('.book-grid li').count()) === 24);
  check('lo que se está leyendo va primero', /^Sal/.test((await p.locator('.book-grid li strong').first().innerText()))); await fits('biblioteca');
  await subir(archivo('2026-12-01', base)); await sheet().waitFor(); check('el mismo archivo no añade nada', /Ya lo tienes todo/.test(await text('dialog.sheet[open]')) && (await btn('Guardar en FITona').count()) === 0); await btn('Entendido').click(); await closed();
  await subir(archivo('2026-12-09', [...base.map((b) => (b.title === 'Niebla' ? { ...b, readingStatus: 'read', rating: 4.5 } : b)), libro(50, { title: 'Marea nueva' })])); await sheet().waitFor(); const t = await text('dialog.sheet[open]');
  check('la biblioteca entera otra vez: solo lo nuevo y lo cambiado', /1 nuevo /.test(t) && /1 con cambios/.test(t) && /32 sin cambios/.test(t), t); await fits('segunda'); await btn('Guardar en FITona').click(); await closed(); check('sin duplicados', (await api('GET', '/reading')).books.length === 34);
  await subir(archivo('2026-12-02', base)); await p.waitForSelector('text=/ya tienes uno más reciente/'); check('uno antiguo no pisa al nuevo', true);
  // Portadas: el servidor de Open Library se simula.
  let left = 34; await p.route('**/reading/covers/find', (r) => r.fulfill({ json: { found: 0, pending: (left = Math.max(0, left - 17)), down: false } }));
  check('dice qué se envía para buscar portadas', /ISBN, el título y el autor/.test(await text('.tip'))); await btn('Buscar', true).click(); await toast('Portadas buscadas'); check('busca por tandas hasta terminar', left === 0 && (await p.locator('.tip').count()) === 0);
  await p.getByLabel('Buscar en tu biblioteca').fill('mareas faro'); check('busca por saga', (await p.locator('.book-grid li').count()) === 1); await p.locator('.book-grid button').click(); await sheet().waitFor(); const f = await text('dialog.sheet[open]');
  check('la ficha muestra los datos y esconde el final', /Una torre & el mar/.test(f) && /Mareas, n.º 1/.test(f) && !/Final inesperado/.test(f), f); await fits('ficha');
  await sheet().getByText('Cuenta detalles de la trama').click(); check('y la reseña se abre al tocar', /Final inesperado/.test(await text('dialog.sheet[open]')));
  await btn('Quitar de FITona').click(); await yes(); await closed(); check('se puede quitar un libro', (await api('GET', '/reading')).books.length === 33);
  await p.getByLabel('Buscar en tu biblioteca').fill(''); await btn(/^Leyendo/).click(); await p.waitForFunction(() => document.querySelectorAll('.book-grid li').length === 1); check('filtra por estado', true);
  await p.getByRole('tab', { name: 'Estadísticas' }).click(); await p.waitForSelector('text=Lo que has leído'); const s = await text(); check('las estadísticas dicen lo que falta', /32 libros/.test(s) && /no tienen fecha de fin/.test(s), s); await fits('estadisticas');
});
