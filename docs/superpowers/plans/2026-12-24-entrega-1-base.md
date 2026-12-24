# Entrega 1 (Base) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Unir Studio y Reader en Rugal PDF Studio: un editor en español, con autoguardado, dos motores y exportación verificada.

**Architecture:** App estática sin framework en `dist/`. MuPDF corre en un worker y es el único que escribe; PDFium corre en otro y comprueba cada copia. La interfaz guarda una lista de ediciones; la vista previa y la exportación aplican esa misma lista con el mismo código.

**Tech Stack:** JavaScript (ES modules), mupdf 1.28.6, @embedpdf/pdfium 2.15.1, IndexedDB, `node --test`, playwright-core con el Edge instalado.

**Spec:** `docs/superpowers/specs/2026-12-24-editor-profesional-design.md`

## Global Constraints

- Producto de Rugal Enterprises: sin nombre, logo ni colores de PCI. Interfaz en español.
- Windows 10/11 y Android 8 o posterior con Chrome o Edge actualizado.
- El original nunca se sobrescribe. Nada sale del dispositivo (CSP `connect-src 'self'`).
- Ningún botón visible sin función. Objetivos táctiles de 48 px. Contraste WCAG AA.
- La base `pci-pdf-studio` se lee y nunca se borra.
- El PDF de un banco no se modifica desde Conciliar.
- No se publica ni se hace commit sin permiso del dueño.

## Review Focus

- La app abierta en dos pestañas: la segunda no debe pisar el trabajo de la primera (tarea 5).
- Almacenamiento lleno: nunca debe decir «Guardado» si no guardó (tarea 5).
- PDF con contraseña tras recargar: pide la contraseña y conserva las marcas (tarea 5).
- Página con `/Rotate` o `CropBox` desplazado: la nota cae donde se tocó (tarea 2).
- Caracteres sin dibujo en el PDF, como emojis: se avisa antes de aceptar (tarea 2).

## File Structure

| Archivo | Responsabilidad |
|---|---|
| `dist/engine/mupdf-engine.mjs` | Abrir, dibujar, buscar, aplicar ediciones y exportar |
| `dist/engine/text-replace.mjs` | Reemplazo de texto dentro del contenido de una página |
| `dist/engine/pdfium-engine.mjs` | Verificar copias y respaldo de solo lectura |
| `dist/engine/worker.mjs` | Un worker para cada motor, mensajes |
| `dist/js/engines.mjs` | Cliente de los workers, prioridad de dibujo, reinicio |
| `dist/js/edits.mjs` | Modelo de ediciones e historial |
| `dist/js/geometry.mjs` | Conversión entre pantalla y página |
| `dist/js/store.mjs` | IndexedDB, migración y bloqueo entre pestañas |
| `dist/js/statement.mjs` | Lectura de statements, comprobación e informe |
| `dist/js/viewer.mjs`, `dist/js/marks.mjs` | Páginas y miniaturas; notas, resaltado, lápiz y selección |
| `dist/js/panels.mjs`, `dist/js/app.mjs`, `dist/js/ui.mjs` | Paneles, aplicación y piezas de interfaz |
| `tests/*.test.mjs`, `tests/browser.mjs`, `tests/pdfs.mjs` | Pruebas y PDF sintéticos |
| `tools/vendor.mjs`, `tools/build.mjs`, `tools/serve.mjs` | Copiar motores, generar `sw.js` y servidor local |

### Task 1: Modelo de ediciones y geometría

**Files:** Create `dist/js/edits.mjs`, `dist/js/geometry.mjs`. Test `tests/edits.test.mjs`.

**Interfaces (produces):**
- `newEdits(pageCount) -> {pages:[{src,rot}], marks:[], replacements:[], notes:{}}`
- `changed(edits, pageCount) -> boolean` (ignora `notes`, que van al informe)
- `History(edits)`: `.now`, `.commit(next, key?)`, `.undo()`, `.redo()`, `.canUndo`, `.canRedo`
- `rotate(edits, srcs, deg)`, `removePages(edits, srcs)` (lanza si no queda ninguna)
- `size({w,h}, rot) -> [w,h]`, `toPage([x,y], {w,h}, rot)`, `toView([x,y], {w,h}, rot)`

- [x] Pruebas: deshacer y rehacer, unión de cambios con la misma clave, límite de 200, no eliminar la última página, `toPage(toView(p)) == p` en 0, 90, 180 y 270.
- [x] Implementar y pasar `node --test tests/edits.test.mjs`.

### Task 2: Motor MuPDF

**Files:** Create `dist/engine/mupdf-engine.mjs`, `dist/engine/text-replace.mjs`, `tools/vendor.mjs`, `tests/pdfs.mjs`. Test `tests/mupdf.test.mjs`, `tests/replace.test.mjs`.

**Interfaces (produces):** clase `MupdfEngine`, métodos asíncronos:
- `open(id, blob, password?) -> {pages:[{w,h}], title, repaired, signed, encrypted, can:{annotate,edit}, outline}`; lanza con `code` `'password'` o `'invalid'`
- `render(id, src, {scale, rot}, edits) -> {width,height,data,boxes}`
- `quads(id, src, a, b)`, `search(id, text, edits)`, `fields(id)`, `missingGlyphs(text)`
- `countReplace(id, edits, {from,caseSensitive}) -> {found, exact}`
- `export(id, edits, {sha256}) -> Uint8Array`, `close(id)`

- [x] Pruebas: sin cambios devuelve los bytes originales; el texto de una nota larga queda entero y dentro de su recuadro y de la página; nota en página con `/Rotate 90` y `CropBox` desplazado cae en el punto; emoji aparece en `missingGlyphs`; girar y eliminar; metadatos con huella del original; contraseña y cifrado conservados; reparación y firma detectadas; reemplazo en `Tj` y `TJ`; una fuente incompatible se cuenta y no se toca.
- [x] Implementar y pasar.

### Task 3: Verificador PDFium

**Files:** Create `dist/engine/pdfium-engine.mjs`. Test `tests/pdfium.test.mjs`.

**Interfaces (produces):** `PdfiumEngine(wasmBinary)`: `verify(bytes, {pages, password}) -> {ok, reason?}`, `open(id, blob, password?)`, `render(...)` con la misma forma que MuPDF, `close(id)`.

- [x] Pruebas: acepta una copia buena de 1.500 páginas; rechaza bytes dañados y número de páginas distinto; dibuja la misma orientación que MuPDF.
- [x] Implementar y pasar.

### Task 4: Conciliación

**Files:** Create `dist/js/statement.mjs` a partir de `core.mjs`, sin funciones que escriban en el PDF. Test `tests/statement.test.mjs`.

**Interfaces (produces):** `readStatement(pages, format) -> {bank, opening, closing, rows:[{key,page,date,description,deposit,debit,balance,amount}]}`, `check(st) -> {rows:[{...row, expected, diff}], issues}`, `reportRows(name, checked, notes)`, `csv(rows)`, `xls(rows)`.

- [x] Pruebas con un statement sintético: saldos correctos, un saldo alterado queda señalado, fórmulas neutralizadas en CSV, y la app no exporta ninguna función que cambie importes.
- [x] Implementar y pasar.

### Task 5: Aplicación, autoguardado e interfaz

**Files:** Create `dist/index.html`, `dist/css/app.css`, `dist/js/{app,ui,viewer,store,engines}.mjs`, `dist/engine/worker.mjs`, `tools/serve.mjs`, `tests/browser.mjs`.

- [x] Prueba de navegador, en computadora y en teléfono: abrir dos PDF, nota, resaltado, lápiz, mover y borrar, deshacer y rehacer, recargar y recuperar, exportar y verificar, girar y eliminar páginas, buscar y reemplazar, conciliar, contraseña, segunda pestaña, almacenamiento lleno, migración desde `pci-pdf-studio`.
- [x] Implementar según `docs/maquetas/v2/`, mostrando solo lo que funciona.
- [x] Revisar capturas en claro, oscuro y teléfono.

### Task 6: PWA, marca y limpieza

**Files:** Create `dist/sw.js`, `dist/manifest.webmanifest`, iconos, `LICENSE`, `README.md`, `THIRD_PARTY_NOTICES.md`; `index.html` y `sw.js` de la raíz pasan a redirigir y limpiar. Delete las copias de la raíz y los archivos antiguos de `dist/`. Test `tests/package.test.mjs`.

- [x] Pruebas: todo archivo de `dist/` está en la lista sin conexión y viceversa; ninguna mención a PCI en la interfaz; la app abre y exporta sin conexión.
- [x] Implementar, pasar todas las pruebas y actualizar `TAREAS.md`.
