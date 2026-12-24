import test from 'node:test';
import assert from 'node:assert/strict';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {STYLES} from '../dist/engine/fractal.mjs';
import {newEdits} from '../dist/js/edits.mjs';
import {sealKey,lock,unlock} from '../dist/js/seal.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine();let n=0;
const open=async b=>{const id='f'+n++;await engine.open(id,P.blob(b));return id},reopen=b=>P.mupdf.PDFDocument.openDocument(b,'application/pdf');
const mark=(o={})=>({id:'w1',kind:'fractal',style:'julia',seed:'abc',color:'#7a1b36',color2:'#c08a2b',text:'Secreto de {nombre} {copia}',code:true,scale:55,opacity:.3,angle:0,pos:4,range:'all',...o});
const KEY=await sealKey('clave larga de prueba');
const page=()=>P.build(Array.from({length:2},()=>({lines:Array.from({length:44},(_,i)=>[60,740-i*15,'Linea '+i+' con bastante texto para tapar el dibujo que va debajo de el'])})));

const id=await open(page()),data=await lock('Copia 7',KEY),see=async o=>{const out=await engine.export(id,{...newEdits(2),water:[mark(o)]},{seals:{w1:data}});return {...await engine.legible(out.data,undefined,out.seal),bytes:out.data}};
test('el código central se lee encima de texto en los cuatro estilos, girado, y se reconoce cuando no se ve',async()=>{
 for(const [style] of STYLES){const r=await see({style});assert.ok(r.file&&r.code,style)}
 assert.ok((await see({angle:-30,opacity:.4})).code,'girado');assert.equal((await see({opacity:.03,scale:10})).code,false,'demasiado tenue y pequeño');
});
