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
// Fotografía de la página: del archivo original solo queda la imagen. `paper` es el gris del papel.
const photo=async(o,paper)=>{
 const {bytes}=await see(o),pix=reopen(bytes).loadPage(0).toPixmap([2.5,0,0,2.5,0,0],P.mupdf.ColorSpace.DeviceRGB,false),u=pix.getPixels();for(let i=0;i<u.length;i++)u[i]=u[i]*paper/255;
 const doc=new P.mupdf.PDFDocument(),im=doc.addImage(new P.mupdf.Image(pix.asJPEG(70,false)));doc.insertPage(-1,doc.addPage([0,0,612,792],0,{XObject:{I:im}},'612 0 0 792 0 0 cm /I Do'));return open(doc.saveToBuffer('compress').asUint8Array().slice());
};
test('una foto o un escaneo de la copia también se puede leer',async()=>{
 for(const [opacity,paper] of [[.3,255],[.3,225],[.45,255]]){const p=await photo({opacity},paper);assert.deepEqual(await engine.seals(p),[]);const found=await engine.scan(p,0);assert.equal(found.length,1,`opacidad ${opacity}, papel ${paper}`);assert.equal(await unlock(found[0],KEY),'Copia 7')}
});
test('una página sin código no inventa ninguno y no tarda demasiado',async()=>{const t=performance.now();assert.deepEqual(await engine.scan(id,0),[]);const ms=performance.now()-t;console.log('página sin código:',Math.round(ms),'ms');assert.ok(ms<15000)});
