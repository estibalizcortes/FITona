# FITONA-PROGRESS (spec maestra: la de la sesión «FITona 2.0»; aquí solo el estado)

## Publicado en claude-v1
- Fase 1 (b1aaf3a): registro directo de comida, fecha global iOS. Con 715323a, 6e5e39b, 7ed37e2 (medidas caseras, estados de cantidad, ideas de cena con recetas, dos botones de foto).
- Fase 2 parcial (ver commit más reciente de claude-v1).

## Fase actual: 2 (Comida) — parcial
Hecho: editar comida (`PUT /api/v1/meals/{id}`, pantalla /comida/:id/editar) · ideas de cena desde el catálogo (10 combinaciones con cantidades orientativas, no dependen de recetas) · repetir comida anterior (`/api/v1/meals/recent`, `/{id}/repeat`) · estadísticas 7 días solo con días con registro (`/api/v1/meals/stats`) · agua opcional (`/api/v1/water`, tabla WATER_LOGS).
Pendiente en Fase 2: Hoy agrupado explícitamente por las 5 franjas con macros/objetivo, plan nutricional con macros y explicación, favoritos, estadísticas semanales/mensuales con gráficas, peso en estadísticas, sugerencias con preferencias/ingredientes disponibles.
Migraciones: **V018 (agua) pendiente en Neon** → `.\scripts\dev\db-migrate-neon.ps1`. Sin ella la tarjeta de agua simplemente no se muestra (el resto funciona).
Pruebas: backend 32+59 OK (Oracle) · front 29 OK · journey 26/26 · comida2.mjs 8/8 (Chromium) · V018 aplicada en PostgreSQL 17 limpio (permisos de fitona_app OK). NO probado: backend contra PostgreSQL, WebKit/iPhone.
Bloqueos: WebKit no instalable en el contenedor; sin acceso a Neon/Render.

## Sin empezar: Fases 3 Economía · 4 Cuidado personal · 5 Salud · 6 Deporte · 7 Trabajo · 8 Integración · 9 Futuro
Hoy Salud/Economía/Deporte/Cuidado usan la tabla genérica PERSONAL_ENTRIES (V017); requieren tablas y pantallas nuevas.
Siguiente paso: terminar Fase 2 (Hoy por franjas + editar) y empezar Fase 3 con migración V019.
Decisión: Gemini/Render/Neon sin tocar (`GEMINI_MODEL=gemini-3.1-flash-lite`).

## Fase 3 Economía — HECHA, NO PUBLICADA en claude-v1 (rama `claude/fitona-modulos`)
Motivo: depende de la migración **V019** (cuentas, movimientos, presupuestos, pagos periódicos, objetivos; copia sin borrar lo de V017). Se publicará en claude-v1 cuando V019 esté en Neon.
Hecho: pantalla `/economia` nueva (resumen del mes, anillo por categoría, ingresos vs gastos 6 meses, gasto acumulado, saldo disponible ≠ balance ≠ ahorro, cuentas con saldo inicial, transferencias que no son gasto, movimientos con editar/duplicar/borrar/filtros/CSV, presupuestos con copia del mes anterior, pagos periódicos y suscripciones con confirmación sin duplicar, objetivos de ahorro).
Backend: `money/MoneyResource.java` (`/api/v1/money/*`). Pruebas: MoneyTest 3/3 (Oracle) · money.spec 3 · e2e `economia.mjs` 11/11 en Oracle **y en PostgreSQL 17 real** (jar compilado con db-kind=postgresql) · comida2.mjs OK en PostgreSQL.
Pendiente de Economía: ingresos recurrentes en la UI (el backend los admite), gráfica de ahorro por objetivo, comparar dos meses a elección, exportar datos de Economía dentro de «Descargar mis datos».

## Fase 4 Cuidado personal — HECHA, NO PUBLICADA (rama `claude/fitona-modulos`; depende de **V020**)
Hecho: inventario de productos (propios, sin catálogo externo; estados, favoritos, PAO/caducidad orientativas, valoración, retirada con motivo sin perder historial), rutinas de mañana/noche/alternativas con pasos ordenables y activables, registro de mañana y noche independientes (completa/parcial/no realizada/sin registrar), piel (1-5) y calendario mensual, estadísticas de uso por producto, lista de reposición con gasto en Economía solo con confirmación.
Backend `care/CareResource.java` (`/api/v1/care/*`). Pruebas: CareTest 2/2 · care.spec 3 · e2e `cuidado.mjs` 11/11 (Oracle).
Pendiente: fotografía de producto (no se hace: no hay proveedor de IA compatible con privacidad/gratuidad verificado), historial de evolución de piel con gráfica (el endpoint `/history` existe, falta pantalla), fotos opcionales de producto.

## Fase 5 Salud — HECHA, NO PUBLICADA (rama `claude/fitona-modulos`; depende de **V021**)
Hecho: «Cómo me encuentro» (5 escalas opcionales), síntomas (predefinidos y propios, intensidad, hora, duración, localización, factores, resumen 30 días), medicación y tratamientos con dosis/horarios que escribe la persona + tomas (realizada / no realizada / pendiente / no registrada), sueño (cruza medianoche), mediciones (peso, temperatura, FC, tensión, otras) con gráfica de peso, citas (pendiente/realizada con preguntas y resultado), historial personal en texto, informe copiable/imprimible con coincidencias SIN causalidad. `GET /health/measures/latest-weight` listo para reutilizar el peso en Comida.
Backend `health/HealthResource.java`. Pruebas: HealthTest 3/3 · health.spec 2 · e2e `salud.mjs` OK. **E2E economia, cuidado, salud y comida2 pasan contra PostgreSQL 17 real con V001–V021.**
No hecho: ciclo menstrual opcional, fotografía de envases de medicamentos (sin proveedor de IA verificado: queda desactivado a propósito), recordatorios/notificaciones (no fiables en PWA iOS sin servidor de push: futuro), incluir Salud en «Descargar mis datos».

## Fase 6 Deporte — HECHA, NO PUBLICADA (rama `claude/fitona-modulos`; depende de **V022**)
Hecho: carrera (ritmo calculado, tipos, FC, RPE), fuerza (rutinas reutilizables, series con repeticiones/peso, referencia de la última vez, cronómetro de descanso, borrador recuperable en el móvil), bachata propia (clase/práctica/social/taller, técnicas), caminata y actividades personalizadas, planificado ≠ realizado ≠ cancelado ≠ descanso, calendario mensual, resumen semanal, récords (carrera más larga / ritmo más rápido) y progresión por ejercicio.
Backend `sport/SportResource.java`. Pruebas: SportTest 3/3 · sport.spec 2 · e2e `deporte.mjs` 10/10 (Oracle y PostgreSQL 17). El e2e encontró y se corrigió un fallo real (editar el peso tras marcar una serie no se guardaba).
No hecho: importación GPX/TCX/FIT (futuro: sin integración Garmin simulada), gráficas de volumen semanal más allá de la lista.

## ESTADO GLOBAL (11-dic-2026)
- Publicado en claude-v1: Fases 1 y 2 (hasta b883ec7 + agua V018 opcional).
- **En la rama `claude/fitona-modulos` (sin publicar): Economía V019, Cuidado V020, Salud V021, Deporte V022.** Regresión completa en Oracle: backend 32+71 OK · front 39 OK · journey 26/26 · e2e de los 4 módulos + comida2 OK en Oracle y en PostgreSQL 17 real con V001–V022.
- **Para publicar:** 1) `.\scripts\dev\db-migrate-neon.ps1` (aplica V018–V022 de una vez, sin borrar nada; V019 copia los movimientos de dinero antiguos). 2) `git push origin claude/fitona-modulos:claude-v1` (o pedírmelo). Mientras tanto Salud/Economía/Deporte/Cuidado en producción siguen con la versión simple antigua.
- Pendiente: Fase 7 Trabajo (proyectos, tareas, reuniones… no empezada; se conserva lo existente), Fase 8 integración (perfil común, resúmenes en la pantalla principal, registro rápido global, búsqueda global, calendario general, exportación de los datos nuevos), Fase 9. `e2e/modules.mjs` 31/32: queda 1 fallo en la edición de un registro de Trabajo (el test espera volver a la fecha antiguada; no se ha tocado Trabajo).
- Sin tocar: Gemini, Render, Neon.

## ESTADO ACTUALIZADO (11-dic-2026, tarde) — rama `claude/fitona-v023` (NO en claude-v1 hasta aplicar V023 en Neon)
Publicado en claude-v1: Fases 1–6 (hasta 8d22004), con Neon en V022 (aplicado por la propietaria) y el script `db-migrate-neon.ps1` corregido (esperados deducidos de las migraciones).
**Migración nueva: V023** (WORK_PROJECTS, WORK_TASKS, WORK_MEETINGS, MEAL_FAVORITES, NUTRITION_MANUAL_TARGETS, HEALTH_SETTINGS, HEALTH_CYCLE). Orden total pendiente en Neon: solo V023 (`.\scripts\dev\db-migrate-neon.ps1`). Probada en Oracle desde cero (V001–V023) y en PostgreSQL 17 limpio.
Hecho en esta rama:
- **Fase 7 Trabajo**: `/trabajo/tareas` (tareas con proyecto, prioridad, estado, bloqueo con motivo, subtareas, recurrencia, vencidas), proyectos (archivar sin perder historial), reuniones con acuerdos (→ tarea con un clic) y decisiones, informe semanal copiable/descargable. Backend `workspace/WorkspaceResource.java`.
- **Bug corregido en Trabajo**: editar un registro antes de que cargara podía guardarlo con valores por defecto (fecha de hoy, texto vacío). Ahora no se puede guardar hasta cargar (ya publicado).
- **Fase 2 resto**: objetivos con macros (auto: Mifflin-St Jeor, 1,6 g/kg proteína, 27 % grasa; manual con límites; explicación), favoritas (⭐ en Hoy, «Mis favoritas» en Registrar), evolución 7/30/90 días con barras, macros del día vs objetivo, peso de Salud reutilizable en el perfil (se propone, no se guarda solo).
- **Fase 5 resto**: ciclo menstrual opcional (desactivado por defecto; previsión etiquetada como no clínica).
- **Fase 8**: registro rápido global (＋ Registrar, 6 destinos), búsqueda global y calendario general (`/buscar`), resumen real en las tarjetas de inicio (`/api/v1/overview`), configuración de objetivos.
- **Fase 9 viable**: importación GPX/TCX en el móvil (sin enviar nada). 
Pruebas: backend 32+77 (Oracle) · front 46 · e2e journey 26/26, modules 36/36, comida2, salud, deporte, economia, cuidado, fase8 OK en Oracle **y PostgreSQL 17**. `modules.mjs` ya pasa completo.
**No viable / no hecho (documentado)**: recordatorios y notificaciones en segundo plano (la PWA de iOS no los garantiza sin servidor de push: futuro), integración Garmin Connect (requiere credenciales/permisos externos; solo importación manual GPX/TCX), importación .FIT (binario), fotografía de medicamentos/productos con IA (sin proveedor verificado), proyectos vinculados a notas del diario, exportación de las tablas nuevas en «Descargar mis datos», WebKit/iPhone no probados.

## Revisión integral (22-dic-2026) (**sin migraciones nuevas**)
**Nuevo:** «Tu día» en Inicio (agenda de todos los módulos y medicación pendiente con «Tomada») · «Tu semana» (`/semana`, solo lectura, sin rachas ni comparaciones) · tareas y reuniones en Trabajo · Hoy · hoja de registro rápido con `<dialog>` nativo · pestañas de sección en una fila y recordadas en la dirección (`?tab=`, `core/tabs.ts`).
**Corregido (frontend):** registro rápido que no cambiaba de pestaña si ya estabas en el módulo · mes equivocado tras la medianoche · «Reintentar» que no volvía a pedir nada · formularios de edición que se podían guardar antes de cargar (perfil, alimento, receta) · fechas ISO, plurales y decimales · selector de modo encima de la lupa.
**Corregido (backend):** 500 en PostgreSQL al reintentar a la vez el mismo registro · pago periódico duplicado con dos toques · saldo que cambiaba al archivar una cuenta · CSV cortado a 1000 movimientos · «Descargar mis datos» incluye ya todos los módulos (`ExportTables`, con prueba que obliga a decidir en cada tabla nueva) · tarea recurrente clonada al reabrirla · alimento imborrable tras borrar su receta · «Repetir comida» avisa si falta un alimento · hora del servidor en Europe/Madrid.
**Pruebas:** backend 32+84 en PostgreSQL 16 · front 55 · e2e de los 9 recorridos, `novedades.mjs` y `pwa.mjs` 31/31 (Chromium). NO probado: Oracle, iPhone/WebKit, Neon y Render reales.
**Pendiente de decisión de la propietaria:** `FITONA_REGISTRATION_OPEN=false` en Render, contraseña mínima (hoy 4), límite de intentos de acceso (se puede saltar en paralelo y permite bloquear a otra persona), fecha de fin de mes en pagos y tareas periódicos (el 31 acaba en 28; necesita migración).

## Mundo 3D, Viajes, Agenda, Conexiones, comparación de meses y película de Fiona (23-dic-2026)
Implementado: `/mundo`, `/viajes`, `/agenda`, `/conexiones`, pestaña Comparar en Economía, película de Fiona al abrir por primera vez; API `/travel` y `/habits` (migración **V024**).
Viajes por España: provincias y los 8.131 municipios (`tools/make-spain-map.mjs`, `public/spain/`), fechas «no me acuerdo / un día / varios días», descripción y edición; migración **V025**, que hay que aplicar en Neon **antes** de publicar. Probado en PostgreSQL 16 y Chromium; V025 no se ha probado en Oracle.
**Antes de publicar en Render hay que aplicar V024 en Neon** (`.\scripts\dev\db-migrate-neon.ps1`): sin ella fallan Viajes, Agenda y «Descargar mis datos».
Probado en PostgreSQL 16 y Chromium: backend 32+85 · front 62 · todos los e2e, con `atlas.mjs` nuevo y `vuelo.mjs` reescrito para la película. **No probado:** V024 en Oracle, iPhone/WebKit, Neon y Render reales. La película muestra seis islas: Viajes aún no tiene la suya.

## Rediseño integral y lectura de fotos (23-dic-2026)
Detalle en `docs/estado-implementacion.md`. Migración nueva **V026**: aplicar `database/neon-v026.sql` en Neon antes de publicar. Los recorridos antiguos (journey, modules, novedades, comida2, fase8, atlas, visual) se sustituyen por comida, general, trabajo, viajes, fotos y pantallas, sobre `e2e/lib.mjs`.

## Perfil, lista en familia, ciclo e informes (23-dic-2026)
Detalle en `docs/estado-implementacion.md`. Migración nueva **V027**: aplicar `database/neon-v027.sql` en Neon antes de publicar. Mundo 3D retirado.

## Deseos (25-dic-2026)
Detalle en `docs/estado-implementacion.md`. Migración nueva **V028**: aplicar `database/neon-v028.sql` en Neon antes de publicar. Puesta en marcha de los avisos en `docs/deseos.md`.

## Inspiración (25-dic-2026)
Detalle en `docs/estado-implementacion.md`. Migración nueva **V029**: aplicar `database/neon-v029.sql` en Neon antes de publicar.

## Deporte: todo el historial (25-dic-2026)
Detalle en `docs/estado-implementacion.md`. Migración nueva **V030**: aplicar `database/neon-v030.sql` en Neon antes de publicar.

## Lectura, fase 1 (26-dic-2026)
Detalle en `docs/estado-implementacion.md` y `docs/lectura.md`. Migración nueva **V031**: aplicar `database/neon-v031.sql` en Neon antes de publicar.
