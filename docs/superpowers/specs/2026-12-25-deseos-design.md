# Deseos: diseño

**Para qué.** Guardar algo que se quiere comprar (unas zapatillas de la talla 43 a 120 €) y recibir un aviso en el iPhone cuando baje al precio elegido (89 €), con una gráfica del precio por semanas.

## Qué hace
- **Añadir:** se pega el enlace y FITona propone nombre, tallas y precio. También se puede partir de una captura (IA, con permiso) y añadir el enlace después. La persona revisa y guarda.
- **Revisar:** cada dos días, aunque la app esté cerrada. También al abrir Deseos, si ya toca.
- **Ver:** precio actual, mínimo, máximo y gráfica con el precio más bajo de cada semana.
- **Avisar:** una vez al llegar al precio deseado. Si sube y vuelve a bajar, avisa otra vez. También si lo agotado vuelve.
- **Decir la verdad:** si no se lee el precio, o el que hay no es el de la talla, se dice. Un precio desconocido no se guarda.

## Qué no hace
Historial anterior al día en que se añade, supermercados, saltarse bloqueos de tiendas, otras monedas, buscar el mismo producto en otras tiendas ni comprar.

## Opciones consideradas
| Decisión | Elegida | Descartadas |
|---|---|---|
| Quién lanza la revisión | Tarea diaria de GitHub Actions, gratuita, que despierta a Render | Reloj dentro del servidor: en el plan gratuito está dormido. Servicio de cron externo: otra cuenta |
| Cómo se lee el precio | Datos que la tienda publica para buscadores (JSON-LD y etiquetas meta) | IA sobre la página: puede inventar. Reglas por tienda: se rompen con cada rediseño |
| Cómo llega el aviso | Web Push con claves propias, cifrado con el JDK | Servicio intermedio: ve los datos. Correo: no es lo que se pidió |

## Seguridad
- Solo `https` hacia direcciones públicas, comprobadas también en cada redirección, con límite de tamaño y de tiempo.
- 30 deseos por persona, 10 dispositivos y 30 consultas manuales por hora.
- La dirección de la tarea diaria es pública, pero solo revisa lo que ya tocaba, no recibe datos y no devuelve nada. Así no hay que guardar otro secreto en un repositorio público.
- La clave privada de los avisos vive solo en Render.

## Piezas
`backend/.../wishes/` · migración V028 · `frontend/src/app/pages/wishes-page.ts`, `core/wishes.ts`, `core/push.ts` · `.github/workflows/deseos.yml` · puesta en marcha en `docs/deseos.md`.
