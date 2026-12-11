// Salud en navegador real: día, síntomas, medicación y tomas, sueño, mediciones, citas, informe.
// Uso: BASE_URL=http://localhost:4200 node e2e/salud.mjs (requiere backend + BD con V021)
import { chromium } from 'playwright';
const BASE = process.env.BASE_URL ?? 'http://localhost:4200';
const b = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
const p = await (await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES' })).newPage();
let bad = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'OK  ' : 'FALLO'} ${n}${d ? ' — ' + d : ''}`); if (!ok) bad = 1; };
const text = async () => (await p.locator('main').innerText()).replace(/\s+/g, ' ');
const tab = (n) => p.getByRole('tab', { name: n }).click();
try {
  await p.goto(BASE); await p.getByRole('button', { name: 'Crear una cuenta' }).click();
  await p.getByLabel('Correo electrónico').fill(`s${Date.now()}@example.com`); await p.getByLabel('Contraseña').fill('una-frase-larga-segura');
  await p.getByLabel('Soy mayor de edad').check(); await p.getByLabel(/Acepto que FITona guarde/).check();
  await p.getByRole('button', { name: 'Crear cuenta' }).click(); await p.waitForSelector('a.module');
  await p.goto(BASE + '/salud'); await p.waitForSelector('text=Cómo me encuentro');
  check('aviso de que no diagnostica ni recomienda tratamientos', /no diagnostica ni recomienda tratamientos/.test(await text()));
  await p.getByRole('button', { name: 'Estado de ánimo: Bueno' }).click(); await p.getByRole('button', { name: 'Energía: Baja' }).click();
  await p.getByRole('button', { name: 'Guardar el día' }).click(); await p.waitForSelector('text=Día guardado');
  // sueño que cruza la medianoche
  await p.getByLabel('Hora de acostarse').fill('23:30'); await p.getByLabel('Hora de levantarse').fill('05:00');
  check('el sueño se calcula cruzando la medianoche (5 h 30 min)', /Duración: 5 h 30 min/.test(await text()));
  await p.getByRole('button', { name: 'Guardar sueño' }).click(); await p.waitForSelector('text=Sueño guardado');
  // medicación con horario escrito por la persona
  await tab('Medicación'); await p.getByLabel('Nombre del medicamento').fill('Medicamento de prueba'); await p.getByLabel('Dosis', { exact: true }).fill('1 comprimido');
  await p.getByLabel('Horarios').fill('08:00,20:00'); await p.getByRole('button', { name: 'Añadir', exact: true }).click(); await p.waitForSelector('text=Medicación añadida');
  await tab('Hoy'); await p.waitForSelector('text=08:00 · Medicamento de prueba');
  await p.getByRole('button', { name: 'Tomada' }).first().click(); await p.waitForSelector('text=✓ Realizada');
  await p.getByRole('button', { name: 'No tomada' }).last().click(); await p.waitForSelector('text=✕ No realizada');
  check('las tomas se marcan como realizada / no realizada', /✓ Realizada/.test(await text()) && /✕ No realizada/.test(await text()));
  // síntoma
  await tab('Síntomas'); await p.getByRole('button', { name: 'Dolor de cabeza' }).click(); await p.getByRole('button', { name: 'Anotar', exact: true }).click(); await p.waitForSelector('text=Síntoma guardado');
  check('el síntoma queda en el historial y en el resumen de 30 días', /Dolor de cabeza/.test(await text()) && /Últimos 30 días/.test(await text()));
  // medición de peso
  await tab('Mediciones'); await p.getByLabel('Valor', { exact: true }).fill('64,5'); await p.getByRole('button', { name: 'Guardar medición' }).click(); await p.waitForSelector('text=Medición guardada');
  check('el peso queda guardado con su unidad', /64.5 kg/.test(await text()));
  // cita
  await tab('Citas'); await p.getByLabel('Especialidad').fill('Dermatología'); await p.getByLabel('Preguntas').fill('¿Revisión anual?'); await p.getByRole('button', { name: 'Añadir cita' }).click(); await p.waitForSelector('text=(pendiente)');
  await p.getByLabel('Resultado de Dermatología').fill('Todo bien'); await p.getByRole('button', { name: 'Marcar como realizada' }).click(); await p.waitForSelector('text=(realizada)');
  check('las citas pasan de pendiente a realizada con su resultado', /Resultado: Todo bien/.test(await text()));
  // informe
  await tab('Informe'); await p.getByRole('button', { name: 'Generar informe' }).click(); await p.waitForSelector('pre.report');
  const rep = await p.locator('pre.report').innerText();
  check('el informe resume lo anotado sin conclusiones médicas', /no son mediciones clínicas/.test(rep) && /Dolor de cabeza/.test(rep) && /solo una coincidencia/.test(rep), rep.slice(0, 60));
  await p.reload(); await p.waitForSelector('text=Cómo me encuentro'); await tab('Síntomas'); await p.waitForSelector('li:has-text("Dolor de cabeza")'); check('los datos persisten tras recargar', /Dolor de cabeza/.test(await text()));
  for (const n of ['Hoy', 'Síntomas', 'Medicación', 'Mediciones', 'Citas', 'Informe']) { await tab(n); await p.waitForTimeout(250);
    if ((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) > 0) check(`sin desbordamiento horizontal en ${n}`, false); }
  check('sin desbordamiento horizontal en las seis pestañas', true);
} catch (e) { check('el recorrido se completa sin excepciones', false, String(e).slice(0, 220)); }
await b.close(); process.exit(bad);
