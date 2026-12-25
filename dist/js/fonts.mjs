// Familias de letra: las básicas, las incluidas en la aplicación y las que añade la persona.
// Cada estilo de una familia es un archivo guardado con el nombre fuente:<familia>:<r|b|i|z>.
import {readFont} from './sfnt.mjs';
export const BASIC=[{id:'sans',name:'Helvetica',css:'Arial,Helvetica,sans-serif'},{id:'serif',name:'Times',css:'"Times New Roman",Times,serif'},{id:'mono',name:'Courier',css:'"Courier New",Courier,monospace'}];
export const BUNDLED=[{id:'source-sans-3',name:'Source Sans'},{id:'source-serif-4',name:'Source Serif'},{id:'montserrat',name:'Montserrat'},{id:'lora',name:'Lora'}];
export const STYLES=['r','b','i','z'];
export const styleOf=(bold,italic)=>italic?(bold?'z':'i'):bold?'b':'r';
export const fontKey=(family,style)=>`fuente:${family}:${style}`;
export const isBasic=id=>!id||id==='sans'||id==='serif'||id==='mono';
export const familyKeys=id=>STYLES.map(s=>fontKey(id,s));
// Estilos en orden de preferencia cuando la familia no tiene el que se pide.
export const NEAREST={r:['r','i','b','z'],b:['b','z','r','i'],i:['i','r','z','b'],z:['z','b','i','r']};
const slug=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'fuente';

export class Fonts{
 #ready=new Map();#own=[];
 // send(id, blob): entrega el archivo al motor. store: donde se guardan las añadidas.
 constructor({send,store}){this.send=send;this.store=store}
 // Las añadidas por la persona: [{id,name,styles}].
 set own(list){this.#own=list}get own(){return this.#own}
 get keys(){return this.#own.flatMap(f=>f.styles.map(s=>fontKey(f.id,s)))}
 get all(){return [...BASIC,...BUNDLED,...this.#own]}
 find(id){return this.all.find(f=>f.id===id)}
 css(id){const f=BASIC.find(f=>f.id===(id??'sans'));return f?f.css:`"rugal-${id}",Arial,sans-serif`}
 has(id,bold,italic){const f=this.#own.find(f=>f.id===id);return !f||f.styles.includes(styleOf(bold,italic))}
 // Prepara una familia para el motor y para escribir en pantalla. Devuelve false si falta.
 use(id){
  if(isBasic(id))return Promise.resolve(true);let job=this.#ready.get(id);
  if(!job){job=this.#load(id);this.#ready.set(id,job);job.then(ok=>{if(!ok)this.#ready.delete(id)},()=>this.#ready.delete(id))}return job;
 }
 async #load(id){
  const inside=BUNDLED.some(f=>f.id===id);let any=false;
  await Promise.all(STYLES.map(async s=>{
   const key=fontKey(id,s),blob=inside?await fetch(new URL(`../vendor/fonts/${id}-${s}.ttf`,import.meta.url)).then(r=>r.ok?r.blob():null):await this.store()?.asset(key).catch(()=>null);
   if(!blob)return;any=true;this.send(key,blob);await this.#show(id,s,await blob.arrayBuffer());
  }));return any;
 }
 async #show(id,s,bytes){const f=new FontFace('rugal-'+id,bytes,{weight:s==='b'||s==='z'?'700':'400',style:s==='i'||s==='z'?'italic':'normal'});try{document.fonts.add(await f.load())}catch{/* El navegador no la dibuja mientras se escribe, pero el PDF sí la lleva. */}}
 // Añade archivos de fuente. Devuelve {added, bad}: familias añadidas y motivos de los rechazos.
 async add(files){
  const bad=[],families=new Map(),store=this.store();if(!store)throw Error('Este navegador no permite guardar fuentes.');
  for(const {name,bytes,ps} of files){
   const f=readFont(bytes,ps);if(!f||!f.family){bad.push(`${name}: no es una fuente TTF u OTF que se pueda leer.`);continue}
   if(!f.allowed){bad.push(`${f.family}: su licencia no permite incluirla en un PDF.`);continue}
   const id='mia-'+slug(f.family),s=styleOf(f.bold,f.italic),g=families.get(id)??{id,name:f.family,faces:new Map()},had=g.faces.get(s);
   // Entre varias del mismo estilo (fina, normal, media) se prefiere la normal o la negrita.
   const want=f.bold?700:400;if(!had||Math.abs(f.weight-want)<Math.abs(had.weight-want))g.faces.set(s,f);families.set(id,g);
  }
  for(const {id,name,faces} of families.values()){
   for(const [s,f] of faces)await store.addAsset(fontKey(id,s),new Blob([f.bytes],{type:'font/sfnt'}));
   const old=this.#own.find(f=>f.id===id);this.#own=[...this.#own.filter(f=>f!==old),{id,name,styles:[...new Set([...(old?.styles??[]),...faces.keys()])]}].sort((a,b)=>a.name.localeCompare(b.name));this.#ready.delete(id);await this.use(id);
  }
  if(families.size)await store.setFonts(this.#own);return {added:[...families.values()].map(f=>f.id),bad};
 }
}
