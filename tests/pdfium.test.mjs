import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PdfiumEngine} from '../dist/engine/pdfium-engine.mjs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {newEdits} from '../dist/js/edits.mjs';
import * as P from './pdfs.mjs';
const pdfium=new PdfiumEngine(readFileSync(new URL('../dist/vendor/pdfium/pdfium.wasm',import.meta.url)));
test('acepta una copia correcta y largas de 1500 páginas',async()=>{
 assert.deepEqual(await pdfium.verify(P.simple(2),{pages:2}),{ok:true,pages:2,also:[]});
 assert.deepEqual(await pdfium.verify(P.simple(1500),{pages:1500}),{ok:true,pages:1500,also:[]});
});
test('rechaza una copia dañada, vacía o con otro número de páginas',async()=>{
 assert.equal((await pdfium.verify(new TextEncoder().encode('nada'),{pages:1})).ok,false);
 assert.equal((await pdfium.verify(new Uint8Array(),{pages:1})).ok,false);
 const r=await pdfium.verify(P.simple(2),{pages:3});assert.equal(r.ok,false);assert.match(r.reason,/2 páginas en lugar de 3/);
});
test('comprueba copias con contraseña',async()=>{
 const b=P.protectedPdf('abc','xyz');
 assert.equal((await pdfium.verify(b,{pages:2,password:'abc'})).ok,true);assert.equal((await pdfium.verify(b,{pages:2})).ok,false);
});
test('comprueba cien copias seguidas sin agotar la memoria',async()=>{
 const b=P.build([{content:' '.repeat(3e6)}],{save:''});for(let i=0;i<100;i++)assert.equal((await pdfium.verify(b,{pages:1})).ok,true);
});
test('como respaldo, dibuja igual que el motor principal en cualquier giro',async()=>{
 const mu=new MupdfEngine();
 for(const own of [0,90])for(const rot of [0,90,180,270]){
  const b=P.build([{rot:own,box:[0,0,300,400],content:'1 0 0 rg 0 300 100 100 re f 0 0 1 rg 250 0 50 50 re f'}]);
  const a=await mu.open('a',P.blob(b)),c=await pdfium.open('a',P.blob(b));assert.deepEqual(c.pages,a.pages);assert.deepEqual(c.can,{annotate:false,edit:false});
  const x=await mu.render('a',0,{scale:.5,rot},newEdits(1)),y=await pdfium.render('a',0,{scale:.5,rot});assert.deepEqual([y.width,y.height],[x.width,x.height]);
  let diff=0;for(let i=0;i<x.data.length;i++)if(Math.abs(x.data[i]-y.data[i])>40)diff++;assert.ok(diff<x.data.length*.01,`${own}/${rot}: ${diff}`);
 }
});
test('el respaldo distingue contraseña de archivo dañado',async()=>{
 await assert.rejects(pdfium.open('p',P.blob(P.protectedPdf('abc','xyz'))),{code:'password'});
 await assert.rejects(pdfium.open('p',new Blob(['x'])),{code:'invalid'});
});
