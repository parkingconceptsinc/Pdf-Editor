import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {PdfiumEngine} from '../dist/engine/pdfium-engine.mjs';
import {encode} from '../dist/engine/compose.mjs';
import {newEdits,pageSpec,addPages,duplicatePages,movePages,inRange,validRange} from '../dist/js/edits.mjs';
import {toPage} from '../dist/js/geometry.mjs';
import jsQR from 'jsqr';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine(),pdfium=new PdfiumEngine(readFileSync(new URL('../dist/vendor/pdfium/pdfium.wasm',import.meta.url)));let n=0;
const open=async b=>{const id='c'+n++;return {id,info:await engine.open(id,P.blob(b))}};
const draw=(id,src,e,opt={scale:1,rot:0},ctx)=>engine.render(id,src,opt,{...e,spec:pageSpec(e,src,ctx)});
const save=(id,e,ctx)=>engine.export(id,e,ctx);
const reopen=b=>P.mupdf.PDFDocument.openDocument(b,'application/pdf');
const textOf=(b,i=0)=>reopen(b).loadPage(i).toStructuredText('preserve-whitespace').asText().replace(/\s+/g,' ').trim();
const px=(r,x,y)=>[...r.data.slice((Math.round(y)*r.width+Math.round(x))*4,(Math.round(y)*r.width+Math.round(x))*4+3)];
const near=(a,b,t=14)=>a.every((v,i)=>Math.abs(v-b[i])<=t);
const pageOf=async(bytes,i=0,scale=1)=>{const {id}=await open(bytes);return draw(id,i,newEdits(reopen(bytes).countPages()),{scale,rot:0})};
// Imagen de cuatro colores: rojo, azul / verde, amarillo.
const C={red:[230,30,30],blue:[30,60,230],green:[30,160,60],yellow:[240,210,40]};
const four=(w=80,h=60)=>{const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set([...(y<h/2?(x<w/2?C.red:C.blue):(x<w/2?C.green:C.yellow)),255],(y*w+x)*4);return {w,h,data}};
await engine.asset('foto',new Blob([encode(four(),false)],{type:'image/jpeg'}));await engine.asset('logo',new Blob([encode(four(),true)],{type:'image/png'}));
const image=(o={})=>({id:'im',type:'image',page:0,asset:'foto',x:100,y:200,w:160,h:120,angle:0,...o}),txt=(o={})=>({id:'tx',type:'text',page:0,x:100,y:300,w:300,size:20,color:'#7a1b36',font:'sans',align:'left',angle:0,text:'Texto añadido',...o});
const corners=(r,x=100,y=200,w=160,h=120)=>[[.25,.25],[.75,.25],[.25,.75],[.75,.75]].map(([u,v])=>px(r,x+u*w,y+v*h));

test('la imagen queda derecha, en su sitio y con sus colores, también al voltear, girar y recortar',async()=>{
 const {id}=await open(P.simple()),see=async o=>corners(await draw(id,0,{...newEdits(1),marks:[image(o)]}));
 const check=(got,want)=>got.forEach((c,i)=>assert.ok(near(c,C[want[i]]),`${want[i]}: ${c}`));
 check(await see({}),['red','blue','green','yellow']);check(await see({flipX:true}),['blue','red','yellow','green']);check(await see({flipY:true}),['green','yellow','red','blue']);
 check(await see({crop:[.5,0,0,0]}),['blue','blue','yellow','yellow']);
 const r=await draw(id,0,{...newEdits(1),marks:[image({x:400,y:200,angle:90})]});assert.ok(near(px(r,370,240),C.red),String(px(r,370,240)));assert.ok(near(px(r,310,240),C.green));
});
test('coincide lo que se ve con la copia, en páginas giradas, recortadas y con contenido descompensado',async()=>{
 const pages=[{lines:[[72,720,'Normal']]},...[90,180,270].map(rot=>({rot,lines:[[72,720,'Girada']]})),{crop:[50,60,500,700],lines:[[72,620,'Recortada']]},{content:'q .5 0 0 .5 40 40 cm 1 0 0 rg q 0 0 10 10 re f'},{content:'Q Q 0 0 1 rg 0 0 10 10 re f'}];
 const src=P.build(pages),{id,info}=await open(src);
 for(let i=0;i<pages.length;i++)for(const rot of [0,90]){
  const e={...newEdits(pages.length),marks:[image({page:i,x:60,y:80}),txt({page:i,x:60,y:240})]};e.pages[i].rot=rot;
  const seen=await draw(id,i,e,{scale:1,rot}),out=await save(id,e),copy=await pageOf(out.data,i);assert.deepEqual([copy.width,copy.height],[seen.width,seen.height],`página ${i}, giro ${rot}`);
  let diff=0;for(let k=0;k<seen.data.length;k+=4)if(Math.abs(seen.data[k]-copy.data[k])>40)diff++;assert.ok(diff<60,`página ${i}, giro ${rot}: ${diff} píxeles distintos`);
  const plain=await draw(id,i,e);assert.ok(near(px(plain,60+40,80+30),C.red),`página ${i}: ${px(plain,100,110)}`);assert.match(textOf(out.data,i),/Texto añadido/);
 }
 assert.equal(info.pages.length,pages.length);
});
test('deshacer devuelve la página exactamente a como estaba y las demás no cambian',async()=>{
 const {id}=await open(P.build(['Uno','Dos'],{after(doc){const a=doc.findPage(0),b=doc.findPage(1);b.put('Resources',a.get('Resources'));b.put('Contents',a.get('Contents'))}})),blank=newEdits(2),before=await draw(id,0,blank);
 const full={...blank,marks:[image(),txt(),{id:'r',type:'redact',page:0,quads:[[70,55,130,55,70,80,130,80]]}],erased:[{page:0,kind:'text',quads:[[72,60,100,60,72,75,100,75]]}],water:[{id:'w',kind:'text',text:'COPIA',scale:60,color:'#cc0000',opacity:.3,angle:-45,range:'1'}]};
 await draw(id,0,full);assert.deepEqual((await draw(id,1,full)).data,(await draw(id,1,blank)).data);assert.deepEqual((await draw(id,0,blank)).data,before.data);
});
test('doblar deja transparente lo que sobra y conserva el archivo original de la imagen',async()=>{
 const {id}=await open(P.simple()),m=image({warp:{type:'fold',axis:'v',at:.5,amount:70,shade:80}}),r=await draw(id,0,{...newEdits(1),marks:[m]});
 assert.deepEqual(px(r,101,201),[255,255,255]);const [a,b]=corners(r);assert.ok(a[0]>150&&a[2]<90&&b[2]>120&&b[0]<90,`${a} ${b}`);assert.ok(b[2]<C.blue[2]-25,'el lado doblado se oscurece');
 const out=await save(id,{...newEdits(1),marks:[m]});assert.ok(near(corners(await pageOf(out.data))[0],a,25));
});
test('el recorte elimina de verdad lo recortado',async()=>{
 const {id}=await open(P.simple()),out=await save(id,{...newEdits(1),marks:[image({crop:[.5,.5,0,0]})]}),d=reopen(out.data),x=d.findPage(0).get('Resources','XObject');let im=null;x.forEach(f=>f.get('Resources','XObject')?.forEach(v=>{im=v}));
 assert.deepEqual([im.get('Width').asNumber(),im.get('Height').asNumber()],[40,30]);
});
test('texto: fuentes, estilos, alineación, giro y letras de otros alfabetos',async()=>{
 const {id}=await open(P.simple()),marks=[txt({id:'a',text:'Año nuevo ёж Ωμέγα',font:'serif',bold:true}),txt({id:'b',y:360,text:'Derecha',align:'right',underline:true}),txt({id:'c',x:400,y:500,angle:90,text:'Girado',fill:'#ffee99'})],e={...newEdits(1),marks},r=await draw(id,0,e);
 assert.deepEqual(r.notes,{});const out=await save(id,e),l=JSON.parse(reopen(out.data).loadPage(0).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b=>b.lines);
 assert.ok(l.some(x=>x.text.includes('Año nuevo ёж Ωμέγα')));const right=l.find(x=>x.text==='Derecha');assert.ok(Math.abs(right.bbox.x+right.bbox.w-400)<2,JSON.stringify(right.bbox));const turn=l.find(x=>x.text==='Girado');assert.ok(turn.bbox.h>turn.bbox.w&&turn.bbox.x<400&&turn.bbox.y>=499,JSON.stringify(turn.bbox));
 assert.deepEqual(engine.missingGlyphs('Hola 😀',{font:'serif'}),['😀']);assert.equal((await draw(id,0,{...newEdits(1),marks:[txt({text:'x😀'})]})).notes.tx,'glyphs');
});
test('formas: borde, relleno, línea y flecha',async()=>{
 const {id}=await open(P.simple()),s=o=>({page:0,angle:0,color:'#1f8a4c',width:6,opacity:1,...o}),r=await draw(id,0,{...newEdits(1),marks:[s({id:'1',type:'rect',x:100,y:200,w:100,h:60,fill:'#ffee99'}),s({id:'2',type:'ellipse',x:300,y:200,w:100,h:60}),s({id:'3',type:'line',x:100,y:400,w:100,h:0}),s({id:'4',type:'arrow',x:300,y:400,w:100,h:0,angle:45})]});
 const G=[31,138,76];assert.ok(near(px(r,102,230),G));assert.ok(near(px(r,150,230),[255,238,153]));assert.ok(near(px(r,350,203),G));assert.deepEqual(px(r,350,230),[255,255,255]);assert.deepEqual(px(r,302,202),[255,255,255]);assert.ok(near(px(r,150,400),G));assert.ok(near(px(r,300+65,400+65),G));
});
test('edita una línea del PDF: la quita, no roza a las vecinas y la vuelve a escribir con su fuente',async()=>{
 const src=P.build([{lines:[[72,700,'Linea de arriba gjpq',12],[72,689,'La entrega es el lunes',12],[72,678,'Linea de abajo ABÑ',12]]}]),{id}=await open(src),e=newEdits(1),els=await engine.elements(id,0,{...e,spec:pageSpec(e,0)}),l=els.find(x=>x.text.includes('lunes'));
 assert.deepEqual([l.size,l.angle,l.font,l.color],[12,0,'sans','#000000']);
 const next={...e,erased:[{page:0,kind:'text',quads:[l.quad]}],marks:[txt({x:l.x,y:l.y-12*.947,w:300,size:12,color:'#000000',own:{page:0,name:l.own},text:'La entrega es el sabado'})]},r=await draw(id,0,next);assert.equal(r.notes.tx,undefined);
 const out=textOf((await save(id,next)).data);assert.match(out,/Linea de arriba gjpq/);assert.match(out,/Linea de abajo ABÑ/);assert.match(out,/La entrega es el sabado/);assert.doesNotMatch(out,/lunes/);
 const other={...next,marks:[{...next.marks[0],text:'WZ kx 7'}]};assert.equal((await draw(id,0,other)).notes.tx,'font');assert.match(textOf((await save(id,other)).data),/WZ kx 7/);
});
test('saca una imagen del PDF para editarla y la original desaparece',async()=>{
 const src=P.build(['Con foto'],{after(doc,m){const p=doc.findPage(0),i=doc.addImage(new m.Image(encode(four(),false))),l=doc.addImage(new m.Image(encode(four(),true)));p.get('Resources').put('XObject',{A:i,B:l});p.put('Contents',doc.addStream('q 160 0 0 120 100 472 cm /A Do Q q 80 0 0 60 400 472 cm /B Do Q',{}))}}),{id}=await open(src),e=newEdits(1),imgs=(await engine.elements(id,0,{...e,spec:pageSpec(e,0)})).filter(x=>x.kind==='image');
 assert.equal(imgs.length,2);assert.deepEqual(imgs[0].quad.map(Math.round),[100,200,260,200,100,320,260,320]);
 const x=await engine.extract(id,0,0,{...e,spec:pageSpec(e,0)});assert.deepEqual([x.type,x.w,x.h],['image/jpeg',80,60]);
 const cut={...e,erased:[{page:0,kind:'image',n:0}]},r=await draw(id,0,cut);assert.deepEqual(px(r,150,240),[255,255,255]);assert.ok(near(px(r,420,272),C.red));
 const left=(await engine.elements(id,0,{...cut,spec:pageSpec(cut,0)})).filter(x=>x.kind==='image');assert.deepEqual(left.map(x=>x.n),[1]);
});
test('páginas: en blanco, duplicada, de otro PDF y en otro orden',async()=>{
 const {id,info}=await open(P.build(['Primera','Segunda'])),other=P.build(['Ajena A','Ajena B']);await engine.asset('otro',P.blob(other));assert.deepEqual((await engine.inspect(P.blob(other))).pages.length,2);
 let e={...newEdits(2),marks:[txt({text:'Sello propio'})]};({edits:e}=duplicatePages(e,2,[0],info.pages,()=>'nuevo'));({edits:e}=addPages(e,2,[{w:300,h:400},{w:612,h:792,from:'otro',index:1}],3));e=movePages(e,[4],0);
 const d=(await save(id,e)).data;assert.deepEqual([0,1,2,3,4].map(i=>textOf(d,i)),['Ajena B','Primera Sello propio','Primera Sello propio','Segunda','']);assert.deepEqual(reopen(d).loadPage(4).getBounds(),[0,0,300,400]);
 assert.ok(near(px(await draw(id,4,e),10,10),[255,255,255]));const part=await save(id,e,{only:[1,4]});assert.deepEqual([textOf(part.data,0),textOf(part.data,1),reopen(part.data).countPages()],['Ajena B','Segunda',2]);
 const fewer={...e,added:e.added.slice(0,1),pages:e.pages.filter(p=>p.src<3)};assert.match(textOf((await save(id,fewer)).data,1),/Primera/);await draw(id,2,fewer);
});
test('marcas de agua: intervalo, variables, detrás, mosaico y rectas en páginas giradas',async()=>{
 const {id}=await open(P.build([1,2,3].map(i=>({lines:[[72,700,'Pagina '+i]],content:'1 0 0 rg 200 300 200 200 re f'})))),w=o=>({id:'w',kind:'text',text:'COPIA {copia} {pagina}/{total}',scale:60,color:'#0000ff',opacity:1,angle:0,range:'2-',pos:4,...o}),e=o=>({...newEdits(3),water:[w(o)]});
 const out=(await save(id,e({}),{copy:'007'})).data;assert.deepEqual([0,1,2].map(i=>/COPIA/.test(textOf(out,i))),[false,true,true]);assert.match(textOf(out,2),/COPIA 007 3\/3/);
 const mid=async o=>{const r=await draw(id,1,e(o));let blue=0;for(let y=300;y<490;y++)for(let x=205;x<395;x++)if(near(px(r,x,y),[0,0,255],60))blue++;return blue};assert.ok(await mid({})>300);assert.equal(await mid({behind:true}),0);
 const tiles=await save(id,e({tile:true,scale:20,angle:-30,text:'RUGAL'}));assert.ok(textOf(tiles.data,1).split('RUGAL').length>12);
 const turned={...e({text:'ARRIBA',pos:1,scale:40}),pages:[{src:0,rot:0},{src:1,rot:90},{src:2,rot:0}]},t=JSON.parse(reopen((await save(id,turned)).data).loadPage(1).toStructuredText('preserve-whitespace').asJSON()).blocks.flatMap(b=>b.lines).find(l=>l.text==='ARRIBA');assert.ok(t.bbox.w>t.bbox.h&&t.bbox.y<90&&Math.abs(t.bbox.x+t.bbox.w/2-396)<4,JSON.stringify(t.bbox));
 assert.ok(inRange('1-3,8-',9,10)&&!inRange('1-3,8-',5,10)&&inRange('-2',2,5)&&validRange('1, 3-5')&&!validRange('1;2')&&!validRange('a'));
});
test('un QR colocado en la página se puede leer en la copia',async()=>{
 const {id}=await open(P.simple()),out=await save(id,{...newEdits(1),water:[{id:'q',kind:'qr',text:'https://ejemplo.test/{copia}?h={huella}',scale:25,opacity:1,angle:0,range:'all',pos:8}]},{copy:'12',sha256:'abcdef0123456789ffff'}),r=await pageOf(out.data,0,3);assert.equal(jsQR(r.data,r.width,r.height)?.data,'https://ejemplo.test/12?h=abcdef0123456789');
});
test('folios: siguen el orden de las páginas y continúan la numeración',async()=>{const {id}=await open(P.simple(3)),e=movePages({...newEdits(3),folio:{prefix:'EXP-',start:98,digits:4,pos:8,size:10}},[2],0),d=(await save(id,e)).data;assert.deepEqual([0,1,2].map(i=>/Pagina (\d).*(EXP-\d+)/.exec(textOf(d,i)).slice(1).join()),['3,EXP-0098','1,EXP-0099','2,EXP-0100'])});

const zone=(x0,y0,x1,y1)=>[[x0,y0,x1,y0,x0,y1,x1,y1]],hide=(quads,o={})=>({id:'z'+Math.random(),type:'redact',page:0,quads,...o});
const raw=b=>{const d=reopen(b);let s='';for(let i=1;i<d.countObjects();i++){const o=d.newIndirect(i);try{s+=o.resolve().toString(true)+'\n';if(o.isStream())s+=Buffer.from(o.readStream().asUint8Array()).toString('latin1')+'\n'}catch{}}return s};
test('la censura elimina texto visible, invisible, de formulario, de nota, añadido y de páginas duplicadas',async()=>{
 const src=P.build([{lines:[[72,700,'Cliente SECRETO77 confirmado']],content:'BT /F1 12 Tf 3 Tr 1 0 0 1 72 680 Tm (OCULTO88) Tj ET'}],{after(doc,m){
  const p=doc.loadPage(0),w=doc.addObject({Type:'Annot',Subtype:'Widget',FT:'Tx',T:doc.newString('campo'),V:doc.newString('CAMPO99'),Rect:[72,640,200,660],DA:doc.newString('/Helv 12 Tf 0 g'),F:4});p.getObject().put('Annots',[w]);doc.getTrailer().get('Root').put('AcroForm',{Fields:[w],NeedAppearances:true,DR:{Font:{Helv:doc.addSimpleFont(new m.Font('Helvetica'),'Latin')}}});p.destroy();
  doc.insertEmbeddedFile('a.txt',doc.addEmbeddedFile('a.txt','text/plain','ADJUNTO55',new Date(),new Date()));doc.getTrailer().put('Info',{Title:doc.newString('Caso SECRETO77'),Author:doc.newString('AUTOR66')});doc.outlineIterator().insert({title:'Ver SECRETO77',uri:'#page=1',open:false});
 }}),{id,info}=await open(src);
 let e={...newEdits(1),clean:true,marks:[{id:'nota',at:1,type:'note',page:0,x:72,y:200,w:180,size:12,color:'#fff2a9',rot:0,text:'NOTA44'},txt({y:260,text:'PUESTO33 visible'}),hide([...zone(110,80,184.5,97),...zone(60,100,200,118),...zone(60,128,220,156),...zone(70,196,260,230),...zone(98,256,205,290)])]};({edits:e}=duplicatePages(e,1,[0],info.pages,()=>'d'+Math.random()));
 const out=await save(id,e,{sha256:'aa'}),all=raw(out.data);for(const s of ['SECRETO77','OCULTO88','CAMPO99','NOTA44','PUESTO33','ADJUNTO55','AUTOR66'])assert.ok(!all.includes(s),s+' sigue en el archivo');
 for(const i of [0,1]){const t=textOf(out.data,i);assert.match(t,/Cliente.*confirmado/);assert.match(t,/visible/)}
 for(const s of ['SECRETO77','OCULTO88','NOTA44','PUESTO33'])assert.ok(out.words.some(w=>w.includes(s)),s);assert.equal(out.areas.length,10);
 const check=await pdfium.verify(out.data,{pages:2,areas:out.areas,words:out.words,clean:true});assert.deepEqual(check,{ok:true,pages:2,also:[]});
 const r=await pageOf(out.data);assert.ok(near(px(r,150,88),[0,0,0]));
});
test('censura los píxeles de una imagen sin tocar la misma imagen en otra página',async()=>{
 const src=P.build(['',''],{after(doc,m){const i=doc.addImage(new m.Image(encode(four(),false)));for(const k of [0,1]){const p=doc.findPage(k);p.put('Resources',{XObject:{A:i}});p.put('Contents',doc.addStream('q 160 0 0 120 100 472 cm /A Do Q',{}))}}}),{id}=await open(src),out=await save(id,{...newEdits(2),marks:[hide(zone(100,200,180,260))]}),d=reopen(out.data),ref=[0,1].map(i=>{let r;d.findPage(i).get('Resources','XObject').forEach(v=>{r=v});return d.loadImage(r).toPixmap()});
 const at=(p,u,v)=>{const x=Math.floor(p.getWidth()*u),y=Math.floor(p.getHeight()*v),k=y*p.getStride()+x*p.getNumberOfComponents();return [...p.getPixels().slice(k,k+3)]};assert.ok(!near(at(ref[0],.25,.25),C.red,60),'los píxeles censurados siguen en la imagen');assert.ok(near(at(ref[0],.75,.25),C.blue,30));assert.ok(near(at(ref[1],.25,.25),C.red,30));
});
test('el segundo motor detecta una censura falsa y avisa de otras apariciones',async()=>{
 const src=P.build(['Dato RESERVADO aqui',{rot:90,lines:[[72,700,'Otra vez RESERVADO']]}]),area=[98,58,190,76];
 assert.deepEqual((await pdfium.verify(src,{pages:2,areas:[{page:0,rect:area}],words:[]})),{ok:false,reason:'Queda texto legible en una zona censurada de la página 1.'});
 const {id}=await open(src),out=await save(id,{...newEdits(2),marks:[hide(zone(98,58,175,76))]}),c=await pdfium.verify(out.data,{pages:2,areas:out.areas,words:out.words});assert.deepEqual([c.ok,out.words,c.also],[true,['RESERVADO'],[{text:'reservado',page:1}]]);
 // En una página girada las zonas también se comprueban en su sitio.
 const q=(await engine.search(id,'RESERVADO',newEdits(2))).hits[1].quads,both=await save(id,{...newEdits(2),pages:[{src:1,rot:180},{src:0,rot:0}],marks:[hide(q,{page:1})]});assert.equal((await pdfium.verify(both.data,{pages:2,areas:both.areas,words:[]})).ok,true);const box=both.areas[0].rect,fake=reopen(src);fake.findPage(1).put('Rotate',270);fake.rearrangePages([1,0]);assert.equal((await pdfium.verify(fake.saveToBuffer('').asUint8Array().slice(),{pages:2,areas:[{page:0,rect:box}],words:[]})).ok,false);
});
test('avisa de dibujos que sobresalen y puede convertir la página en imagen',async()=>{
 const {id}=await open(P.build([{lines:[[72,700,'Firma']],content:'2 w 100 600 m 150 650 200 550 250 600 c 300 650 l 320 600 l S'}])),e={...newEdits(1),marks:[hide(zone(140,150,200,230))]};assert.deepEqual((await save(id,e)).vectors,[0]);
 const flat=await save(id,{...e,raster:true});assert.deepEqual(flat.vectors,[]);assert.equal(textOf(flat.data),'');assert.ok(near(px(await pageOf(flat.data),170,190),[0,0,0],20));assert.ok(!raw(flat.data).includes('150 650 200 550'));
});
test('protege la copia con contraseña',async()=>{const {id}=await open(P.simple()),d=reopen((await save(id,newEdits(1),{password:'Cláve 9'})).data);assert.ok(d.needsPassword()&&!d.authenticatePassword('x')&&d.authenticatePassword('Cláve 9'))});
test('el informe contiene todo el texto y se reparte en páginas',()=>{const b=engine.report({title:'Informe de la copia',lead:'Prueba',sections:[{title:'Datos',rows:[['Archivo','caso.pdf'],['Huella','a'.repeat(64)]]},{title:'Historial',mono:true,lines:Array.from({length:120},(_,i)=>`Línea ${i} con acentos ñ`)}],foot:'Rugal PDF Studio'}),d=reopen(b);assert.ok(d.countPages()>1);const t=Array.from({length:d.countPages()},(_,i)=>textOf(b,i)).join(' ');assert.match(t,/a{64}/);assert.match(t,/Línea 119 con acentos ñ/);assert.ok(b.length<120000,String(b.length))});
