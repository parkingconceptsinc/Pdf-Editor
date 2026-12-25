// Controles de letra, párrafo, estilo y tabla. Los comparten los cuadros de texto, las celdas y el modo Redactar.
import {h,btn,dialog,toast,plural} from './ui.mjs';
import {num,toggle,seg,color,pick} from './controls.mjs';
import {BASIC,BUNDLED} from './fonts.mjs';
import {stylesOf} from './richtext.mjs';
const INKS=[['#20222a','Negro'],['#7a1b36','Vino'],['#1769e0','Azul'],['#1f8a4c','Verde'],['#d62839','Rojo'],['#ffffff','Blanco']];
const has=(app,k)=>({get:()=>app.subject()?.[k],set:v=>app.restyle({[k]:v}),end:()=>app.seal()});
const list=l=>l.map(f=>[f.id,f.name]);
// Lista de fuentes por grupos. `set` recibe una familia ya cargada.
export const fontPick=(app,{get,set,own,label='Fuente',bare=true})=>pick(label,[...(own?[['own','Original: '+own.replace(/^[A-Z]{6}\+/,'')]]:[]),{group:'Incluidas',list:list(BUNDLED)},{group:'Básicas',list:list(BASIC)},...(app.fonts.own.length?[{group:'Tuyas',list:list(app.fonts.own)}]:[]),['+','Añadir fuentes…']],
 {bare,get,set:async v=>{if(v==='+'){app.changed();const id=await addFonts(app);if(id)await set(id);return}if(v!=='own'&&await app.fontReady(v))await set(v)}});
export function letters(app){
 const own=app.subject()?.own?.name;return [
  fontPick(app,{own,get:()=>app.subject()?.own?'own':app.subject()?.font,set:v=>app.restyle({font:v,own:undefined})}),num('Tamaño de letra',{...has(app,'size'),min:4,max:400,bare:true}),
  h('div',{class:'group'},toggle('Negrita','bold',{...has(app,'bold'),set:v=>app.restyle({bold:v,own:undefined})}),toggle('Cursiva','italic',{...has(app,'italic'),set:v=>app.restyle({italic:v,own:undefined})}),toggle('Subrayado','underline',has(app,'underline')),toggle('Tachado','strike',has(app,'strike'))),
  color('Color',INKS,has(app,'color'))];
}
export const aligns=app=>seg('Alineación',[['left','Alinear a la izquierda','aleft'],['center','Centrar','acenter'],['right','Alinear a la derecha','aright'],['justify','Justificar','ajustify']],{...has(app,'align'),get:()=>app.subject()?.align??'left'});
export const lists=app=>h('div',{class:'group'},...[['bullet','Lista con viñetas','list'],['number','Lista numerada','numbers']].map(([v,t,ic])=>toggle(t,ic,{get:()=>app.subject()?.list===v,set:on=>app.restyle({list:on?v:undefined})})));
export const stylePick=(app,base=['','Sin estilo'])=>pick('Estilo',[...(base?[base]:[]),...Object.entries(stylesOf(app.now())).map(([id,s])=>[id,s.name])],{bare:true,get:()=>app.subject()?.style??(base?'':'body'),set:id=>app.wearStyle(id)});
// Filas y columnas. run(operación) actúa junto a la celda marcada.
export const tableTools=run=>h('div',{class:'group',role:'group','aria-label':'Filas y columnas'},[['row','Añadir fila debajo','rowadd'],['col','Añadir columna a la derecha','coladd'],['droprow','Quitar fila','rowdel'],['dropcol','Quitar columna','coldel']].map(([op,t,ic])=>btn(t,ic,{onclick:()=>run(op)})));

// Añade fuentes de archivos o del equipo. Devuelve la primera familia añadida.
export async function addFonts(app){
 const local='queryLocalFonts' in window,how=await dialog({title:'Añadir fuentes',body:[h('p',{},'Elige archivos TTF, OTF o TTC. Se guardan en este dispositivo y se incluyen en los PDF que las usen.'),local&&h('p',{class:'mu'},'También puedes tomar las que ya están instaladas en este equipo.')],actions:[{label:'Cancelar'},...(local?[{label:'De este equipo',value:'local'}]:[]),{label:'Elegir archivos',value:'files',class:'main'}]});if(!how)return null;
 try{
  let files;if(how==='files')files=await Promise.all((await app.choose('.ttf,.otf,.ttc,font/ttf,font/otf',true)).map(async f=>({name:f.name,bytes:new Uint8Array(await f.arrayBuffer())})));else files=await installed();if(!files?.length)return null;
  const {added,bad}=await app.busy('Añadiendo fuentes…',()=>app.fonts.add(files));toast([added.length&&plural(added.length,'familia añadida.','familias añadidas.'),...bad].filter(Boolean).join(' '));app.changed();return added[0]??null;
 }catch(e){app.fail(e?.name==='QuotaExceededError'?Object.assign(Error('No queda espacio en este dispositivo para guardar la fuente.'),{code:'store'}):e);return null}
}
async function installed(){
 let all;try{all=await window.queryLocalFonts()}catch{all=[]}if(!all.length){toast('El navegador no dio acceso a las fuentes del equipo. Puedes elegir los archivos.');return null}
 const families=new Map();for(const f of all)families.set(f.family,[...(families.get(f.family)??[]),f]);const chosen=new Set(),box=h('div',{class:'pick-list',role:'group','aria-label':'Fuentes del equipo'}),q=h('input',{type:'search','aria-label':'Buscar una fuente',placeholder:'Buscar',oninput:()=>show()});
 const show=()=>{const t=q.value.trim().toLowerCase();box.replaceChildren(...[...families.keys()].filter(n=>n.toLowerCase().includes(t)).slice(0,120).map(n=>{const i=h('input',{type:'checkbox',onchange:()=>i.checked?chosen.add(n):chosen.delete(n)});i.checked=chosen.has(n);return h('label',{class:'check'},i,n)}))};show();
 if(!await dialog({title:'Fuentes de este equipo',body:[q,box],actions:[{label:'Cancelar'},{label:'Añadir',value:'yes',class:'main'}]})||!chosen.size)return null;
 const out=[];for(const n of chosen)for(const f of families.get(n))if(/^(regular|normal|book|roman|bold|italic|oblique|bold italic|bold oblique|negrita|cursiva|negrita cursiva)$/i.test(f.style)||families.get(n).length===1)out.push({name:f.fullName,ps:f.postscriptName,bytes:new Uint8Array(await (await f.blob()).arrayBuffer())});return out;
}
// Actualizar un estilo a partir del texto elegido, o guardar uno nuevo.
export const styleTools=app=>[app.mode==='write'?stylePick(app,null):stylePick(app),h('div',{class:'line'},btn('Actualizar el estilo','style',{text:true,title:'Cambia todos los textos que lo usan',onclick(){const id=app.subject()?.style||(app.mode==='write'?'body':'');if(!id){toast('Elige antes un estilo para este texto.');return}app.keepStyle(id)}}),btn('Guardar como nuevo',null,{text:true,onclick:()=>app.newStyle()}))];
