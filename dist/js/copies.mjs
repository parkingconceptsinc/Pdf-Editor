// Copias finales: el motor principal las escribe y el segundo las comprueba antes de entregarlas.
import {h,btn,icon,plural,dialog,download,toast,size as fileSize} from './ui.mjs';
import {changed,pageSpec} from './edits.mjs';
import {hexHash} from './assets.mjs';
import {zip,unique} from './zip.mjs';
import {csv} from './statement.mjs';
import {broken} from './log.mjs';
import {caseReport} from './evidence.mjs';
import {personal} from './water.mjs';
const stem=n=>n.replace(/\.pdf$/i,''),safe=n=>n.replace(/[\\/:*?"<>|\u0000-\u001f]/g,' ').replace(/\s+/g,' ').trim().slice(0,80);
const pdf=(b,name)=>new File([b],name,{type:'application/pdf'});
const pagesOf=list=>[...new Set(list)].sort((a,b)=>a-b).join(', ');

const FAINT='El código del centro del fractal no se lee bien en el dibujo. El mensaje sigue dentro del archivo, pero no se podrá recuperar desde papel: sube la opacidad o el tamaño, o llévalo a una zona con menos texto.';
export class Copies{
 constructor(app,{mupdf,pdfium,busy,explain,seals,before}){Object.assign(this,{app,mupdf,pdfium,busy,explain,seals,before})}
 // Escribe una copia y la comprueba. Si algo no cuadra, no hay copia.
 async make(doc,ctx={}){
  const e=doc.history.now,plain=!changed(e,doc.info.pages.length)&&!ctx.only&&!ctx.password;
  if(plain)return {bytes:new Uint8Array(await doc.blob.arrayBuffer()),plain,check:{ok:true,also:[]},vectors:[]};
  ctx={name:doc.name,sha256:doc.fresh?undefined:doc.sha256,date:new Date(),...ctx};
  const out=await this.mupdf.call('export',doc.id,e,{...ctx,seals:await this.seals.lock(e,ctx)});
  const secret=out.areas.length>0,check=await this.pdfium.call('verify',out.data,{pages:ctx.only?.length??e.pages.length,password:ctx.password??doc.password,areas:out.areas,words:out.words,clean:secret||e.clean});
  if(!check.ok)throw Error('la comprobación encontró un problema y la copia se descartó. '+check.reason);
  // El fractal se vuelve a leer de la copia: el mensaje tiene que estar, y se avisa si el código no se ve bien.
  let faint=false;if(out.seal&&!ctx.quick){const r=await this.mupdf.call('legible',out.data,ctx.password??doc.password,out.seal);if(!r.file)throw Error('el mensaje cifrado no quedó en la copia.');faint=!r.code}
  return {bytes:out.data,plain:false,check,vectors:out.vectors,secret,sealed:!!out.seal,faint};
 }
 async #run(text,job){try{return await this.busy(text,job)}catch(e){toast(this.explain(e));return null}finally{if(this.pdfium.idle)this.pdfium.stop()}}
 #name(doc,plain){return plain||doc.fresh?stem(doc.name)+'.pdf':stem(doc.name)+'-editado.pdf'}
 #warnings(doc,r){
  const e=doc.history.now,on=new Set(e.pages.map(p=>p.src)),off=e.marks.filter(m=>m.hidden&&on.has(m.page)).length;
  return [off>0&&h('p',{class:'mu'},plural(off,'capa oculta no está','capas ocultas no están')+' en la copia.'),r.faint&&h('div',{class:'note bad'},FAINT),doc.info.signed&&!r.plain&&h('div',{class:'note bad'},'El original tiene una firma digital. En la copia editada esa firma deja de ser válida.'),
   r.check.also?.length>0&&h('div',{class:'note bad'},`El texto censurado aparece también fuera de las zonas marcadas, en la página ${pagesOf(r.check.also.map(a=>a.page+1))}. Revísalo antes de entregar la copia.`),
   r.vectors.length>0&&h('div',{class:'note bad'},`En la página ${pagesOf(r.vectors.map(v=>v+1))} hay dibujos que sobresalen de una zona censurada y se han conservado. Si muestran algo reservado, activa «Convertir en imagen las páginas censuradas».`)];
 }
 async export(){
  const doc=this.app.doc;if(doc?.status!=='ready'||!await this.before())return;let password;
  for(;;){
   const r=await this.#run('Preparando la copia…',()=>this.make(doc,{password}));if(!r)return;
   const name=this.#name(doc,r.plain),file=pdf(r.bytes,name),sha=await hexHash(r.bytes),n=doc.history.now.pages.length;let share=false;try{share=!!navigator.canShare?.({files:[file]})}catch{}
   const choice=await dialog({title:r.plain?'Sin cambios':'Copia lista',body:[
    h('div',{class:'note good'},icon('check',18),h('span',{},r.plain?'Este archivo es idéntico al original.':`Comprobada con un segundo motor: ${plural(n,'página','páginas')}, se abre correctamente.${r.secret?' No queda texto legible en las zonas censuradas.':''}${r.sealed?' El mensaje cifrado del fractal está dentro.':''}${password?' Pide contraseña al abrirla.':''}`)),this.#warnings(doc,r),
    h('dl',{},h('dt',{},'Archivo'),h('dd',{},name),h('dt',{},'Tamaño'),h('dd',{},fileSize(r.bytes.length)),h('dt',{},'Huella SHA-256'),h('dd',{class:'hash'},sha)),
    !r.plain&&!doc.fresh&&h('p',{class:'mu'},'La copia indica que fue modificada e incluye la huella del original, que no cambia.')],
    actions:[{label:'Cerrar'},...(doc.info.can.edit&&!password?[{label:'Poner contraseña',value:'lock'}]:[]),...(navigator.pdfViewerEnabled?[{label:'Imprimir',value:'print'}]:[]),...(share?[{label:'Compartir',value:'share'}]:[]),{label:'Descargar',value:'save',class:'main',focus:true}]});
   if(choice==='lock'){password=await this.#password()??undefined;continue}
   if(choice==='save')download(file,name);
   if(choice==='share')navigator.share({files:[file],title:name}).catch(x=>{if(x.name!=='AbortError')toast('No se pudo compartir. Prueba a descargar la copia.')});
   if(choice==='print'){document.getElementById('print')?.remove();const url=URL.createObjectURL(file),f=h('iframe',{id:'print',title:'Impresión',src:url,onload:()=>{f.contentWindow.focus();f.contentWindow.print()}});document.body.append(f)}
   return;
  }
 }
 async #password(){
  let error='';for(;;){
   const a=h('input',{type:'password','aria-label':'Contraseña nueva',placeholder:'Contraseña',autocomplete:'new-password'}),b=h('input',{type:'password','aria-label':'Repite la contraseña',placeholder:'Repite la contraseña',autocomplete:'new-password'});
   const ok=await dialog({title:'Proteger la copia',body:[error&&h('div',{class:'note bad'},error),h('p',{},'Hará falta para abrir el PDF. Si la olvidas, no se puede recuperar.'),a,b],actions:[{label:'Cancelar'},{label:'Proteger',value:'yes',class:'main'}]});if(!ok)return null;
   error=a.value.length<6?'Usa al menos 6 caracteres.':a.value!==b.value?'Las dos contraseñas no coinciden.':a.value.includes(',')?'La contraseña no puede llevar comas.':'';if(!error)return a.value;
  }
 }
 // Páginas elegidas a un PDF nuevo.
 async extract(srcs){
  const doc=this.app.doc;if(!await this.before())return;const only=doc.history.now.pages.map(p=>p.src).filter(s=>srcs.includes(s)),r=await this.#run('Extrayendo páginas…',()=>this.make(doc,{only}));if(!r)return;
  const nos=only.map(s=>doc.history.now.pages.findIndex(p=>p.src===s)+1),name=`${stem(doc.name)}-pagina${nos.length>1?'s':''}-${nos.length>4?nos[0]+'-a-'+nos.at(-1):nos.join('-')}.pdf`;download(pdf(r.bytes,name),name);toast(`${plural(only.length,'página extraída','páginas extraídas')}. El documento no cambia.`);
 }
 async split(){
  const doc=this.app.doc,total=doc.history.now.pages.length,i=h('input',{type:'number',min:1,max:Math.max(1,total-1),value:1,'aria-label':'Páginas por archivo'});
  if(!await dialog({title:'Dividir el documento',body:[h('p',{},`Tiene ${plural(total,'página','páginas')}. Recibirás un ZIP con los archivos y el documento no cambia.`),h('label',{class:'ctl'},h('span',{},'Páginas por archivo'),i)],actions:[{label:'Cancelar'},{label:'Dividir',value:'yes',class:'main'}]}))return;
  const each=Math.floor(i.valueAsNumber);if(!(each>=1&&each<total)){toast('Escribe un número menor que el total de páginas.');return}if(!await this.before())return;
  const all=doc.history.now.pages.map(p=>p.src),parts=[];for(let k=0;k<total;k+=each)parts.push(all.slice(k,k+each));const files=[];
  const ok=await this.#run('Dividiendo…',async()=>{for(const [k,only] of parts.entries()){this.progress(`Dividiendo: ${k+1} de ${parts.length}…`);const r=await this.make(doc,{only});files.push({name:`${stem(doc.name)}-${String(k+1).padStart(String(parts.length).length,'0')}.pdf`,data:r.bytes})}return true});
  if(ok)download(zip(files),stem(doc.name)+'-dividido.zip');
 }
 progress(t){const b=document.getElementById('busy');b.textContent=t}
 // Una copia por persona, cada una con su nombre, su número y su huella anotada en un registro.
 async controlled(){
  const doc=this.app.doc;let error=personal(doc.history.now)?'':'Ninguna marca de agua lleva {nombre} o {copia}: todas las copias serían iguales. Añade uno de esos datos a una marca.';
  if(error){await dialog({title:'Copias controladas',body:h('p',{},error),actions:[{label:'Entendido',class:'main',focus:true}]});return}
  const box=h('textarea',{rows:6,'aria-label':'Un nombre por línea',placeholder:'Un nombre por línea'});
  if(!await dialog({title:'Copias controladas',body:[h('p',{},'Se hace una copia para cada persona con su nombre y su número. El ZIP incluye un registro con la huella de cada archivo.'),box],actions:[{label:'Cancelar'},{label:'Crear copias',value:'yes',class:'main'}]}))return;
  const names=box.value.split(/\r?\n/).map(s=>s.trim()).filter(Boolean).slice(0,200);if(!names.length){toast('Escribe al menos un nombre.');return}if(!await this.before())return;
  const date=new Date();let faint=false;const rows=[['Copia','Nombre','Archivo','SHA-256','Fecha']],data=[];
  const ok=await this.#run('Creando copias…',async()=>{for(const [k,person] of names.entries()){this.progress(`Creando copias: ${k+1} de ${names.length}…`);const copy=String(k+1).padStart(3,'0'),r=await this.make(doc,{copy,person,date,quick:k>0});faint||=r.faint;data.push([copy,person,r.bytes,await hexHash(r.bytes)])}return true});if(!ok)return;
  const files=unique(data.map(([c,p])=>`${stem(doc.name)} - ${c} ${safe(p)}.pdf`));data.forEach(([c,p,,sha],i)=>rows.push([c,p,files[i],sha,date.toLocaleString('es')]));
  download(zip([...data.map((d,i)=>({name:files[i],data:d[2]})),{name:'registro.csv',data:new TextEncoder().encode(csv(rows))}],date),stem(doc.name)+'-copias.zip');toast(`${plural(names.length,'copia creada','copias creadas')}.${faint?' '+FAINT:''}`);
 }
 // Copia, informe y huellas en un solo archivo.
 async case(){
  const doc=this.app.doc;if(!await this.before())return;const date=new Date();
  const out=await this.#run('Preparando la copia y su informe…',async()=>{
   const r=await this.make(doc,{date}),edits=doc.history.now,copy={name:this.#name(doc,r.plain),size:r.bytes.length,sha256:await hexHash(r.bytes)};await doc.log.seal(true);const items=doc.log.items,chain=await broken(doc.sha256,items);
   const x=await this.mupdf.call('report',caseReport({doc,edits,copy,check:r.check,vectors:r.vectors,items,chain,date}));return {r,copy,report:x,sum:await hexHash(x)};
  });if(!out)return;const {r,copy,report,sum}=out;
  const go=await dialog({title:'Copia e informe listos',body:[h('div',{class:'note good'},icon('check',18),h('span',{},'Comprobada con un segundo motor.'+(r.secret?' No queda texto legible en las zonas censuradas.':''))),this.#warnings(doc,r),h('dl',{},h('dt',{},'Original'),h('dd',{class:'hash'},doc.sha256),h('dt',{},'Copia'),h('dd',{class:'hash'},copy.sha256)),h('p',{class:'mu'},'El ZIP lleva la copia, el informe en PDF y un archivo con las huellas. No incluye el original.')],actions:[{label:'Cerrar'},{label:'Descargar ZIP',value:'yes',class:'main',focus:true}]});
  if(go)download(zip([{name:copy.name,data:r.bytes},{name:'informe.pdf',data:report},{name:'huellas-sha256.txt',data:new TextEncoder().encode(`${copy.sha256}  ${copy.name}\r\n${sum}  informe.pdf\r\n`)}],date),stem(doc.name)+'-expediente.zip');
 }
}
