import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {PdfiumEngine} from '../dist/engine/pdfium-engine.mjs';
import {fractal,STYLES} from '../dist/engine/fractal.mjs';
import {encode} from '../dist/engine/compose.mjs';
import {newEdits,sealText,changed} from '../dist/js/edits.mjs';
import {sealKey,lock,unlock,saltOf,isSeal,sample,strongPassword} from '../dist/js/seal.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine(),pdfium=new PdfiumEngine(readFileSync(new URL('../dist/vendor/pdfium/pdfium.wasm',import.meta.url)));let n=0;
const open=async b=>{const id='f'+n++;await engine.open(id,P.blob(b));return id},reopen=b=>P.mupdf.PDFDocument.openDocument(b,'application/pdf');
const mark=(o={})=>({id:'w1',kind:'fractal',style:'julia',seed:'abc',color:'#7a1b36',color2:'#c08a2b',text:'Secreto de {nombre} {copia}',code:true,scale:55,opacity:.3,angle:0,pos:4,range:'all',...o});
const KEY=await sealKey('clave larga de prueba');
const page=()=>P.build(Array.from({length:2},()=>({lines:Array.from({length:44},(_,i)=>[60,740-i*15,'Linea '+i+' con bastante texto para tapar el dibujo que va debajo de el'])})));

test('cifrar: solo abre con la misma clave, nota cualquier cambio y no se repite',async()=>{
 const a=await lock('Ñandú 7 €',KEY),b=await lock('Ñandú 7 €',KEY);assert.ok(isSeal(a));assert.notEqual(a,b);assert.equal(await unlock(a,KEY),'Ñandú 7 €');
 assert.equal(await unlock(a,await sealKey('clave larga de prueba',saltOf(a))),'Ñandú 7 €');assert.equal(await unlock(a,await sealKey('otra clave',saltOf(a))),null);
 for(const i of [10,30,45,a.length-3])assert.equal(await unlock(a.slice(0,i)+(a[i]==='A'?'B':'A')+a.slice(i+1),KEY),null,'cambio en '+i);
 assert.equal(sample('Ñandú 7 €','x').length,a.length);assert.match(strongPassword(),/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);assert.notEqual(strongPassword(),strongPassword());assert.ok(!isSeal('RS1.corto')&&!isSeal('https://ejemplo.test'));
});
test('los cuatro estilos dibujan, se repiten con su semilla y cambian con otra',()=>{
 for(const [style] of STYLES){const f=seed=>fractal({style,seed,n:160}).data,a=f('1');assert.deepEqual(a,f('1'),style);assert.notDeepEqual(a,f('2'),style);const ink=a.filter((v,i)=>i%4===3&&v>40).length/160/160;assert.ok(ink>.04&&ink<.95,`${style}: ${ink}`)}
});
test('la copia lleva el mensaje cifrado, nunca el texto, y se recupera del archivo',async()=>{
 const id=await open(page()),e={...newEdits(2),water:[mark()]},ctx={person:'Ana Ruiz',copy:'003',name:'Plan.pdf'};assert.ok(changed(e,2));
 await assert.rejects(engine.export(id,e,ctx),{code:'seal'});
 const message=sealText(e,e.water[0],ctx);assert.equal(message,'Secreto de Ana Ruiz 003');const data=await lock(message,KEY),out=await engine.export(id,e,{...ctx,seals:{w1:data}});
 assert.deepEqual(out.seal,{page:0,data,code:true,opacity:.3});assert.ok((await pdfium.verify(out.data,{pages:2,areas:[],words:[]})).ok);assert.ok(out.data.length<1.2e6,out.data.length+' bytes');
 const all=Buffer.from(reopen(out.data).saveToBuffer('decompress').asUint8Array()).toString('latin1');assert.ok(!all.includes('Secreto')&&!all.includes('Ana Ruiz'));
 const copy=await open(out.data),found=await engine.seals(copy);assert.deepEqual(found,[data]);assert.equal(await unlock(found[0],KEY),message);
 assert.deepEqual(await engine.seals(id),[]);assert.deepEqual(await engine.scan(id,0),[]);
});
test('sin código, sin mensaje, con censura y con contraseña',async()=>{
 const id=await open(page()),data=await lock('x',KEY);let out=await engine.export(id,{...newEdits(2),water:[mark({code:false})]},{seals:{w1:data}});assert.deepEqual(await engine.seals(await open(out.data)),[data]);assert.deepEqual(await engine.scan(await open(out.data),0),[]);
 out=await engine.export(id,{...newEdits(2),water:[mark({text:' '})]},{});assert.equal(out.seal,undefined);assert.deepEqual(await engine.seals(await open(out.data)),[]);
 const two=await lock('y',KEY);out=await engine.export(id,{...newEdits(2),clean:true,marks:[{id:'r',type:'redact',page:0,quads:[[60,45,200,45,60,60,200,60]]}],water:[mark({code:false}),mark({id:'w2',code:false})]},{seals:{w1:data,w2:two},password:'abc123'});assert.deepEqual(await engine.legible(out.data,'abc123',{page:0,data:two}),{file:true,code:true});assert.deepEqual(await engine.legible(out.data,'abc123',{page:0,data}),{file:true,code:true});
});
