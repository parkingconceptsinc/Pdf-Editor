// Modo evidencia: censura, datos ocultos, folios, historial e informe.
import {h,btn,plural} from './ui.mjs';
import {num,field,check,section,row,track} from './controls.mjs';
import {posGrid} from './water.mjs';
import {broken} from './log.mjs';
const FOLIO={prefix:'',start:1,digits:4,pos:2,size:10};
const time=t=>new Date(t).toLocaleString('es',{dateStyle:'short',timeStyle:'medium'});
export const redactions=e=>{const on=new Map(e.pages.map((p,i)=>[p.src,i+1]));return e.marks.filter(m=>m.type==='redact'&&on.has(m.page)).map(m=>({m,page:on.get(m.page)})).sort((a,b)=>a.page-b.page)};
export const evidenceKey=app=>[redactions(app.now()).map(r=>[r.m.id,r.page]),app.marks.selected,!!app.now().folio,app.can('edit')];
export function evidencePanel(app){
 const e=app.now(),list=redactions(e),set=(patch,key)=>app.commit({...app.now(),...patch},key),end=()=>app.seal(),folio=k=>({end,get:()=>app.now().folio[k],set:v=>set({folio:{...app.now().folio,[k]:v}},'folio-'+k)});
 const q=h('input',{type:'search','aria-label':'Texto que hay que censurar',placeholder:'Nombre, número…',autocomplete:'off',onkeydown:x=>{if(x.key==='Enter'){x.preventDefault();go()}}}),go=()=>{const t=q.value.trim();if(t)app.redactAll(t).then(n=>{if(n)q.value=''})};
 const state=h('p',{class:'mu',role:'status'}),log=h('ol',{class:'log'}),doc=app.doc;let shown='';
 const history=track(h('div',{class:'history'},state,log),()=>{
  const {items}=doc.log,last=items.at(-1),key=items.length+(last?.at??'');if(key===shown)return;shown=key;log.replaceChildren(...items.slice(-40).reverse().map(i=>h('li',{},h('time',{datetime:i.at},time(i.at)),h('span',{},i.text))));
  doc.log.seal().then(()=>broken(doc.sha256,items.filter(i=>i.hash))).then(i=>{if(key!==shown)return;state.textContent=!items.length?'Todavía no hay cambios.':i<0?`${plural(items.length,'anotación','anotaciones')}. La cadena de huellas cuadra.`:`La anotación ${i+1} no cuadra con la anterior: el historial se alteró fuera de la aplicación.`;state.className=i<0?'mu':'note bad'});
 });
 return [
  section('Censura',h('div',{class:'field'},q,btn('Censurar todo',null,{text:true,onclick:go})),
   list.length?h('ul',{class:'list few'},list.map(({m,page})=>h('li',{},row(m.quads.length>1?plural(m.quads.length,'zona','zonas'):'Zona censurada',{on:app.marks.selected===m.id,dot:'#000',small:'Pág. '+page,onclick:()=>app.reveal(m)})))):h('p',{class:'mu'},'Busca un texto para censurarlo en todo el documento, o marca zonas con las herramientas.'),
   check('Convertir en imagen las páginas censuradas',{get:()=>app.now().raster,set:v=>set({raster:v})}),h('p',{class:'mu small'},'Úsalo si hay planos o dibujos debajo. Esas páginas dejan de tener texto que se pueda buscar.')),
  section('Datos ocultos',check('Eliminar autor, adjuntos y otros datos ocultos',{get:()=>app.now().clean||redactions(app.now()).length>0,set:v=>{if(!v&&redactions(app.now()).length)app.say('Con una censura, los datos ocultos se eliminan siempre.');else set({clean:v});app.changed()}})),
  section('Folios',check('Numerar cada página',{get:()=>!!app.now().folio,set:v=>set({folio:v?FOLIO:null})}),e.folio&&[h('div',{class:'pair'},field('Prefijo',{max:24,placeholder:'EXP-',...folio('prefix')}),num('Empieza en',{min:0,max:9999999,...folio('start')}),num('Cifras',{min:1,max:9,...folio('digits')}),num('Tamaño',{min:6,max:36,unit:'pt',...folio('size')})),posGrid('Posición del folio',folio('pos'))]),
  section('Historial',history),
  btn('Exportar copia con informe','export',{text:true,class:'main',onclick:()=>app.exportCase()}),
 ];
}
// Datos del informe que acompaña a la copia.
export function caseReport({doc,edits,copy,check,vectors,items,chain,date}){
 const cut=redactions(edits),pages=[...new Set(cut.map(c=>c.page))];
 return {title:'Informe de la copia',lead:`Generado por Rugal PDF Studio el ${date.toLocaleString('es',{dateStyle:'long',timeStyle:'medium'})}. Describe los cambios hechos sobre el original y permite comprobar que los archivos son los mismos.`,foot:`Rugal PDF Studio   ${doc.name}`,sections:[
  {title:'Original',rows:[['Archivo',doc.name],['Páginas',String(doc.info.pages.length)],['Tamaño',doc.blob.size.toLocaleString('es')+' bytes'],['Huella SHA-256',doc.sha256],...(doc.info.signed?[['Firma digital','El original está firmado. La firma no es válida en la copia.']]:[])]},
  {title:'Copia',rows:[['Archivo',copy.name],['Páginas',String(edits.pages.length)],['Tamaño',copy.size.toLocaleString('es')+' bytes'],['Huella SHA-256',copy.sha256]]},
  {title:'Comprobación',rows:[['Segundo motor',`PDFium abrió la copia y leyó sus ${edits.pages.length===1?'datos: 1 página':edits.pages.length+' páginas'}.`],
   ['Censura',cut.length?`${plural(cut.length,'censura','censuras')} en ${pages.length===1?'la página':'las páginas'} ${new Intl.ListFormat('es').format(pages.map(String))}. No queda texto legible en esas zonas.`:'No se censuró nada.'],
   ...(check.also?.length?[['Atención','El texto censurado aparece también fuera de las zonas marcadas, en '+[...new Set(check.also.map(a=>a.page))].map(p=>'la página '+(p+1)).join(', ')+'.']]:[]),
   ...(vectors.length?[['Atención',`Quedan dibujos que sobresalen de una zona censurada en ${vectors.map(v=>'la página '+(v+1)).join(', ')}.`]]:[]),
   ['Datos ocultos',cut.length||edits.clean?'Eliminados: autor, propiedades, adjuntos y miniaturas.':'Se conservan los del original.'],['Folios',edits.folio?`Desde ${edits.folio.prefix}${String(edits.folio.start).padStart(edits.folio.digits,'0')}`:'Sin numerar']]},
  {title:'Historial de cambios',lines:items.length?items.map((i,n)=>`${n+1}.  ${new Date(i.at).toLocaleString('es',{dateStyle:'short',timeStyle:'medium'})}  ${i.text}.  ${i.hash?.slice(0,16)??''}`):['Sin cambios.']},
  {title:'Alcance',lines:[chain<0?'Cada anotación del historial incluye la huella de la anterior. Al generar este informe, la cadena cuadraba.':`La anotación ${chain+1} no cuadra con la anterior: el historial se alteró fuera de la aplicación.`,'La comprobación automática cubre el texto, los adjuntos, las propiedades y el índice. Las imágenes y los dibujos censurados deben revisarse a la vista.','La fecha y la hora son las de este dispositivo. El informe no lleva firma digital ni sello de tiempo de un tercero: no sustituye a un peritaje ni a una certificación.']},
 ]};
}
