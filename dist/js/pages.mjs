// Organizar páginas: insertar, duplicar, mover y crear documentos.
import {h,btn,dialog,toast,plural} from './ui.mjs';
import {addPages,duplicatePages,movePages,newEdits,storyPages} from './edits.mjs';
import {readImage,hexHash} from './assets.mjs';
import {gallery,start,TINTS} from './templates.mjs';
import {color,sync} from './controls.mjs';
export const PAPER={carta:['Carta',612,792],a4:['A4',595.28,841.89],legal:['Legal',612,1008],oficio:['Oficio',612,936]};
// Abre el selector de archivos del sistema.
export function choose(accept,multiple=false){return new Promise(ok=>{const i=h('input',{type:'file',accept,multiple,hidden:true,onchange:()=>{ok([...i.files]);i.remove()},oncancel:()=>{ok([]);i.remove()}});document.body.append(i);i.click()})}
const paper=()=>{const s=h('select',{'aria-label':'Tamaño'},Object.entries(PAPER).map(([k,[n]])=>h('option',{value:k},n))),t=h('select',{'aria-label':'Orientación'},h('option',{value:'v'},'Vertical'),h('option',{value:'h'},'Horizontal')),n=h('input',{type:'number',min:1,max:200,value:1,'aria-label':'Número de páginas'});
 const many=h('label',{class:'ctl'},h('span',{},'Páginas'),n);return {many,view:[h('label',{class:'ctl'},h('span',{},'Tamaño'),s),h('label',{class:'ctl'},h('span',{},'Orientación'),t),many],read:()=>{const [,w,hh]=PAPER[s.value];return {w:t.value==='h'?hh:w,h:t.value==='h'?w:hh,count:Math.max(1,Math.min(200,Math.floor(n.valueAsNumber)||1))}}}};
const LONG=792,fit=r=>{const k=LONG/Math.max(r.w,r.h);return {w:r.w*k,h:r.h*k}};
const imageMark=(r,page,d)=>({id:crypto.randomUUID(),at:Date.now(),type:'image',page,asset:r.id,x:0,y:0,...d,angle:0,opacity:1});

export class Pages{
 constructor(app,{mupdf,busy,explain}){Object.assign(this,{app,mupdf,busy,explain})}
 async images(files){const out=[];for(const f of files)try{const r=await readImage(f,b=>this.mupdf.call('decode',b));await this.app.addAsset(r.id,r.blob);out.push(r)}catch(e){toast(e.code==='store'?e.message:`${f.name}: no es una imagen que se pueda usar.`)}return out}
 // Las páginas nuevas van detrás de la última elegida o de la que se está viendo.
 #at(){const {pages}=this.app.now(),i=pages.findLastIndex(p=>this.app.picked.has(p.src));return i<0?Math.max(0,this.app.viewer.current)+1:i+1}
 #done({edits,srcs}){this.app.commit(edits);this.app.pickPages(srcs);toast(`${plural(srcs.length,'página añadida','páginas añadidas')}.`)}
 async insert(){
  const base=this.app.doc.info.pages.length,p=paper(),what=await dialog({title:'Insertar páginas',body:[h('p',{},'Van detrás de la página elegida, o de la que estás viendo.'),h('h3',{},'Páginas en blanco'),p.view],actions:[{label:'Cancelar'},{label:'Desde un PDF',value:'pdf'},{label:'Desde imágenes',value:'image'},{label:'Insertar en blanco',value:'blank',class:'main'}]});if(!what)return;const at=this.#at();
  if(what==='blank'){const {w,h:hh,count}=p.read();this.#done(addPages(this.app.now(),base,Array.from({length:count},()=>({w,h:hh})),at));return}
  const files=await choose(what==='pdf'?'application/pdf,.pdf':'image/*,.tif,.tiff',true);if(files.length)await this.insertFiles(files,what,at);
 }
 async insertFiles(files,what,at=this.#at()){
  const doc=this.app.doc,base=doc.info.pages.length;
  try{await this.busy('Insertando páginas…',async()=>{
   if(what==='image'){const list=await this.images(files);if(!list.length||this.app.doc!==doc)return;const r=addPages(this.app.now(),base,list.map(fit),at);this.#done({srcs:r.srcs,edits:{...r.edits,marks:[...r.edits.marks,...list.map((x,i)=>imageMark(x,r.srcs[i],fit(x)))]}});return}
   const list=[];for(const f of files){let info;const blob=new Blob([await f.arrayBuffer()],{type:'application/pdf'});try{info=await this.mupdf.call('inspect',blob)}catch(e){toast(e.code==='password'?`${f.name} tiene contraseña. Ábrelo, exporta una copia sin ella e insértala.`:`${f.name}: no es un PDF que se pueda leer.`);continue}const id=await hexHash(await blob.arrayBuffer());await this.app.addAsset(id,blob);list.push(...info.pages.map((d,index)=>({...d,from:id,index})))}
   if(list.length&&this.app.doc===doc)this.#done(addPages(this.app.now(),base,list,at));
  })}catch(e){this.app.fail(e)}
 }
 duplicate(){const {app}=this;if(storyPages(app.now()).some(s=>app.picked.has(s))){toast('Las páginas del texto de Redactar no se pueden duplicar. Copia allí el texto que quieras repetir.');return}const base=app.doc.info.pages.length;this.#done(duplicatePages(app.now(),base,[...app.picked],app.doc.info.pages,()=>crypto.randomUUID()))}
 // Mueve las elegidas una posición, sin necesidad de arrastrar.
 shift(d){const e=this.app.now(),at=e.pages.map((p,i)=>this.app.picked.has(p.src)?i:-1).filter(i=>i>=0);if(!at.length)return;const to=d<0?Math.max(0,at[0]-1):Math.min(e.pages.length,at.at(-1)+2);this.app.commit(movePages(e,[...this.app.picked],to))}
 drop(src,to){const e=this.app.now(),srcs=this.app.picked.has(src)?[...this.app.picked]:[src],next=movePages(e,srcs,to);if(next.pages.some((p,i)=>p.src!==e.pages[i].src))this.app.commit(next)}
 // Documento nuevo, en blanco o a partir de una plantilla.
 async fresh(){
  let kind='text',tint=TINTS[0][0];const p=paper(),name=h('input',{type:'text',value:'Documento','aria-label':'Nombre',maxlength:80}),dye=h('div',{class:'ctl'},h('span',{},'Color principal'),color('Color principal',TINTS,{prefix:'Color',get:()=>tint,set:c=>{tint=c;show()}}));
  const show=()=>{p.many.hidden=kind!=='blank';dye.hidden=kind==='blank';box.style.setProperty('--tint',tint);sync()},box=h('div',{class:'new-doc'},gallery(kind,k=>{kind=k;show()}),h('label',{class:'ctl'},h('span',{},'Nombre'),name),p.view,dye);show();
  if(!await dialog({title:'Documento nuevo',body:box,onopen:show,actions:[{label:'Cancelar'},{label:'Crear',value:'yes',class:'main'}]}))return;
  const {count,...d}=p.read(),blank=kind==='blank',edits=blank?null:start(kind,{...d,tint}),bytes=await this.mupdf.call('create',{...d,count:blank?count:1});
  await this.app.create(bytes,(name.value.trim()||'Documento').replace(/\.pdf$/i,'')+'.pdf',edits,blank||kind==='proposal'?'edit':'write');
 }
 // Documento nuevo con una imagen por página.
 async fromImages(files){
  const list=await this.busy('Leyendo imágenes…',()=>this.images(files));if(!list.length)return;const d=list.map(fit),bytes=await this.mupdf.call('create',{...d[0],count:1}),r=addPages(newEdits(1),1,d.slice(1),1);
  await this.app.create(bytes,files[0].name.replace(/\.[^.]*$/,'')+'.pdf',{...r.edits,marks:list.map((x,i)=>imageMark(x,i,d[i]))});
 }
}
