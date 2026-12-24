// Segundo motor, independiente del que escribe: comprueba cada copia exportada
// y abre en solo lectura los archivos que el motor principal no admite.
import {init} from '../vendor/pdfium/pdfium.js';
const BGRA=4,WITH_NOTES=0x01,AS_RGBA=0x10,PASSWORD_ERROR=4,MAX_PIXELS=24e6;
const fold=s=>s.toLowerCase().replace(/\s+/g,' ').trim();
const fail=(code,message,extra)=>Object.assign(Error(message),{code},extra);
export class PdfiumEngine{
 #ready;#docs=new Map();
 constructor(wasmBinary){this.#ready=init({wasmBinary}).then(api=>{api.PDFiumExt_Init();return api})}
 #load(api,bytes,password){
  const {pdfium}=api,ptr=pdfium.wasmExports.malloc(Math.max(1,bytes.length));if(!ptr)throw fail('memory','No hay memoria suficiente para comprobar este PDF.');
  pdfium.HEAPU8.set(bytes,ptr);const doc=bytes.length?api.FPDF_LoadMemDocument(ptr,bytes.length,password??''):0;
  const free=()=>{if(doc)api.FPDF_CloseDocument(doc);pdfium.wasmExports.free(ptr)};
  if(!doc){const code=bytes.length?api.FPDF_GetLastError():0;free();throw code===PASSWORD_ERROR?fail('password','Este PDF necesita contraseña.',{wrong:password!==undefined}):fail('invalid','No se puede abrir el PDF.')}
  return {doc,free};
 }
 // areas: zonas censuradas en puntos de la página vista; words: textos censurados.
 async verify(bytes,{pages,password,areas=[],words=[],clean=false}){
  const api=await this.#ready;let file;
  try{file=this.#load(api,bytes,password)}catch(e){return {ok:false,reason:e.message}}
  try{
   const n=api.FPDF_GetPageCount(file.doc);
   if(n!==pages)return {ok:false,reason:`La copia tiene ${n} páginas en lugar de ${pages}.`};
   for(let i=0;i<n;i++){const p=api.FPDF_LoadPage(file.doc,i);if(!p)return {ok:false,reason:`La página ${i+1} de la copia no se puede leer.`};api.FPDF_ClosePage(p)}
   if(areas.length||clean){
    const bad=this.#hidden(api,file.doc,words);if(bad)return {ok:false,reason:bad};const also=this.#leaks(api,file.doc,n,areas,words);if(typeof also==='string')return {ok:false,reason:also};return {ok:true,pages:n,also};
   }
   return {ok:true,pages:n,also:[]};
  }finally{file.free()}
 }
 #utf16(api,read){const need=read(0,0);if(need<=2)return '';const p=api.pdfium.wasmExports.malloc(need);try{read(p,need);return new TextDecoder('utf-16le').decode(api.pdfium.HEAPU8.slice(p,p+need-2))}finally{api.pdfium.wasmExports.free(p)}}
 // Datos que no se ven: adjuntos, propiedades y marcadores.
 #hidden(api,doc,words){
  if(api.FPDFDoc_GetAttachmentCount(doc)>0)return 'La copia todavía contiene archivos adjuntos.';
  for(const k of ['Title','Author','Subject','Keywords','Creator','Producer'])if(this.#utf16(api,(p,n)=>api.FPDF_GetMetaText(doc,k,p,n)))return 'La copia todavía contiene propiedades del documento.';
  const list=words.map(fold).filter(w=>w.length>2),seen=new Set(),walk=b=>{for(;b&&!seen.has(b);b=api.FPDFBookmark_GetNextSibling(doc,b)){seen.add(b);const t=fold(this.#utf16(api,(p,n)=>api.FPDFBookmark_GetTitle(b,p,n)));if(list.some(w=>t.includes(w)))return true;if(walk(api.FPDFBookmark_GetFirstChild(doc,b)))return true}return false};
  return list.length&&walk(api.FPDFBookmark_GetFirstChild(doc,0))?'El índice de la copia todavía contiene texto censurado.':'';
 }
 // Lee cada letra de la copia. Si alguna está en una zona censurada, devuelve el motivo.
 #leaks(api,doc,n,areas,words){
  const {pdfium}=api,mem=pdfium.wasmExports.malloc(40),list=[...new Set(words.map(fold))].filter(w=>w.length>3),also=[];
  try{
   for(let i=0;i<n;i++){
    const page=api.FPDF_LoadPage(doc,i),text=api.FPDFText_LoadPage(page),count=api.FPDFText_CountChars(text),mine=areas.filter(a=>a.page===i).map(a=>a.rect),W=Math.round(api.FPDF_GetPageWidthF(page)*10),H=Math.round(api.FPDF_GetPageHeightF(page)*10);let all='';
    try{
     for(let c=0;c<count;c++){
      const u=api.FPDFText_GetUnicode(text,c);all+=u?String.fromCodePoint(u):'';if(!mine.length||u<=32||!api.FPDFText_GetCharBox(text,c,mem,mem+8,mem+16,mem+24))continue;
      const v=new DataView(pdfium.HEAPU8.buffer,mem,40),[l,r,b,t]=[0,8,16,24].map(o=>v.getFloat64(o,true));api.FPDF_PageToDevice(page,0,0,W,H,0,(l+r)/2,(b+t)/2,mem+32,mem+36);
      const w=new DataView(pdfium.HEAPU8.buffer,mem,40),x=w.getInt32(32,true)/10,y=w.getInt32(36,true)/10;if(mine.some(a=>x>a[0]&&x<a[2]&&y>a[1]&&y<a[3]))return `Queda texto legible en una zona censurada de la página ${i+1}.`;
     }
    }finally{api.FPDFText_ClosePage(text);api.FPDF_ClosePage(page)}
    if(list.length){const s=fold(all);for(const w of list)if(s.includes(w))also.push({text:w,page:i})}
   }
   return also;
  }finally{pdfium.wasmExports.free(mem)}
 }
 async open(id,source,password){
  const api=await this.#ready;this.close(id);const file=this.#load(api,new Uint8Array(await source.arrayBuffer()),password),pages=[];
  for(let i=0;i<api.FPDF_GetPageCount(file.doc);i++){const p=api.FPDF_LoadPage(file.doc,i);if(!p)break;pages.push({w:api.FPDF_GetPageWidthF(p),h:api.FPDF_GetPageHeightF(p)});api.FPDF_ClosePage(p)}
  if(!pages.length){file.free();throw fail('invalid','El PDF no tiene páginas legibles.')}
  this.#docs.set(id,{...file,pages});
  return {pages,title:'',repaired:false,signed:false,encrypted:password!==undefined,can:{annotate:false,edit:false},outline:[],backup:true};
 }
 async render(id,src,{scale,rot=0}){
  const api=await this.#ready,file=this.#docs.get(id);if(!file)throw fail('closed','El documento ya no está abierto.');
  const {w,h}=file.pages[src],[vw,vh]=rot%180?[h,w]:[w,h],s=Math.min(scale,Math.sqrt(MAX_PIXELS/(vw*vh))),width=Math.max(1,Math.round(vw*s)),height=Math.max(1,Math.round(vh*s));
  const page=api.FPDF_LoadPage(file.doc,src),bmp=api.FPDFBitmap_CreateEx(width,height,BGRA,0,0);
  try{
   if(!page||!bmp)throw fail('memory','No se pudo dibujar la página.');
   api.FPDFBitmap_FillRect(bmp,0,0,width,height,0xffffffff);api.FPDF_RenderPageBitmap(bmp,page,0,0,width,height,rot/90,WITH_NOTES|AS_RGBA);
   const at=api.FPDFBitmap_GetBuffer(bmp),data=new Uint8ClampedArray(api.pdfium.HEAPU8.slice(at,at+width*height*4));for(let i=3;i<data.length;i+=4)data[i]=255;
   return {width,height,data,boxes:{}};
  }finally{if(bmp)api.FPDFBitmap_Destroy(bmp);if(page)api.FPDF_ClosePage(page)}
 }
 close(id){this.#docs.get(id)?.free();this.#docs.delete(id)}
}
