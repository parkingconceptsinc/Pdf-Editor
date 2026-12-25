import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import {PdfiumEngine} from '../dist/engine/pdfium-engine.mjs';
import {layout,paginate,grid} from '../dist/engine/layout.mjs';
import {family} from '../dist/engine/fonts.mjs';
import {newEdits,pageSpec,fitStory,storyBody,storyPages,removePages,changed} from '../dist/js/edits.mjs';
import * as R from '../dist/js/richtext.mjs';
import {BUNDLED,STYLES,fontKey} from '../dist/js/fonts.mjs';
import {readFont} from '../dist/js/sfnt.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine(),pdfium=new PdfiumEngine(readFileSync(new URL('../dist/vendor/pdfium/pdfium.wasm',import.meta.url))),files=new Map();let k=0;
for(const f of BUNDLED)for(const s of STYLES){const b=readFileSync(new URL(`../dist/vendor/fonts/${f.id}-${s}.ttf`,import.meta.url));files.set(fontKey(f.id,s),{bytes:new Uint8Array(b)});await engine.asset(fontKey(f.id,s),new Blob([b]))}
const face=s=>family(id=>files.get(id),s.font,s.bold,s.italic),open=async b=>{const id='l'+k++;await engine.open(id,P.blob(b));return id};
const reopen=b=>P.mupdf.PDFDocument.openDocument(b,'application/pdf'),textOf=(b,i=0)=>reopen(b).loadPage(i).toStructuredText('preserve-whitespace').asText().replace(/\s+/g,' ').trim();
const letters=l=>l.cells.map(c=>c.c).join(''),base={font:'sans',size:12,color:'#20222a'},txt=(o={})=>({id:'t',type:'text',page:0,x:72,y:72,w:300,angle:0,align:'left',...base,text:'Texto',...o});
const draw=(id,e,i=0,o={scale:1,rot:0})=>engine.render(id,i,o,{...e,spec:pageSpec(e,i)});

test('formato por tramos: aplicar, quitar, cortar y pegar conservan el resto',()=>{
 let m={...base,text:'uno dos tres'};m=R.styleRange(m,4,7,{bold:true});assert.deepEqual(m.runs,[{n:4},{n:3,bold:true},{n:5}]);
 assert.equal(R.rangeProps(m,4,7).bold,true);assert.equal(R.rangeProps(m,0,7).bold,null);assert.equal(R.rangeProps(m,7,7).bold,true,'el cursor hereda la letra anterior');
 const cut=R.splice(m,5,9,{text:'X'});assert.equal(cut.text,'uno dXres');assert.deepEqual(cut.runs,[{n:4},{n:2,bold:true},{n:3}]);
 assert.equal(R.styleRange(m,0,12,{bold:undefined}).runs,undefined,'sin excepciones no quedan tramos');assert.equal(R.styleAll(m,{bold:true}).runs,undefined);
 let p=R.stylePars({...base,text:'a\nb\nc'},2,2,{list:'bullet'});assert.deepEqual(p.pars,[null,{list:'bullet'},null]);
 p=R.splice(p,3,3,{text:'\nnuevo'});assert.equal(p.text,'a\nb\nnuevo\nc');assert.equal(p.pars.length,4);assert.deepEqual(p.pars[1],{list:'bullet'});
 for(const [a,b,t] of [[0,5,''],[0,0,'x\ny'],[1,4,'z'],[5,5,'\n']]){const q=R.splice({...base,text:'a\nb\nc',pars:[null,{list:'bullet'},null]},a,b,{text:t});assert.equal((q.pars??q.text.split('\n')).length,q.text.split('\n').length)}
});
test('justificado, sangría, listas y espaciado',()=>{
 const m={...base,text:'Una frase bastante larga para ocupar varios renglones de este cuadro\nPunto uno\nPunto dos',align:'justify',pars:[{first:20},{list:'number',before:6},{list:'number'}]},{lines}=layout(m,160,face);
 const first=lines.filter(l=>l.par===0);assert.ok(first.length>2);assert.equal(first[0].x,20);
 for(const l of first.slice(0,-1)){const w=l.width+l.stretch*l.cells.filter(c=>c.c===' ').length;assert.ok(Math.abs(l.x+w-160)<.01,'llega al borde')}assert.equal(first.at(-1).stretch,0);
 const [a,b]=lines.filter(l=>l.mark);assert.equal(a.mark.map(c=>c.c).join(''),'1.');assert.equal(b.mark.map(c=>c.c).join(''),'2.');assert.ok(a.y-first.at(-1).y>first.at(-1).h+5.9);
});
test('fuentes incluidas: se incrustan reducidas, con su negrita y el texto se puede copiar',async()=>{
 const id=await open(P.simple());for(const f of BUNDLED){
  const m=R.styleRange(txt({font:f.id,text:'Año ñandú: 1.250,50 € → listo'}),0,3,{bold:true}),e={...newEdits(1),marks:[m]},out=(await engine.export(id,e)).data;
  assert.match(textOf(out),/Año ñandú: 1\.250,50 € → listo/,f.id);const names=[];const r=reopen(out);for(let i=1;i<r.countObjects();i++){const o=r.newIndirect(i);if(o.isDictionary()&&o.get('Type').isName()&&o.get('Type').asName()==='FontDescriptor'){names.push(o.get('FontName').asName());for(const x of ['FontFile2','FontFile3'])if(o.get(x).isStream())assert.ok(o.get(x).readStream().getLength()<20000,`${f.id}: fuente completa`)}}
  assert.ok(names.some(n=>/bold/i.test(n)),names.join());
 }
});
test('una fuente sin negrita usa la que tiene, y una que falta detiene la copia',async()=>{
 const id=await open(P.simple()),one=new Blob([readFileSync(new URL('../dist/vendor/fonts/lora-r.ttf',import.meta.url))]);await engine.asset(fontKey('mia-prueba','r'),one);
 assert.match(textOf((await engine.export(id,{...newEdits(1),marks:[txt({font:'mia-prueba',bold:true,text:'Solo normal'})]})).data),/Solo normal/);
 const e={...newEdits(1),marks:[txt({font:'mia-perdida',text:'Hola'})]};assert.equal((await draw(id,e)).notes.t,'face');await assert.rejects(engine.export(id,e),/fuente/);
});
test('fuentes del sistema: TrueType, OpenType y colecciones',{skip:!existsSync('C:/Windows/Fonts/cambria.ttc')},async()=>{
 const id=await open(P.simple());for(const f of ['cambria.ttc','georgia.ttf','calibrib.ttf']){const r=readFont(new Uint8Array(readFileSync('C:/Windows/Fonts/'+f)));assert.ok(r?.family&&r.allowed,f);await engine.asset(fontKey('mia-'+f,'r'),new Blob([r.bytes]));const out=(await engine.export(id,{...newEdits(1),marks:[txt({font:'mia-'+f,text:'Año 2026 fi'})]})).data;assert.match(textOf(out),/Año 2026 fi/);assert.ok(out.length<150000,`${f}: ${out.length}`)}
 assert.equal(readFont(new Uint8Array([1,2,3])),null);assert.equal(readFont(new Uint8Array(200)),null);
});
test('columnas parejas y espacio entre letras',async()=>{
 const id=await open(P.simple()),text=Array(12).fill('Una frase corta de prueba.').join(' '),one=await draw(id,{...newEdits(1),marks:[txt({text})]}),two=await draw(id,{...newEdits(1),marks:[txt({text,cols:2,gap:20})]}),h=b=>b.boxes.t[3]-b.boxes.t[1];
 const n=layout({...base,text},140.01,face).lines.length;assert.ok(n>8&&h(one)>0);assert.ok(Math.abs(h(two)-Math.ceil(n/2)*14.4)<.5,`${n} renglones, alto ${h(two)}`);const wide=layout({...base,text:'abc',tracking:100},Infinity,face).width,plain=layout({...base,text:'abc'},Infinity,face).width;assert.ok(Math.abs(wide-plain-3*1.2)<.01);
});
const table=(o={})=>({id:'tb',type:'table',page:0,x:60,y:120,angle:0,...base,size:10,cols:[160,80,90],aligns:['left','right','right'],head:true,headFill:'#5b1428',headColor:'#ffffff',rows:[['Concepto','Horas','Importe'],['Estudio previo con un texto que ocupa dos renglones','12','600,00'],['Obra','40','2.400,00']].map(r=>r.map(text=>({text}))),...o});
test('tabla: alto según el contenido, filas y encabezado, y su texto se busca y se censura',async()=>{
 const id=await open(P.simple()),e={...newEdits(1),marks:[table()]},r=await draw(id,e),g=r.grids.tb;assert.deepEqual(g.xs,[0,160,240,330]);assert.equal(g.ys.length,4);assert.ok(g.ys[2]-g.ys[1]>g.ys[3]-g.ys[2]+8,'la fila de dos renglones es más alta');
 assert.ok([91,20,40].every((v,i)=>Math.abs(v-r.data[(125*r.width+64)*4+i])<3));
 const {hits}=await engine.search(id,'2.400',e,{0:{marks:e.marks,erased:[],water:[]}});assert.equal(hits.length,1);
 const out=await engine.export(id,{...e,marks:[...e.marks,{id:'r',type:'redact',page:0,quads:hits[0].quads}]});assert.doesNotMatch(textOf(out.data),/2\.400/);assert.match(textOf(out.data),/600,00/);
 const y=grid(table({rows:[[{text:'a'},{text:'b'}]]}),face);assert.equal(y.rows[0].cells.length,3,'las celdas que faltan quedan vacías');
});
const story=(text,o={})=>({text,w:612,h:792,margin:[72,72,72,72],pages:[0],...o});
const long=n=>Array.from({length:n},(_,i)=>`Párrafo ${i+1}. `+'Texto de relleno que ocupa su sitio en la página sin decir nada más. '.repeat(1+i%5)).join('\n');
test('documento largo: ningún renglón se pierde ni se repite entre páginas',async()=>{
 const text=long(150),e0={...newEdits(1),story:story(text,{footer:{text:'Página {pagina} de {total}',align:'center'}})},r=engine.paginate(storyBody(e0)),e=fitStory(e0,1,r.count);assert.ok(r.count>10&&storyPages(e).length===r.count);assert.equal(e.pages.length,r.count);
 const id=await open(P.build([''])),t=performance.now(),out=(await engine.export(id,e)).data;assert.ok(performance.now()-t<6000);
 const all=Array.from({length:r.count},(_,i)=>textOf(out,i)),flat=all.map((s,i)=>{assert.ok(s.includes(`Página ${i+1} de ${r.count}`),s.slice(-60));return s.replace(`Página ${i+1} de ${r.count}`,'')}).join(' ').replace(/\s+/g,' ').trim();assert.equal(flat,text.replace(/\s+/g,' ').trim());
 // Al acortarlo sobran páginas; la que tiene otro objeto se queda.
 const less=fitStory({...e,marks:[txt({page:e.pages[2].src})],story:{...e.story,text:'Corto'}},1,1);assert.equal(less.pages.length,3);assert.equal(fitStory({...e,story:{...e.story,text:'Corto'}},1,1).pages.length,1);
 assert.equal(storyPages(fitStory(removePages(e,[e.pages[1].src]),1,r.count)).length,r.count,'una página de texto eliminada se repone');
});
test('títulos: no quedan solos al pie y pasan a marcadores del PDF',async()=>{
 const pars=[],lines=[];for(let i=0;i<40;i++){lines.push(`Capítulo ${i+1}`,'Texto del capítulo. '.repeat(20));pars.push({style:i%3?'h2':'h1'},null)}
 const e0={...newEdits(1),story:story(lines.join('\n'),{pars})},body=storyBody(e0),{parts,heads}=paginate(body,body.frame,face);assert.equal(heads.length,40);
 for(const p of parts){const last=p.at(-1).u;assert.ok(!last.l.p.keep,'página terminada en título')}
 const e=fitStory(e0,1,parts.length),out=reopen((await engine.export(await open(P.build([''])),e)).data),o=out.loadOutline();assert.equal(o[0].title,'Capítulo 1');assert.equal(o[0].down.length,2);assert.equal(o.length,14);const flat=o.flatMap(x=>[x,...(x.down??[])]);assert.deepEqual(flat.map(x=>x.title),heads.map(h=>h.title));assert.deepEqual(flat.map(x=>x.page),heads.map(h=>h.part));
});
test('saltos, imágenes y tablas largas dentro del documento; el encabezado de la tabla se repite',async()=>{
 const rows=[['Nº','Detalle'],...Array.from({length:90},(_,i)=>[String(i+1),'Fila '+(i+1)])].map(r=>r.map(text=>({text}))),t={type:'table',...base,cols:[60,300],head:true,headFill:'#5b1428',rows},obj='\ufffc';
 const e0={...newEdits(1),story:story(`Inicio\n${obj}\n${obj}\nFinal`,{pars:[null,{block:{type:'break'}},{block:t},null]})},r=engine.paginate(storyBody(e0)),e=fitStory(e0,1,r.count),out=(await engine.export(await open(P.build([''])),e)).data;
 assert.equal(textOf(out,0),'Inicio');const seen=[];for(let i=1;i<r.count;i++){const s=textOf(out,i);if(/Fila/.test(s))assert.match(s,/^Nº Detalle/);seen.push(...[...s.matchAll(/Fila (\d+)/g)].map(m=>+m[1]))}assert.deepEqual(seen,Array.from({length:90},(_,i)=>i+1));assert.match(textOf(out,r.count-1),/Final$/);
});
test('capas ocultas: no se ven ni salen en la copia; guías y estilos no cuentan como cambios',async()=>{
 const id=await open(P.simple()),e={...newEdits(1),marks:[txt({text:'Visible'}),txt({id:'h',y:200,text:'Oculto',hidden:true})]};assert.equal((await draw(id,e)).boxes.h,undefined);const s=textOf((await engine.export(id,e)).data);assert.match(s,/Visible/);assert.doesNotMatch(s,/Oculto/);
 assert.equal(changed({...newEdits(1),guides:[{id:'g',page:0,axis:'x',at:50}],styles:{x:{}}},1),false);
});
