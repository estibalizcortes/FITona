# Deseos: puesta en marcha

En este orden. Si se publica antes de actualizar Neon, Deseos y «Descargar mis datos» fallan hasta que se haga.

1. **Neon.** Pega `database/neon-v028.sql` en el SQL Editor y ejecútalo. Debe terminar con `version_neon = 028`. Si responde que hace falta la 027, ejecuta antes `database/neon-v027.sql`.
2. **Avisos.** No hay que configurar nada: el servidor saca sus claves de la de Gemini (`GEMINI_API_KEY`), sin que se pueda deshacer el cálculo. Si algún día cambias esa clave, vuelve a activar los avisos en cada dispositivo.
3. **Publicar** el código en `main`.
4. **Tarea diaria.** GitHub → Actions → «Precios de Deseos» → Run workflow, para comprobar que termina en verde. Después va sola cada día. Si el backend no está en `https://fitona-backend.onrender.com`, crea la variable del repositorio `FITONA_API_URL`.
5. **iPhone** (iOS 16.4 o posterior). Abre FITona desde el icono de la pantalla de inicio → Deseos → «Activar avisos». Llega uno de prueba.

## Qué esperar
- Muchas tiendas no permiten consultas automáticas o no publican el precio de cada talla. La ficha lo dice y el precio se puede apuntar a mano.
- GitHub desactiva las tareas programadas de un repositorio público tras 60 días sin actividad. Avisa por correo y se reactiva en Actions. Mientras tanto, los precios se miran al abrir Deseos.
- La gráfica empieza el día en que se añade el producto.
