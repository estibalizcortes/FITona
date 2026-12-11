# FITONA-PROGRESS (spec maestra: la que dio la propietaria en la sesión «FITona 2.0»; este archivo solo guarda el estado)

Rama de trabajo: `claude/comida-medidas` (parte de claude-v1 5037570). Nada de la Fase 1 está commiteado.

## Fase actual: 1 (terminada, falta validar en iPhone)
Hecho:
- Registrar comida: pantalla única (fecha, comida, «¿Qué has comido?»); «Registrar comida» guarda directo y va a Hoy. Sin borrador, buscador, «sin cifras» manual ni recetas. «Otra» ya no se ofrece (se sigue mostrando en registros antiguos).
- Fechas: regla global en `styles.scss` (appearance none, min-width 0 en rejillas/flex, `::-webkit-date-and-time-value`).
- Desde la ficha de un alimento (`/registrar?food=`) el nombre llega como texto a «¿Qué has comido?».
Archivos: `pages/add-page.ts`, `shared/meal-recognizer.ts`, `styles.scss`, `e2e/journey.mjs`.
Pruebas: ver el informe de la sesión (journey 26/26; unitarias 29/29; sin desbordes en Chromium 375 px).
Migraciones: ninguna.
Bloqueos: WebKit no se puede instalar en el contenedor (host bloqueado): el arreglo de fechas NO está probado en iOS.

## Pendiente por fases (ver spec): 2 Comida (Hoy por franjas, Plan, frecuentes, agua, estadísticas, sugerencias con catálogo) · 3 Economía · 4 Cuidado personal · 5 Salud · 6 Deporte · 7 Trabajo · 8 Integración · 9 Futuro
Siguiente paso: Fase 2, empezando por Hoy (agrupar por las 5 franjas, editar registros) y sugerencias de cena desde el catálogo.
Decisión: el modelo y la clave de Gemini no se tocan (`GEMINI_MODEL=gemini-3.1-flash-lite` en Render).
