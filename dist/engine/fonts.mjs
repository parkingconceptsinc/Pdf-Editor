// Fuentes de los textos añadidos: siempre incrustadas, para que se vean igual en cualquier equipo.
import * as mupdf from '../vendor/mupdf/mupdf.js';
const NAMES={sans:['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'],serif:['Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic'],mono:['Courier','Courier-Bold','Courier-Oblique','Courier-BoldOblique']};
// Distancia de la parte alta de la línea a la base del texto, en proporción al cuerpo.
export const BASE={sans:.947,serif:.938,mono:.867};
export const LEADING=1.2;
const shared=new Map();
export function standard(family,bold,italic){const name=(NAMES[family]??NAMES.sans)[(bold?1:0)+(italic?2:0)];if(!shared.has(name))shared.set(name,new mupdf.Font(name));return {key:name,font:shared.get(name),gid:c=>shared.get(name).encodeCharacter(c.codePointAt(0))}}

// Letras que cada fuente de la página sabe escribir, leídas de lo que la página ya dibuja.
export function pageFonts(page){
 const out=new Map(),see=text=>text.walk({showGlyph(font,trm,gid,uni){if(gid<0||uni<0)return;const k=font.getName();let f=out.get(k);if(!f)out.set(k,f={font,map:new Map(),clash:false});const c=String.fromCodePoint(uni),had=f.map.get(c);if(had===undefined)f.map.set(c,gid);else if(had!==gid&&c.trim())f.clash=true}});
 const dev=new mupdf.Device({fillText:see,strokeText:see,ignoreText:see,clipText:see,clipStrokeText:see});
 try{page.runPageContents(dev,mupdf.Matrix.identity);dev.close()}finally{dev.destroy()}return out;
}
const hex=g=>g.toString(16).padStart(4,'0');
// Una fuente incrustada solo se reutiliza si dibuja lo mismo desde el PDF que directamente.
export function faithful(font,gids){
 const size=20,list=[...new Set(gids)].slice(0,40),w=list.length*size*1.4+20,doc=new mupdf.PDFDocument();
 try{
  const ref=doc.addFont(font),obj=doc.addPage([0,0,w,40],0,{Font:{F:ref}},list.map((g,i)=>`BT /F ${size} Tf ${10+i*size*1.4} 12 Td <${hex(g)}> Tj ET`).join('\n'));doc.insertPage(-1,obj);
  const page=doc.loadPage(0),a=page.toPixmap(mupdf.Matrix.identity,mupdf.ColorSpace.DeviceGray,false),b=new mupdf.Pixmap(mupdf.ColorSpace.DeviceGray,[0,0,Math.ceil(w),40],false);b.clear(255);
  const dev=new mupdf.DrawDevice(mupdf.Matrix.identity,b),text=new mupdf.Text();list.forEach((g,i)=>text.showGlyph(font,[size,0,0,-size,10+i*size*1.4,28],g,0));dev.fillText(text,mupdf.Matrix.identity,mupdf.ColorSpace.DeviceGray,[0],1);dev.close();
  const p=a.getPixels(),q=b.getPixels();let diff=0,ink=0;for(let i=0;i<p.length;i++){diff+=Math.abs(p[i]-q[i]);ink+=255-q[i]}
  dev.destroy();text.destroy();a.destroy();b.destroy();page.destroy();return diff<=ink*.12;
 }catch{return false}finally{doc.destroy()}
}
export {hex};
