// Modo Redactar: un texto seguido que se reparte solo entre sus páginas.
// Se escribe en una hoja continua; el motor dice dónde empieza cada página.
import {h,btn,plural,toast} from './ui.mjs';
import {num,seg,section,pick,field,check,row,track} from './controls.mjs';
import {RichEditor,drawText} from './rich.mjs';
import {parasOf,stylesOf,styleProps,styleAll,matches,swap,CHAR,LOOSE} from './richtext.mjs';
import {newTable,blank,setCell,fillCells,tableOp,cellLook,scaleCols} from './table.mjs';
import {fromCells} from './paste.mjs';
import {storyBody,storyPages,fitStory,frameOf,resizeStory} from './edits.mjs';
import {letters,aligns,lists,stylePick,styleTools,tableTools} from './formatbar.mjs';
import {paragraph,tableProps} from './properties.mjs';
import {UNITS} from './rulers.mjs';
import {PAPER} from './pages.mjs';
export const FIELD=/\[\p{Lu}[^[\]\n]{1,120}\]/gu;
const PX=96/72,GAP=18,WAIT=250,NARROW=600,DATA=[['{pagina}','Página'],['{total}','Total'],['{fecha}','Fecha'],['{archivo}','Archivo'],['{folio}','Folio']];
export const newStory=({w,h})=>({text:'',w,h,margin:[72,72,72,72],pages:[],header:{text:'',align:'left'},footer:{text:'',align:'center'},bare:false});
const words=t=>t.match(/[\p{L}\p{N}]+(?:['’.,-][\p{L}\p{N}]+)*/gu)?.length??0,near=(a,b)=>Math.abs(a-b)<1;

export class Writer{
 rich=null;cell=null;pic=null;info=null;page=0;zoom=1;query='';into='';#mode='auto';#doc=null;#styles;#timer;#run=0;#urls=new Map();#sheet;#lines;#pending=null;#last='';#still=false;#asked='';
 // paginate(texto): reparto en páginas, hecho por el motor. asset(id): imagen guardada.
 constructor(host,app,{paginate,asset}){
  Object.assign(this,{host,app,paginate,asset});host.addEventListener('scroll',()=>this.#where(),{passive:true});new ResizeObserver(()=>{if(this.rich&&this.#mode!=='fixed')this.fit(this.#mode)}).observe(host);
  for(const t of ['focusin','focusout'])host.addEventListener(t,()=>setTimeout(()=>app.changed()));
 }
 get story(){return this.app.now().story}
 get focused(){return !!this.rich&&this.host.contains(document.activeElement)&&document.activeElement.isContentEditable}
 get mode(){return this.#mode}
 #css=f=>this.app.fontCss(f);
 // --- Abrir y cerrar ---
 open(){
  this.close();const {app}=this,s=this.story;if(!s){this.host.replaceChildren(this.#start());return}
  this.#doc=app.doc;this.#styles=stylesOf(app.now());this.source=app.now().styles;const {text,runs,pars}=s;
  const rich=this.rich=new RichEditor({model:{text,runs,pars},css:this.#css,label:'Documento',hint:'Empieza a escribir',rich:true,sticky:true,history:false,look:p=>({...styleProps(this.#styles[p.style]??this.#styles.body),...p}),
   next:({style,...p})=>this.#styles[style]?.keep?p:{...p,...(style&&{style})},block:(b,i)=>this.#block(b,i),onchange:(m,fresh)=>this.#change(m,fresh),onselect:()=>{if(document.activeElement===rich.el)this.#leave();app.changed()}});
  rich.table=rows=>newTable(rows,{w:frameOf(this.story).w});rich.onundo=d=>d<0?app.undo():app.redo();rich.onput=r=>{if(r.collapsed)this.#reveal(r)};
  rich.onpaste=d=>{const files=[...d.files].filter(f=>/^image\//.test(f.type));if(files.length){this.addImages(files);return true}const rows=!d.getData('text/html')&&fromCells(d.getData('text/plain'));if(rows)rich.addBlock(rich.table(rows));return !!rows};
  this.#lines=h('div',{class:'page-lines','aria-hidden':'true'});this.#sheet=h('div',{class:'sheet'},rich.el,this.#lines);this.#sheet.addEventListener('mousedown',e=>{if(e.target===this.#sheet){e.preventDefault();this.#leave();rich.end();rich.focus()}});this.#sheet.addEventListener('click',()=>this.#field());this.host.replaceChildren(this.#sheet);
  this.host.scrollTop=0;this.fit(this.#mode==='fixed'?'auto':this.#mode);if(this.info)this.#mark();this.later(0);if(matchMedia('(pointer:fine)').matches)rich.focus();
 }
 // En una plantilla, tocar un dato entre corchetes lo elige entero para escribir encima.
 #field(){const rich=this.cell?.rich??this.rich;rich.read();const [a,b]=rich.range;if(!this.story?.fields||a!==b||document.activeElement!==rich.el)return;for(const m of rich.text.matchAll(FIELD))if(a>m.index&&a<m.index+m[0].length)rich.select(m.index,m.index+m[0].length)}
 #start(){
  const {app}=this,ok=app.can('edit');return h('div',{class:'home'},h('h1',{},'Añade páginas de texto'),h('p',{},ok?'Escribe un texto largo y se repartirá solo en páginas nuevas, detrás de las que ya tiene este PDF.':'El propietario de este PDF no permite añadir páginas.'),btn('Empezar a escribir','write',{text:true,class:'main big',disabled:!ok,onclick:()=>this.begin()}));
 }
 #starting=null;
 // Pulsar dos veces seguidas no añade dos textos.
 begin(){
  const {app}=this,{doc}=app;if(this.#starting===doc||app.now().story)return;this.#starting=doc;const e=app.now(),d=app.dims(e.pages.at(-1).src),size=d.w>300&&d.h>300?{w:d.w,h:d.h}:{w:612,h:792};app.fontsFor({...e,story:newStory(size)}).then(()=>{if(app.doc!==doc||app.now().story)return;app.commit(fitStory({...app.now(),story:newStory(size)},app.doc.info.pages.length,1));this.open();app.changed()}).finally(()=>{if(this.#starting===doc)this.#starting=null});
 }
 close(){this.#leave();this.rich?.destroy();this.rich=null;this.#doc=null;this.#pending=null;this.host.replaceChildren();for(const u of this.#urls.values())u.then(x=>x&&URL.revokeObjectURL(x));this.#urls.clear()}
 forget(){this.close();this.info=null;this.page=0;this.#asked='';clearTimeout(this.#timer);this.#run++}
 // --- Cambios que llegan de fuera: deshacer, estilos, márgenes ---
 sync(){
  const {app,rich}=this,e=app.now(),s=e.story;if(app.mode==='write'&&!!s!==!!rich){this.open();return}if(!rich)return;if(this.#doc!==app.doc){this.open();return}
  const m=rich.model,fresh=this.source!==e.styles;if(fresh){this.source=e.styles;this.#styles=stylesOf(e)}
  if(s.text!==m.text||s.runs!==m.runs||s.pars!==m.pars){let a=0;const n=Math.min(m.text.length,s.text.length);while(a<n&&m.text[a]===s.text[a])a++;let b=0;while(b<n-a&&m.text.at(-1-b)===s.text.at(-1-b))b++;const moved=s.text!==m.text;rich.set({text:s.text,runs:s.runs,pars:s.pars});if(moved)rich.select(s.text.length-b);this.#again()}else if(fresh)rich.set(m);
  this.#size();
 }
 // Si la celda o la imagen elegida se volvió a dibujar, se recupera.
 #again(){const c=this.cell;if(c&&!c.rich.el.isConnected){c.rich.destroy();this.cell=null;const t=this.block(c.i);if(t?.type==='table'&&t.rows[c.r]?.[c.c]!==undefined)this.openCell(c.i,c.r,c.c)}if(this.pic!==null&&this.block(this.pic)?.type!=='image')this.pic=null}
 #change(m,fresh){
  const {app}=this,e=app.now();if(fresh&&!this.#still)app.doc.history.seal();app.commit({...e,story:{...e.story,text:m.text,runs:m.runs,pars:m.pars}},'redactar');
 }
 // Cambia datos del documento: márgenes, encabezado y pie.
 set(patch,key){const e=this.app.now();this.app.commit({...e,story:{...e.story,...patch}},key)}
 seal(){this.#last='';const p=this.#pending;if(p){this.#pending=null;this.rich?.style(p)}}
 // --- Reparto en páginas ---
 later(wait=WAIT){clearTimeout(this.#timer);this.#timer=setTimeout(()=>this.plan().catch(x=>this.app.fail(x)),wait)}
 // Pide el reparto solo si cambió algo que lo afecte.
 stale(){const e=this.app.now();if(!e.story)return;const key=JSON.stringify([e.styles,storyPages(e)]);if(e.story!==this.planned||key!==this.#asked)this.later()}
 async plan(){
  clearTimeout(this.#timer);const {app}=this,doc=app.doc,e=doc?.status==='ready'&&app.now();if(!e?.story)return null;const run=++this.#run,r=await this.paginate(storyBody(e));
  if(app.doc!==doc||run!==this.#run)return null;const now=app.now();if(!now.story)return null;this.info=r;const next=fitStory(now,doc.info.pages.length,r.count);if(now.story===e.story){this.planned=next.story;this.#asked=JSON.stringify([next.styles,storyPages(next)])}
  if(next!==now)app.amend(next);else app.redraw();if(this.rich)this.#mark();app.changed();return r;
 }
 // Señala en la hoja dónde empieza cada página.
 #mark(){
  const top=this.#sheet.getBoundingClientRect(),n=this.info?.pages??[],end=this.rich.el.getBoundingClientRect().bottom;this.#lines.replaceChildren(...n.slice(1).map((p,i)=>{const b=p&&this.rich.spot(p.par,p.at,p.row);return h('div',{class:'page-line','data-n':'Página '+(i+2),css:{top:(b?b.top:end)-top.top+'px'}})}));this.#where();
 }
 #where(){if(!this.rich)return;const s=this.host.getBoundingClientRect(),mid=s.top+s.height*.4,n=[...this.#lines.children].filter(l=>l.getBoundingClientRect().top<mid).length;if(n!==this.page){this.page=n;this.app.placed()}}
 // Página del documento que se está viendo.
 get current(){const e=this.app.now(),src=storyPages(e)[this.page];return e.pages.findIndex(p=>p.src===src)}
 // Lleva a una página. Devuelve false si no es de este texto.
 go(src){const i=storyPages(this.app.now()).indexOf(src),p=this.info?.pages[i];if(i<0||!this.rich)return false;const b=i&&p?this.rich.spot(p.par,p.at,p.row):this.#sheet.getBoundingClientRect();this.host.scrollTop+=b.top-this.host.getBoundingClientRect().top-GAP;return true}
 #reveal(r){const s=this.host.getBoundingClientRect();let b=r.getBoundingClientRect();if(!b.height){const n=r.startContainer;b=(n.nodeType===1?n.children[r.startOffset]??n:n.parentElement).getBoundingClientRect()}if(b.bottom>s.bottom-20)this.host.scrollTop+=b.bottom-s.bottom+70;else if(b.top<s.top+8)this.host.scrollTop-=s.top-b.top+50}
 // --- Tamaño en pantalla ---
 fit(mode){const s=this.story,{clientWidth:cw,clientHeight:ch}=this.host;if(!s||!cw)return;const w=(cw-2*GAP)/(s.w*PX);this.setZoom(cw<NARROW?1:mode==='page'?Math.min(w,(ch-2*GAP)/(s.h*PX)):mode==='width'?w:Math.min(w,1.25));this.#mode=mode}
 setZoom(z){const at=this.host.scrollTop/(this.host.scrollHeight||1);this.zoom=Math.max(.3,Math.min(4,z));this.#mode='fixed';this.#size();this.host.scrollTop=at*this.host.scrollHeight;this.app.placed()}
 #size(){
  const s=this.story;if(!s||!this.#sheet)return;const k=this.zoom*PX,narrow=this.host.clientWidth<NARROW,key=JSON.stringify([k,narrow,s.w,s.h,s.margin]);if(this.#sheet.dataset.key===key)return;this.#sheet.dataset.key=key;
  // En el teléfono se escribe a todo el ancho y con letra legible; la página real se ve abajo y al exportar.
  this.host.style.setProperty('--s',k);this.#sheet.classList.toggle('flow',narrow);Object.assign(this.#sheet.style,narrow?{width:'',minHeight:'',padding:''}:{width:s.w*k+'px',minHeight:s.h*k+'px',padding:s.margin.map(v=>v*k+'px').join(' ')});if(this.info)this.#mark();
 }
 // --- Bloques: saltos, imágenes y tablas ---
 block(i){return this.rich?.model.pars?.[i]?.block}
 // El espacio de detrás es el del estilo de texto, como en el PDF.
 #block(b,i){const el=this.#draw(b,i),{before,after}=styleProps(this.#styles.body);el.style.marginBlock=`calc(var(--s)*${before??0}px) calc(var(--s)*${after??0}px)`;return el}
 #draw(b,i){
  if(b.type==='break')return h('div',{class:'page-break'},h('span',{},'Salto de página'),btn('Quitar el salto de página','close',{onclick:()=>this.rich.dropBlock(i)}));
  if(b.type==='table')return this.#table(b,i);
  const img=h('img',{alt:'Imagen',draggable:'false',css:{width:`calc(var(--s)*${Math.min(b.w,frameOf(this.story).w)}px)`}});this.#url(b.asset).then(u=>{if(u)img.src=u;else img.alt='No se encuentra la imagen'});img.addEventListener('load',()=>{if(this.info&&this.rich)this.#mark()});
  return h('div',{class:'figure'+(this.pic===i?' on':''),css:{'text-align':b.align??'center'},onclick:()=>this.pickImage(i)},img);
 }
 #url(id){if(!this.#urls.has(id))this.#urls.set(id,Promise.resolve(this.asset(id)).then(b=>b?URL.createObjectURL(b):null,()=>null));return this.#urls.get(id)}
 #table(t,i){
  const pad=t.pad??5,box=h('div',{class:'grid-table lines-'+(t.lines??'rows'),css:{'--edge':t.border??'#c9ccd4','--lw':Math.max(1,(t.lineWidth??.6)*this.zoom*PX)+'px','grid-template-columns':t.cols.map(c=>`minmax(0,${c}fr)`).join(' ')}});
  t.rows.forEach((x,r)=>t.cols.forEach((_,c)=>{const {base,back}=cellLook(t,r,c);box.append(h('div',{class:'cell','data-row':r,'data-col':c,css:{background:back??'transparent',padding:`calc(var(--s)*${pad*.8}px) calc(var(--s)*${pad}px)`},onclick:()=>{const c0=this.cell;if(!(c0&&c0.i===i&&c0.r===r&&c0.c===c))this.openCell(i,r,c)}},drawText(base,this.#css)))}));return box;
 }
 #cellEl({i,r,c}){return this.rich.el.children[i]?.querySelector(`.cell[data-row="${r}"][data-col="${c}"]`)}
 openCell(i,r,c){
  this.#leave();const el=this.#cellEl({i,r,c}),t=this.block(i);if(!el||t?.type!=='table')return;
  const rich=new RichEditor({model:cellLook(t,r,c).base,css:this.#css,label:`Celda, fila ${r+1}, columna ${c+1}`,history:false,onselect:p=>{if(p)this.restyle(p);else this.app.changed()},onchange:({text,runs,pars},fresh)=>this.rich.keepBlock(i,setCell(this.block(i),r,c,{text,runs,pars}),fresh),
   onkey:e=>{if(e.key==='Tab'){this.nextCell(e.shiftKey?-1:1);return true}if(e.key==='Escape'){this.after(i);return true}return false}});
  rich.onundo=d=>d<0?this.app.undo():this.app.redo();rich.onput=x=>{if(x.collapsed)this.#reveal(x)};rich.onpaste=d=>{const rows=fromCells(d.getData('text/plain'));if(rows){this.#leave();this.rich.setBlock(i,fillCells(this.block(i),r,c,rows));this.openCell(i,r,c)}return !!rows};
  el.replaceChildren(rich.el);el.classList.add('on');this.cell={i,r,c,rich};rich.end();rich.focus();this.app.changed();
 }
 // Deja la celda o la imagen elegida.
 #leave(){
  const c=this.cell;this.cell=null;if(c){const el=c.rich.el.isConnected&&c.rich.el.closest('.cell');c.rich.destroy();const t=this.block(c.i);if(el&&t?.rows){el.classList.remove('on');el.replaceChildren(...drawText(cellLook(t,c.r,c.c).base,this.#css))}}
  if(this.pic!==null){this.rich?.el.children[this.pic]?.firstChild?.classList.remove('on');this.pic=null}
 }
 // Sigue escribiendo en el párrafo que hay detrás de un bloque.
 after(i){this.#leave();const p=parasOf(this.rich.model)[i+1];if(p)this.rich.select(p.from);this.rich.focus();this.app.changed()}
 nextCell(d=1){
  const {i,r,c}=this.cell,t=this.block(i),w=t.cols.length,n=r*w+c+d;if(n<0)return;if(n>=t.rows.length*w){this.table('row',[t.rows.length-1,w-1],0);return}this.openCell(i,Math.floor(n/w),n%w);
 }
 table(op,at,col){const {i,r,c}=this.cell??{};if(i===undefined)return;const x=tableOp(this.block(i),op,at??[r,c]);if(!x)return;this.#leave();this.rich.setBlock(i,x.table);this.openCell(i,x.cell[0],col??x.cell[1])}
 dropTable(){const i=this.cell?.i;if(i===undefined)return;this.#leave();this.rich.dropBlock(i);this.rich.focus()}
 addTable(){this.#leave();this.rich.addBlock(newTable(blank(3,3),{w:frameOf(this.story).w}));const i=parasOf(this.rich.model).findIndex(p=>p.from>=this.rich.range[0])-1;this.openCell(i,0,0)}
 addBreak(){this.#leave();this.rich.addBlock({type:'break'});this.rich.focus()}
 async addImages(files){
  const doc=this.app.doc,list=files?.length?await this.app.images(files):[];if(this.app.doc!==doc||!this.rich)return;const f=frameOf(this.story);
  for(const r of list){const k=Math.min(.75,f.w/r.w,f.h*.6/r.h);this.rich.addBlock({type:'image',asset:r.id,w:r.w*k,h:r.h*k,align:'center'})}if(matchMedia('(pointer:fine)').matches)this.rich.focus();
 }
 pickImage(i){this.#leave();this.pic=i;this.rich.el.children[i]?.firstChild?.classList.add('on');document.activeElement?.blur();this.app.changed()}
 #image(patch){const i=this.pic;this.rich.setBlock(i,{...this.block(i),...patch})}
 // --- Formato ---
 subject(){
  if(!this.rich)return null;if(this.cell)return {type:'cell',...this.cell.rich.props};if(this.pic!==null)return {...this.block(this.pic),type:'figure'};return {type:'story',...this.rich.caret,...this.#pending};
 }
 restyle({own:_,...p}){
  const c=this.cell,rich=c?.rich??this.rich,keys=Object.keys(p);if(!rich||this.pic!==null||!keys.length)return;const typing=document.activeElement?.tagName==='INPUT',[a,b]=rich.range,chars=keys.every(k=>CHAR.includes(k));
  // Mientras se mueve un control, todo es un solo paso de deshacer.
  const id=keys.join();this.#still=typing&&id===this.#last;this.#last=id;
  if(c){if(a!==b&&chars)rich.style(p);else{const t=this.block(c.i),n=setCell(t,c.r,c.c,styleAll(t.rows[c.r][c.c]??{text:''},p));this.rich.keepBlock(c.i,n,true);rich.set(cellLook(n,c.r,c.c).base)}}
  else if(!chars)rich.para(p);else if(a===b&&typing)this.#pending={...this.#pending,...p};else rich.style(p);
  this.#still=false;if(!typing&&document.activeElement!==rich.el)rich.focus();this.app.changed();
 }
 wear(id){if(!this.rich||this.cell||this.pic!==null)return;this.rich.named({style:!id||id==='body'?undefined:id,leading:undefined,before:undefined,after:undefined,indent:undefined,first:undefined},LOOSE);this.rich.focus()}
 // --- Buscar y reemplazar en este texto ---
 count(){return this.query?matches(this.rich.model.text,this.query).length+this.#cells().reduce((s,[,,,x])=>s+matches(x.text,this.query).length,0):0}
 #cells(){return (this.rich?.model.pars??[]).flatMap((p,i)=>p?.block?.type==='table'?p.block.rows.flatMap((x,r)=>x.map((y,c)=>[i,r,c,y??{text:''}])):[])}
 find(){
  const at=matches(this.rich.model.text,this.query),from=this.rich.range[1],i=at.find(x=>x>=from)??at[0];if(i===undefined){toast(this.count()?'Solo aparece dentro de tablas.':'No aparece en este texto.');return}
  this.#leave();this.rich.select(i,i+this.query.length);this.rich.focus();const b=getSelection().getRangeAt(0).getBoundingClientRect(),s=this.host.getBoundingClientRect();if(b.top<s.top+20||b.bottom>s.bottom-20)this.host.scrollTop+=b.top-s.top-s.height*.35;
 }
 replaceAll(){
  const n=this.count();if(!n){toast('No aparece en este texto.');return}this.#leave();let m=swap(this.rich.model,this.query,this.into);
  const pars=m.pars?.map(p=>p?.block?.type==='table'?{...p,block:{...p.block,rows:p.block.rows.map(x=>x.map(y=>y?.text?swap(y,this.query,this.into):y))}}:p);if(pars)m={...m,pars};this.app.doc.history.seal();this.set({text:m.text,runs:m.runs,pars:m.pars});toast(plural(n,'cambio hecho.','cambios hechos.'));
 }
 // --- Barra y paneles ---
 key(){return [!!this.rich,this.pic,this.cell?.i??null,this.app.fonts.own.length,Object.values(stylesOf(this.app.now())).map(s=>s.name),this.focused&&matchMedia('(pointer:coarse)').matches]}
 options(){
  const {app}=this;if(!this.rich)return [];const gap=h('span',{class:'grow'}),done=this.focused&&matchMedia('(pointer:coarse)').matches&&btn('Listo','check',{text:true,class:'main sticky',onclick:()=>document.activeElement.blur()});
  if(this.pic!==null)return [this.#place(),this.#width(true),gap,btn('Quitar imagen','trash',{text:true,onclick:()=>{const i=this.pic;this.#leave();this.rich.dropBlock(i);app.changed()}})];
  if(this.cell)return [letters(app),aligns(app),tableTools(o=>this.table(o)),btn('Celda siguiente','after',{text:true,onclick:()=>this.nextCell()}),gap,btn('Quitar tabla','trash',{text:true,onclick:()=>this.dropTable()}),done];
  return [stylePick(app,null),letters(app),aligns(app),lists(app),gap,btn('Insertar imagen','image',{onclick:async()=>this.addImages(await app.choose('image/*,.tif,.tiff',true))}),btn('Insertar tabla','table',{onclick:()=>this.addTable()}),btn('Insertar salto de página','pagebreak',{onclick:()=>this.addBreak()}),done];
 }
 #place(){return seg('Posición de la imagen',[['left','Imagen a la izquierda','aleft'],['center','Imagen en el centro','acenter'],['right','Imagen a la derecha','aright']],{get:()=>this.block(this.pic)?.align??'center',set:v=>this.#image({align:v})})}
 #width(bare){const u=UNITS[this.app.unit];return num('Ancho de la imagen',{unit:this.app.unit,min:.2,step:this.app.unit==='in'?.1:1,bare,tag:bare&&'Ancho',end:()=>this.app.seal(),get:()=>(this.block(this.pic)?.w??0)/u,set:v=>{const b=this.block(this.pic),w=Math.min(frameOf(this.story).w,Math.max(10,v*u));if(b)this.#image({w,h:b.h*w/b.w})}})}
 formatKey(){const t=this.cell&&this.block(this.cell.i);return [this.key(),this.cell?.r??null,this.cell?.c??null,t?.head,t?.lines,t?.cols.length,this.app.unit]}
 format(){
  const {app}=this;if(!this.rich)return h('p',{class:'mu'},'Este documento todavía no tiene páginas de texto.');if(this.pic!==null)return section('Imagen',this.#place(),this.#width());
  if(!this.cell)return [section('Estilo',styleTools(app)),paragraph(app)];
  const {i,r,c}=this.cell,now=()=>this.block(i),total=t=>t.cols.reduce((a,b)=>a+b,0),set=p=>{this.#still=document.activeElement?.tagName==='INPUT'&&this.#last===Object.keys(p).join();this.#last=Object.keys(p).join();this.#leave();this.rich.setBlock(i,{...now(),...p});this.#still=false;this.#resume(i,r,c)};
  return [section('Columna',h('div',{class:'pair'},num('Ancho de la columna',{unit:'%',min:4,max:96,end:()=>app.seal(),get:()=>{const t=now();return t?.cols?t.cols[c]/total(t)*100:0},set:v=>{const t=now(),all=total(t),w=v/100*all,k=(all-w)/(all-t.cols[c]||1);if(t.cols.length>1)set({cols:t.cols.map((x,j)=>j===c?w:x*k)})}}))),tableProps(app,{now,set,end:()=>app.seal(),at:[r,c],op:o=>this.table(o)})];
 }
 // Vuelve a la celda sin quitar el foco del control que se está usando.
 #resume(i,r,c){const f=document.activeElement,keep=f&&f!==document.body&&!this.host.contains(f);this.openCell(i,r,c);if(keep&&f.isConnected)f.focus({preventScroll:true})}
 docKey(){const e=this.app.now(),i=this.info;return [!!this.rich,e.story&&[e.story.w,e.story.h],this.app.unit,i&&[i.count,i.heads.map(x=>[x.title,x.level,x.part]),i.missing]]}
 document(){
  const {app}=this,s=this.story;if(!s||!this.rich)return h('p',{class:'mu'},'Este documento todavía no tiene páginas de texto.');const u=UNITS[app.unit],end=()=>app.seal(),i=this.info,now=()=>this.story??s;
  const margin=(k,n)=>num(n,{unit:app.unit,min:0,step:app.unit==='in'?.05:1,end,get:()=>now().margin[k]/u,set:v=>{const m=[...now().margin];m[k]=v*u;const f=frameOf({...now(),margin:m});if(f.w>=72&&f.h>=72)this.set({margin:m},'margen-'+k)}});
  const land=s.w>s.h,kind=Object.entries(PAPER).find(([,[,w,hh]])=>near(w,Math.min(s.w,s.h))&&near(hh,Math.max(s.w,s.h)))?.[0]??'',size=(k,l)=>{const [,w,hh]=PAPER[k]??[0,Math.min(s.w,s.h),Math.max(s.w,s.h)];app.commit(resizeStory(app.now(),app.doc.info.pages.length,l?hh:w,l?w:hh))};
  const line=(k,n)=>{const f=field(n,{end,get:()=>now()[k]?.text??'',set:v=>this.set({[k]:{...now()[k],text:v}},k)}),box=f.querySelector('input');return [f,h('div',{class:'chips'},DATA.map(([t,l])=>h('button',{type:'button',class:'chip','aria-label':`Añadir ${l.toLowerCase()} al ${n.toLowerCase()}`,onclick:()=>{const v=box.value;box.value=v+(v&&!v.endsWith(' ')?' ':'')+t;this.set({[k]:{...now()[k],text:box.value}},k);end()}},l))),seg('Posición del '+n.toLowerCase(),[['left','A la izquierda','aleft'],['center','En el centro','acenter'],['right','A la derecha','aright']].map(([v,t,ic])=>[v,`${n}: ${t.toLowerCase()}`,ic]),{get:()=>now()[k]?.align??'center',set:v=>{this.set({[k]:{...now()[k],align:v}});end()}})]};
  const q=h('input',{type:'text',id:'story-find','aria-label':'Buscar en el texto',placeholder:'Buscar',value:this.query,autocomplete:'off',oninput:()=>{this.query=q.value;app.changed()},onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();this.find()}}}),to=h('input',{type:'text','aria-label':'Reemplazar por',placeholder:'Reemplazar por',value:this.into,autocomplete:'off',oninput:()=>{this.into=to.value}});
  return [
   i?.missing.length>0&&h('div',{class:'note bad'},`El PDF no puede mostrar ${i.missing.length>1?'estos caracteres':'este carácter'}: ${i.missing.join(' ')}`,btn('Quitarlos',null,{text:true,onclick:()=>this.dropMissing()})),
   section('Documento',this.#facts()),
   section('Página',h('div',{class:'pair'},pick('Tamaño',[...(kind?[]:[['','Otro']]),...Object.entries(PAPER).map(([k,[n]])=>[k,n])],{get:()=>kind,set:v=>size(v,land)}),pick('Orientación',[['v','Vertical'],['h','Horizontal']],{get:()=>land?'h':'v',set:v=>size(kind,v==='h')}),margin(0,'Margen superior'),margin(2,'Margen inferior'),margin(3,'Margen izquierdo'),margin(1,'Margen derecho'))),
   section('Encabezado y pie',line('header','Encabezado'),line('footer','Pie'),check('No mostrarlos en la primera página',{get:()=>now().bare,set:v=>this.set({bare:v})})),
   section('Títulos',i?.heads.length?h('ul',{class:'list'},i.heads.map(x=>h('li',{class:x.level>1?'sub':''},row(x.title,{small:'Pág. '+(app.now().pages.findIndex(p=>p.src===storyPages(app.now())[x.part])+1),onclick:()=>this.goTitle(x)})))):null,h('p',{class:'mu small'},i?.heads.length?'También serán los marcadores del PDF.':'Usa el estilo «Título de sección» y aparecerán aquí y como marcadores del PDF.')),
   section('Buscar y reemplazar',q,to,h('div',{class:'line'},btn('Siguiente',null,{text:true,onclick:()=>this.find()}),btn('Reemplazar todo',null,{text:true,onclick:()=>this.replaceAll()}))),
  ];
 }
 #facts(){const p=h('p',{class:'mu',role:'status'});return track(p,()=>{const s=this.app.doc?.status==='ready'&&this.story;if(!s)return;const n=storyPages(this.app.now()).length;p.textContent=`${plural(n,'página','páginas')} y ${plural(words(s.text)+this.#cells().reduce((a,[,,,x])=>a+words(x.text),0),'palabra','palabras')}.`})}
 goTitle(x){const all=parasOf(this.rich.model),k=all.findIndex(p=>p.text.trim()===x.title&&this.info.starts[all.indexOf(p)]===x.part);if(k<0)return;this.rich.select(all[k].from);const b=this.rich.spot(k);this.host.scrollTop+=b.top-this.host.getBoundingClientRect().top-GAP;if(matchMedia('(pointer:fine)').matches)this.rich.focus()}
 dropMissing(){const gone=new Set(this.info?.missing);this.#leave();const m=this.rich.model;this.rich.drop(gone);const p=this.rich.model.pars;if(this.#cells().some(([,,,x])=>[...x.text].some(c=>gone.has(c))))this.set({...this.rich.model,pars:p.map(q=>q?.block?.type==='table'?{...q,block:{...q.block,rows:q.block.rows.map(r=>r.map(y=>{if(!y)return y;for(const c of gone)y=swap(y,c,'',true);return y}))}}:q)});return m}
}
