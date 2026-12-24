import test from 'node:test';
import assert from 'node:assert/strict';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {newEdits,rotate,removePages,pageSpec} from '../dist/js/edits.mjs';
import {toView,viewRect} from '../dist/js/geometry.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine();let n=0;
const save=(...a)=>engine.export(...a).then(r=>r.data),draw=(id,src,opt,e)=>engine.render(id,src,opt,{...e,spec:pageSpec(e,src)});
const open=async(bytes,pw)=>{const id='d'+n++;return {id,info:await engine.open(id,P.blob(bytes),pw)}};
const reopen=bytes=>P.mupdf.PDFDocument.openDocument(bytes,'application/pdf');
// Texto que se ve en la página, con las notas incluidas.
function baked(bytes,i=0){const d=reopen(bytes);d.bake();const p=d.loadPage(i),lines=JSON.parse(p.toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b=>b.lines||[]);return {lines,text:lines.map(l=>l.text).join(' ').replace(/\s+/g,' '),bounds:p.getBounds(),doc:d}}
const note=(o={})=>({id:crypto.randomUUID(),at:1766600000000,type:'note',page:0,x:100,y:100,w:180,size:12,color:'#fff2a9',rot:0,text:'Hola',...o});
const inside=(l,[a,b,c,d],t=1)=>l.bbox.x>=a-t&&l.bbox.y>=b-t&&l.bbox.x+l.bbox.w<=c+t&&l.bbox.y+l.bbox.h<=d+t;

test('abre y describe un PDF',async()=>{
 const {info}=await open(P.simple(3));
 assert.deepEqual(info.pages,[{w:612,h:792},{w:612,h:792},{w:612,h:792}]);
 assert.deepEqual([info.repaired,info.signed,info.encrypted,info.can],[false,false,false,{annotate:true,edit:true}]);
});
test('sin cambios, exportar devuelve el original byte a byte',async()=>{
 const src=P.simple(2),{id}=await open(src);
 assert.deepEqual(await save(id,newEdits(2),{sha256:'x'}),src);
});
test('una nota larga queda entera, dentro de su recuadro y de la página',async()=>{
 const {id}=await open(P.simple());const text='El acuerdo revisado el 18 de diciembre señala que la obra continúa según el calendario previsto. '.repeat(4).trim();
 for(const at of [{x:100,y:100},{x:600,y:785}]){
  const m=note({...at,text}),e={...newEdits(1),marks:[m]};
  const {boxes}=await draw(id,0,{scale:1,rot:0},e);const box=boxes[m.id];
  const b=baked(await save(id,e,{sha256:'x'}));
  const own=b.lines.filter(l=>!l.text.startsWith('Pagina'));
  assert.equal(own.map(l=>l.text.trim()).join(' '),text);
  assert.ok(own.length>4);for(const l of own)assert.ok(inside(l,box),JSON.stringify([l.bbox,box]));
  assert.ok(box[0]>=0&&box[1]>=0&&box[2]<=612&&box[3]<=792,String(box));
 }
});
test('una palabra más ancha que la nota se parte sin perder letras',async()=>{
 const {id}=await open(P.simple());const text='A'.repeat(90),m=note({w:120,text}),e={...newEdits(1),marks:[m]};
 const {boxes}=await draw(id,0,{scale:1,rot:0},e);const own=baked(await save(id,e,{})).lines.filter(l=>!l.text.startsWith('Pagina'));
 assert.equal(own.map(l=>l.text).join(''),text);for(const l of own)assert.ok(inside(l,boxes[m.id]));
});
test('la nota cae donde se tocó aunque la página esté girada o recortada',async()=>{
 for(const page of [{rot:90},{rot:270},{crop:[50,60,500,700]},{rot:90,crop:[50,60,500,700]}])for(const rot of [0,90,180,270]){
  const {id,info}=await open(P.build([page]));const dims=info.pages[0];
  const m=note({x:150,y:200,w:100,rot,text:'Aquí'}),{boxes}=await draw(id,0,{scale:1,rot},{...newEdits(1),marks:[m]});
  const [vx,vy]=toView([150,200],dims,rot),b=boxes[m.id],c=[toView([b[0],b[1]],dims,rot),toView([b[2],b[3]],dims,rot)];
  assert.ok(Math.abs(Math.min(c[0][0],c[1][0])-vx)<2&&Math.abs(Math.min(c[0][1],c[1][1])-vy)<2,JSON.stringify({page,rot,vx,vy,c}));
 }
});
test('la nota se lee derecha y completa con cualquier giro de la página y de la vista',async()=>{
 const text='Revisar la dirección https://ejemplo.com/una-direccion-muy-larga/que-no-cabe-en-una-linea.pdf antes del viernes con el equipo.';
 for(const own of [0,90,180,270])for(const rot of [0,90,180,270]){
  const {id,info}=await open(P.build([{rot:own}])),dims=info.pages[0],m=note({x:300,y:300,rot,text}),e={...rotate(newEdits(1),[0],rot),marks:[m]};
  const {boxes}=await draw(id,0,{scale:1,rot},e),b=baked(await save(id,e,{})),box=viewRect(boxes[m.id],dims,rot),where=JSON.stringify({own,rot});
  assert.equal(b.lines.map(l=>l.text).join('').replace(/\s/g,''),text.replace(/\s/g,''),where);
  assert.ok(Math.abs(box[2]-box[0]-m.w)<1,where+box);
  b.lines.forEach((l,i)=>{assert.ok(inside(l,box),where+JSON.stringify([l.bbox,box]));assert.ok(l.bbox.h<18&&l.bbox.w>l.bbox.h,where+JSON.stringify(l.bbox));if(i)assert.ok(l.y>b.lines[i-1].y,where)});
 }
});
test('la nota conserva su fondo y su margen, en pantalla y en la copia',async()=>{
 const {id}=await open(P.simple());const m=note({color:'#ff0000'}),e={...newEdits(1),marks:[m]};
 const r=await draw(id,0,{scale:1,rot:0},e),px=(d,w,x,y)=>[...d.slice((y*w+x)*4,(y*w+x)*4+3)];
 assert.deepEqual(px(r.data,r.width,103,103),[255,0,0]);assert.ok(Math.abs(r.boxes[m.id][2]-280)<1);
 const copy='copia'+id;await engine.open(copy,P.blob(await save(id,e,{})));const c=await draw(copy,0,{scale:1,rot:0},newEdits(1));assert.deepEqual(px(c.data,c.width,103,103),[255,0,0]);
});
test('avisa de los caracteres que el PDF no puede dibujar',()=>{
 assert.deepEqual(engine.missingGlyphs('Año 2026, señal: 100 € — «bien» 日本 Привет\n'),[]);
 assert.deepEqual(engine.missingGlyphs('Listo 😀 ✅ 😀'),['😀','✅']);
});
test('dibuja con fondo blanco y en la orientación pedida',async()=>{
 const {id}=await open(P.build([{content:'1 0 0 rg 0 692 100 100 re f'}]));
 const at=(r,x,y)=>[...r.data.slice((y*r.width+x)*4,(y*r.width+x)*4+4)];
 const a=await draw(id,0,{scale:.5,rot:0},newEdits(1));assert.deepEqual([a.width,a.height],[306,396]);
 assert.deepEqual(at(a,10,10),[255,0,0,255]);assert.deepEqual(at(a,290,380),[255,255,255,255]);
 const b=await draw(id,0,{scale:.5,rot:90},newEdits(1));assert.deepEqual([b.width,b.height],[396,306]);assert.deepEqual(at(b,385,10),[255,0,0,255]);
});
test('quitar una marca la borra también de la vista previa',async()=>{
 const {id}=await open(P.simple());const e=newEdits(1),ink={id:'t1',type:'ink',page:0,strokes:[[[300,300],[400,300]]],color:'#1769e0',width:6};
 const px=r=>r.data[(300*r.width+350)*4];
 assert.ok(px(await draw(id,0,{scale:1,rot:0},{...e,marks:[ink]}))<100);
 assert.equal(px(await draw(id,0,{scale:1,rot:0},e)),255);
});
test('con varias marcas, cada cambio las redibuja una sola vez y quitarlas las borra todas',async()=>{
 const {id}=await open(P.simple()),q=y=>[[72,y,200,y,72,y+20,200,y+20]],hl=(id,y)=>({id,type:'highlight',page:0,color:'#ffd84d',quads:q(y)}),px=(r,y)=>[...r.data.slice((y*r.width+150)*4,(y*r.width+150)*4+3)].join();
 const all=[hl('a',200),hl('b',240),hl('c',280),note({id:'n',y:400})],paint=marks=>draw(id,0,{scale:1,rot:0},{...newEdits(1),marks});
 await paint(all);const again=await paint([...all.slice(0,3),note({id:'n',y:400,text:'Otro texto'})]);for(const y of [210,250,290])assert.equal(px(again,y),'255,216,77');
 const none=await paint([]);for(const y of [210,250,290,405])assert.equal(px(none,y),'255,255,255');
});
test('resalta el texto arrastrado y, si no hay texto, el área',async()=>{
 const {id}=await open(P.simple());
 const q=await engine.quads(id,0,[72,70],[140,72]);assert.equal(q.length,1);assert.ok(q[0][0]>=70&&q[0][1]>55&&q[0][7]<80);
 assert.deepEqual(await engine.quads(id,0,[300,500],[400,540]),[[300,500,400,500,300,540,400,540]]);
});
test('girar y eliminar páginas llega a la copia',async()=>{
 const {id}=await open(P.simple(4));let e=rotate(newEdits(4),[1],90);e=removePages(e,[0,2]);
 const d=reopen(await save(id,e,{sha256:'abc'}));
 assert.equal(d.countPages(),2);assert.deepEqual(d.loadPage(0).getBounds(),[0,0,792,612]);assert.match(d.loadPage(1).toStructuredText().asText(),/Pagina 4/);
});
test('la copia editada declara que fue modificada y la huella del original',async()=>{
 const {id}=await open(P.simple());const info=reopen(await save(id,{...newEdits(1),marks:[note()]},{sha256:'abc123'})).getTrailer().get('Info');
 assert.equal(info.get('RugalOriginalSHA256').asString(),'abc123');assert.match(info.get('RugalCopiaModificada').asString(),/^\d{4}-\d\d-\d\dT/);assert.match(info.get('ModDate').asString(),/^D:\d{14}Z$/);
});
test('las marcas de una página eliminada no se exportan',async()=>{
 const {id}=await open(P.simple(2));const e=removePages({...newEdits(2),marks:[note({text:'Privado'})]},[0]);
 assert.ok(!Buffer.from(await save(id,e,{})).toString('latin1').includes('Privado'));
});
test('contraseña: la pide, rechaza la incorrecta y conserva el cifrado',async()=>{
 const src=P.protectedPdf('abc','xyz');
 await assert.rejects(open(src),{code:'password',wrong:false});await assert.rejects(open(src,'mal'),{code:'password',wrong:true});
 const {id,info}=await open(src,'abc');assert.equal(info.encrypted,true);
 const out=reopen(await save(id,{...newEdits(2),marks:[note()]},{}));assert.equal(out.needsPassword(),true);assert.ok(out.authenticatePassword('abc'));assert.equal(out.countPages(),2);
});
test('respeta los permisos del propietario',async()=>{
 const {id,info}=await open(P.protectedPdf('','xyz',4));assert.deepEqual(info.can,{annotate:false,edit:false});
 await assert.rejects(save(id,{...newEdits(2),marks:[note()]},{}),/no permite/);
});
test('detecta firmas y archivos reparados; rechaza lo que no es un PDF',async()=>{
 assert.equal((await open(P.signed())).info.signed,true);
 const s=P.simple(2);assert.equal((await open(s.slice(0,Math.floor(s.length*.6)))).info.repaired,true);
 for(const b of [new TextEncoder().encode('hola'),new Uint8Array()])await assert.rejects(open(b),{code:'invalid'});
});
test('busca sin distinguir mayúsculas y respeta páginas eliminadas',async()=>{
 const {id}=await open(P.simple(3));const e=removePages(newEdits(3),[1]);
 const r=await engine.search(id,'PRUEBA',e);assert.deepEqual(r.hits.map(h=>h.page),[0,2]);assert.match(r.hits[0].snippet,/Pagina 1 de prueba/);assert.equal(r.hits[0].quads[0].length,8);
});
test('buscar y reemplazar: cuenta, aplica y se ve al dibujar y al exportar',async()=>{
 const {id}=await open(P.simple(2));const r={from:'prueba',to:'muestra',caseSensitive:true};
 assert.deepEqual(await engine.countReplace(id,newEdits(2),r),{found:2,exact:2});
 const e={...newEdits(2),replacements:[r]};
 assert.equal((await engine.search(id,'muestra',e)).hits.length,2);
 assert.match(baked(await save(id,e,{})).text,/Pagina 1 de muestra/);
 assert.equal((await engine.search(id,'prueba',newEdits(2))).hits.length,2);
});
test('una fuente que no se puede reescribir se cuenta y no se toca',async()=>{
 const {id}=await open(P.unicodeFont('Texto especial'));
 assert.deepEqual(await engine.countReplace(id,newEdits(1),{from:'especial',to:'x',caseSensitive:true}),{found:1,exact:0});
});
test('mantiene muchos documentos abiertos sin perder ninguno',async()=>{
 const docs=[];for(let i=0;i<6;i++)docs.push(await open(P.build(['Documento '+i])));
 for(const [i,d] of docs.entries())assert.equal((await engine.search(d.id,'Documento '+i,newEdits(1))).hits.length,1);
});
