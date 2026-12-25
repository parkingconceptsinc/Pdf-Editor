// Documentos y ediciones guardados en este dispositivo. Las contraseñas no se guardan.
const NAME='rugal-pdf-studio',OLD='pci-pdf-studio';
const wait=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
export class Store{
 static async open(onblocked){
  const r=indexedDB.open(NAME,2);r.onupgradeneeded=()=>{for(const s of ['files','work','meta','assets'])if(!r.result.objectStoreNames.contains(s))r.result.createObjectStore(s,{keyPath:'id'})};
  r.onblocked=onblocked;const s=new Store();s.db=await wait(r);s.db.onversionchange=()=>s.db.close();return s;
 }
 #write(stores,fn){return new Promise((ok,no)=>{const t=this.db.transaction(stores,'readwrite');t.oncomplete=()=>ok();t.onabort=t.onerror=()=>no(t.error??Error('No se pudo guardar.'));try{fn(n=>t.objectStore(n));t.commit?.()}catch(e){t.abort();no(e)}})}
 async all(){
  const t=this.db.transaction(['files','work']),[files,work]=await Promise.all([wait(t.objectStore('files').getAll()),wait(t.objectStore('work').getAll())]),saved=new Map(work.map(w=>[w.id,w]));
  return files.sort((a,b)=>a.added-b.added).map(f=>({...f,edits:saved.get(f.id)?.edits??null,log:saved.get(f.id)?.log??[]}));
 }
 add({id,name,blob,sha256,added,fresh,edits,log=[]}){return this.#write(['files','work'],s=>{s('files').put({id,name,blob,sha256,added,...(fresh&&{fresh})});if(edits)s('work').put({id,edits,log})})}
 save(id,edits,log=[]){return this.#write(['work'],s=>s('work').put({id,edits,log}))}
 // Imágenes y archivos añadidos, uno por huella aunque lo usen varios documentos.
 async asset(id){return (await wait(this.db.transaction('assets').objectStore('assets').get(id)))?.blob??null}
 addAsset(id,blob){return this.#write(['assets'],s=>s('assets').put({id,blob}))}
 async sweep(used){const keys=await wait(this.db.transaction('assets').objectStore('assets').getAllKeys()),drop=keys.filter(k=>!used.has(k));if(drop.length)await this.#write(['assets'],s=>drop.forEach(k=>s('assets').delete(k)))}
 async templates(){return (await wait(this.db.transaction('meta').objectStore('meta').get('templates')))?.list??[]}
 setTemplates(list){return this.#write(['meta'],s=>s('meta').put({id:'templates',list}))}
 // Fuentes que añadió la persona: nombre y estilos. Los archivos están con las imágenes.
 async fonts(){return (await wait(this.db.transaction('meta').objectStore('meta').get('fonts')))?.list??[]}
 setFonts(list){return this.#write(['meta'],s=>s('meta').put({id:'fonts',list}))}
 remove(id){return this.#write(['files','work'],s=>{s('files').delete(id);s('work').delete(id)})}
 async migrated(){return new Set((await wait(this.db.transaction('meta').objectStore('meta').get('migrated')))?.ids??[])}
 setMigrated(ids){return this.#write(['meta'],s=>s('meta').put({id:'migrated',ids:[...ids]}))}
}
// Lee los documentos de la versión anterior. Nunca los borra ni los modifica.
export async function oldDocuments(){
 try{
  if(indexedDB.databases&&!(await indexedDB.databases()).some(d=>d.name===OLD))return [];
  const r=indexedDB.open(OLD);let fresh=false;r.onupgradeneeded=()=>{fresh=true;r.transaction.abort()};
  const db=await wait(r).catch(e=>{if(fresh)return null;throw e});if(!db)return [];
  try{return db.objectStoreNames.contains('documents')?await wait(db.transaction('documents').objectStore('documents').getAll()):[]}finally{db.close()}
 }catch{return []}
}
// Una sola pestaña edita a la vez. Al pedir el turno, la otra guarda antes de cederlo.
export async function takeTurn({onlost,flush}){
 const channel=new BroadcastChannel(NAME);let release=null;
 const hold=()=>new Promise(r=>{release=r});
 const lost=()=>{release=null;onlost()};
 channel.onmessage=async({data})=>{if(data!=='ceder'||!release)return;const r=release;release=null;await flush().catch(()=>{});onlost();r()};
 const free=await new Promise(ok=>navigator.locks.request(NAME,{ifAvailable:true},l=>{ok(!!l);return l?hold():undefined}).catch(lost));
 return {free,async claim(){
  channel.postMessage('ceder');
  const got=await new Promise(ok=>{const stop=new AbortController(),t=setTimeout(()=>{stop.abort();ok(false)},4000);navigator.locks.request(NAME,{signal:stop.signal},()=>{clearTimeout(t);ok(true);return hold()}).catch(e=>{if(e.name!=='AbortError'||release)lost()})});
  if(!got)await new Promise(ok=>navigator.locks.request(NAME,{steal:true},()=>{ok();return hold()}).catch(lost));
 }};
}
