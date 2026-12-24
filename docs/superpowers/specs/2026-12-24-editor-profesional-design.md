# Rugal PDF Studio: editor profesional — diseño

Estado: aprobado el 2026-12-24. Entrega 1 (Base) terminada en local; sin publicar.

## Intención

Producto de Rugal Enterprises, no de PCI: sin nombre, logo ni colores de PCI.

Un editor PDF de uso profesional para el dueño, en Windows y Android, que
funcione sin internet, abra PDF antiguos y permita demostrar qué se cambió.

Dicho por el dueño: uso profesional, Windows y Android, retrocompatibilidad,
edición completa, "doblado" de imágenes, marcas de agua avanzadas, "grado
policial", lo usa él, y "toma todo lo bueno de A y B, termina de perfeccionar C".

Supuestos nuestros, corregibles: "doblado" es deformar o doblar una imagen;
el trabajo diario va antes que el modo evidencia; un solo usuario.

## Enfoques

- A, motor MuPDF: censura que elimina el dato. Licencia AGPL.
- B, motor PDFium: licencia permisiva, edición de bajo nivel.
- C, ampliar la app web actual: base ya hecha e instalable, motor insuficiente.

**Elegido por el dueño: C con lo mejor de A y B.** La app actual se conserva y
se perfecciona. MuPDF (WASM) edita y censura. PDFium (WASM) es un segundo motor
independiente: reabre cada archivo exportado y comprueba el resultado.

Consecuencia: al incluir MuPDF, el conjunto distribuido queda bajo AGPL. La
licencia permisiva de B no se puede conservar a la vez. El repositorio ya es
público; hay que añadir la licencia y los avisos. Venderlo cerrado exigiría
una licencia comercial de Artifex.

## Objetivos

1. **Un solo editor**, en español, que une Studio y Reader.
2. **Trabajo a salvo**: autoguardado local, recuperación al reabrir, deshacer y
   rehacer. El original nunca se sobrescribe.
3. **Páginas**: unir, dividir, reordenar, rotar, extraer, eliminar.
4. **Imágenes**: insertar, reemplazar, mover, escalar, recortar, rotar,
   duplicar, voltear y deformar por cuatro esquinas o por pliegue. La
   deformación genera una imagen nueva; no altera el archivo de imagen fuente.
5. **Marcas de agua**: texto, logo o QR; posición, ángulo, mosaico,
   transparencia, delante o detrás, rango de páginas, lotes, plantillas y
   número único por copia.
6. **Texto**: editar palabras y líneas, añadir texto, buscar y reemplazar.
7. **Modo evidencia**: SHA-256 del original y de la copia, historial de cambios
   encadenado por hash, censura real, numeración de folios, limpieza de
   metadatos e informe final.
8. **Formularios, firma digital y OCR** en la última entrega.

## Fuera de alcance

- Editar importes o fechas de statements bancarios y recalcular saldos. Se
  sustituye por conciliación: extraer movimientos, comprobar saldos, anotar
  correcciones en un informe aparte y exportar CSV/Excel. El PDF del banco no
  se modifica.
- Reacomodar párrafos y páginas complejas como Word.
- Cuentas, servidor, telemetría y asistente de IA (PR 1 queda en pausa).
- Certificación oficial. "Grado policial" describe funciones, no un aval.

Fallaría aunque funcione si: pierde trabajo, dice que censuró algo que sigue en
el archivo, o entrega una copia editada como si fuera el original.

## Comportamiento

- Toda copia editada lleva en sus metadatos que fue modificada, la fecha y la
  huella del original. Si el PDF tenía firma digital, avisa antes de editar.
- **Censura**: se marca, se revisa y se aplica. Al exportar, PDFium abre el
  resultado y busca el texto censurado; también se revisan metadatos, adjuntos
  y revisiones anteriores. Si queda algo, la exportación se detiene.
  El guardado se reescribe completo, nunca incremental.
  Una imagen afectada solo en parte se modifica en sus píxeles.
- **Exportar**: PDFium comprueba que abre y que coincide el número de páginas.
- Si un campo no se puede editar con precisión, se explica el motivo y no se
  exporta una aproximación.
- El historial demuestra alteraciones accidentales o posteriores al informe.
  Sin firma o sello de tiempo externo no prueba autoría ni fecha; el informe
  lo dice.

## Interfaz

Pedido por el dueño: moderna, funcional, pensada para diseñar y editar
documentos profesionales, multiplataforma y con muchas herramientas.
Propuesta aprobada: `docs/maquetas/v2/`.

- **Modos**: Diseñar, Imagen, Organizar páginas, Revisar, Formularios, Proteger
  y firmar, Evidencia. La barra superior cambia según el modo y la selección.
- **Windows**: varios documentos en pestañas, paleta de herramientas, reglas,
  guías, páginas enfrentadas, propiedades con medidas exactas, estilos de
  texto, colores del documento, capas por página y tira de páginas.
- **Tablet Android**: lápiz, comentarios y herramientas en la parte inferior.
- **Teléfono Android**: las mismas funciones en paneles que suben.
- Las "capas" son la lista de objetos de la página; no todos los PDF antiguos
  permiten separarlos limpiamente, y en ese caso se indica.
- Tema claro y oscuro, objetivos táctiles de 48 px en Android, contraste WCAG
  AA y uso completo con teclado.
- Siempre visible: si está guardado y si el modo evidencia está activo.
- Un botón solo aparece cuando su función existe; la maqueta muestra el destino.

## Motores

- **MuPDF**: principal y único que escribe en el archivo.
- **PDFium**: verifica cada exportación. Si MuPDF no abre un archivo, se intenta
  con PDFium en solo lectura y se avisa. Se carga solo cuando hace falta.
- **PDF.js y pdf-lib**: retirados en la entrega 1.

## Compatibilidad

- Windows 10/11 y Android 8 o posterior, con Chrome o Edge actualizado. Se
  instala como PWA. No se promete lo que no se haya probado.
- PDF 1.0 a 2.0, incluidos archivos con tablas dañadas si el motor los repara,
  avisando de la reparación. Archivos con contraseña: se pide la contraseña.
- Migración: los documentos guardados en IndexedDB `pci-pdf-studio` se
  conservan. Nunca se borran al actualizar.
- Un APK e instalador .exe pueden venir después sobre la misma app.

## Construcción

- Se mantiene JavaScript sin framework. Módulos pequeños: documento y
  autoguardado, motor (MuPDF en un worker), verificador (PDFium en otro
  worker), herramientas, evidencia e interfaz.
- Los motores se cargan cuando se necesitan y se guardan para usarlos sin
  internet. Versiones fijas y copiadas en `dist/vendor/`.
- `dist/` es la única fuente. Se eliminan las copias de la raíz cuando la
  publicación apunte a `dist/`.
- Pruebas con el ejecutor de Node y navegador real, con PDF sintéticos. Ningún
  documento real entra en el repositorio.

## Entregas

1. **Base**: pruebas, una sola fuente, español, autoguardado, notas corregidas,
   motores integrados, retirada del editor de statements.
2. **Edición diaria**: páginas, imágenes, formas, comentarios, lápiz y marcas de
   agua.
3. **Modo evidencia**.
4. **Diseño y texto completo**: tipografía, estilos, tablas, guías, capas y crear
   documentos desde cero.
5. **Formularios, firma y OCR**.

Estado a 24 de diciembre de 2026: 1, 2 y 3 programadas y probadas en Edge en
Windows; falta el Android real. A petición del dueño, las marcas de agua incluyen
fractales generados con un mensaje cifrado (ver README).

Cada entrega tiene su propio plan, funciona por sí sola y se prueba en Windows y
en un Android real antes de darse por terminada.

## A comprobar al construir

- Memoria y velocidad de los dos motores en Android con PDF de 100 MB.
- Qué cubre MuPDF.js en firma digital; si no alcanza, se elige otra biblioteca.
- El paquete WASM de PDFium admite documentos largos: hay compilaciones con
  memoria no ampliable que fallan con más de unas pocas páginas.
