// Un worker para cada motor. Atiende los mensajes en orden.
const load={
 mupdf:async()=>new (await import('./mupdf-engine.mjs')).MupdfEngine(),
 async pdfium(){
  const [{PdfiumEngine},wasm]=await Promise.all([import('./pdfium-engine.mjs'),fetch(new URL('../vendor/pdfium/pdfium.wasm',import.meta.url)).then(r=>{if(!r.ok)throw Error('Falta un archivo de la aplicación.');return r.arrayBuffer()})]);
  return new PdfiumEngine(wasm);
 },
};
// El motor llega en el nombre: la copia sin conexión no conserva los parámetros de la dirección.
const engine=load[self.name]();engine.catch(()=>{});
let queue=Promise.resolve();
self.onmessage=({data:{id,method,args}})=>{
 queue=queue.then(async()=>{
  try{
   const value=await (await engine)[method](...args),out=value instanceof Uint8Array?value:value?.data;
   self.postMessage({id,value},out?.buffer?[out.buffer]:[]);
  }catch(e){
   // Tras quedarse sin memoria el motor no es fiable: el cliente lo reinicia.
   const fatal=e instanceof WebAssembly.RuntimeError||e instanceof RangeError||/abort|out of memory|malloc|allocat/i.test(e?.message??'');
   self.postMessage({id,fatal,error:{message:e?.message??String(e),code:fatal?'crash':e?.code??'error',wrong:e?.wrong}});
  }
 });
};
