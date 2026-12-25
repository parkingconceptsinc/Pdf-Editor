# Entrega 4: diseño y texto completo

**Objetivo:** crear documentos desde cero, de una hoja diseñada a un informe de muchas páginas, y editar texto con formato completo, también el que ya estaba en un PDF.

**Diseño:** `docs/superpowers/specs/2026-12-24-editor-profesional-design.md`.

## Decisiones

- **Un solo modelo de texto** para cuadros, celdas y documentos largos: `text` (cadena), `runs` (formato por tramos: `[{n,...}]`) y `pars` (formato por párrafo). Sin tramos ni párrafos, es el texto de la versión 1.1: lo guardado sigue valiendo.
- **Un solo compositor** (`engine/layout.mjs`) reparte renglones para la vista previa, la copia y la paginación.
- **Fuentes:** las tres de siempre, cuatro familias libres incluidas en la app y las que añada la persona (archivo, o instaladas en Windows). Se incrustan solo las letras usadas, sin tocar las fuentes originales del PDF. Si la licencia de una fuente prohíbe incluirla, no se admite.
- **Letra que falta en una fuente:** se toma de otra que la tenga; solo se avisa si ninguna la tiene.
- **Tablas:** objeto `table` con anchos de columna y celdas de texto; el alto sale del contenido. Se puede pegar desde Excel.
- **Documento de texto:** `edits.story`. Se escribe seguido en el modo Redactar y se reparte solo entre páginas marcadas como suyas; crecen o sobran según el texto. Una página con otros objetos nunca se quita sola.
- **Estilos:** cada texto guarda sus valores ya resueltos y el nombre del estilo. Actualizar un estilo cambia todos los textos que lo usan.
- **Capas ocultas:** no salen en la copia, y la interfaz lo dice. Guías y reglas nunca salen.

## Riesgos que deben tener prueba

1. Lo guardado con 1.0 y 1.1 se ve igual.
2. Escribir en el teléfono con teclado predictivo: no se pierde texto ni se mueve el cursor.
3. La censura alcanza el texto de tablas y de documentos largos.
4. Un párrafo del PDF con palabras en negrita conserva su formato al editarlo.
5. Un documento de 60 páginas se compone en un tiempo razonable y sin renglones perdidos ni repetidos entre páginas.
6. Fuentes OpenType (CFF), colecciones `.ttc` y fuentes sin negrita.

## Tareas

- [x] 1. Modelo de texto y compositor: tramos, párrafos, justificado, listas, columnas, espaciado.
- [x] 2. Fuentes: familias incluidas, fuentes propias, fuentes del equipo, incrustado reducido.
- [x] 3. Editor con formato sobre la página, estilos y colores del documento.
- [x] 4. Tablas.
- [x] 5. Selección múltiple, alinear, agrupar, capas, reglas y guías.
- [x] 6. Modo Redactar: documento largo, encabezado y pie, imágenes, tablas, saltos y marcadores.
- [x] 7. Documentos nuevos con plantilla, recorridos en navegador, documentación y capturas.
