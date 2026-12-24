// Clave de los fractales cifrados y lectura de los que ya lleva un PDF.
import {h,btn,icon,dialog,toast,plural} from './ui.mjs';
import {sealText} from './edits.mjs';
import {sealKey,lock,unlock,saltOf,strongPassword} from './seal.mjs';
const PAGES=20,SHORTEST=8;
export const secretMarks=e=>e.water.filter(w=>w.kind==='fractal'&&w.text?.trim());

export class Seals{
 // La clave solo vive en memoria: al cerrar o recargar hay que volver a escribirla.
 #key=null;
 constructor(app,{busy,explain}){Object.assign(this,{app,busy,explain})}
 get ready(){return !!this.#key}
 // Pide una clave nueva. Devuelve false si se cancela.
 async ask(){
  let error='',first='';for(;;){
   const a=h('input',{type:'password','aria-label':'Clave del fractal',placeholder:'Clave',autocomplete:'new-password',value:first}),b=h('input',{type:'password','aria-label':'Repite la clave',placeholder:'Repite la clave',autocomplete:'new-password'});
   const make=btn('Crear una clave segura','dice',{text:true,onclick(){a.value=b.value=strongPassword();a.type='text';a.select()}});
   if(!await dialog({title:'Clave del fractal cifrado',body:[error&&h('div',{class:'note bad',role:'alert'},error),h('p',{},'Con esta clave se cifra el mensaje y con ella se lee después. No se guarda en el PDF ni en este dispositivo: apúntala, porque sin ella no se puede recuperar.'),a,b,h('div',{class:'line'},make)],actions:[{label:'Cancelar'},{label:'Usar esta clave',value:'yes',class:'main'}]}))return false;
   first=a.value;error=a.value.length<SHORTEST?`Usa al menos ${SHORTEST} caracteres.`:a.value!==b.value?'Las dos claves no coinciden.':'';
   if(!error){this.#key=await sealKey(a.value);this.app.changed();return true}
  }
 }
 // Cifra los mensajes de una copia: {id de la marca: mensaje cifrado}.
 async lock(edits,ctx){const out={};for(const w of secretMarks(edits)){const text=sealText(edits,w,ctx);if(text)out[w.id]=await lock(text,this.#key)}return out}

 async read(){
  const doc=this.app.doc;if(doc?.status!=='ready')return;let list;
  try{list=await this.busy('Buscando fractales cifrados…',async()=>{
   let found=await this.app.ask('seals');const total=Math.min(PAGES,doc.info.pages.length);
   for(let i=0;i<total&&!found.length;i++){document.getElementById('busy').textContent=`Mirando el dibujo: página ${i+1} de ${total}…`;found=await this.app.ask('scan',i)}return found})}catch(e){toast(this.explain(e));return}
  if(!list.length){await dialog({title:'Sin fractales cifrados',body:[h('p',{},'Este PDF no lleva ningún mensaje cifrado que se pueda leer.'),h('p',{class:'mu'},`Si acabas de crear uno aquí, abre la copia exportada. Si es una foto o un escaneo, el código del centro debe verse entero y enfocado${doc.info.pages.length>PAGES?'; se miraron las primeras '+PAGES+' páginas':''}.`)],actions:[{label:'Entendido',class:'main',focus:true}]});return}
  const keys=new Map(),open=async make=>{const out=[];for(const d of list){const salt=saltOf(d),id=salt.join();if(!keys.has(id))keys.set(id,await make(salt));const text=await unlock(d,keys.get(id));if(text!==null)out.push(text)}keys.clear();return out};
  let texts=this.#key?await open(async()=>this.#key):[],error='';
  while(!texts.length){
   const i=h('input',{type:'password','aria-label':'Clave',placeholder:'Clave',autocomplete:'off'});
   if(!await dialog({title:'Leer el fractal cifrado',body:[error&&h('div',{class:'note bad',role:'alert'},error),h('p',{},`Hay ${plural(list.length,'mensaje cifrado','mensajes cifrados')}. Escribe la clave con la que se creó.`),i],actions:[{label:'Cancelar'},{label:'Leer',value:'yes',class:'main'}]}))return;
   texts=await this.busy('Comprobando la clave…',()=>open(salt=>sealKey(i.value,salt)));error='La clave no es esa, o alguien cambió el contenido del fractal.';
  }
  const rest=list.length-texts.length;
  await dialog({title:'Mensaje del fractal',body:[h('div',{class:'note good'},icon('check',18),h('span',{},'El mensaje es auténtico: se cifró con esta clave y no ha cambiado.')),texts.map(t=>h('p',{class:'secret'},t)),h('p',{class:'mu'},'Esto confirma el mensaje, no el resto del documento. Para saber si el PDF es el mismo, compara su huella SHA-256.'),rest>0&&h('p',{class:'mu'},`${plural(rest,'mensaje no se abre','mensajes no se abren')} con esta clave.`)],actions:[{label:'Cerrar',class:'main',focus:true}]});
 }
}
