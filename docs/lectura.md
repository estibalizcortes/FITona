# Lectura

Tu biblioteca de Mistbook dentro de FITona. Fase 1 de 4: biblioteca e importación. Faltan el plugin de KOReader (2), el perfil y las recomendaciones (3) y las sagas y lanzamientos (4).

## Actualizar la biblioteca
1. En Mistbook, exporta la biblioteca y guarda el archivo `.json` en Archivos.
2. En FITona, abre Lectura y pulsa «Actualizar desde Mistbook».
3. Mira qué va a cambiar y pulsa «Guardar en FITona».

Mistbook exporta siempre la biblioteca entera. No tiene API ni conector conocidos (comprobado el 26-dic-2026), así que este paso es manual.

## Cómo se evitan los duplicados
- Cada libro se reconoce por su identificador de Mistbook, y la base de datos impide que se repita (`UQ_READING_BOOKS_SOURCE`).
- Ese identificador suele ser el ISBN de la edición. Si cambias la edición, el libro llega con otro y el anterior desaparece del archivo: si coinciden título, primer autor y número de saga, se actualiza el que había.
- Si Mistbook tiene dos con el mismo título y autor a la vez, se conservan los dos y se avisa: pueden ser tomos distintos.
- Un libro que ya no está en Mistbook se conserva. Se quita desde su ficha.
- Un archivo más antiguo que el último no cambia nada.

## Qué se guarda
- El libro completo tal como lo exporta Mistbook (`READING_BOOKS.RAW_JSON`) y lo demás del archivo, como listas y compras (`READING_IMPORTS.EXTRA`). Sale todo en «Descargar mis datos».
- Lo que falta queda vacío, nunca en 0. Las fechas se pasan a la hora de Madrid.
- Límites: 5 MB, 3000 libros y 30 subidas por hora. Solo se acepta la versión 3 del formato; si Mistbook la cambia, FITona lo dice y no toca nada.

## Portadas
Solo si pulsas «Buscar»: el servidor envía a Open Library el ISBN, el título y el autor, de 6 en 6. Si no tiene esa edición, usa la portada de otra. Las que no aparecen se vuelven a ofrecer a los 30 días.
