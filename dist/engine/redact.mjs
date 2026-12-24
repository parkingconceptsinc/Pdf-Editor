// Censura definitiva: quita texto, píxeles y dibujos de las zonas marcadas y limpia los datos ocultos.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import {contentOf,encode} from './compose.mjs';
import {quadRect} from '../js/geometry.mjs';
const DPI=200;
const inside=(r,x,y)=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];

// Texto que hay dentro de las zonas, incluido el invisible (por ejemplo, el de un OCR).
export function textUnder(page,quads){
 const rects=quads.map(quadRect),out=[],st=page.toStructuredText('preserve-whitespace');let line='';const end=()=>{if(line.trim())out.push(line.trim());line=''};
 try{st.walk({onChar(c,o,f,s,q){const r=quadRect(q);if(rects.some(b=>inside(b,(r[0]+r[2])/2,(r[1]+r[3])/2)))line+=c;else end()},endLine:end})}finally{st.destroy()}
 return out;
}
// Dibujos con forma propia que sobresalen de una zona: lo que queda fuera puede dar pistas.
function sticksOut(page,quads){
 const rects=quads.map(quadRect),stroke=new mupdf.StrokeState({lineCap:'Butt',lineJoin:'Miter',lineWidth:1,miterLimit:10});let found=false;
 const see=(path,ctm)=>{if(found)return;let points=0,curves=0;path.walk({moveTo(){points++},lineTo(){points++},curveTo(){curves++}});if(!curves&&points<=5)return;
  const b=path.getBounds(stroke,ctm);found=rects.some(r=>b[0]<r[2]&&b[2]>r[0]&&b[1]<r[3]&&b[3]>r[1]&&!(b[0]>=r[0]-1&&b[2]<=r[2]+1&&b[1]>=r[1]-1&&b[3]<=r[3]+1))};
 const dev=new mupdf.Device({fillPath:(p,e,m)=>see(p,m),strokePath:(p,s,m)=>see(p,m)});try{page.run(dev,mupdf.Matrix.identity);dev.close()}finally{dev.destroy();stroke.destroy()}return found;
}
export function redactPage(doc,index,quads,{raster=false}={}){
 let page=doc.loadPage(index);const obj=page.getObject(),texts=textUnder(page,quads),vector=sticksOut(page,quads);page.destroy();
 // Contenido propio de esta página: el original puede estar compartido con otras.
 obj.put('Contents',doc.addStream(Uint8Array.from(contentOf(obj),c=>c.charCodeAt(0)),{}));
 const res=obj.getInheritable('Resources');if(res.isDictionary()){const own=doc.newDictionary();res.forEach((v,k)=>own.put(k,v));obj.put('Resources',own)}
 obj.delete('Annots');page=doc.loadPage(index);
 try{
  const a=page.createAnnotation('Redact');a.setQuadPoints(quads);
  page.applyRedactions(true,mupdf.PDFPage.REDACT_IMAGE_PIXELS,mupdf.PDFPage.REDACT_LINE_ART_REMOVE_IF_COVERED,mupdf.PDFPage.REDACT_TEXT_REMOVE);
 }finally{page.destroy()}
 if(raster)flatten(doc,index);
 return {texts,vector:vector&&!raster};
}
// Sustituye la página por una imagen: no queda texto, dibujo ni objeto alguno debajo.
function flatten(doc,index){
 const page=doc.loadPage(index),obj=page.getObject(),[x0,y0,x1,y1]=page.getBounds(),k=DPI/72,w=Math.round((x1-x0)*k),h=Math.round((y1-y0)*k),pix=new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB,[0,0,w,h],false);
 pix.clear(255);const dev=new mupdf.DrawDevice([k,0,0,k,-x0*k,-y0*k],pix);page.run(dev,mupdf.Matrix.identity);dev.close();dev.destroy();
 const image=doc.addImage(new mupdf.Image(pix.asJPEG(88))),inv=mupdf.Matrix.invert(page.getTransform()),m=inv.map(v=>v.toFixed(5)).join(' ');pix.destroy();page.destroy();
 obj.put('Resources',{XObject:{I:image}});obj.put('Contents',doc.addStream(`q ${m} cm ${x1-x0} 0 0 ${-(y1-y0)} ${x0} ${y1} cm /I Do Q`,{}));obj.delete('Annots');
}
// Quita del archivo todo lo que no se ve. `words` son los textos censurados.
export function clean(doc,words=[]){
 const root=doc.getTrailer().get('Root');doc.getTrailer().delete('Info');
 for(const k of ['Metadata','PieceInfo','OpenAction','AA','StructTreeRoot','MarkInfo','Collection','URI','SpiderInfo','OutputIntents'])if(k!=='OutputIntents')root.delete(k);
 const names=root.get('Names');if(names.isDictionary())for(const k of ['EmbeddedFiles','JavaScript','AlternatePresentations','Renditions'])names.delete(k);
 for(let i=1;i<doc.countObjects();i++){
  let o;try{o=doc.newIndirect(i);if(!o.isDictionary()&&!o.isStream())continue}catch{continue}
  for(const k of ['Metadata','PieceInfo','Thumb','LastModified','AF'])if(!o.get(k).isNull())o.delete(k);
  const type=o.get('Type');if(type.isName()&&type.asName()==='Page'){o.delete('AA');o.delete('StructParents')}
 }
 const fold=s=>s.toLowerCase().replace(/\s+/g,' '),list=words.map(fold).filter(w=>w.length>2);if(!list.length)return;
 const seen=new Set(),walk=item=>{for(let o=item;o.isDictionary();o=o.get('Next')){const n=o.isIndirect()?o.asIndirect():0;if(seen.has(n))return;seen.add(n);const t=o.get('Title');if(t.isString()&&list.some(w=>fold(t.asString()).includes(w)))o.put('Title',doc.newString('[Censurado]'));walk(o.get('First'))}};
 walk(root.get('Outlines','First'));
}
