// Fuentes de los textos añadidos: siempre incrustadas, para que se vean igual en cualquier equipo.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import {readFont} from '../js/sfnt.mjs';
import {isBasic,styleOf,fontKey,NEAREST} from '../js/fonts.mjs';
const NAMES={sans:['Helvetica','Helvetica-Bold','Helvetica-Oblique','Helvetica-BoldOblique'],serif:['Times-Roman','Times-Bold','Times-Italic','Times-BoldItalic'],mono:['Courier','Courier-Bold','Courier-Oblique','Courier-BoldOblique']};
// Distancia de la parte alta de la línea a la base del texto, en proporción al cuerpo.
export const BASE={sans:.947,serif:.938,mono:.867};
export const LEADING=1.2;
const shared=new Map();
export function standard(family,bold,italic){const name=(NAMES[family]??NAMES.sans)[(bold?1:0)+(italic?2:0)];if(!shared.has(name))shared.set(name,new mupdf.Font(name));const font=shared.get(name);return {key:name,font,shift:BASE[family]??BASE.sans,gid:c=>font.encodeCharacter(c.codePointAt(0)),spare:c=>spare(c,bold,italic,name)}}
// Letra que falta en una fuente: se busca en las básicas y en las de símbolos.
function spare(c,bold,italic,not){for(const f of [()=>standard('sans',bold,italic),()=>symbols('ZapfDingbats'),()=>symbols('Symbol')]){const s=f();if(s.key!==not&&s.gid(c)>0)return s}return null}
function symbols(name){if(!shared.has(name))shared.set(name,new mupdf.Font(name));const font=shared.get(name);return {key:name,font,shift:BASE.sans,gid:c=>font.encodeCharacter(c.codePointAt(0))}}
// Fuentes incluidas o añadidas. `assets` entrega el archivo de cada estilo.
const loaded=new WeakMap();
export function custom(assets,family,bold,italic){
 for(const s of NEAREST[styleOf(bold,italic)]){
  const key=fontKey(family,s),a=assets(key);if(!a)continue;let f=loaded.get(a);
  if(!f){const r=readFont(a.bytes);if(!r)continue;f={key,own:true,shift:r.shift,font:new mupdf.Font(r.ps||r.family,r.bytes)};loaded.set(a,f)}
  return {...f,near:s!==styleOf(bold,italic),gid:c=>f.font.encodeCharacter(c.codePointAt(0)),spare:c=>spare(c,bold,italic)};
 }
 return {...standard('sans',bold,italic),lost:true};
}
export const family=(assets,id,bold,italic)=>isBasic(id)?standard(id??'sans',bold,italic):custom(assets,id,bold,italic);

// Letras que cada fuente de la página sabe escribir, leídas de lo que la página ya dibuja.
export function pageFonts(page){
 const out=new Map(),see=text=>text.walk({showGlyph(font,trm,gid,uni){if(gid<0||uni<0)return;const k=font.getName();let f=out.get(k);if(!f)out.set(k,f={font,map:new Map(),clash:false});const c=String.fromCodePoint(uni),had=f.map.get(c);if(had===undefined)f.map.set(c,gid);else if(had!==gid&&c.trim())f.clash=true}});
 const dev=new mupdf.Device({fillText:see,strokeText:see,ignoreText:see,clipText:see,clipStrokeText:see});
 try{page.runPageContents(dev,mupdf.Matrix.identity);dev.close()}finally{dev.destroy()}return out;
}
const hex=g=>g.toString(16).padStart(4,'0');
// Letra que representa cada dibujo de una fuente. Varias comparten dibujo (espacio y espacio duro, guion y
// guion opcional): vale la más corriente. Sin esto, el texto se vería bien pero no se podría buscar ni censurar.
const letters=new WeakMap(),ORDER=[[0x20,0x250],[0x370,0x600],[0x1e00,0x2c00],[0x20,0xd800],[0xe000,0x10000],[0x1d400,0x1d800],[0x1f000,0x1fb00]];
function lettersOf(font){let m=letters.get(font);if(!m){letters.set(font,m=new Map());for(const [a,b] of ORDER)for(let c=a;c<b;c++){const g=font.encodeCharacter(c);if(g>0&&!m.has(g))m.set(g,c)}}return m}
export function readable(doc,ref,font,used){
 const all=[...lettersOf(font)].filter(([g])=>!used||used.has(g)).map(([g,c])=>`<${hex(g)}> <${[...String.fromCodePoint(c)].flatMap(x=>x.split('')).map(x=>hex(x.charCodeAt(0))).join('')}>`),parts=[];for(let i=0;i<all.length;i+=100){const l=all.slice(i,i+100);parts.push(`${l.length} beginbfchar\n${l.join('\n')}\nendbfchar`)}
 ref.put('ToUnicode',doc.addStream(`/CIDInit /ProcSet findresource begin\n12 dict begin\nbegincmap\n/CIDSystemInfo <</Registry(Adobe)/Ordering(UCS)/Supplement 0>> def\n/CMapName /Adobe-Identity-UCS def\n/CMapType 2 def\n1 begincodespacerange\n<0000> <ffff>\nendcodespacerange\n${parts.join('\n')}\nendcmap\nCMapName currentdict /CMap defineresource pop\nend\nend`,{}));
}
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
