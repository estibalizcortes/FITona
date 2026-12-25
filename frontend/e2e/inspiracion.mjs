// Inspiración: guardar un enlace, qué falta, completar con IA (simulada), revisar, origen de cada dato, datos de fuera, vídeo por trozos, filtros y paso a Recetas.
import { run } from './lib.mjs';
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const f = (text, from, at = null) => ({ text, from, at });
const CARD = { summary: f('Tortilla jugosa en diez minutos.', 'AI'), servings: null, items: [f('4 huevos', 'VIDEO', '00:12'), f('1 cebolla', 'COMMENT')], steps: [f('Batir los huevos', 'VIDEO', '00:30'), f('Cuajar a fuego medio', 'VIDEO', '01:05')], points: [], works: [], sources: ['VIDEO', 'COMMENT'], done: false };
await run('inspiracion', async ({ p, check, text, go, btn, sheet, closed, yes, api, fits }) => {
  await go('/inicio', 'a.module'); await p.locator('a.module', { hasText: 'Inspiración' }).click(); await p.waitForSelector('text=Aún no has guardado nada'); await fits('vacio');
  await p.getByLabel(/Enlace de YouTube/).fill('Mira https://www.instagram.com/reel/Cabc_12-x/?igsh=quien'); await btn('Guardar', true).click(); await p.waitForSelector('text=Qué he podido recuperar');
  const t = await text(); check('dice qué falta y por qué', /Publicación de Instagram/.test(t) && /Instagram no deja que otras apps lo lean/.test(t) && /Puedes pegarla tú/.test(t), t); await fits('incompleta');
  const [i] = await api('GET', '/ideas'); check('se guarda sin el rastro de quien comparte', i.url === 'https://www.instagram.com/reel/Cabc_12-x/', i.url);
  // Sin IA en el servidor: se dice y se puede escribir a mano.
  await p.route('**/ideas/ai/status', (r) => r.fulfill({ json: { available: false, consent: false } })); await btn('Completar').click(); await p.waitForSelector('text=/no está activada en este servidor/');
  check('sin IA solo queda escribirla a mano', (await btn('Leer y preparar la ficha').count()) === 0); await btn('Cerrar', true).click(); await closed(); await p.unroute('**/ideas/ai/status');
  // Con IA: se pide permiso, se sube un vídeo de verdad por trozos y se envían captura y texto.
  await p.route('**/ideas/ai/**', (r) => r.fulfill({ json: { available: true, consent: r.request().method() === 'POST' } }));
  let sent = null, status = { status: 'NONE', proposal: null, error: null }; const parts = [];
  p.on('request', (r) => { if (/\/uploads\/.*offset/.test(r.url())) parts.push(Number(new URL(r.url()).searchParams.get('offset'))); });
  await p.route(`**/ideas/${i.id}/read`, (r) => { if (r.request().method() === 'POST') { sent = r.request().postDataJSON(); status = { status: 'WORKING', proposal: null, error: null }; } return r.fulfill({ json: status }); });
  await btn('Completar').click(); const leer = btn('Leer y preparar la ficha'); check('sin permiso no se puede enviar', await leer.isDisabled());
  const mp4 = Buffer.alloc(4_500_000); mp4.write('ftypisom', 4); await sheet().getByLabel('Elegir el vídeo').setInputFiles({ name: 'reel.mp4', mimeType: 'video/mp4', buffer: mp4 });
  await sheet().getByLabel('Elegir capturas').setInputFiles([{ name: 'a.png', mimeType: 'image/png', buffer: PNG }]); await sheet().locator('.shots img').waitFor(); await sheet().getByLabel('Texto', { exact: true }).fill('Con cebolla'); await fits('completar');
  await sheet().getByLabel('Doy permiso para enviarlo').check(); await leer.click(); await p.waitForSelector('text=/Puedes salir y volver/');
  check('el vídeo sube por trozos y va con lo demás', parts.join() === '0,2000000,4000000' && !!sent.upload && sent.text === 'Con cebolla' && sent.images.length === 1, JSON.stringify([parts, sent?.text]));
  status = { status: 'DONE', proposal: { title: 'Tortilla jugosa', category: 'RECIPE', card: CARD, transcript: 'Hola a todos', partial: false }, error: null };
  await btn('Revisar').click(); check('nada se guarda antes de revisar', (await api('GET', '/ideas'))[0].card.items.length === 0); await fits('revisar');
  await p.unroute(`**/ideas/${i.id}/read`);
  await sheet().getByLabel(/Ingredientes/).fill('4 huevos\n1 cebolla\nUna pizca de sal'); await btn('Guardar', true).click(); await closed(); await p.waitForSelector('text=Una pizca de sal');
  const u = await text(); check('cada dato dice de dónde sale', /4 huevos Del vídeo, 00:12/.test(u) && /1 cebolla De un comentario/.test(u) && /Una pizca de sal Añadido por ti/.test(u) && /Raciones: no lo dice/.test(u), u);
  check('la captura sirve de miniatura y se guarda la transcripción', (await p.locator('.idea-cover img').count()) === 1 && (await api('GET', `/ideas/${i.id}`)).texts.VIDEO === 'Hola a todos'); await fits('ficha');
  await btn('Pasar a Recetas').click(); await p.waitForSelector('text=Nueva receta'); await p.waitForSelector('text=Una pizca de sal');
  check('pasa a Recetas sin inventar las raciones', (await p.getByLabel('Raciones que salen').inputValue()) === '' && /Batir los huevos/.test(await p.locator('textarea').inputValue()));
  await p.getByLabel('Raciones que salen').fill('2'); await btn('Guardar receta').click(); await p.waitForURL(/\/recetas\/[0-9a-f-]{36}/); check('la receta se guarda de verdad', (await api('GET', '/recipes')).some((r) => r.title === 'Tortilla jugosa'));
  // Libros: datos de fuera, siempre separados y con su web.
  await go('/inspiracion', '.idea-grid'); await btn('Crear una sin enlace').click(); await p.waitForURL(/inspiracion\/.{36}/); await btn('Editar la ficha').click(); await sheet().getByLabel('Título', { exact: true }).fill('Lecturas de verano'); await sheet().getByLabel('Categoría').selectOption('BOOKS');
  await btn('Añadir un título').click(); await sheet().getByLabel('Título', { exact: true }).nth(1).fill('Dune'); await btn('Guardar', true).click(); await closed(); await p.waitForSelector('text=Autor: no lo dice');
  await p.route('**/ideas/search**', (r) => r.fulfill({ json: [{ source: 'Open Library', url: 'https://openlibrary.org/works/OL1W', title: 'Dune', info: 'Frank Herbert · 1965', cover: 'data:image/png;base64,' + PNG.toString('base64'), price: null, seenOn: '2026-12-25' }] }));
  await btn('Buscar más datos').click(); await sheet().getByText('Frank Herbert').waitFor(); await fits('buscar'); await sheet().getByText('Frank Herbert').click(); await closed(); await p.waitForSelector('text=/Buscado fuera: Open Library/');
  check('lo buscado fuera no se mezcla con el original', /Autor: no lo dice/.test(await text()) && /Buscado fuera: Open Library/.test(await text()), await text()); await fits('libros');
  await go('/inspiracion', '.idea-grid'); await btn('Crear una sin enlace').click(); await p.waitForURL(/inspiracion\/.{36}/); await p.waitForSelector('text=Dejarla así'); await go('/inspiracion', '.idea-grid'); await fits('galeria');
  await btn('Por completar (1)').click(); await p.waitForTimeout(200); check('se filtran las incompletas', (await p.locator('.idea-grid li').count()) === 1); await btn('📚 Libros').click(); await p.waitForTimeout(200); check('se filtran por categoría', /Lecturas de verano/.test(await text('.idea-grid')) && (await p.locator('.idea-grid li').count()) === 1);
  await btn('Todas').click(); await p.locator('.idea-grid a', { hasText: 'Lecturas' }).click(); await btn('Borrar').click(); await yes(); await p.waitForSelector('.idea-grid'); check('borrar tras confirmarlo', (await api('GET', '/ideas')).length === 2);
});
