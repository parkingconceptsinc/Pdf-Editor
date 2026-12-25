// Historial de cambios de un documento. Cada anotación incluye la huella de la anterior:
// si alguien altera o quita una, las siguientes dejan de cuadrar.
import {plural} from './ui.mjs';
import {hexHash} from './assets.mjs';
const WHAT={note:['una nota','notas'],highlight:['un resaltado','resaltados'],ink:['un trazo','trazos'],text:['un texto','textos'],image:['una imagen','imágenes'],table:['una tabla','tablas'],rect:['un cuadro','cuadros'],ellipse:['una elipse','elipses'],line:['una línea','líneas'],arrow:['una flecha','flechas'],redact:['una censura','censuras']};
// Nunca copia el contenido: el historial puede acompañar a una copia censurada.
export function describe(a,b){
 const out=[],at=(e,src)=>{const i=e.pages.findIndex(p=>p.src===src);return i<0?'':` (página ${i+1})`},old=new Map(a.marks.map(m=>[m.id,m])),now=new Map(b.marks.map(m=>[m.id,m]));
 const say=(verb,list,e)=>{const by=new Map();for(const m of list)by.set(m.type,[...(by.get(m.type)??[]),m]);for(const [t,l] of by)out.push(l.length===1?`${verb} ${WHAT[t][0]}${at(e,l[0].page)}`:`${verb} ${l.length} ${WHAT[t][1]}`)};
 say('Añade',b.marks.filter(m=>!old.has(m.id)),b);say('Quita',a.marks.filter(m=>!now.has(m.id)),a);say('Cambia',b.marks.filter(m=>old.has(m.id)&&old.get(m.id)!==m),b);
 const cut=b.erased.length-a.erased.length;if(cut)out.push(cut>0?`Retira ${plural(cut,'elemento original','elementos originales')} de la página${at(b,b.erased.at(-1).page)}`:`Devuelve ${plural(-cut,'elemento original','elementos originales')}`);
 if(!a.story!==!b.story)out.push(b.story?'Añade un documento de texto':'Quita el documento de texto');else if(a.story!==b.story)out.push(['text','runs','pars'].some(k=>a.story[k]!==b.story[k])?'Cambia el documento de texto':'Cambia el formato del documento de texto');
 if(a.styles!==b.styles)out.push('Cambia un estilo de texto');
 const A=a.pages.map(p=>p.src),B=b.pages.map(p=>p.src),gone=A.filter(s=>!B.includes(s)).length,more=B.filter(s=>!A.includes(s)).length;if(gone)out.push(`Elimina ${plural(gone,'página','páginas')}`);if(more)out.push(`Añade ${plural(more,'página','páginas')}`);
 if(!gone&&!more&&A.join()!==B.join())out.push('Cambia el orden de las páginas');const turned=b.pages.filter(p=>{const o=a.pages.find(q=>q.src===p.src);return o&&o.rot!==p.rot}).length;if(turned)out.push(`Gira ${plural(turned,'página','páginas')}`);
 if(a.replacements!==b.replacements)out.push(b.replacements.length>a.replacements.length?'Reemplaza texto en el documento':'Deshace un reemplazo de texto');
 if(a.water!==b.water)out.push(b.water.length>a.water.length?'Añade una marca de agua':b.water.length<a.water.length?'Quita una marca de agua':'Cambia una marca de agua');
 if(a.folio!==b.folio)out.push(b.folio?(a.folio?'Cambia la numeración de folios':'Numera los folios'):'Quita la numeración de folios');
 if(a.clean!==b.clean)out.push(b.clean?'Activa la limpieza de datos ocultos':'Desactiva la limpieza de datos ocultos');if(a.raster!==b.raster)out.push(b.raster?'Convertirá en imagen las páginas censuradas':'Conserva el texto de las páginas censuradas');
 return out.join('. ');
}
export class Log{
 #root;#key=null;#job=Promise.resolve();
 constructor(root,items=[]){this.#root=root;this.items=items}
 // Con la misma clave, los cambios seguidos (arrastrar, escribir) son una sola anotación.
 add(text,key=null){
  if(!text)return;const last=this.items.at(-1);if(key&&key===this.#key&&last&&!last.hash){last.at=new Date().toISOString();if(!/^(Añade|Retira)/.test(last.text))last.text=text}
  else{this.items=[...this.items,{at:new Date().toISOString(),text}];this.#key=key}
 }
 // Cierra las anotaciones terminadas. Con `all`, también la que está en curso.
 seal(all=false){return this.#job=this.#job.then(async()=>{const end=this.items.length-(all||!this.#key?0:1);for(let i=0;i<end;i++){const e=this.items[i];if(!e.hash)e.hash=await link(this.items[i-1]?.hash??this.#root,e)}})}
}
const link=(before,{at,text})=>hexHash(new TextEncoder().encode(`${before}\n${at}\n${text}`));
// Posición de la primera anotación que no cuadra, o -1.
export async function broken(root,items){let before=root;for(const [i,e] of items.entries()){if(e.hash!==await link(before,e))return i;before=e.hash}return -1}
