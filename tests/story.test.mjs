import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {PdfiumEngine} from '../dist/engine/pdfium-engine.mjs';
import {newEdits,pageSpec,fitStory,storyBody,storyPages,resizeStory,complete,changed,History} from '../dist/js/edits.mjs';
import {matches,swap,fontsIn,setStyle,stylesOf,styleRange} from '../dist/js/richtext.mjs';
import {newTable,tableOp,cellLook,dressTable} from '../dist/js/table.mjs';
import {KINDS,start,build,unfilled} from '../dist/js/templates.mjs';
import {BUNDLED,STYLES,fontKey} from '../dist/js/fonts.mjs';
import {describe} from '../dist/js/log.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine(),pdfium=new PdfiumEngine(readFileSync(new URL('../dist/vendor/pdfium/pdfium.wasm',import.meta.url)));let k=0;
for(const f of BUNDLED)for(const s of STYLES)await engine.asset(fontKey(f.id,s),new Blob([readFileSync(new URL(`../dist/vendor/fonts/${f.id}-${s}.ttf`,import.meta.url))]));
const open=async b=>{const id='s'+k++;await engine.open(id,P.blob(b));return id},page=()=>open(P.build([''])),reopen=b=>P.mupdf.PDFDocument.openDocument(b,'application/pdf');
const textOf=(b,i=0)=>reopen(b).loadPage(i).toStructuredText('preserve-whitespace').asText().replace(/\s+/g,' ').trim(),fit=e=>fitStory(e,1,engine.paginate(storyBody(e)).count);

test('plantillas: todas dan un documento válido en cada tamaño y avisan de lo que falta por rellenar',async()=>{
 for(const [kind] of KINDS){
  if(kind==='blank')continue;
  for(const d of [{w:612,h:792},{w:841.89,h:595.28}]){
   const e=fit(start(kind,{...d,tint:'#1f3f77'}));assert.equal(engine.paginate(storyBody(e)).missing.length,0,kind);const out=(await engine.export(await page(),e)).data,doc=reopen(out);assert.equal(doc.countPages(),e.pages.length,kind);assert.ok(Math.abs(doc.loadPage(e.pages.length-1).getBounds()[2]-d.w)<1);
   const id='p'+k++,info=await pdfium.open(id,P.blob(out));assert.equal(info.pages.length,e.pages.length);pdfium.close(id);
   const all=Array.from({length:e.pages.length},(_,i)=>textOf(out,i)).join(' '),holes=unfilled(e);assert.equal(holes.length>0,kind!=='text',kind);for(const t of holes)assert.ok(all.includes(t),`${kind}: ${t}`);
  }
 }
 const e=start('letter',{w:612,h:792});assert.deepEqual(unfilled({...e,story:{...e.story,text:'Hola [1] y [ver nota]'}}),[]);assert.deepEqual(unfilled({...newEdits(1),story:{text:'[Texto normal]',pages:[]}}),[],'solo avisa en documentos hechos con plantilla');
});
test('resaltar y censurar alcanzan el documento largo, también dentro de una tabla',async()=>{
 const e=fit({...newEdits(1),story:{...build([['body','Dato público y clave SECRETA del caso.'],{block:newTable([['Nombre','Cuenta'],['Ana','ES-7788']],{w:468})},['body','Final visible.']]),w:612,h:792,margin:[72,72,72,72],pages:[0]}}),id=await page(),spec=pageSpec(e,0);
 const quads=[];for(const q of ['SECRETA','ES-7788']){const {hits}=await engine.search(id,q,e,{0:spec});assert.equal(hits.length,1,q);quads.push(...hits[0].quads)}
 // El mismo texto se puede elegir arrastrando, no solo buscándolo.
 const [ax,ay,bx,by]=[quads[0][0]+2,(quads[0][1]+quads[0][5])/2,quads[0][2]-2,(quads[0][1]+quads[0][5])/2],drag=await engine.quads(id,0,[ax,ay],[bx,by],spec);assert.ok(drag.length===1&&Math.abs(drag[0][0]-quads[0][0])<8&&Math.abs(drag[0][2]-quads[0][2])<8,JSON.stringify([drag,quads[0]]));
 const out=(await engine.export(id,{...e,marks:[{id:'r',type:'redact',page:0,quads}]})).data,t=textOf(out);assert.doesNotMatch(t,/SECRETA|7788/);assert.match(t,/Dato público.*Ana.*Final visible/);assert.ok(!Buffer.from(out).toString('latin1').includes('7788'));
});
test('el texto copiado de la copia es el mismo que se escribió, con todas las fuentes incluidas',async()=>{
 const want='A-B–C—D·E ¿ñ’“”…€ 1/2 fi Ω µ';for(const font of [...BUNDLED.map(f=>f.id),'sans','serif','mono']){const e={...newEdits(1),marks:[{id:'t',type:'text',page:0,x:50,y:50,w:500,angle:0,align:'left',font,size:12,color:'#000000',text:want}]},id=await page();assert.equal(reopen((await engine.export(id,e)).data).loadPage(0).toStructuredText('preserve-whitespace').asText().trim(),want,font);assert.equal((await engine.search(id,'A-B',e,{0:pageSpec(e,0)})).hits.length,1,font)}
});
test('un documento de 60 páginas se reparte rápido y dice dónde empieza cada página',()=>{
 const text=Array.from({length:600},(_,i)=>`Párrafo ${i+1}. `+'Frase de relleno que ocupa su sitio en la página sin decir nada. '.repeat(2+i%7)).join('\n'),e={...newEdits(1),story:{text,w:612,h:792,margin:[72,72,72,72],pages:[0]}},body=storyBody(e);
 engine.paginate(storyBody({...e,story:{...e.story,text:'a'}}));const t=performance.now(),r=engine.paginate(body),ms=performance.now()-t;assert.ok(r.count>=60,String(r.count));assert.ok(ms<2500,`${Math.round(ms)} ms`);
 assert.equal(r.pages.length,r.count);assert.deepEqual(r.pages[0],{par:0,at:0});let last=-1;for(const p of r.pages){const at=p.par*1e5+p.at;assert.ok(at>last);last=at}const cut=r.pages.find(p=>p.at>0),line=text.split('\n')[cut.par];assert.ok(cut.at<line.length&&/\s/.test(line[cut.at-1]),'la página empieza al principio de una palabra');
});
test('cambiar el papel conserva lo que había encima; acortar el texto no borra páginas con objetos',()=>{
 const e=fit(start('report',{w:612,h:792})),src=storyPages(e)[0],m={id:'m',type:'rect',page:src,x:1,y:1,w:9,h:9},a=resizeStory({...e,marks:[m],guides:[{id:'g',page:src,axis:'x',at:5}]},1,595.28,841.89),now=storyPages(a)[0];
 assert.notEqual(now,src);assert.equal(a.marks[0].page,now);assert.equal(a.guides[0].page,now);assert.deepEqual(a.added[now-1],{w:595.28,h:841.89});assert.equal(a.pages.length,e.pages.length);
});
test('buscar y reemplazar conserva el formato; los estilos cambian todos los textos que los usan',()=>{
 const m=styleRange({text:'Precio: uno y UNO',size:10},8,11,{bold:true}),r=swap(m,'uno','catorce');assert.equal(r.text,'Precio: catorce y catorce');assert.deepEqual(r.runs,[{n:8},{n:7,bold:true},{n:10}]);assert.deepEqual(matches('Aa a','a'),[0,1,3]);assert.deepEqual(matches('a','',false),[]);
 const e={...newEdits(1),marks:[{id:'a',type:'text',style:'h1',text:'Uno',size:20,font:'sans'},{id:'b',type:'text',text:'Dos',size:9,font:'mono'}]},n=setStyle(e,'h1',{...stylesOf(e).h1,size:31});assert.equal(n.marks[0].size,31);assert.equal(n.marks[1],e.marks[1]);assert.ok(fontsIn(n).has('source-serif-4')&&fontsIn(n).has('mono'));
});
test('tabla: filas y columnas junto a la celda, y formato de una celda o de toda la tabla',()=>{
 const t=newTable([['Concepto','Importe'],['Uno','10']],{w:300}),r=tableOp(t,'row',[1,0]);assert.deepEqual([r.table.rows.length,r.cell],[3,[2,0]]);assert.deepEqual(tableOp(t,'colleft',[0,1]).table.rows[0].map(c=>c.text),['Concepto','','Importe']);assert.equal(tableOp({...t,rows:[t.rows[0]]},'droprow',[0,0]),null,'la última fila no se quita');
 assert.equal(cellLook(t,0,0).base.bold,true);assert.equal(cellLook(t,1,1).base.align,'right');const one={...t,...dressTable(t,{italic:true},[1,1])};assert.equal(cellLook(one,1,1).base.italic,true);assert.ok(!cellLook(one,1,0).base.italic);assert.equal(cellLook(dressTable(t,{size:14},[1,1]),1,0).base.size,14,'la letra y su tamaño son de toda la tabla');
});
test('el ajuste automático de páginas no añade pasos de deshacer; dos pasos se pueden unir',()=>{
 const h=new History({v:0});h.commit({v:1});h.amend({v:1,fit:true});assert.equal(h.depth,1);h.undo();assert.deepEqual(h.now,{v:0});h.redo();assert.deepEqual(h.now,{v:1,fit:true});h.commit({v:2});h.commit({v:3});h.join();h.undo();assert.deepEqual(h.now,{v:1,fit:true});
});
test('lo guardado con la versión 1.1 se abre igual y el historial explica los cambios nuevos',()=>{
 const old={pages:[{src:0,rot:0}],added:[],marks:[{id:'t',type:'text',page:0,text:'Hola',font:'sans',size:12}],erased:[],water:[],folio:null,clean:false,raster:false,replacements:[],notes:{}},e=complete(old,1);assert.equal(e.story,null);assert.deepEqual(e.marks,old.marks);assert.equal(pageSpec(e,0).story,undefined);assert.ok(changed(e,1));
 const s={...e,story:start('text',{w:612,h:792}).story};assert.match(describe(e,s),/Añade un documento de texto/);assert.match(describe(s,{...s,story:{...s.story,text:'Nuevo'}}),/^Cambia el documento de texto$/);assert.match(describe(s,{...s,story:{...s.story,margin:[9,9,9,9]}}),/formato/);assert.match(describe(s,{...s,styles:{h1:{}}}),/estilo/);
});
