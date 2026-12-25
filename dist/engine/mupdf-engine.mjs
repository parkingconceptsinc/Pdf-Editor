// Motor principal: el único que escribe en los PDF. La vista previa y la copia
// exportada aplican la misma lista de ediciones con el mismo código.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import {replaceInContent,usedBytes} from './text-replace.mjs';
import {Composer,contentOf,encode,pixels,latin1,SEAL} from './compose.mjs';
import jsQR from '../vendor/jsqr/jsqr.js';
import {isSeal} from '../js/seal.mjs';
import {redactPage,clean} from './redact.mjs';
import {family} from './fonts.mjs';
import {layout,grid,paginate} from './layout.mjs';
import {report} from './report.mjs';
import {changed,onlyNotes,pageSpec,newEdits} from '../js/edits.mjs';
import {size,toView,rectOf,quadRect} from '../js/geometry.mjs';
const OPEN_LIMIT=3,MAX_PIXELS=24e6,MAX_HITS=500;
const fail=(code,message,extra)=>Object.assign(Error(message),{code},extra);
export class MupdfEngine{
 #docs=new Map();#assets=new Map();#glyphs=new Map();
 // Imágenes y archivos añadidos por la persona, por huella.
 async asset(id,blob){this.#assets.set(id,{bytes:new Uint8Array(await blob.arrayBuffer()),type:blob.type})}
 forget(id){this.#assets.delete(id)}
 #asset=id=>this.#assets.get(id);

 async open(id,source,password){
  this.close(id);
  const entry={source,password,doc:null,replaced:'[]',added:[],compose:null};
  const doc=entry.doc=await this.#load(entry);this.#docs.set(id,entry);
  const count=doc.countPages();if(!count){this.close(id);throw fail('invalid','El PDF no tiene páginas.')}
  entry.pages=[];for(let i=0;i<count;i++){const p=doc.loadPage(i),[a,b,c,d]=p.getBounds();entry.pages.push({w:c-a,h:d-b});p.destroy()}entry.base=count;
  const edit=doc.hasPermission('edit');entry.can={annotate:edit||doc.hasPermission('annotate'),edit};
  this.#trim(id);
  return {pages:entry.pages,title:doc.getMetaData('info:Title')||'',repaired:doc.wasRepaired(),signed:hasSignature(doc),encrypted:!doc.getTrailer().get('Encrypt').isNull(),can:entry.can,outline:outline(doc)};
 }
 close(id){const e=this.#docs.get(id);e?.doc?.destroy();this.#docs.delete(id)}

 async #load({source,password}){
  let doc;const bytes=new Uint8Array(await source.arrayBuffer());
  try{doc=mupdf.PDFDocument.openDocument(bytes,'application/pdf')}catch(e){throw fail('invalid','No se reconoce como un PDF: '+e.message)}
  if(doc.needsPassword()&&!doc.authenticatePassword(password??'')){doc.destroy();throw fail('password','Este PDF necesita contraseña.',{wrong:password!==undefined})}
  return doc;
 }
 // Solo unos pocos documentos ocupan memoria a la vez; el resto se vuelve a abrir al usarlo.
 #trim(keep){const open=[...this.#docs].filter(([,e])=>e.doc);for(const [id,e] of open.slice(0,Math.max(0,open.length-OPEN_LIMIT)))if(id!==keep){e.doc.destroy();e.doc=null}}
 async #get(id,edits){
  const e=this.#docs.get(id);if(!e)throw fail('closed','El documento ya no está abierto.');
  this.#docs.delete(id);this.#docs.set(id,e);
  const key=edits?JSON.stringify(edits.replacements):e.replaced,want=(edits?edits.added??[]:e.added).map(a=>JSON.stringify(a)),grown=e.added.every((a,i)=>want[i]===JSON.stringify(a));
  if(!e.doc||key!==e.replaced||!grown){
   e.doc?.destroy();e.doc=null;e.doc=await this.#load(e);e.compose=null;e.pages.length=e.base;const list=edits?edits.added??[]:e.added;e.added=[];await this.#grow(e.doc,e,list);
   for(const r of JSON.parse(key))applyReplacement(e.doc,r);e.replaced=key;this.#trim(id);
  }else if(want.length>e.added.length){const from=e.base+e.added.length;await this.#grow(e.doc,e,edits.added.slice(e.added.length));for(const r of JSON.parse(key))applyReplacement(e.doc,r,from)}
  e.compose??=new Composer(e.doc,this.#asset);return e;
 }
 // Las páginas añadidas van detrás de las originales; el orden final se decide al exportar.
 async #grow(doc,e,list,keep=true){
  const files=new Map();
  try{
   for(const a of list){
    if(!a.from){doc.insertPage(-1,doc.addPage([0,0,a.w,a.h],0,{},''))}
    else{
     let f=files.get(a.from);
     if(!f){if(a.from==='self')f=await this.#load(e);else{const x=this.#assets.get(a.from);if(!x)throw fail('missing','Falta un archivo insertado en este documento.');f=mupdf.PDFDocument.openDocument(x.bytes,'application/pdf')}f.bake();files.set(a.from,f)}
     doc.graftPage(-1,f,a.index);
    }
    if(keep){const p=doc.loadPage(doc.countPages()-1),[x0,y0,x1,y1]=p.getBounds();e.pages.push({w:x1-x0,h:y1-y0});p.destroy();e.added.push(a)}
   }
  }finally{for(const f of files.values())f.destroy()}
 }

 // edits: {replacements, added, spec}. `spec` es lo que se dibuja en esta página.
 async render(id,src,{scale,rot=0},edits){
  const e=await this.#get(id,edits),dims=e.pages[src],drawn=edits?.spec?e.compose.apply(src,dims,edits.spec):{boxes:{},notes:{},grids:{}},page=e.doc.loadPage(src);
  try{
   const [vw,vh]=size(dims,rot),s=Math.min(scale,Math.sqrt(MAX_PIXELS/(vw*vh))),width=Math.max(1,Math.round(vw*s)),height=Math.max(1,Math.round(vh*s));
   const o=toView([0,0],dims,rot),x=toView([1,0],dims,rot),y=toView([0,1],dims,rot),sx=width/vw,sy=height/vh;
   const matrix=[(x[0]-o[0])*sx,(x[1]-o[1])*sy,(y[0]-o[0])*sx,(y[1]-o[1])*sy,o[0]*sx,o[1]*sy];
   const pix=new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB,[0,0,width,height],true);
   try{pix.clear(255);const dev=new mupdf.DrawDevice(matrix,pix);page.run(dev,mupdf.Matrix.identity);dev.close();dev.destroy();return {width,height,data:new Uint8ClampedArray(pix.getPixels()),boxes:drawn.boxes,notes:drawn.notes,grids:drawn.grids}}
   finally{pix.destroy()}
  }finally{page.destroy()}
 }
 // Lo que ya hay en la página y se puede editar: líneas de texto e imágenes.
 async elements(id,src,edits){const e=await this.#get(id,edits);return e.compose.elements(src,e.pages[src],edits.spec)}
 async extract(id,src,index,edits){const e=await this.#get(id,edits),x=e.compose.extract(src,index);return x&&{...x,bytes:undefined,data:x.bytes}}
 // Letras que no se pueden escribir. Un texto usa la fuente elegida; una nota, las que el motor tenga.
 missingGlyphs(text,m){
  if(!m)return [...new Set(text.normalize('NFC'))].filter(c=>c.codePointAt(0)>255&&!/[\s\p{Cf}\p{Variation_Selector}]/u.test(c)&&!this.#inks(c));
  return this.#lost(m.type==='table'?grid(m,this.#face):layout({...m,text,own:undefined},Infinity,this.#face));
 }
 #face=s=>family(this.#asset,s.font,s.bold,s.italic);
 #lost=r=>r.missing.filter(c=>!/[\s\p{Cf}\p{Variation_Selector}]/u.test(c));
 // Reparte un documento largo sin dibujarlo: cuántas páginas ocupa, sus títulos y dónde empieza cada párrafo.
 paginate(story){
  const r=paginate(story,story.frame,this.#face),starts=[];r.parts.forEach((p,i)=>{for(const {u} of p)if(!u.again)starts[u.par]??=i});
  // Primer renglón de cada página: párrafo, letra y, si parte una tabla, fila.
  const pages=r.parts.map(p=>{const u=p.find(x=>!x.u.again)?.u;return u?{par:u.par,at:u.kind==='line'&&!u.l.first?u.l.cells[0]?.at??0:0,...(u.r&&{row:u.r})}:null});
  return {count:r.parts.length,heads:r.heads,starts,pages,missing:this.#lost(r)};
 }
 // Dibuja la letra en una hoja de prueba: si no deja tinta, el PDF no puede mostrarla.
 #inks(c){
  if(!this.#glyphs.has(c)){
   const doc=new mupdf.PDFDocument();doc.insertPage(-1,doc.addPage([0,0,60,60],0,{},''));const page=doc.loadPage(0),a=page.createAnnotation('FreeText');
   a.setRect([5,5,55,55]);a.setBorderWidth(0);a.setDefaultAppearance('Helv',24,[0,0,0]);a.setContents(c);a.update();
   const pix=page.toPixmap(mupdf.Matrix.identity,mupdf.ColorSpace.DeviceGray,false);this.#glyphs.set(c,pix.getPixels().some(v=>v<160));pix.destroy();page.destroy();doc.destroy();
  }
  return this.#glyphs.get(c);
 }

 // --- Archivos que se añaden ---
 async inspect(blob){
  const doc=await this.#load({source:blob});
  try{return {pages:Array.from({length:doc.countPages()},(_,i)=>{const p=doc.loadPage(i),[a,b,c,d]=p.getBounds();p.destroy();return {w:c-a,h:d-b}})}}finally{doc.destroy()}
 }
 // Formatos que el navegador no abre, como TIFF.
 async decode(blob){const im=new mupdf.Image(new Uint8Array(await blob.arrayBuffer())),p=pixels(im);return {type:'image/png',w:p.w,h:p.h,data:encode(p,true)}}
 create({w,h,count=1}){const doc=new mupdf.PDFDocument();try{for(let i=0;i<count;i++)doc.insertPage(-1,doc.addPage([0,0,w,h],0,{},''));return doc.saveToBuffer('compress').asUint8Array().slice()}finally{doc.destroy()}}
 report(data){return report(data)}

 // --- Fractales cifrados: el mensaje se busca dentro del archivo y, si no está, en el dibujo ---
 async seals(id){const e=this.#docs.get(id);if(!e)throw fail('closed','El documento ya no está abierto.');const doc=await this.#load(e);try{return stored(doc)}finally{doc.destroy()}}
 async scan(id,src){const e=this.#docs.get(id);if(!e)throw fail('closed','El documento ya no está abierto.');const doc=await this.#load(e);try{return codes(doc,src)}finally{doc.destroy()}}
 // Lee una copia recién hecha como lo haría quien la reciba.
 async legible(bytes,password,{page,data,code,opacity}){const doc=await this.#load({source:new Blob([bytes]),password});try{return {file:stored(doc).includes(data),code:!code||codes(doc,page,opacity).includes(data)}}finally{doc.destroy()}}

 // `spec` trae el texto añadido a la página, para poder elegirlo igual que el original.
 async quads(id,src,a,b,spec){
  const e=await this.#get(id),{doc}=e;if(spec)e.compose.apply(src,e.pages[src],spec);const page=doc.loadPage(src),st=page.toStructuredText('preserve-whitespace');
  const area=rectOf([a,b]),near=q=>{const r=quadRect(q);return r[0]<=area[2]+2&&r[2]>=area[0]-2&&r[1]<=area[3]+2&&r[3]>=area[1]-2};
  const found=st.highlight(a,b,MAX_HITS).filter(q=>Math.abs(q[2]-q[0])+Math.abs(q[3]-q[1])>.5);st.destroy();page.destroy();
  if(found.some(near))return found;
  const [x0,y0,x1,y1]=area;return x1-x0<3||y1-y0<3?[]:[[x0,y0,x1,y0,x0,y1,x1,y1]];
 }
 #textLines(page){const st=page.toStructuredText('preserve-whitespace');try{return JSON.parse(st.asJSON()).blocks.flatMap(b=>b.lines??[])}finally{st.destroy()}}
 // `specs` trae, por página, los cambios que afectan al texto.
 async search(id,text,edits,specs={}){
  const e=await this.#get(id,edits),{doc}=e,hits=[];
  for(const {src} of edits.pages){
   if(specs[src])e.compose.apply(src,e.pages[src],specs[src]);
   const page=doc.loadPage(src),found=page.search(text,'ignore-case');
   if(found.length){
    const lines=this.#textLines(page);
    for(const quads of found){const q=quads[0],x=(q[0]+q[6])/2,y=(q[1]+q[7])/2,l=lines.find(({bbox:b})=>x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h);hits.push({page:src,quads,snippet:(l?.text??text).trim()})}
   }
   page.destroy();if(hits.length>=MAX_HITS)return {hits:hits.slice(0,MAX_HITS),more:true};
  }
  return {hits,more:false};
 }
 async fields(id){
  const {doc,pages}=await this.#get(id,{replacements:[],added:[]});
  return pages.map((p,index)=>{const page=doc.loadPage(index);try{return {index,width:p.w,height:p.h,fields:this.#textLines(page).filter(l=>l.text.trim()).map(l=>({text:l.text.trim(),x:l.x,baseline:l.y,width:l.bbox.w}))}}finally{page.destroy()}});
 }
 async countReplace(id,edits,r){
  const e=await this.#get(id,edits),fold=s=>r.caseSensitive?s:s.toLowerCase(),needle=fold(r.from);let found=0,exact=0;
  const probe=replacer(e.doc,{to:'',...r});
  for(const {src} of edits.pages){
   const page=e.doc.loadPage(src);for(const l of this.#textLines(page))found+=fold(l.text).split(needle).length-1;page.destroy();
   exact+=probe(src,false);
  }
  return {found:Math.max(found,exact),exact};
 }

 // ctx: {sha256, name, copy, person, date, only: páginas elegidas, password}
 // Devuelve {data, areas, words, vectors}: lo necesario para comprobar la censura con otro motor.
 async export(id,edits,ctx={}){
  const e=this.#docs.get(id);if(!e)throw fail('closed','El documento ya no está abierto.');
  edits={...newEdits(0),...edits};const list=ctx.only?edits.pages.filter(p=>ctx.only.includes(p.src)):edits.pages;if(!list.length)throw fail('empty','No hay páginas que exportar.');
  if(!changed(edits,e.base)&&!ctx.only&&!ctx.password)return {data:new Uint8Array(await e.source.arrayBuffer()),areas:[],words:[],vectors:[]};
  if(ctx.only||ctx.password||!onlyNotes(edits,e.base)?!e.can.edit:!e.can.annotate)throw fail('permission','El propietario de este PDF no permite este cambio.');
  const doc=await this.#load(e),areas=[],words=[],vectors=[];
  try{
   await this.#grow(doc,e,edits.added,false);for(const r of edits.replacements)applyReplacement(doc,r);
   const specs=new Map(list.map(p=>[p.src,pageSpec(edits,p.src,ctx)])),dims=src=>{const p=doc.loadPage(src),[a,b,c,d]=p.getBounds();p.destroy();return {w:c-a,h:d-b}},hide=m=>m.type==='redact',secret=list.some(p=>specs.get(p.src).marks.some(hide));
   if(list.some(p=>specs.get(p.src).water.some(w=>w.demo)))throw fail('seal','Falta la clave del fractal cifrado.');
   let compose=new Composer(doc,this.#asset,{final:true});const missing=[];
   for(const {src} of list){const s=specs.get(src),r=compose.apply(src,dims(src),secret?{...s,marks:s.marks.filter(m=>!hide(m)),water:[]}:s);if(Object.values(r.notes).some(n=>n==='missing'||n==='face'))missing.push(r.notes)}
   if(missing.length)throw fail('missing',missing.some(n=>Object.values(n).includes('missing'))?'Falta una imagen añadida. Vuelve a insertarla.':'Falta una de las fuentes de este documento. Vuelve a añadirla o elige otra.');compose.finish();const heads=specs.get(list.find(p=>specs.get(p.src).story)?.src)?.story;const titles=heads?compose.paginate(heads).heads:[];
   if(secret){
    // Formularios y notas pasan a ser contenido normal para que la censura también los alcance.
    doc.bake();
    list.forEach(({src,rot},index)=>{
     const marks=specs.get(src).marks.filter(hide);if(!marks.length)return;const quads=marks.flatMap(m=>m.quads),d=dims(src),r=redactPage(doc,src,quads,{raster:edits.raster});words.push(...r.texts);if(r.vector)vectors.push(index);
     for(const q of quads){const [x0,y0,x1,y1]=quadRect(q);areas.push({page:index,rect:rectOf([toView([x0,y0],d,rot),toView([x1,y1],d,rot)])})}
    });
    compose=new Composer(doc,this.#asset,{final:true});for(const {src} of list){const {water}=specs.get(src);if(water.length)compose.apply(src,dims(src),{marks:[],erased:[],water})}compose.finish();
   }
   for(const {src,rot} of list)if(rot){const o=doc.findPage(src),r=o.getInheritable('Rotate');o.put('Rotate',((r.isNull()?0:r.asNumber())+rot+360)%360)}
   if(list.length!==doc.countPages()||list.some((p,i)=>p.src!==i))doc.rearrangePages(list.map(p=>p.src));
   bookmarks(doc,titles.map(t=>({...t,page:list.findIndex(p=>specs.get(p.src).story?.part===t.part)})).filter(t=>t.page>=0));
   if(secret||edits.clean)clean(doc,words);
   const now=new Date().toISOString();let info=doc.getTrailer().get('Info');if(!info.isDictionary()){info=doc.addObject({});doc.getTrailer().put('Info',info)}
   info.put('ModDate',doc.newString('D:'+now.slice(0,19).replace(/\D/g,'')+'Z'));info.put('RugalCopiaModificada',doc.newString(now));if(ctx.sha256)info.put('RugalOriginalSHA256',doc.newString(ctx.sha256));if(ctx.copy)info.put('RugalCopia',doc.newString(String(ctx.copy)));
   const seal=list.map(({src},page)=>{const w=specs.get(src).water.find(w=>w.kind==='fractal'&&w.data);return w&&{page,data:w.data,code:!!w.code,opacity:w.opacity}}).find(Boolean);
   const buf=doc.saveToBuffer('garbage,compress'+(ctx.password?`,encrypt=aes-256,user-password=${ctx.password},owner-password=${ctx.password}`:''));
   try{return {data:buf.asUint8Array().slice(),areas,words:[...new Set(words)],vectors,seal}}finally{buf.destroy()}
  }finally{doc.destroy()}
 }
}

function stored(doc){
 const out=new Set();for(let i=1;i<doc.countObjects();i++){let o;try{o=doc.newIndirect(i);if(!o.isStream())continue;o=o.get(SEAL)}catch{continue}if(o.isString())for(const s of o.asString().split(' '))if(isSeal(s))out.add(s)}return [...out];
}
// Separa una marca de opacidad `a` del texto negro que tenga encima o debajo: bajo una letra, el tono
// también dice si hay módulo. Después manda la mayoría de alrededor, que borra el contorno de las letras.
const INK=54;
function lift(g,w,h,stride,a,R){
 const ink=255-(255-INK)*a,top=255*a,gap=Math.max(4,(ink-top)*.2),mid=(255+ink)/2,low=(INK+255)/2*a,W=w+1,dark=new Uint32Array(W*(h+1)),known=new Uint32Array(W*(h+1));
 for(let y=0;y<h;y++){let d=0,k=0;for(let x=0;x<w;x++){const v=g[y*stride+x],on=top>=ink?+(v<(ink+top)/2):v>=ink-gap?+(v<mid):v<=top+gap?+(v<low):2;if(on<2){k++;d+=on}const o=(y+1)*W+x+1;dark[o]=dark[o-W]+d;known[o]=known[o-W]+k}}
 return (_,x,y)=>{
  const l=Math.max(0,x-R),r=Math.min(w,x+R+1),t=Math.max(0,y-R)*W,b=Math.min(h,y+R+1)*W;
  return (dark[b+r]-dark[b+l]-dark[t+r]+dark[t+l])*2>known[b+r]-known[b+l]-known[t+r]+known[t+l]?0:255;
 };
}
// El papel de una foto o un escaneo no es blanco puro: lo lleva a blanco para poder comparar tonos.
function whiten(g){
 const count=new Uint32Array(256);for(const v of g)count[v]++;let paper=255,seen=0;while(paper>128&&(seen+=count[paper])<g.length*.2)paper--;
 if(paper<253){const k=255/paper;for(let i=0;i<g.length;i++)g[i]=Math.min(255,g[i]*k)}
}
// Busca códigos en la página dibujada. Tapa cada uno que encuentra para poder ver el siguiente.
function codes(doc,src,opacity){
 const out=new Set(),page=doc.loadPage(src);
 try{
  const [a,b,c,d]=page.getBounds();
  const plan=opacity?[[1800,[opacity,0]],[2800,[opacity]]]:[[1800,[0,.3,.75,.47,.15]],[2800,[0,.3]]];
  for(const [side,looks] of plan){
   const s=side/Math.max(c-a,d-b),pix=page.toPixmap([s,0,0,s,0,0],mupdf.ColorSpace.DeviceGray,false),w=pix.getWidth(),h=pix.getHeight(),stride=pix.getStride(),g=pix.getPixels().slice();pix.destroy();whiten(g);
   // Cero es la página tal cual; lo demás, la opacidad que se supone a la marca.
   for(const look of looks){
    const f=look?lift(g,w,h,stride,look,side>2000?1:2):v=>v;
    const u=new Uint8ClampedArray(w*h*4);for(let y=0,o=0;y<h;y++)for(let x=0;x<w;x++,o+=4){u[o]=u[o+1]=u[o+2]=f(g[y*stride+x],x,y);u[o+3]=255}
    for(let k=0;k<4;k++){
     const r=jsQR(u,w,h,{inversionAttempts:'dontInvert'});if(!r)break;if(isSeal(r.data))out.add(r.data);
     const l=r.location,xs=[l.topLeftCorner,l.topRightCorner,l.bottomLeftCorner,l.bottomRightCorner],x0=Math.max(0,Math.floor(Math.min(...xs.map(p=>p.x)))),x1=Math.min(w,Math.ceil(Math.max(...xs.map(p=>p.x)))),y0=Math.max(0,Math.floor(Math.min(...xs.map(p=>p.y)))),y1=Math.min(h,Math.ceil(Math.max(...xs.map(p=>p.y))));
     for(let y=y0;y<y1;y++)u.fill(255,(y*w+x0)*4,(y*w+x1)*4);
    }
    if(out.size)return [...out];
   }
  }
  return [];
 }finally{page.destroy()}
}
function hasSignature(doc){
 const seen=new Set();
 const walk=(list,type,depth)=>{
  if(!list.isArray()||depth>20)return false;
  for(let i=0;i<list.length;i++){
   const f=list.get(i);if(f.isIndirect()){const n=f.asIndirect();if(seen.has(n))continue;seen.add(n)}
   if(!f.isDictionary())continue;
   const ft=f.get('FT'),t=ft.isName()?ft.asName():type;
   if(t==='Sig'&&f.get('V').isDictionary())return true;if(walk(f.get('Kids'),t,depth+1))return true;
  }
  return false;
 };
 return walk(doc.getTrailer().get('Root','AcroForm','Fields'),'',0);
}
function outline(doc){
 let left=2000;const walk=(items,depth)=>(items??[]).slice(0,left).map(i=>{left--;return {title:i.title??'',page:i.page??null,items:depth<8?walk(i.down,depth+1):[]}});
 try{return walk(doc.loadOutline(),0)}catch{return []}
}
// Devuelve (página, aplicar) -> número de reemplazos exactos en esa página.
function replacer(doc,r){
 const pageFont=(page,name)=>{const res=page.getInheritable('Resources');return res.isDictionary()?res.get('Font',name):null};
 const content=contentOf;
 const key=(f,src,name)=>f.isIndirect()?'o'+f.asIndirect():src+'/'+name;let used=null;
 // Un subconjunto de fuente solo contiene las letras que el documento ya usa.
 const usedIn=k=>{if(!used){used=new Map();for(let i=0;i<doc.countPages();i++){const page=doc.findPage(i),keys=new Map();usedBytes(content(page),(name,b)=>{if(!keys.has(name)){const f=pageFont(page,name);keys.set(name,f?.isDictionary()?key(f,i,name):null)}const id=keys.get(name);if(id){if(!used.has(id))used.set(id,new Set());used.get(id).add(b)}})}}return used.get(k)??new Set()};
 const plain=/^[\x20-\x26\x28-\x5f\x61-\x7e]*$/.test(r.from+r.to);
 const describe=(page,src,name)=>{
  const f=pageFont(page,name);if(!f?.isDictionary())return null;
  const sub=f.get('Subtype');if(!sub.isName()||!['Type1','TrueType','MMType1'].includes(sub.asName()))return null;
  const enc=f.get('Encoding'),win=e=>e.isName()&&e.asName()==='WinAnsiEncoding';
  const symbolic=()=>{const d=f.get('FontDescriptor');return d.isDictionary()&&d.get('Flags').isNumber()&&(d.get('Flags').asNumber()&4)!==0};
  if(enc.isDictionary()){if(enc.get('Differences').isArray()||!win(enc.get('BaseEncoding')))return null}
  else if(!win(enc)&&(!plain||(enc.isNull()&&symbolic())))return null;
  const widths=f.get('Widths'),first=f.get('FirstChar'),subset=/^[A-Z]{6}\+/.test(f.get('BaseFont').isName()?f.get('BaseFont').asName():''),id=key(f,src,name);
  return {can:b=>{if(widths.isArray()&&first.isNumber()){const i=b-first.asNumber();if(i<0||i>=widths.length||!widths.get(i).asNumber())return false}return !subset||usedIn(id).has(b)}};
 };
 return (src,apply)=>{
  const page=doc.findPage(src),cache=new Map();
  const out=replaceInContent(content(page),name=>{if(name===null)return null;if(!cache.has(name))cache.set(name,describe(page,src,name));return cache.get(name)},r);
  if(apply&&out.exact)page.put('Contents',doc.addStream(Uint8Array.from(out.source,c=>c.charCodeAt(0)),{}));
  return out.exact;
 };
}
function applyReplacement(doc,r,from=0){const run=replacer(doc,r);for(let i=from;i<doc.countPages();i++)run(i,true)}
// Marcadores del PDF con los títulos de un documento largo, detrás de los que ya hubiera.
function bookmarks(doc,list){
 if(!list.length)return;const it=doc.outlineIterator();let deep=false;
 try{
  while(it.item())if(it.next()!==0)break;
  for(const {title,level,page} of list){
   const sub=level>1;if(sub&&!deep&&it.prev()===0){it.down();deep=true}else if(!sub&&deep){it.up();it.next();deep=false}
   it.insert({title,uri:'#page='+(page+1),open:true});
  }
 }finally{it.destroy()}
}
