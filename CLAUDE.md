# FITona: app de alimentación/cocina/compra, sin culpa (sin rachas, semáforos ni compensaciones). Ver docs/producto/J-propuesta-final.md
Proyecto independiente. Identificadores en inglés; docs e interfaz en español de España.
- Sin commit, push, merge, PR, despliegues, publicaciones ni reescribir historial; di qué debo ejecutar (PowerShell, Windows 11, Docker).
- Inspeccionar antes, cambios pequeños, probar. Distinguir diseñado/implementado/probado/validado. Informar antes de pasar de fase.
- IA propone, motor determinista calcula, persona confirma; la IA nunca consulta la BD ni escribe sin confirmación.
- Plan (PLANNED_*) y diario (FOOD_LOG_*) independientes. Históricos conservan su instantánea nutricional.
- Desconocido = NULL, nunca 0; alérgeno sin dato nunca es "libre de". Temperaturas, tiempos y conservación solo con fuente.
- Datos de salud (RGPD art. 9): aislamiento por usuario (404 si ajeno), consentimiento por categoría, sin publicidad. Sin scraping de súper ni Strava en la nube.
- Flyway en database/migrations: publicadas no se editan, nueva V0NN (V001-V009 editables mientras no se desplieguen).
- FITONA_OWNER despliega, FITONA_APP sin DDL. FK con índice, COMMENT en tablas. Hijo de agregado sincronizable actualiza SYNC_SEQ en la raíz.
- Tras tocar esquema: scripts/dev/db-up.ps1 y database/tests/schema_smoke_test.sql en verde.
- Angular 22.2, TS 6.0 (no 7), Ionic 9.0, Capacitor 8.6, Node 24, Java 25 (21 vale), Quarkus 3.40, Flyway 13.12. Ver docs/tecnico/E-arquitectura.md §10.
- Secretos nunca en el repo; .env.example solo marcadores.