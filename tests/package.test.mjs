import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {build} from '../tools/build.mjs';
const dist=new URL('../dist/',import.meta.url),read=f=>readFileSync(new URL(f,dist),'utf8').replaceAll('\r\n','\n');
const own=readdirSync(dist,{recursive:true}).map(f=>f.replaceAll('\\','/')).filter(f=>/\.(mjs|js|css|html|webmanifest)$/.test(f)&&!f.startsWith('vendor/'));
test('sw.js está al día: todos los archivos en la lista y la versión actual (npm run build)',()=>assert.equal(read('sw.js'),build()));
test('los motores copiados son los de package.json (npm run vendor)',()=>{for(const [a,b] of [['mupdf/dist/mupdf-wasm.wasm','mupdf/mupdf-wasm.wasm'],['@embedpdf/pdfium/dist/pdfium.wasm','pdfium/pdfium.wasm']])assert.ok(readFileSync(new URL('../node_modules/'+a,import.meta.url)).equals(readFileSync(new URL('vendor/'+b,dist))))});
test('todo lo que se importa o enlaza existe',()=>{
 for(const f of own){const base=new URL(f,dist);for(const [,u] of read(f).matchAll(/(?:from\s*|import\(|import\s+|new URL\(|(?:src|href)=|url\()['"]([^'"]+)['"]/g))if(!/^(https?|node|blob|data):/.test(u)&&!u.includes('?')&&/[./]/.test(u))assert.ok(existsSync(new URL(u,base)),`${f} -> ${u}`)}
 for(const i of JSON.parse(read('manifest.webmanifest')).icons)assert.ok(existsSync(new URL(i.src,dist)));
});
test('sin marca ajena y sin direcciones externas inesperadas',()=>{
 for(const f of own){const s=read(f);assert.doesNotMatch(s.replaceAll('pci-pdf-studio','').replaceAll('|pci-pdf)-',''),/\bpci\b|PCI/,f);for(const [u] of s.matchAll(/https?:\/\/[^\s'"<>)]+/g))assert.match(u,/^http:\/\/www\.w3\.org\/|^https:\/\/github\.com\/parkingconceptsinc\/Pdf-Editor/,f)}
});
