import {$,h,btn,icon,toast,dialog,download,plural} from './ui.mjs';
import {newEdits,complete,changed,pageSpec,storyPages,NOTES,History,rotate,removePages} from './edits.mjs';
import {Writer} from './write.mjs';
import {unfilled} from './templates.mjs';
import {Engine,RenderQueue} from './engines.mjs';
import {Store,oldDocuments,takeTurn} from './store.mjs';
import {Viewer,Thumbs,dimsOf} from './viewer.mjs';
import {Marks,COLORS} from './marks.mjs';
import {OBJECTS,norm} from './objects.mjs';
import {size,toPage} from './geometry.mjs';
import {readImage,assetIds,hexHash} from './assets.mjs';
import {describe,Log} from './log.mjs';
import {marksPanel,outlinePanel,Search,statementPanel} from './panels.mjs';
import {options,optionsKey,propsPanel,propsKey,layersPanel,layersKey,layerName} from './properties.mjs';
import {Rulers} from './rulers.mjs';
import {cellLook} from './table.mjs';
import {fromCells} from './paste.mjs';
import {waterPanel,waterKey,fresh} from './water.mjs';
import {evidencePanel,evidenceKey} from './evidence.mjs';
import {Pages,choose} from './pages.mjs';
import {Copies} from './copies.mjs';
import {Seals,secretMarks} from './reader.mjs';
import {sync} from './controls.mjs';
import {Fonts} from './fonts.mjs';
import {common,fontsIn,stylesOf,styleProps,setStyle,CHAR,PARA} from './richtext.mjs';
import {csv} from './statement.mjs';
export const VERSION='1.2.0';
const SOURCE='https://github.com/parkingconceptsinc/Pdf-Editor',IMAGES='image/*,.tif,.tiff';
// En el teléfono, el nombre largo no cabe y se usa el segundo.
const MODES=[['review','Revisar','marks'],['edit','Editar','type'],['write','Redactar','write'],['pages','Páginas','pages'],['water','Marca de agua','stamp','Agua'],['evidence','Evidencia','shield'],['statement','Conciliar','table']];
const TOOLS={
 review:[['move','Mover','move','V'],['note','Nota','note','N'],['highlight','Resaltar','highlight','R'],['ink','Lápiz','ink','L']],
 edit:[['select','Elegir','select','V'],['text','Texto','type','T'],['image','Imagen','image','M'],['table','Tabla','table','B'],['rect','Cuadro','rect','C'],['ellipse','Elipse','ellipse','E'],['line','Línea','line','I'],['arrow','Flecha','arrow','F']],
 evidence:[['move','Mover','move','V'],['redact','Censurar texto','redact','X','Texto'],['area','Censurar zona','area','Z','Zona']],
};
const VIEWS={review:['marks','search','outline'],edit:['props','layers','search'],write:['format','doc'],water:['water'],evidence:['evidence'],statement:['statement']},SAVE_AFTER=400;
const LAYER={review:t=>NOTES.has(t),edit:t=>OBJECTS.has(t),evidence:t=>t==='redact'};
const remember=(k,v)=>{try{if(v===undefined)return localStorage.getItem('rugal-'+k);localStorage.setItem('rugal-'+k,v)}catch{return null}};

const mupdf=new Engine('mupdf'),pdfium=new Engine('pdfium'),queue=new RenderQueue();
const line={color:'#d62839',width:2,opacity:1};
const docs=[],picked=new Set(),styles={note:{color:COLORS.note[0][0],size:12},highlight:{color:COLORS.highlight[0][0]},ink:{color:COLORS.ink[0][0],width:3},text:{font:'sans',size:14,color:'#20222a',opacity:1,leading:1.2},rect:{...line},ellipse:{...line},line:{...line},arrow:{...line},table:{font:'source-sans-3',size:10,color:'#20222a'}};
// Formato que se recuerda para el siguiente objeto del mismo tipo.
const KEEP={text:['font','size','bold','italic','underline','strike','color','opacity','leading','tracking','align'],table:['font','size','color']};
let store=null,mine=true,mode='review',panel='marks',wide=matchMedia('(min-width:760px)').matches,old=[],installer=null,clip=null,dateFormat=remember('fechas')==='DMY'?'DMY':'MDY';
const tools={review:'move',edit:'select',evidence:'move'};

const BARE={marks:[],erased:[],water:[]};
// Lo que se dibuja en una página. El texto que se está escribiendo se ve en su cuadro, no debajo.
const spec=(doc,src)=>{
 if(app.original&&doc===app.doc)return {...BARE,original:true};const s=pageSpec(doc.history.now,src,{name:doc.name,sha256:doc.sha256}),n=app.marks?.editing;
 return n?.mark.type==='text'&&n.mark.page===src&&doc===app.doc?{...s,marks:s.marks.filter(m=>m.id!==n.id)}:s;
};
const state=(doc,src)=>{const e=doc.history.now;return {replacements:app.original?[]:e.replacements,added:e.added,spec:spec(doc,src)}};
const draw=(doc,src,opt,key,priority)=>queue.request(key,priority,()=>{
 if(app.doc!==doc||doc.status!=='ready')return null;
 return doc.info.backup?pdfium.call('render',doc.id,src,opt):mupdf.call('render',doc.id,src,opt,state(doc,src));
});
const viewer=new Viewer({stage:$('stage'),host:$('pages'),draw,spec});
const fonts=new Fonts({send:(id,blob)=>mupdf.asset(id,blob),store:()=>store}),writing=el=>/^(INPUT|TEXTAREA)$/.test(el?.tagName)||!!el?.isContentEditable;
const app={
 fonts,fontCss:id=>fonts.css(id),rulers:remember('reglas')==='1',
 doc:null,viewer,picked,original:false,water:null,templates:[],seeds:[],unit:remember('unidad')??'mm',
 get mode(){return mode},get tool(){return tools[mode]??'move'},
 now:()=>app.doc.history.now,style:t=>styles[t],layer:t=>!!LAYER[mode]?.(t),
 can:(what=mode==='review'?'annotate':'edit')=>!app.original&&!!app.doc?.info?.can[what],
 ask:(method,...args)=>mupdf.call(method,app.doc.id,...args),
 quads:(src,a,b)=>mupdf.call('quads',app.doc.id,src,a,b,app.specs()[src]),missing:(t,m)=>mupdf.call('missingGlyphs',t,m).catch(()=>[]),
 commit(next,key){const {history,log}=app.doc,before=history.now;history.commit(next,key);log.add(describe(before,next),key);edited(key)},
 seal(){app.doc.history.seal();strip.sync();ui()},undo:()=>undo(),
 changed:()=>ui(),setMode:m=>setMode(m),fail:e=>toast(explain(e)),say:t=>toast(t),
 // Lo que se está editando: una marca, o el estilo de la herramienta activa.
 subject(){if(mode==='write')return writer.subject();const {marks}=app,n=marks.editing,t=app.tool;const m=n?marks.mark(n.id)??n.mark:marks.mark();if(m?.type==='text')return {...m,...(n?.rich?n.rich.props:common(m,0,m.text.length))};
  if(m?.type==='table'){const c=n?.cell??marks.cell;return n?.rich?{...m,...n.rich.props}:c?{...m,...cellLook(m,...c).base}:{...m,align:m.aligns?.every(a=>a===m.aligns[0])?m.aligns[0]:null}}
  return m??(styles[t]&&app.can()?{type:t,...styles[t]}:null)},
 restyle(patch){if(mode==='write'){writer.restyle(patch);return}const s=app.subject();if(!s)return;const d=styles[s.type],keep=KEEP[s.type];if(d)for(const k in patch)if(keep?keep.includes(k):!['own','flipX','flipY'].includes(k))d[k]=patch[k];if(app.marks.selected)app.marks.restyle(patch);ui()},
 async fontReady(id){const ok=await fonts.use(id);if(!ok)toast('No se encuentra esa fuente en este dispositivo.');return ok},
 // Estilos con nombre
 async wearStyle(id){
  const s=stylesOf(app.now())[id],m=marks.mark();if(s&&!await app.fontReady(s.font))return;if(mode==='write'){writer.wear(id);return}
  if(m?.type==='text'){if(s)marks.wear(id,s);else marks.restyle({style:undefined})}else if(s)Object.assign(styles.text,styleProps(s),{style:id});else delete styles.text.style;ui();
 },
 // Guarda en un estilo el formato de lo elegido y lo aplica a todo lo que lo usa.
 keepStyle(id,name){
  const s=app.subject(),e=app.now(),next={...stylesOf(e)[id],...(name&&{name})};
  for(const k of [...CHAR,...PARA]){if(['own','list','start','style'].includes(k)||s[k]===null)continue;const v=s[k]??{leading:1.2,align:'left'}[k];if(v===undefined)delete next[k];else next[k]=v}
  // Cambiar el estilo y ponérselo a lo elegido es un solo paso de deshacer.
  marks.finish(true);const {history}=app.doc;app.commit(setStyle(app.now(),id,next));const n=history.depth;app.wearStyle(id).then(()=>{if(history.depth===n+1)history.join();toast(name?'Estilo guardado en este documento.':'Estilo actualizado en todos los textos que lo usan.')});
 },
 async newStyle(){
  if(!app.subject())return;const i=h('input',{type:'text','aria-label':'Nombre del estilo',maxlength:40}),v=await dialog({title:'Guardar como estilo',body:[h('p',{},'Guarda la letra y el párrafo de lo que has elegido, para repetirlos con un toque.'),i],actions:[{label:'Cancelar'},{label:'Guardar',value:'yes',class:'main'}]});if(v&&i.value.trim())app.keepStyle('e-'+crypto.randomUUID().slice(0,8),i.value.trim());
 },
 async renameLayer(m){const i=h('input',{type:'text','aria-label':'Nombre de la capa',value:layerName(m).slice(0,60),maxlength:60});if(await dialog({title:'Cambiar nombre',body:i,actions:[{label:'Cancelar'},{label:'Guardar',value:'yes',class:'main'}]}))marks.update(m.id,{name:i.value.trim()||undefined})},
 setRulers(on){app.rulers=on;remember('reglas',on?'1':'0');ui()},choose,busy:(t,job)=>busy(t,job),
 // Documento largo
 dims:src=>dimsOf(app.doc,src),fontsFor:e=>Promise.all([...fontsIn(e)].map(f=>fonts.use(f))),images:files=>busy('Añadiendo imagen…',()=>pages.images(files)),
 amend(next){const {doc}=app;doc.history.amend(next);redraw();save(doc)},redraw:()=>redraw(),placed(){place();follow()},
 // Tras crear un objeto, queda elegido y listo para ajustarlo.
 done(id){tools[mode]='select';app.marks.select(id);app.marks.refresh();ui()},
 reveal(m){const p=viewer.page(m.page),b=p?.boxes[m.id];viewer.goTo(m.page,b?Math.min(b[1],b[3]):0);app.marks.select(m.id);if(!wide)closePanel()},
 open(p){panel=p;ui()},setUnit(u){app.unit=u;remember('unidad',u);ui()},
 elements(src){const doc=app.doc,s=spec(doc,src),e=doc.history.now,key=JSON.stringify([s.erased,e.replacements,e.added.length]),c=(doc.found??=new Map()).get(src);if(c?.key===key)return c.list;const list=mupdf.call('elements',doc.id,src,{replacements:e.replacements,added:e.added,spec:s});doc.found.set(src,{key,list});list.catch(()=>doc.found.delete(src));return list},
 async extract(src,n){try{const x=await mupdf.call('extract',app.doc.id,src,n,state(app.doc,src));if(!x)return null;const blob=new Blob([x.data],{type:x.type}),id=await hexHash(x.data);await app.addAsset(id,blob);return {...x,id}}catch(e){app.fail(e);return null}},
 // Cambios que alteran el texto de cada página, para buscar en lo que se ve.
 specs(){const e=app.now(),out={};for(const {src} of e.pages){const s=pageSpec(e,src),marks=s.marks.filter(m=>OBJECTS.has(m.type));if(marks.length||s.erased.length||s.story)out[src]={...s,marks,water:[]}}return out},
 async addAsset(id,blob){mupdf.asset(id,blob);if(store)try{await store.addAsset(id,blob)}catch{throw Object.assign(Error('No queda espacio en este dispositivo para guardar el archivo añadido.'),{code:'store'})}},
 async replaceImage(){const id=app.marks.selected,[f]=await choose(IMAGES);if(!f)return;const [r]=await pages.images([f]),m=app.marks.mark(id);if(r&&m)app.marks.update(id,{asset:r.id,h:m.w*r.h/r.w,crop:undefined,warp:undefined})},
 pickPages(srcs){picked.clear();for(const s of srcs)picked.add(s);if(mode!=='pages')viewer.goTo(srcs[0]);ui()},
 // Marcas de agua
 pickWater(id){app.water=id??null;ui()},others:()=>docs.filter(d=>d!==app.doc&&d.status!=='locked'&&d.status!=='error').length,
 sealed:()=>seals.ready,setSealKey:()=>seals.ask(),
 addWater(w){const e=app.now(),n={id:crypto.randomUUID(),...w};app.water=n.id;app.commit({...e,water:[...e.water,n]})},
 async useTemplate(t){await assets(new Set([t.mark.asset].filter(Boolean)));app.addWater(t.mark)},
 async saveTemplate({id,...mark}){
  const i=h('input',{type:'text','aria-label':'Nombre de la plantilla',value:mark.kind==='text'?mark.text.split('\n')[0].slice(0,40):mark.kind==='qr'?'Código QR':mark.kind==='fractal'?'Fractal':'Logo',maxlength:40});
  if(await dialog({title:'Guardar como plantilla',body:i,actions:[{label:'Cancelar'},{label:'Guardar',value:'yes',class:'main'}]})&&i.value.trim())await setTemplates([...app.templates,{id:crypto.randomUUID(),name:i.value.trim(),mark}]);
 },
 dropTemplate:t=>setTemplates(app.templates.filter(x=>x!==t)),
 async waterAll(){
  const mine=app.now().water,list=docs.filter(d=>d!==app.doc);let n=0;const skipped=[];
  await busy('Aplicando a los demás documentos…',async()=>{for(const d of list){try{if(d.status==='idle')await load(d,d.password)}catch(e){d.status=e.code==='password'?'locked':'error';d.error=explain(e)}if(d.status!=='ready'||!d.info.can.edit){skipped.push(d.name);continue}const a=d.history.now,b={...a,water:mine.map(w=>({...w,id:crypto.randomUUID()}))};d.history.commit(b);d.log.add(describe(a,b)||'Aplica las marcas de agua de otro documento');save(d);n++}});
  toast(`${plural(n,'documento actualizado','documentos actualizados')} con estas marcas de agua.${skipped.length?' Sin cambios por estar protegidos: '+skipped.join(', ')+'.':''}`);ui();
 },
 // Evidencia
 async redactAll(q){
  try{const r=await busy('Buscando…',()=>app.ask('search',q,app.now(),app.specs())),have=new Set(app.now().marks.filter(m=>m.type==='redact').map(m=>JSON.stringify([m.page,m.quads]))),list=r.hits.filter(x=>!have.has(JSON.stringify([x.page,x.quads])));
   if(!r.hits.length){toast('No aparece en el texto del documento. Si es un escaneo, marca las zonas a mano.');return 0}
   const e=app.now();if(list.length)app.commit({...e,marks:[...e.marks,...list.map(x=>({id:crypto.randomUUID(),at:Date.now(),type:'redact',page:x.page,quads:x.quads}))]});
   toast(`${plural(list.length,'aparición marcada','apariciones marcadas')} en ${plural(new Set(list.map(x=>x.page)).size,'página','páginas')}.${r.more?' Son las primeras 500: exporta y repite la búsqueda.':''}`);return r.hits.length}catch(e){app.fail(e);return 0}
 },
 exportCase:()=>copies.case(),
 // Documento creado aquí: no hay un original anterior.
 async create(bytes,name,edits=null,to='edit'){const doc=make(name,bytes,await hexHash(bytes));doc.fresh=true;doc.edits=edits;await load(doc);docs.push(doc);doc.dirty=true;flush(doc);await activate(doc);setMode(to)},
};
app.marks=new Marks(viewer,app);app.search=new Search(app);
const marks=app.marks;
const rulers=new Rulers($('view'),app);
const strip=new Thumbs({host:$('thumbs'),draw,spec,name:'t',height:76,onpick(src){if(mode!=='write'){viewer.goTo(src);return}if(!writer.go(src)){setMode('edit');viewer.goTo(src)}}});
const writer=new Writer($('desk'),app,{paginate:body=>mupdf.call('paginate',body),asset:id=>store?.asset(id)});
// Página que se está viendo, también mientras se redacta.
const here=()=>Math.max(0,mode==='write'&&writer.rich?writer.current:viewer.current);
const follow=()=>{if(app.doc?.status==='ready')strip.mark(new Set([app.now().pages[here()]?.src]),true)};
const redraw=()=>{viewer.sync();strip.sync();if(mode==='pages')grid.sync()};
const grid=new Thumbs({host:$('grid'),draw,spec,name:'g',height:190,onmove:(src,to)=>{if(app.can())pages.drop(src,to)},onpick(src,e){
 const order=app.now().pages.map(p=>p.src);
 if(e.shiftKey&&grid.last!==undefined&&order.includes(grid.last)){const [a,b]=[order.indexOf(grid.last),order.indexOf(src)].sort((x,y)=>x-y);order.slice(a,b+1).forEach(s=>picked.add(s))}else{picked.has(src)?picked.delete(src):picked.add(src);grid.last=src}
 ui();
}});
const explain=e=>({crash:'No hay memoria suficiente para esta operación. Cierra otros documentos y vuelve a intentarlo.',permission:e.message,broken:e.message,store:e.message,missing:e.message})[e.code]??'No se pudo completar: '+(e.message||e);
const pages=new Pages(app,{mupdf,busy,explain}),seals=new Seals(app,{busy,explain}),copies=new Copies(app,{mupdf,pdfium,busy,explain,seals,before:checked});
// Envía al motor las imágenes y archivos guardados que necesita un documento.
async function assets(ids){for(const id of ids){const blob=await store?.asset(id).catch(()=>null);if(blob)mupdf.asset(id,blob)}}
async function setTemplates(list){app.templates=list;ui();try{await store.setTemplates(list)}catch{toast('No se pudo guardar la plantilla en este dispositivo.')}}

// --- Guardado ---
function edited(key){
 // Durante un gesto solo se redibuja la página; el resto espera a que termine.
 // Al redactar, las páginas se dibujan cuando el motor termina de repartir el texto.
 const typing=key==='redactar',quick=typing||/^(gesto|dibujo)-/.test(key??'');if(!typing)viewer.sync();if(!quick){strip.sync();if(mode==='pages')grid.sync()}
 const e=app.now(),on=new Set(e.pages.map(p=>p.src));for(const s of picked)if(!on.has(s))picked.delete(s);marks.refresh();if(mode==='write')writer.sync();writer.stale();
 const sk=quick?app.searchKey:searchKey(e);if(app.searchKey!==sk){app.searchKey=sk;app.search.stale()}save(app.doc);ui();
}
const searchKey=e=>JSON.stringify([e.replacements,e.pages,e.erased,e.marks.filter(m=>m.type==='text'||m.type==='table'),e.story]);
function save(doc){doc.dirty=true;clearTimeout(doc.timer);doc.timer=setTimeout(()=>flush(doc),SAVE_AFTER)}
const flush=doc=>doc.job=Promise.resolve(doc.job).then(()=>write(doc));
async function write(doc){
 clearTimeout(doc.timer);if(!doc.dirty||!mine||doc.closed)return;doc.dirty=false;doc.saving=true;const edits=doc.history?.now??doc.edits,log=doc.log?.items??[];ui();
 try{if(!store)throw Error('Este navegador no permite guardar datos.');if(doc.stored)await store.save(doc.id,edits,log);else{await store.add({...doc,edits,log});doc.stored=true}doc.failed=null;doc.log?.seal()}
 catch(e){doc.failed=e?.name==='QuotaExceededError'?'No queda espacio en este dispositivo.':'El navegador no permitió guardar.';doc.dirty=true}
 doc.saving=false;ui();
}
const flushAll=()=>Promise.all(docs.map(flush));
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushAll()});addEventListener('pagehide',flushAll);
addEventListener('beforeunload',e=>{if(mine&&docs.some(d=>d.failed))e.preventDefault()});

// --- Documentos ---
let waiting=0;async function busy(text,job){waiting++;$('busy').textContent=text;$('busy').hidden=false;try{return await job()}finally{if(!--waiting)$('busy').hidden=true}}
async function load(doc,password){
 try{doc.info=await mupdf.open(doc.id,doc.blob,password)}
 catch(e){
  if(e.code!=='invalid')throw e;
  // El segundo motor puede abrir algunos archivos que el principal no reconoce.
  try{doc.info=await pdfium.open(doc.id,doc.blob,password)}catch(e2){if(pdfium.idle)pdfium.stop();throw e2.code==='password'?e2:e}
 }
 const n=doc.info.pages.length,e=doc.edits&&complete(doc.edits,n),ok=e?.pages?.length&&e.pages.every(p=>p.src<n+e.added.length);
 await assets(assetIds(e));if(e)await Promise.all([...fontsIn(e)].map(f=>fonts.use(f)));doc.password=password;doc.history=new History(ok?e:newEdits(n));doc.log=new Log(doc.sha256,ok?doc.items??[]:[]);doc.status='ready';
}
const make=(name,bytes,sha256)=>({id:crypto.randomUUID(),name,blob:new Blob([bytes],{type:'application/pdf'}),sha256,added:Date.now()+docs.length,edits:null,status:'idle'});
const isImage=f=>/^image\//.test(f.type)||/\.(tiff?|png|jpe?g|webp|gif|bmp|heic)$/i.test(f.name);
async function openFiles(files){
 const photos=files.filter(isImage);files=files.filter(f=>!isImage(f));if(photos.length)await pages.fromImages(photos).catch(app.fail);if(!files.length)return;
 const bad=[];let last=null;
 for(const f of files)await busy(`Abriendo ${f.name}…`,async()=>{
  try{
   const bytes=await f.arrayBuffer(),sha256=await hexHash(bytes),same=docs.find(d=>d.sha256===sha256);
   if(same){last=same;toast(`${same.name} ya estaba abierto.`);return}
   const doc=make(f.name||'documento.pdf',bytes,sha256);
   try{await load(doc)}catch(e){if(e.code!=='password')throw e;doc.status='locked'}
   docs.push(doc);last=doc;doc.dirty=true;flush(doc);navigator.storage?.persist?.().catch(()=>{});
  }catch(e){bad.push(['crash','broken'].includes(e.code)?`${f.name}: ${explain(e)}`:`${f.name}: no es un PDF que se pueda leer.`)}
 });
 if(last)await activate(last);if(bad.length)toast(bad.join(' '));
}
async function activate(doc){
 if(app.doc===doc&&doc?.status==='ready')return ui();
 app.original=false;app.water=null;if(app.doc){marks.reset();viewer.remember()}
 viewer.show(null);strip.show(null);grid.show(null);picked.clear();app.search.clear();writer.forget();app.doc=doc;remember('activo',doc?.id??'');
 if(doc?.status==='idle'){ui();try{await busy(`Abriendo ${doc.name}…`,()=>load(doc,doc.password))}catch(e){doc.status=e.code==='password'?'locked':'error';doc.error=explain(e)}if(app.doc!==doc)return}
 if(doc?.status==='ready'){
  if(doc.info.backup&&mode!=='review'){mode='review';panel=wide?'marks':null}app.water=app.now().water.at(-1)?.id??null;
  app.searchKey=searchKey(app.now());ui();viewer.show(doc);strip.show(doc);if(mode==='pages')grid.show(doc);if(mode==='write')writer.open();else writer.stale();
 }
 ui();
}
async function closeDoc(doc){
 marks.finish(true);const e=doc.history?.now??doc.edits,work=e&&(changed(e,doc.info?.pages.length??e.pages.length)||Object.keys(e.notes).length);
 if(work){
  const go=await dialog({title:`¿Cerrar ${doc.name}?`,body:h('p',{},'Sus cambios se borrarán de este dispositivo. El archivo original no se toca.'),actions:[{label:'Cancelar',focus:true},{label:'Cerrar y borrar los cambios',value:'yes',class:'danger'}]});if(!go)return;
 }
 clearTimeout(doc.timer);doc.dirty=false;doc.closed=true;const i=docs.indexOf(doc);docs.splice(i,1);mupdf.close(doc.id);if(doc.info?.backup)pdfium.close(doc.id);
 if(app.doc===doc){await activate(docs[Math.min(i,docs.length-1)]??null)}else ui();
 await doc.job;if(doc.stored)await store.remove(doc.id).catch(()=>toast('No se pudo borrar la copia guardada en este dispositivo.'));
}
async function unlock(password){
 const doc=app.doc;try{await busy('Comprobando la contraseña…',()=>load(doc,password));app.doc=null;await activate(doc)}
 catch(e){doc.error=e.code==='password'?'La contraseña no es correcta.':explain(e);ui();$('password')?.focus()}
}

// --- Copia final ---
// Cierra lo que se esté escribiendo y comprueba que el PDF pueda mostrar todas las notas.
async function checked(){
 const doc=app.doc;if(doc?.status!=='ready')return false;marks.finish(true);
 // El documento largo se termina de repartir antes de sacar la copia.
 if(app.now().story){const r=await busy('Preparando las páginas…',()=>writer.plan());if(app.doc!==doc)return false;if(r?.missing.length){setMode('write');panel='doc';ui();toast(`El PDF no puede mostrar: ${r.missing.join(' ')}. Quita esos caracteres antes de exportar.`);return false}}
 if(app.original){app.original=false;viewer.repaint();ui()}const e=doc.history.now,on=new Set(e.pages.map(p=>p.src));
 for(const m of e.marks){
  if(m.hidden||!on.has(m.page)||!(m.type==='note'||m.type==='table'||(m.type==='text'&&!m.own&&!m.runs?.some(r=>r.own))))continue;
  if(!(await app.missing(m.text,m.type==='note'?undefined:m)).length)continue;let cell;
  if(m.type==='table')find:for(const [r,row] of m.rows.entries())for(const c of row.keys())if((await app.missing(row[c]?.text??'',{...cellLook(m,r,c).base,type:'text'})).length){cell=[r,c];break find}
  setMode(m.type==='note'?'review':'edit');viewer.goTo(m.page);await new Promise(r=>setTimeout(r,300));if(m.locked)marks.update(m.id,{locked:undefined});marks.selected=m.id;marks.edit(m.id,cell);marks.finish();toast(`Corrige ${{text:'este texto',table:'esta celda'}[m.type]??'esta nota'} antes de exportar.`);return false;
 }
 const holes=unfilled(app.now());if(holes.length&&!await dialog({title:'Quedan datos sin rellenar',body:[h('p',{},'Saldrán en la copia tal como están:'),h('ul',{class:'few'},holes.slice(0,12).map(t=>h('li',{},t)))],actions:[{label:'Exportar así',value:'yes'},{label:'Volver al documento',class:'main',focus:true}]}))return false;
 if(secretMarks(e).length&&!seals.ready)return seals.ask();
 return true;
}
// Centro de lo que se ve de la página actual.
function middle(){
 const p=viewer.page(app.now().pages[Math.max(0,viewer.current)].src),s=viewer.stage.getBoundingClientRect(),b=p.el.getBoundingClientRect(),mid=(a,z,c,d)=>(Math.max(a,c)+Math.min(z,d))/2;
 return {page:p,view:viewer.at({clientX:mid(s.left,s.right,b.left,b.right),clientY:mid(s.top,s.bottom,b.top,b.bottom)},p).view};
}
async function addImages(files,at){
 const doc=app.doc;if(!files.length||doc?.status!=='ready')return;if(!doc.info.can.edit){toast('El propietario de este PDF no permite añadir imágenes.');return}if(mode!=='edit')setMode('edit');
 const list=await busy('Añadiendo imagen…',()=>pages.images(files));if(app.doc!==doc||!list.length)return;
 const {page:p,view:c}=at??middle(),[W,H]=size(p.dims,p.rot),e=app.now();
 const made=list.map((r,i)=>{const k=Math.min(.75,W*.6/r.w,H*.6/r.h),w=r.w*k,hh=r.h*k,clamp=(v,m)=>Math.max(0,Math.min(m,v)),[x,y]=toPage([clamp(c[0]-w/2+14*i,W-w),clamp(c[1]-hh/2+14*i,H-hh)],p.dims,p.rot);return {id:crypto.randomUUID(),at:Date.now(),type:'image',page:p.src,asset:r.id,x,y,w,h:hh,angle:norm(-p.rot),opacity:1}});
 app.commit({...e,marks:[...e.marks,...made]});app.done(made.at(-1).id);
}

// --- Interfaz ---
// Reconstruye una zona solo si cambió, sin perder el foco del teclado.
function fill(el,key,build){
 key=JSON.stringify(key);if(el.dataset.key===key)return false;el.dataset.key=key;
 const f=el.contains(document.activeElement)?document.activeElement:null,name=f&&(f.getAttribute('aria-label')||f.textContent);
 el.replaceChildren(...[build()].flat(Infinity).filter(Boolean));
 if(f)[...el.querySelectorAll('button,input,select')].find(b=>(b.getAttribute('aria-label')||b.textContent)===name)?.focus({preventScroll:true});return true;
}
function setMode(m){
 if(!marks.finish(true))return;const was=mode,at=app.doc?.status==='ready'?app.now().pages[here()]?.src:null;if(mode!==m&&(mode==='review'||mode==='edit'))app.search.clear();
 if(was==='write'&&m!=='write'){writer.close();const sk=searchKey(app.now());if(sk!==app.searchKey){app.searchKey=sk;app.search.stale()}}mode=m;marks.select(null);marks.found=null;marks.refresh();if(m!=='evidence'&&app.original){app.original=false;viewer.repaint()}
 if(m==='pages')grid.show(app.doc);else{grid.show(null);picked.clear();if(app.doc?.status==='ready')viewer.sync()}
 panel=m==='statement'||(wide&&VIEWS[m])?VIEWS[m][0]:null;if(m==='water'&&!wide&&!app.now().water.length)panel=null;ui();if(m===was||at===null)return;
 // Se sigue en la misma página al cambiar de modo.
 if(m==='write'){const doc=app.doc;writer.open();ui();if(writer.rich&&storyPages(app.now()).indexOf(at)>0)writer.plan().then(()=>{if(app.doc===doc&&mode==='write')writer.go(at)},app.fail)}else if(was==='write')viewer.goTo(at);
}
async function setTool(t){if(t==='image'){marks.finish(true);addImages(await choose(IMAGES,true));return}marks.finish(true);tools[mode]=t;if(t==='table')fonts.use(styles.table.font);if(t!=='move'&&t!=='select')marks.select(null);ui()}
function closePanel(){panel=null;if(mode==='statement')setMode('review');panel=null;ui()}
function openPanel(p){if(mode==='write'&&(p==='search'||p==='outline')){if(!writer.rich){setMode('review');openPanel(p);return}panel='doc';ui();if(p==='search'){$('story-find')?.scrollIntoView({block:'center'});$('story-find')?.focus()}return}if(!VIEWS[mode]?.includes(p)){setMode('review');panel=p}else panel=panel===p?null:p;ui();if(p==='search'&&panel)$('find')?.focus()}
function step(kind){
 marks.finish(true);const {history,log}=app.doc??{};if(!history?.[kind==='undo'?'canUndo':'canRedo'])return;history[kind]();writer.seal();log.add(kind==='undo'?'Deshace un cambio':'Rehace un cambio');$('panel').dataset.key='';
 if(!app.now().water.some(w=>w.id===app.water))app.water=app.now().water.at(-1)?.id??null;edited();
}
const undo=()=>step('undo'),redo=()=>step('redo');
const turn=deg=>{const s=mode==='pages'?[...picked]:[app.now().pages[viewer.current].src];if(s.length)app.commit(rotate(app.now(),s,deg))};
function drop(){const n=picked.size;try{
 const e=app.now(),mine=storyPages(e),cut=mine.filter(s=>picked.has(s)).length;if(cut&&cut<mine.length){toast('Estas páginas las llena el texto de Redactar. Para tener menos, borra allí la parte que sobre.');return}
 const left=removePages(e,[...picked]),next=cut?{...left,story:null}:left;app.commit(next);toast(`${plural(n,'página eliminada','páginas eliminadas')} de la copia.`,{action:'Deshacer',run:undo})}catch(e){toast(e.message)}}

function ui(){
 const doc=app.doc,ready=doc?.status==='ready',e=ready?app.now():null,annotate=app.can(),b=document.body;
 b.dataset.mode=ready?mode:'none';b.dataset.tool=annotate?app.tool:'move';b.toggleAttribute('data-original',app.original);b.toggleAttribute('data-editing',!!marks.editing||(ready&&mode==='write'&&writer.focused));
 fill($('tabs'),docs.map(d=>[d.id,d.name,d===doc,d.status]),()=>docs.map(d=>h('div',{class:'tab'+(d===doc?' on':'')},h('button',{type:'button',role:'tab','aria-selected':String(d===doc),title:d.name,onclick:()=>activate(d)},d.name),btn('Cerrar '+d.name,'close',{onclick:()=>closeDoc(d)}))));
 fill($('modes'),[mode,ready,doc?.info?.backup],()=>MODES.map(([id,label,ic,short])=>h('button',{type:'button',role:'tab',class:'mode','aria-label':label,'aria-selected':String(ready&&mode===id),disabled:!ready||(doc.info.backup&&id!=='review'),onclick:()=>setMode(id)},icon(ic,20),h('span',{class:short&&'long'},label),short&&h('span',{class:'short'},short))));
 const failed=docs.find(d=>d.failed),saving=docs.some(d=>d.dirty||d.saving);
 fill($('saved'),[failed?.failed,saving,!!doc],()=>failed?[icon('warn',18),h('span',{},'No se pudo guardar. '+failed.failed),btn('Reintentar',null,{text:true,onclick:flushAll})]:!doc?[]:saving?[icon('busy',18),h('span',{class:'quiet'},'Guardando…')]:[icon('check',18),h('span',{class:'quiet'},'Guardado')]);$('saved').classList.toggle('bad',!!failed);
 $('undo').disabled=!ready||!doc.history.canUndo;$('redo').disabled=!ready||!doc.history.canRedo;$('export').disabled=!ready;for(const id of ['find-open','outline-open'])$(id).disabled=!ready||!!doc.info.backup;$('marks-open').disabled=!ready;
 const side=VIEWS[mode]?.[0],name={review:'Lista de marcas',edit:'Propiedades',write:'Formato y documento',water:'Ajustes de la marca',evidence:'Panel de evidencia'}[mode]??'Panel',sb=$('marks-open');sb.hidden=!side||side==='statement';sb.setAttribute('aria-label',name);sb.title=name;
 for(const [id,on] of [['find-open',panel==='search'],['outline-open',panel==='outline'],['marks-open',!!panel&&panel!=='search'&&panel!=='outline']])$(id).setAttribute('aria-pressed',String(ready&&on));
 fill($('tools'),[mode,app.tool,annotate],()=>(TOOLS[mode]??[]).map(([id,label,ic,key,short])=>h('button',{type:'button',class:'tool','aria-label':label,'aria-pressed':String(app.tool===id),title:`${label} (${key})`,disabled:id!=='move'&&!annotate,onclick:()=>setTool(id)},icon(ic,22),h('span',{},short??label))));
 bar(ready,annotate);
 const note=!ready?'':app.original?'Estás viendo el original, sin ninguno de los cambios.':doc.info.backup?'El motor principal no pudo abrir este archivo. Se muestra con el de respaldo y no se puede editar.':!doc.info.can.annotate?'El propietario de este PDF no permite modificarlo. Puedes leerlo y buscar en él.':!doc.info.can.edit?'El propietario permite añadir marcas, pero no cambiar el texto ni las páginas.':doc.info.signed?'Este PDF tiene una firma digital. Si lo editas, la firma no será válida en la copia.':doc.info.repaired?'Este archivo estaba dañado y se reparó al abrirlo. Revisa que no falte nada.':'';
 fill($('banner'),[note,doc?.hideBanner],()=>note&&(app.original||!doc.hideBanner)?[icon('warn',18),h('span',{class:'grow'},note),app.original?btn('Volver a la copia',null,{text:true,onclick:()=>original(false)}):btn('Ocultar aviso','close',{onclick(){doc.hideBanner=true;ui()}})]:[]);
 fill($('cover'),[doc?.id,doc?.status,doc?.error],()=>cover(doc));
 place();strip.mark(new Set(ready?[e.pages[here()]?.src]:[]),true);grid.mark(picked);
 drawPanel(ready,e);sync();rulers.sync();
}
function original(on){marks.finish(true);marks.select(null);app.original=on;viewer.repaint();ui()}
function bar(ready,annotate){
 const el=$('options');
 if(!ready){fill(el,[],()=>[]);return}
 if(mode==='pages'){
  const all=app.now().pages.length,edit=app.can(),off=!picked.size||!edit;
  fill(el,['p',picked.size,all,edit],()=>[h('span',{class:'mu'},picked.size?plural(picked.size,'página elegida','páginas elegidas'):'Elige páginas, o arrástralas para ordenarlas.'),btn(picked.size===all?'Quitar selección':'Elegir todas',null,{text:true,onclick(){if(picked.size===all)picked.clear();else app.now().pages.forEach(p=>picked.add(p.src));ui()}}),h('span',{class:'grow'}),
   btn('Insertar páginas','insert',{disabled:!edit,onclick:()=>pages.insert()}),btn('Duplicar','copy',{disabled:off,onclick:()=>pages.duplicate()}),btn('Mover antes','before',{disabled:off,onclick:()=>pages.shift(-1)}),btn('Mover después','after',{disabled:off,onclick:()=>pages.shift(1)}),btn('Girar a la izquierda','left',{disabled:off,onclick:()=>turn(-90)}),btn('Girar a la derecha','right',{disabled:off,onclick:()=>turn(90)}),btn('Extraer a otro PDF','extract',{disabled:off,onclick:()=>copies.extract([...picked])}),btn('Dividir el documento','split',{disabled:!edit||all<2,onclick:()=>copies.split()}),btn('Eliminar','trash',{text:true,disabled:off,onclick:drop})]);return;
 }
 if(mode==='water'){
  const off=!app.can(),has=app.now().water.length>0;
  fill(el,['w',off,has],()=>[h('span',{class:'mu'},'Añadir'),btn('Fractal cifrado','fractal',{text:true,disabled:off,onclick(){app.addWater(fresh.fractal());if(!wide)app.open('water')}}),btn('Texto','type',{text:true,disabled:off,onclick(){app.addWater(fresh.text());if(!wide)app.open('water')}}),btn('Logo','image',{text:true,disabled:off,async onclick(){const [f]=await choose(IMAGES);if(!f)return;const [r]=await busy('Leyendo la imagen…',()=>pages.images([f]));if(r){app.addWater(fresh.image(r.id));if(!wide)app.open('water')}}}),btn('Código QR','qr',{text:true,disabled:off,onclick(){app.addWater(fresh.qr());if(!wide)app.open('water')}}),h('span',{class:'grow'}),btn('Leer fractal','unlock',{text:true,disabled:!!app.doc.info.backup,onclick:()=>seals.read()}),btn('Copias controladas','people',{text:true,disabled:off||!has,onclick:()=>copies.controlled()})]);return;
 }
 if(mode==='statement'){fill(el,['s'],()=>[]);return}
 if(mode==='write'){fill(el,['r',...writer.key()],()=>writer.options());return}
 const see=mode==='evidence'&&btn(app.original?'Volver a la copia':'Ver el original','eye',{text:true,onclick:()=>original(!app.original)});
 fill(el,[mode,annotate,app.original,...optionsKey(app)],()=>[options(app),see&&!marks.mark()&&h('span',{class:'grow'}),see]);
}
function cover(doc){
 if(!doc)return h('div',{class:'home'},h('h1',{},'Abre un PDF o crea uno nuevo'),h('p',{},'También puedes arrastrarlo hasta aquí, o abrir fotos para convertirlas en PDF. Tus archivos se quedan en este dispositivo.'),btn('Abrir PDF','folder',{text:true,class:'main big',onclick:()=>$('file').click()}),btn('Documento nuevo','newdoc',{text:true,class:'big',onclick:()=>pages.fresh().catch(app.fail)}));
 if(doc.status==='locked'){const p=h('input',{type:'password',id:'password',autocomplete:'off','aria-label':'Contraseña',placeholder:'Contraseña'});return h('form',{class:'home',onsubmit(e){e.preventDefault();if(p.value)unlock(p.value)}},h('h1',{},'Este PDF tiene contraseña'),h('p',{},doc.error??'Escríbela para abrirlo. No se guarda en el dispositivo.'),p,h('button',{class:'btn main big'},'Abrir'))}
 if(doc.status==='error')return h('div',{class:'home'},h('h1',{},'No se pudo abrir'),h('p',{},doc.error),btn('Volver a intentarlo',null,{text:true,class:'main big',onclick(){doc.status='idle';app.doc=null;activate(doc)}}));
 return [];
}
function place(){
 const doc=app.doc,ready=doc?.status==='ready';fill($('place'),[ready,ready&&here(),ready&&app.now().pages.length],()=>ready?`Página ${here()+1} de ${app.now().pages.length}`:'');
 const z=$('zoom'),pc=Math.round(sheet().zoom*100);z.disabled=!ready;$('zoom-in').disabled=$('zoom-out').disabled=!ready;z.options[0].textContent=pc+' %';z.value='now';
}
// Lo que obedece a los botones de tamaño: las páginas o la hoja donde se redacta.
const sheet=()=>mode==='write'&&writer.rich?writer:viewer;
// En el teléfono, sube el documento para que el panel no tape lo que se está cambiando.
function uncover(){
 const el=document.querySelector('.frame')??(mode==='water'&&viewer.page(app.now().pages[Math.max(0,viewer.current)]?.src)?.el);if(!el||$('panel').hidden)return;
 const s=viewer.stage.getBoundingClientRect(),b=el.getBoundingClientRect(),end=$('panel').getBoundingClientRect().top;viewer.stage.scrollTop+=(b.top+b.bottom)/2-(s.top+end)/2;
}
const TITLES={marks:'Marcas',search:'Buscar',outline:'Índice',statement:'Conciliación',props:'Propiedades',layers:'Capas',water:'Marca de agua',evidence:'Evidencia',format:'Formato',doc:'Documento'};let token=0;
function drawPanel(ready,e){
 const el=$('panel'),show=ready&&!(mode==='write'&&!writer.rich)?panel:null;el.hidden=!show;document.body.toggleAttribute('data-sheet',!!show);if(!show){el.dataset.key=el.dataset.show='';return}
 const doc=app.doc,tabs=VIEWS[mode]??[],key={marks:()=>[e.marks,marks.selected,e.pages.length],search:()=>[mode,e.replacements],outline:()=>[e.pages.length],statement:()=>[dateFormat,e.pages.length],props:()=>propsKey(app),layers:()=>layersKey(app),water:()=>waterKey(app),evidence:()=>evidenceKey(app),format:()=>writer.formatKey(),doc:()=>writer.docKey()}[show]();
 const views=tabs.length>1&&h('div',{class:'views',role:'group','aria-label':'Panel'},tabs.map(v=>h('button',{type:'button','aria-pressed':String(v===show),disabled:v!=='marks'&&!!doc.info.backup,onclick:()=>{panel=v;ui()}},TITLES[v])));
 const head=body=>[h('header',{class:views?'has-views':''},views,h('h2',{},show==='search'&&mode==='edit'?'Buscar y reemplazar':TITLES[show]),btn('Cerrar panel','close',{onclick:closePanel})),h('div',{class:'content'},body)];
 if(!wide&&el.dataset.show!==show)requestAnimationFrame(uncover);const top=el.dataset.show===show?el.querySelector('.content')?.scrollTop:0;el.dataset.show=show;
 if(fill(el,[show,doc.id,...key],()=>{
  const mark=++token;
  if(show==='statement'){statementPanel(app,dateFormat,f=>{dateFormat=f;remember('fechas',f);ui()}).then(b=>{if(mark===token)el.querySelector('.content').replaceChildren(b)},app.fail);return head(h('p',{class:'mu'},'Leyendo los movimientos…'))}
  return head(({marks:marksPanel,outline:outlinePanel,props:propsPanel,layers:layersPanel,water:waterPanel,evidence:evidencePanel,format:()=>writer.format(),doc:()=>writer.document()})[show]?.(app)??app.search.view(mode==='edit'));
 })&&top)el.querySelector('.content').scrollTop=top;
}
async function about(){
 const rows=old.flatMap(d=>(d.rows??[]).map(r=>[d.name,r.date??'',r.description??'',r.qty??'',r.price??'',r.deposit??'',r.debit??'']));
 const link=(t,u)=>h('a',{href:u,target:'_blank',rel:'noopener'},t);
 const v=await dialog({title:'Rugal PDF Studio '+VERSION,body:[h('p',{},'Editor de PDF de Rugal Enterprises. Funciona sin conexión y no envía tus documentos a ningún sitio.'),
  h('dl',{class:'keys'},[['Mover, Nota, Resaltar, Lápiz','V, N, R, L'],['Elegir, Texto, Imagen, Tabla','V, T, M, B'],['Cuadro, Elipse, Línea, Flecha','C, E, I, F'],['Censurar texto, zona','X, Z'],['Duplicar el objeto elegido','Ctrl+D'],['Elegir varios objetos','Mayús al pulsar'],['Negrita, cursiva, subrayado','Ctrl+B, I, U'],['Celda siguiente de una tabla','Tab'],['Salto de página al redactar','Ctrl+Intro'],['Ángulos y proporciones exactas','Mayús al arrastrar'],['Mover sin ajuste automático','Alt al arrastrar'],['Deshacer, rehacer','Ctrl+Z, Ctrl+Y'],['Buscar','Ctrl+F'],['Exportar','Ctrl+S'],['Mover la marca elegida','Flechas'],['Acercar, alejar, ajustar','Ctrl con +, -, 0']].map(([a,k])=>[h('dt',{},a),h('dd',{},k)])),
  h('p',{class:'mu'},'Software libre con licencia AGPL 3.0. ',link('Código fuente',SOURCE),'. Usa ',link('MuPDF','vendor/mupdf/LICENSE.txt'),' y ',link('PDFium','vendor/pdfium/LICENSE.txt'),'.'),
  rows.length>0&&h('p',{},'Los movimientos de la versión anterior siguen guardados en este dispositivo.')],
  actions:[...(rows.length?[{label:'Descargar movimientos anteriores',value:'old'}]:[]),...(installer?[{label:'Instalar',value:'install'}]:[]),{label:'Cerrar',class:'main',focus:true}]});
 if(v==='old')download(new Blob([csv([['Documento','Fecha','Descripción','Cantidad','Precio','Depósito','Retiro'],...rows])],{type:'text/csv;charset=utf-8'}),'movimientos-version-anterior.csv');
 if(v==='install'){installer.prompt();installer=null}
}

// --- Eventos ---
// Un botón de formato no quita el cursor del texto: en el teléfono, el teclado sigue abierto.
for(const id of ['options','panel'])$(id).addEventListener('mousedown',e=>{if((marks.editing||(mode==='write'&&writer.focused))&&e.target.closest('button'))e.preventDefault()});
viewer.addEventListener('place',()=>{place();follow();if(mode==='edit'&&app.doc?.status==='ready'&&app.now().story)ui()});
viewer.addEventListener('zoom',place);let warned=0;viewer.addEventListener('fail',({detail})=>{if(Date.now()-warned>5000){warned=Date.now();toast('No se pudo dibujar una página. '+explain(detail))}});
viewer.addEventListener('drawn',()=>{if(mode==='edit')ui()});$('new').onclick=()=>pages.fresh().catch(app.fail);
$('file').onchange=()=>{openFiles([...$('file').files]);$('file').value=''};$('open').onclick=()=>$('file').click();$('help').onclick=about;
$('undo').onclick=undo;$('redo').onclick=redo;$('export').onclick=()=>copies.export();$('find-open').onclick=()=>openPanel('search');$('outline-open').onclick=()=>openPanel('outline');$('marks-open').onclick=()=>openPanel(VIEWS[mode][0]);
$('zoom').onchange=()=>{const v=$('zoom').value;v==='width'||v==='page'?sheet().fit(v):sheet().setZoom(+v)};const zoomBy=k=>sheet().setZoom(sheet().zoom*k);$('zoom-in').onclick=()=>zoomBy(1.2);$('zoom-out').onclick=()=>zoomBy(1/1.2);
const theme=t=>{document.documentElement.dataset.theme=t;document.querySelector('meta[name=theme-color]').content=t==='dark'?'#3a0d1a':'#5b1428'};
theme(remember('tema')??(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'));$('theme').onclick=()=>{const t=document.documentElement.dataset.theme==='dark'?'light':'dark';theme(t);remember('tema',t)};
matchMedia('(min-width:760px)').addEventListener('change',e=>{wide=e.matches;ui()});
addEventListener('beforeinstallprompt',e=>{e.preventDefault();installer=e});
let over=0;const files=e=>[...e.dataTransfer?.types??[]].includes('Files');
addEventListener('dragenter',e=>{if(files(e)){over++;document.body.classList.add('dropping')}});addEventListener('dragleave',e=>{if(files(e)&&--over<=0){over=0;document.body.classList.remove('dropping')}});addEventListener('dragover',e=>{if(files(e))e.preventDefault()});
addEventListener('drop',e=>{if(!files(e))return;e.preventDefault();over=0;document.body.classList.remove('dropping');const list=[...e.dataTransfer.files],photos=list.filter(isImage);if(photos.length&&photos.length===list.length&&app.doc?.status==='ready'&&!app.doc.info.backup)addImages(photos,viewer.at(e)).catch(app.fail);else openFiles(list)});
addEventListener('copy',e=>{const m=marks.mark();if(!m||!OBJECTS.has(m.type)||writing(document.activeElement))return;clip=m;e.clipboardData.setData('text/plain','rugal:'+m.id);e.preventDefault()});
addEventListener('paste',e=>{
 if(app.doc?.status!=='ready'||writing(document.activeElement)||document.querySelector('dialog[open]'))return;const photos=[...e.clipboardData.files].filter(isImage);if(photos.length){e.preventDefault();addImages(photos).catch(app.fail);return}
 const text=e.clipboardData.getData('text/plain'),rows=!text.startsWith('rugal:')&&app.doc.info.can.edit&&fromCells(text);if(rows){e.preventDefault();if(mode!=='edit')setMode('edit');marks.pasteTable(rows,middle());return}
 if(!clip||e.clipboardData.getData('text/plain')!=='rugal:'+clip.id||!app.doc.info.can.edit)return;e.preventDefault();if(mode!=='edit')setMode('edit');const {own,...m}=clip,src=app.now().pages[Math.max(0,viewer.current)].src,same=src===clip.page,n=marks.add({...m,...(own&&same&&{own}),id:crypto.randomUUID(),at:Date.now(),page:src,x:m.x+(same?14:0),y:m.y+(same?14:0)});app.done(n.id);
});
addEventListener('keydown',e=>{
 if(document.querySelector('dialog[open]')||!$('taken').hidden)return;const typing=e.target.tagName==='SELECT'||writing(e.target),k=e.key.toLowerCase(),ready=app.doc?.status==='ready';
 if(e.ctrlKey||e.metaKey){
  const run={z:()=>e.shiftKey?redo():undo(),y:redo,f:()=>{if(ready&&!app.doc.info.backup){if(panel!=='search')openPanel('search');$('find')?.focus();$('find')?.select()}},enter:mode==='write'&&writer.rich&&(()=>writer.addBreak()),o:()=>$('file').click(),s:()=>copies.export(),p:()=>copies.export(),d:()=>marks.duplicate(),'+':()=>zoomBy(1.2),'=':()=>zoomBy(1.2),'-':()=>zoomBy(1/1.2),0:()=>sheet().fit('width')}[k];
  if(!run||(typing&&(k==='z'||k==='y')&&!marks.editing&&!(mode==='write'&&writer.focused)))return;e.preventDefault();if(ready||k==='o')run();return;
 }
 if(typing||!ready||e.altKey)return;
 const step=e.shiftKey?10:1,arrow={arrowleft:[-step,0],arrowright:[step,0],arrowup:[0,-step],arrowdown:[0,step]}[k];
 if(arrow&&marks.selected&&marks.nudge(...arrow)){e.preventDefault();return}
 if((k==='delete'||k==='backspace')&&mode==='pages'&&picked.size&&app.can('edit')){e.preventDefault();drop();return}
 if((k==='delete'||k==='backspace')&&marks.selected){e.preventDefault();marks.remove();return}
 if((k==='delete'||k==='backspace')&&marks.found&&app.can()){e.preventDefault();marks.drop();return}
 if(k==='enter'&&marks.selected&&e.target===document.body){e.preventDefault();marks.edit();return}
 if(k==='enter'&&marks.found){e.preventDefault();marks.lift();return}
 if(k==='escape'){const rest=mode==='edit'?'select':'move';if(marks.adjust)marks.setAdjust(null);else if(marks.selected||marks.found)marks.select(null);else if(TOOLS[mode]&&app.tool!==rest)setTool(rest);else if(!wide&&panel)closePanel();return}
 const t=TOOLS[mode]?.find(t=>t[3].toLowerCase()===k);if(t&&(t[0]==='move'||app.can())){e.preventDefault();setTool(t[0])}
});

// --- Inicio ---
async function updates(){
 if(!('serviceWorker' in navigator))return;const had=!!navigator.serviceWorker.controller;let going=false;
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(had&&going)location.reload()});
 const r=await navigator.serviceWorker.register('sw.js',{updateViaCache:'none'}),offer=w=>{if(w&&had)toast('Hay una versión nueva de Rugal PDF Studio.',{action:'Actualizar',async run(){marks.finish(true);await flushAll();going=true;w.postMessage('actualizar')}})};
 offer(r.waiting);r.addEventListener('updatefound',()=>{const w=r.installing;w?.addEventListener('statechange',()=>{if(w.state==='installed')offer(w)})});
}
async function start(){
 const taken=()=>{mine=false;$('taken').hidden=false};
 const turn=await takeTurn({onlost:taken,flush:async()=>{marks.finish(true);await flushAll()}});
 $('take').onclick=()=>{try{sessionStorage.setItem('turno','1')}catch{}location.reload()};
 if(!turn.free){let ask=false;try{ask=sessionStorage.getItem('turno')==='1';sessionStorage.removeItem('turno')}catch{}if(ask)await turn.claim();else{taken();return}}
 try{store=await Store.open(()=>toast('Cierra las otras pestañas de Rugal PDF Studio para terminar de actualizar.'));for(const {log,...d} of await store.all())docs.push({...d,items:log,status:'idle',stored:true});app.templates=await store.templates();fonts.own=await store.fonts()}catch{store=null}
 old=await oldDocuments();
 if(store&&old.some(d=>d.bytes)){
  const done=await store.migrated().catch(()=>new Set());
  for(const d of old)if(d.bytes&&!done.has(d.id)){
   try{const bytes=new Uint8Array(d.bytes),sha256=await hexHash(bytes),doc={id:crypto.randomUUID(),name:d.name,blob:new Blob([bytes],{type:'application/pdf'}),sha256,added:Date.now()+docs.length,edits:null};
    if(!docs.some(x=>x.sha256===sha256)){await store.add(doc);docs.push({...doc,status:'idle',stored:true})}done.add(d.id);await store.setMigrated(done)}catch{toast(`No se pudo traer ${d.name} de la versión anterior. Sigue guardado allí.`)}
  }
 }
 // Lo que ya no usa ningún documento ni plantilla deja de ocupar espacio.
 if(store){const used=new Set([...docs.flatMap(d=>[...assetIds(d.edits)]),...app.templates.map(t=>t.mark.asset),...fonts.keys]);store.sweep(used).catch(()=>{})}
 await activate(docs.find(d=>d.id===remember('activo'))??docs[0]??null);document.body.classList.add('started');
}
if(!wide)panel=null;ui();start().catch(e=>toast(explain(e)));updates().catch(()=>{});
