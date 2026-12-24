// Lista de ediciones de un documento. Los estados no se modifican: cada cambio crea uno nuevo.
import {sample} from './seal.mjs';
const LIMIT=200;
export const newEdits=pageCount=>({pages:Array.from({length:pageCount},(_,src)=>({src,rot:0})),added:[],marks:[],erased:[],water:[],folio:null,clean:false,raster:false,replacements:[],notes:{}});
// Completa lo guardado por una versión anterior de la aplicación.
export const complete=(edits,pageCount)=>({...newEdits(pageCount),...edits});
// Marcas que se añaden como anotación; el resto forma parte del contenido de la página.
export const NOTES=new Set(['note','highlight','ink']);

// `notes` pertenece al informe de conciliación y nunca llega al PDF.
export function changed(edits,pageCount){
 const on=m=>edits.pages.some(p=>p.src===m.page);
 return edits.marks.some(on)||edits.erased.some(on)||edits.water.length>0||!!edits.folio||edits.clean||edits.replacements.length>0||edits.pages.length!==pageCount||edits.pages.some((p,i)=>p.src!==i||p.rot!==0);
}
// Verdadero si basta el permiso de anotar.
export const onlyNotes=(edits,pageCount)=>!changed({...edits,marks:edits.marks.filter(m=>!NOTES.has(m.type))},pageCount);
export function rotate(edits,srcs,deg){
 return {...edits,pages:edits.pages.map(p=>srcs.includes(p.src)?{...p,rot:(p.rot+deg+360)%360}:p)};
}
export function removePages(edits,srcs){
 const pages=edits.pages.filter(p=>!srcs.includes(p.src));
 if(!pages.length)throw Error('El documento debe conservar al menos una página.');
 return {...edits,pages};
}
// Lleva las páginas elegidas, en su orden, delante de la posición `to` de la lista actual.
export function movePages(edits,srcs,to){
 const set=new Set(srcs),before=edits.pages.slice(0,to).filter(p=>!set.has(p.src)),after=edits.pages.slice(to).filter(p=>!set.has(p.src));
 return {...edits,pages:[...before,...edits.pages.filter(p=>set.has(p.src)),...after]};
}
// Añade páginas en la posición `at`. `base` es el número de páginas del archivo original.
// Una página añadida es {w,h} en blanco, o {w,h,from,index}: `from` es un archivo guardado o 'self'.
export function addPages(edits,base,list,at,rots=[]){
 const first=base+edits.added.length,pages=list.map((_,i)=>({src:first+i,rot:rots[i]??0}));
 return {edits:{...edits,added:[...edits.added,...list],pages:[...edits.pages.slice(0,at),...pages,...edits.pages.slice(at)]},srcs:pages.map(p=>p.src)};
}
export function duplicatePages(edits,base,srcs,dims,newId){
 const at=edits.pages.findLastIndex(p=>srcs.includes(p.src))+1,from=edits.pages.filter(p=>srcs.includes(p.src));
 const list=from.map(({src})=>src<base?{...dims[src],from:'self',index:src}:edits.added[src-base]),r=addPages(edits,base,list,at,from.map(p=>p.rot)),to=new Map(from.map((p,i)=>[p.src,r.srcs[i]]));
 const copy=l=>l.filter(m=>to.has(m.page)).map(m=>({...m,page:to.get(m.page),...(m.id&&{id:newId()})}));
 return {edits:{...r.edits,marks:[...edits.marks,...copy(edits.marks)],erased:[...edits.erased,...copy(edits.erased)]},srcs:r.srcs};
}

export function inRange(range,page,total){
 if(!range||range==='all')return true;if(range==='odd')return page%2===1;if(range==='even')return page%2===0;
 return range.split(',').some(part=>{const m=/^\s*(\d+)?\s*(-)?\s*(\d+)?\s*$/.exec(part);if(!m||(!m[1]&&!m[3]))return false;const a=+(m[1]??1),b=m[2]?+(m[3]??total):a;return page>=a&&page<=b});
}
export const validRange=r=>/^(all|odd|even)$/.test(r)||r.split(',').every(p=>/^\s*(\d+|\d+\s*-\s*\d*|-\s*\d+)\s*$/.test(p));
// Escribe los datos de cada página y de cada copia en el texto de una marca de agua.
export function fillText(text,v){return text.replace(/\{(pagina|total|folio|fecha|archivo|huella|copia|nombre)\}/g,(_,k)=>v[k]??'')}
// Mensaje de un fractal. Es el mismo en todas las páginas de una copia.
export const sealText=(edits,w,{name='',sha256='',copy='',person='',date=new Date()}={})=>fillText(w.text??'',{total:edits.pages.length,fecha:date.toLocaleDateString('es'),archivo:name.replace(/\.pdf$/i,''),huella:sha256.slice(0,16),copia:copy,nombre:person}).replace(/[ \t]+/g,' ').trim();
// El mensaje sin cifrar nunca llega al motor. Sin `data`, la vista previa dibuja un código de relleno.
const fractalMark=({text,...w},rot,copy,data,message)=>({...w,rot,seed:w.seed+(copy&&'/'+copy),...(data?{data}:message&&{data:sample(message,w.seed),demo:true})});
export const folioText=(f,index)=>f.prefix+String(f.start+index).padStart(f.digits,'0');
// Todo lo que se dibuja en una página. Lo usan igual la vista previa y la copia final.
export function pageSpec(edits,src,{name='',sha256='',copy='',person='',date=new Date(),seals}={}){
 const on=m=>m.page===src,index=edits.pages.findIndex(p=>p.src===src),total=edits.pages.length,rot=edits.pages[index]?.rot??0,f=edits.folio;
 const v={pagina:index+1,total,folio:f?folioText(f,index):'',fecha:date.toLocaleDateString('es'),archivo:name.replace(/\.pdf$/i,''),huella:sha256.slice(0,16),copia:copy,nombre:person};
 const water=index<0?[]:edits.water.filter(w=>inRange(w.range,index+1,total)).map(({id,range,...w})=>w.kind==='fractal'?fractalMark(w,rot,copy,seals?.[id],sealText(edits,w,{name,sha256,copy,person,date})):({...w,rot,...(w.text!==undefined&&{text:fillText(w.text,v)})})).filter(w=>w.kind==='image'||w.kind==='fractal'||w.text?.trim());
 if(f&&index>=0)water.push({kind:'text',text:folioText(f,index),size:f.size,pos:f.pos,color:f.color??'#20222a',opacity:1,angle:0,margin:18,font:'mono',bold:true,rot});
 return {marks:edits.marks.filter(on),erased:edits.erased.filter(on),water};
}

export class History{
 #past=[];#future=[];#key=null;
 constructor(edits){this.now=edits}
 get canUndo(){return this.#past.length>0}
 get canRedo(){return this.#future.length>0}
 commit(next,key=null){
  if(!key||key!==this.#key){this.#past.push(this.now);if(this.#past.length>LIMIT)this.#past.shift()}
  this.now=next;this.#future=[];this.#key=key;
 }
 // El cambio siguiente será un paso nuevo aunque lleve la misma clave.
 seal(){this.#key=null}
 undo(){if(!this.canUndo)return;this.#future.push(this.now);this.now=this.#past.pop();this.#key=null}
 redo(){if(!this.canRedo)return;this.#past.push(this.now);this.now=this.#future.pop();this.#key=null}
}
