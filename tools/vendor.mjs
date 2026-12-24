// Copia a dist/vendor/ los motores fijados en package.json. Uso: npm run vendor
import {cpSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
const copy=(from,to)=>cpSync(new URL('../node_modules/'+from,import.meta.url),new URL('../dist/vendor/'+to,import.meta.url));
for(const d of ['mupdf','pdfium'])mkdirSync(new URL('../dist/vendor/'+d,import.meta.url),{recursive:true});
copy('mupdf/dist/mupdf.js','mupdf/mupdf.js');copy('mupdf/dist/mupdf-wasm.js','mupdf/mupdf-wasm.js');copy('mupdf/dist/mupdf-wasm.wasm','mupdf/mupdf-wasm.wasm');copy('mupdf/LICENSE','mupdf/LICENSE.txt');
copy('@embedpdf/pdfium/dist/pdfium.wasm','pdfium/pdfium.wasm');copy('@embedpdf/pdfium/LICENSE','pdfium/LICENSE.txt');copy('@embedpdf/pdfium/LICENSE.pdfium','pdfium/LICENSE.pdfium.txt');
const js=readFileSync(new URL('../node_modules/@embedpdf/pdfium/dist/index.browser.js',import.meta.url),'utf8').replace(/\n\/\/# sourceMappingURL=.*\s*$/,'\n');
writeFileSync(new URL('../dist/vendor/pdfium/pdfium.js',import.meta.url),js);
mkdirSync(new URL('../dist/vendor/jsqr',import.meta.url),{recursive:true});copy('jsqr/LICENSE','jsqr/LICENSE.txt');
// jsQR se publica como script clásico: se envuelve para poder importarlo como módulo.
writeFileSync(new URL('../dist/vendor/jsqr/jsqr.js',import.meta.url),`const module={exports:{}},exports=module.exports;\n${readFileSync(new URL('../node_modules/jsqr/dist/jsQR.js',import.meta.url),'utf8')}\nexport default module.exports.default??module.exports;\n`);
const v=n=>JSON.parse(readFileSync(new URL(`../node_modules/${n}/package.json`,import.meta.url))).version;
console.log('mupdf',v('mupdf'),'| pdfium',v('@embedpdf/pdfium'),'| jsqr',v('jsqr'));
