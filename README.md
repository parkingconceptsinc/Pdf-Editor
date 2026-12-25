# Rugal PDF Studio

Editor de PDF de Rugal Enterprises para Windows y Android. Se instala desde Edge o Chrome, funciona sin conexión y no envía los documentos a ningún sitio.

## Qué hace (versión 1.2, entregas 1 a 4 de 5)

- **Revisar**: notas, resaltado y lápiz.
- **Redactar**: textos largos que se reparten solos en páginas, con estilos, listas, tablas, imágenes, saltos, encabezado, pie y numeración. Los títulos pasan a ser marcadores del PDF.
- **Documentos nuevos**: en blanco, de texto, carta, informe, presupuesto y propuesta, con tamaño y color a elegir. Antes de exportar avisa de los datos sin rellenar.
- **Editar**: cuadros de texto con formato por palabras, tablas, imágenes, formas y líneas; mover, girar, alinear, repartir, agrupar, capas que se ocultan o bloquean, reglas, guías y medidas exactas. Los estilos cambian a la vez todos los textos que los usan. Cambia líneas, párrafos e imágenes que ya estaban en el PDF, con su fuente original cuando tiene todas las letras.
- **Imágenes**: recortar, voltear, reemplazar, perspectiva, doblez, curva, malla y ajustes de luz y color. La imagen original se conserva.
- **Páginas**: insertar en blanco o desde otro PDF, duplicar, mover, girar, eliminar, extraer y dividir. Convierte fotos en PDF.
- **Marca de agua**: texto, logo, código QR y fractal cifrado; en mosaico, por páginas, con datos automáticos, plantillas y copias controladas con registro.
- **Evidencia**: censura que elimina el dato, folios, limpieza de datos ocultos, historial encadenado e informe con huellas SHA-256.
- **Conciliar**: comprueba los saldos de un statement y saca un informe. No modifica el PDF.
- **Exportar**: crea una copia, la comprueba con un segundo motor y la marca como modificada. Puede llevar contraseña. El original nunca se sobrescribe.

## Fuentes

Incluye Source Sans 3, Source Serif 4, Montserrat y Lora. También acepta archivos TTF, OTF y TTC, o las fuentes del equipo si el navegador lo permite. Solo se incrustan en el PDF las letras usadas. Comprueba que la licencia de cada fuente añadida permite incrustarla.

Pegar desde Word, Excel o una web conserva la estructura (títulos, listas, tablas, negrita), no las letras ni los colores de origen. Las celdas copiadas de una hoja de cálculo se convierten en una tabla.

## Fractales cifrados

Cada fractal es un gráfico generado (espiral, escarcha, copo o círculos) que puede llevar un mensaje cifrado con AES-256-GCM. La clave se deriva de la contraseña con PBKDF2-SHA-256 (600 000 vueltas) y nunca se guarda: ni en el PDF, ni en el dispositivo, ni en las plantillas.

El mensaje viaja dos veces: dentro de la imagen, para leerlo del archivo, y en el código del centro, para leerlo de una foto o un escaneo. «Leer fractal» busca en ambos sitios. Al exportar se vuelve a leer la copia y se avisa si el código no se distingue.

- Quien tenga la clave puede leer mensajes y también crear otros.
- El cifrado protege el mensaje, no el documento: un fractal se puede quitar, o copiar a otro PDF, con un editor.
- Una clave corta se puede adivinar probando sin conexión. «Crear una clave segura» genera una de 120 bits.

## Límites conocidos

- Sin probar todavía en un teléfono o una tablet Android reales.
- La comprobación automática de la censura cubre el texto; las imágenes y los dibujos deben revisarse a la vista. El informe no lleva firma digital ni sello de tiempo.
- Buscar y reemplazar en todo el documento solo escribe en fuentes simples; para el resto, edita el texto sobre la página.
- Las tablas no unen celdas ni calculan; los importes de un presupuesto se escriben a mano.
- El texto escrito en Redactar ocupa páginas propias: no rellena el espacio libre de las que ya tenía el PDF.
- No hay corrector propio; se usa el del navegador.
- Sin OCR: las páginas escaneadas se ven y se anotan, pero su texto no se puede buscar.
- Los emojis no se pueden dibujar en una nota; la aplicación avisa.
- Una firma digital deja de ser válida en la copia editada; la aplicación avisa.
- La lectura de statements reconoce tablas con columnas Depósitos, Retiros y Saldo, en español o inglés. Otros formatos deben revisarse.

## Desarrollo

Requiere Node 22 o posterior y Edge o Chrome.

```
npm install --ignore-scripts
npm start              # http://127.0.0.1:4173/dist/
npm test               # motores, ediciones, conciliación y empaquetado
npm run test:browser   # recorridos completos en Edge o Chrome
npm run build          # después de cambiar algo en dist/: actualiza dist/sw.js
npm run vendor         # después de cambiar la versión de un motor
```

`dist/` es la aplicación completa, sin compilación. Los PDF de prueba son sintéticos: no se incluye ningún documento real.

## Licencia

AGPL-3.0 o posterior, porque usa MuPDF. Quien reciba la aplicación o la use por la web debe poder obtener este código. Ver `LICENSE` y `THIRD_PARTY_NOTICES.md`.
