# Inspiración

## Puesta en marcha
1. **Neon.** Pega `database/neon-v029.sql` en el SQL Editor y ejecútalo. Debe terminar con `version_neon = 029`. Exige la 028.
2. **Publicar** el código en `main`. Usa la clave de Gemini que ya está en Render (`GEMINI_API_KEY`).
3. **Opcional y gratuito.** Con una clave de Google Cloud en `GOOGLE_API_KEY` (YouTube Data API v3 y Books API activadas) se recuperan además la descripción y los comentarios de YouTube y el precio del libro electrónico. Sin ella, la ficha dice que faltan.

## Qué se recupera de cada sitio
| Sitio | Solo | Con la IA | A mano |
|---|---|---|---|
| YouTube | título, autor y miniatura | el vídeo público, por su enlace | descripción y comentarios si no hay clave |
| TikTok, Instagram | nada: sus condiciones prohíben extraerlo | el vídeo o las capturas que subas | texto |
| Otras webs | título, descripción y datos publicados en la página | la ficha | texto |

## Reglas
- La IA propone y la persona guarda. Lo que sale de un texto lleva su cita: si no está en ese texto, se descarta. Lo que sale del vídeo o de una captura no se puede comprobar así; por eso lleva el minuto.
- Lo buscado fuera va en un recuadro propio, con la web y el día, y lo elige la persona.
- La descripción y los comentarios de YouTube se borran a los 28 días (su API no deja guardarlos más de 30). La tarea diaria de Deseos también lo hace.
- El vídeo subido (máximo 80 MB) llega por trozos a un archivo temporal, pasa a Google y se borra de los dos sitios al terminar.
- Límites: 300 fichas por persona, 60 consultas de enlaces o búsquedas y 20 lecturas con IA por hora, y los primeros 40 minutos de un vídeo del que se sepa que dura más.
