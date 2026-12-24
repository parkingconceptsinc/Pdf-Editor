// Cliente de los motores. Si uno se cierra por falta de memoria, lo reinicia,
// vuelve a abrir el documento y repite la petición una vez.
export class Engine{
 #kind;#worker=null;#next=1;#pending=new Map();#open=new Map();#assets=new Map();
 constructor(kind){this.#kind=kind}
 #start(){
  const w=this.#worker=new Worker(new URL('../engine/worker.mjs',import.meta.url),{type:'module',name:this.#kind});
  w.onmessage=({data})=>{const p=this.#pending.get(data.id);this.#pending.delete(data.id);if(data.error)p?.reject(Object.assign(Error(data.error.message),data.error));else p?.resolve(data.value);if(data.fatal)this.stop()};
  for(const [id,blob] of this.#assets)this.#send('asset',[id,blob]).catch(()=>{});
  w.onerror=e=>{e.preventDefault();this.stop('No se pudo cargar una parte de la aplicación. Recarga la página.','broken')};
 }
 stop(reason='El motor se reinició.',code='crash'){
  this.#worker?.terminate();this.#worker=null;
  for(const p of this.#pending.values())p.reject(Object.assign(Error(reason),{code}));this.#pending.clear();
 }
 #send(method,args){if(!this.#worker)this.#start();return new Promise((resolve,reject)=>{const id=this.#next++;this.#pending.set(id,{resolve,reject});this.#worker.postMessage({id,method,args})})}
 async open(id,blob,password){const info=await this.#send('open',[id,blob,password]);this.#open.set(id,[blob,password]);return info}
 // Imágenes y archivos añadidos: si el motor se reinicia, los vuelve a recibir.
 asset(id,blob){if(this.#assets.has(id))return;this.#assets.set(id,blob);if(this.#worker)this.#send('asset',[id,blob]).catch(()=>{})}
 close(id){this.#open.delete(id);return this.#worker?this.#send('close',[id]).catch(()=>{}):Promise.resolve()}
 async call(method,...args){
  try{return await this.#send(method,args)}
  catch(e){
   if(e.code!=='closed'&&e.code!=='crash')throw e;
   const file=this.#open.get(args[0]);if(file)await this.#send('open',[args[0],...file]);else if(e.code==='closed')throw e;
   return this.#send(method,args);
  }
 }
 get idle(){return !this.#open.size&&!this.#pending.size}
}
// Dibuja de una en una: primero lo visible, después las miniaturas. Una petición
// nueva con la misma clave sustituye a la anterior, que se resuelve con null.
export class RenderQueue{
 #jobs=new Map();#busy=false;
 request(key,priority,job){this.cancel(key);return new Promise((resolve,reject)=>{this.#jobs.set(key,{priority,job,resolve,reject});this.#run()})}
 cancel(key){this.#jobs.get(key)?.resolve(null);this.#jobs.delete(key)}
 async #run(){
  if(this.#busy||!this.#jobs.size)return;this.#busy=true;
  const [key,j]=[...this.#jobs].reduce((a,b)=>b[1].priority<a[1].priority?b:a);this.#jobs.delete(key);
  try{j.resolve(await j.job())}catch(e){j.reject(e)}
  this.#busy=false;this.#run();
 }
}
