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
// Fuentes libres: se guardan descomprimidas, que es como las necesita el PDF.
import {inflateSync} from 'node:zlib';
import {fromWoff} from '../dist/js/sfnt.mjs';
import {BUNDLED} from '../dist/js/fonts.mjs';
mkdirSync(new URL('../dist/vendor/fonts',import.meta.url),{recursive:true});
for(const f of BUNDLED){
 copy(`@fontsource/${f.id}/LICENSE`,`fonts/${f.id}-LICENSE.txt`);
 for(const [s,name] of [['r','400-normal'],['b','700-normal'],['i','400-italic'],['z','700-italic']])writeFileSync(new URL(`../dist/vendor/fonts/${f.id}-${s}.ttf`,import.meta.url),fromWoff(readFileSync(new URL(`../node_modules/@fontsource/${f.id}/files/${f.id}-latin-${name}.woff`,import.meta.url)),inflateSync));
}
console.log('fuentes',BUNDLED.map(f=>f.id+' '+v('@fontsource/'+f.id)).join(' | '));
