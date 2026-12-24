# Entregas 2 y 3: edición completa y modo evidencia

**Objetivo:** editar imágenes, texto, formas y páginas; poner marcas de agua avanzadas; y censurar, foliar y documentar una copia de forma comprobable.

**Diseño:** `docs/superpowers/specs/2026-12-24-editor-profesional-design.md`. Se adelanta de la entrega 4 la edición de texto dentro de la página.

## Decisiones

- Los objetos (imagen, texto, formas) se escriben en el contenido de la página, dentro de un formulario propio con coordenadas de página. No son anotaciones.
- Un objeto se guarda como esquina `x,y`, tamaño `w,h` y `angle` alrededor de esa esquina. La interfaz gira alrededor del centro.
- Las páginas añadidas (en blanco, copia o de otro archivo) son páginas virtuales detrás de las originales: `edits.added`. Todo sigue usando `src` como clave.
- Editar algo del PDF es borrar el original (`edits.erased`) y crear un objeto equivalente en su sitio. El texto conserva su fuente incrustada si tiene todas las letras; si no, se usa una parecida y se avisa.
- Las imágenes se guardan una vez (`assets`, por huella) sin EXIF ni ubicación. Recortar elimina de verdad lo recortado.
- Doblar, curvar, perspectiva y malla usan una sola función de deformación por triángulos.
- Vista previa y copia final usan el mismo código. La censura se previsualiza y solo se aplica en la copia.
- Orden al exportar: páginas añadidas, reemplazos, borrados, objetos y marcas, aplanado y censura, marcas de agua y folios, limpieza, orden de páginas.
- PDFium comprueba la censura: ni una letra dentro de las zonas, ni adjuntos, ni metadatos, ni marcadores con ese texto. Si queda algo, no hay copia.

## Riesgos que deben tener prueba

1. Contenido con `q`/`Q` descompensados, páginas giradas y con `CropBox`.
2. Recursos compartidos entre páginas: cambiar una no altera otra.
3. Líneas muy juntas: borrar una no borra las vecinas.
4. Deshacer devuelve la página exactamente al estado anterior.
5. Censura sobre texto oculto, imagen, objeto añadido, formulario, nota y página duplicada.

## Tareas

- [x] 1. `engine/warp.mjs`, `engine/qr.mjs`, `js/zip.mjs` con pruebas.
- [x] 2. `engine/compose.mjs`: objetos, borrados, marcas de agua, páginas añadidas.
- [x] 3. Censura, limpieza y verificación con PDFium.
- [x] 4. Interfaz de edición: objetos, imágenes, texto del PDF.
- [x] 5. Páginas: ordenar, insertar, duplicar, extraer, dividir.
- [x] 6. Marcas de agua, plantillas y copias controladas.
- [x] 7. Modo evidencia: censura, folios, historial e informe.
- [x] 8. Recorridos en navegador, documentación y capturas.
