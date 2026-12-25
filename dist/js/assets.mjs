// Imágenes que añade la persona. Se guardan sin EXIF, ubicación ni otros datos de la cámara.
export const MAX_PIXELS=24e6;
export const hexHash=async b=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');
// Quita los segmentos con datos personales de un JPEG sin volver a comprimirlo.
// Devuelve null si no es un JPEG normal: entonces lo convierte el navegador.
export function cleanJpeg(b){
 if(b[0]!==255||b[1]!==216)return null;const keep=[b.subarray(0,2)],v=new DataView(b.buffer,b.byteOffset,b.length);let i=2,turn=1,w=0,h=0,comps=0;
 while(i+4<=b.length){
  if(b[i]!==255)return null;const t=b[i+1];if(t===255){i++;continue}const len=v.getUint16(i+2),end=i+2+len;if(end>b.length)return null;
  if(t===0xe1&&String.fromCharCode(...b.subarray(i+4,i+8))==='Exif')turn=orientation(b.subarray(i+10,end))??turn;
  if(t>=0xc0&&t<=0xcf&&![0xc4,0xc8,0xcc].includes(t)){h=v.getUint16(i+5);w=v.getUint16(i+7);comps=b[i+9];if(t>0xc2)return null}
  // Se conservan el formato, el perfil de color y los datos de color de Adobe.
  if(!(t>=0xe0&&t<=0xef||t===0xfe)||t===0xe0||t===0xe2&&String.fromCharCode(...b.subarray(i+4,i+15))==='ICC_PROFILE'||t===0xee)keep.push(b.subarray(i,end));
  i=end;if(t===0xda){
   // Tras los datos de la imagen puede haber miniaturas u otras fotos: se cortan en el final de la primera.
   let e=i;while(e+1<b.length&&!(b[e]===255&&b[e+1]===0xd9))e++;if(e+1>=b.length)return null;keep.push(b.subarray(i,e+2));break}
 }
 if(!w||!h)return null;const out=new Uint8Array(keep.reduce((s,k)=>s+k.length,0));let o=0;for(const k of keep){out.set(k,o);o+=k.length}
 return {bytes:out,w,h,turn,comps};
}
function orientation(t){
 try{const v=new DataView(t.buffer,t.byteOffset,t.length),le=v.getUint16(0)===0x4949,at=v.getUint32(4,le),n=v.getUint16(at,le);for(let k=0;k<n;k++)if(v.getUint16(at+2+k*12,le)===0x112)return v.getUint16(at+10+k*12,le)}catch{}return null;
}
async function redraw(source,type){
 const k=Math.min(1,Math.sqrt(MAX_PIXELS/(source.width*source.height))),w=Math.max(1,Math.round(source.width*k)),h=Math.max(1,Math.round(source.height*k)),c=new OffscreenCanvas(w,h),x=c.getContext('2d');
 if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,w,h)}x.imageSmoothingQuality='high';x.drawImage(source,0,0,w,h);source.close?.();return {blob:await c.convertToBlob({type,quality:.95}),w,h,reduced:k<1};
}
// decode(blob): convierte con el motor los formatos que el navegador no abre, como TIFF.
export async function readImage(file,decode){
 const bytes=new Uint8Array(await file.arrayBuffer()),jpeg=cleanJpeg(bytes);let r;
 // Un JPEG con varios escaneos (progresivo) se corta en el primer final de imagen, que es el correcto.
 if(jpeg&&jpeg.turn===1&&jpeg.comps!==4&&jpeg.w*jpeg.h<=MAX_PIXELS)r={blob:new Blob([jpeg.bytes],{type:'image/jpeg'}),w:jpeg.w,h:jpeg.h};
 else{
  let bmp;try{bmp=await createImageBitmap(new Blob([bytes],{type:file.type}),{imageOrientation:'from-image'})}
  catch{const d=await decode(new Blob([bytes]));bmp=await createImageBitmap(new Blob([d.data],{type:d.type}))}
  r=await redraw(bmp,jpeg?'image/jpeg':'image/png');
 }
 return {...r,id:await hexHash(await r.blob.arrayBuffer())};
}
// Archivos guardados que usa un documento o una plantilla.
export function assetIds(e){return new Set([...(e?.marks??[]).map(m=>m.asset),...(e?.water??[]).map(w=>w.asset),...(e?.added??[]).map(a=>a.from),...(e?.story?.pars??[]).map(p=>p?.block?.asset)].filter(a=>a&&a!=='self'))}
