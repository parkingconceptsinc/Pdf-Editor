// Reparte texto con formato en renglones, con las medidas reales de cada fuente.
// Lo usan los cuadros de texto, las tablas y los documentos de muchas páginas.
import {runsOf,parasOf,segments,marker,numbers,MARKER} from '../js/richtext.mjs';
import {LEADING} from './fonts.mjs';

// face(formato, letras) -> {key,font,gid,shift,spare(c)}. Devuelve {lines, height, missing}.
// Cada renglón: {y,h,base,x,width,cells,par,first,last}. `cells` son las letras ya medidas.
export function layout(m,width,face,{top=0}={}){
 const lines=[],missing=new Set(),runs=runsOf(m),pars=parasOf(m),nums=numbers(pars);let y=top;
 const dress=r=>{const s={font:m.font,size:m.size,bold:m.bold,italic:m.italic,underline:m.underline,strike:m.strike,color:m.color,tracking:m.tracking,own:m.own,...r};if(!('own' in r)&&('font' in r||'bold' in r||'italic' in r))s.own=undefined;return s};
 const cell=(c,s,f,at)=>{
  let g=f.gid(c),use=f;if(g===0&&c.trim()){const o=f.spare?.(c);if(o){use=o;g=o.gid(c)}else missing.add(c)}
  return {c,g,f:use,s,at,w:(g<0?s.size*.25:g===0&&f.wide?s.size:use.font.advanceGlyph(g)*s.size)+(s.tracking??0)*s.size/1000};
 };
 pars.forEach((p,i)=>{
  if(p.block){lines.push({block:p.block,par:i,y,h:0,first:true,last:true,before:p.before??0,after:p.after??0,p});return}
  // Los valores del párrafo sustituyen a los del objeto; los del tramo, a los del párrafo.
  const over={};for(const k of ['font','size','bold','italic','underline','strike','color','tracking'])if(p[k]!==undefined)over[k]=p[k];
  const L=p.leading??m.leading??LEADING,align=p.align??m.align??'left',mark=marker(p,nums[i]),left=(p.indent??m.indent??0)+(mark?MARKER:0),cells=[];
  for(const {from,to,...own} of segments(runs,p.from,p.to)){const s=dress({...over,...own}),f=face(s);let k=from-p.from;for(const c of p.text.slice(k,to-p.from)){for(const x of c==='\t'?'    ':c)cells.push(cell(x,s,f,k));k+=c.length}}
  const base=dress(over),lead=(list)=>{let h=0,b=0;for(const {s,f} of list.length?list:[{s:base,f:face(base)}]){h=Math.max(h,s.size*L);b=Math.max(b,(s.size*L-s.size*LEADING)/2+s.size*f.shift)}return [h,b]};
  const rows=[];let row=[],w=0,limit=width-left-(p.first??m.first??0);const total=a=>a.reduce((s,c)=>s+c.w,0);
  const flush=(last=false)=>{while(row.length&&!row.at(-1).c.trim())w-=row.pop().w;rows.push({cells:row,width:Math.max(0,w),last});row=[];w=0;limit=width-left};
  for(const word of words(cells)){
   const ww=total(word);if(w+ww<=limit+.01){row.push(...word);w+=ww;continue}
   if(!word[0].c.trim()){flush();continue}
   // Un espacio al final puede salirse del renglón: no se ve.
   const tail=word.length&&!word.at(-1).c.trim()?word.at(-1).w:0;if(w+ww-tail<=limit+.01){row.push(...word);w+=ww;continue}
   if(row.length)flush();for(const c of word){if(row.length&&w+c.w>limit)flush();row.push(c);w+=c.w}
  }
  flush(true);const before=i?p.before??m.before??0:0,after=p.after??m.after??0;
  rows.forEach((r,k)=>{
   const [h,b]=lead(r.cells),first=k===0,room=width-left-(first?p.first??m.first??0:0);if(first)y+=before;
   const free=Number.isFinite(width)?room-r.width:0,gaps=align==='justify'&&!r.last&&Number.isFinite(width)?r.cells.filter(c=>c.c===' ').length:0;
   lines.push({y,h,base:b,x:left+(first?p.first??m.first??0:0)+(align==='center'?free/2:align==='right'?free:0),align,free,width:r.width,cells:r.cells,stretch:gaps?free/gaps:0,par:i,first,last:r.last,before:first?before:0,after:r.last?after:0,p,
    ...(first&&mark&&{mark:[...mark].map(c=>cell(c,{...base,underline:false,strike:false},face(base))),markX:left-MARKER})});
   y+=h;if(r.last)y+=after;
  });
 });
 // El espacio tras el último párrafo no cuenta: el cuadro termina con su texto.
 const end=lines.at(-1);return {lines,height:end?end.y+end.h-top:0,width:Math.max(0,...lines.map(l=>l.x+l.width)),missing:[...missing]};
}
// Palabras y espacios por separado. Se puede partir después de un guion entre letras.
function words(cells){
 const out=[];let cur=[],space=null;cells.forEach((c,i)=>{const s=!c.c.trim()&&c.c!=='\u00a0';if(cur.length&&(s!==space||(!s&&cells[i-1].c==='-'&&cur.length>1&&/\p{L}/u.test(c.c)))){out.push(cur);cur=[]}cur.push(c);space=s});if(cur.length)out.push(cur);return out;
}

// --- Tablas ---
// Reparte cada celda y calcula el alto de cada fila. Devuelve {xs, ys, rows, w, h, missing}.
export function grid(m,face){
 const pad=m.pad??5,xs=[0],missing=[];for(const w of m.cols)xs.push(xs.at(-1)+w);let y=0;const ys=[0];
 const rows=m.rows.map((row,r)=>{
  const head=m.head&&r===0,cells=m.cols.map((w,c)=>{const cell=row[c]??{text:''},l=layout({font:m.font,size:m.size,leading:m.leading??1.25,color:head?m.headColor??'#ffffff':m.color,bold:head||undefined,align:m.aligns?.[c]??'left',...cell},Math.max(4,w-2*pad),face);missing.push(...l.missing);return l});
  const h=Math.max(...cells.map(c=>c.height))+2*pad*.8;y+=h;ys.push(y);return {h,cells,head};
 });
 return {xs,ys,rows,w:xs.at(-1),h:y,missing};
}

// --- Documento de muchas páginas ---
// Reparte el texto en páginas de un alto dado. Un título no se queda solo al pie, un párrafo
// no deja un renglón suelto y una tabla larga repite su encabezado.
export function paginate(m,frame,face){
 const {lines,missing}=layout(m,frame.w,face),units=[];
 const perPar=new Map();for(const l of lines)if(!l.block)perPar.set(l.par,(perPar.get(l.par)??0)+1);let k=0,par=-1;
 for(const l of lines){
  if(l.block){
   const b=l.block,gap={before:l.before,after:l.after,par:l.par};
   if(b.type==='break'){units.push({kind:'break',par:l.par});continue}
   if(b.type==='table'){const all=b.cols.reduce((s,v)=>s+v,0),t={...b,cols:b.cols.map(c=>c*frame.w/all)},g=grid(t,face);missing.push(...g.missing);g.rows.forEach((row,r)=>units.push({kind:'row',table:t,grid:g,r,h:row.h,before:r?0:gap.before,after:r===g.rows.length-1?gap.after:0,glue:row.head,par:l.par}));continue}
   const s=Math.min(1,frame.w/b.w,frame.h/b.h),w=b.w*s;units.push({kind:'image',block:b,w,h:b.h*s,x:b.align==='left'?0:b.align==='right'?frame.w-w:(frame.w-w)/2,...gap});continue;
  }
  if(l.par!==par){par=l.par;k=0}const n=perPar.get(par);units.push({kind:'line',l,h:l.h,before:l.before,after:l.after,par,glue:l.p.keep||(n>1&&(k===0||k===n-2))});k++;
 }
 let part=[],y=0;const parts=[part],fresh=()=>{part=[];parts.push(part);y=0};
 const put=u=>{
  if(!part.length&&u.kind==='row'&&u.r>0&&u.grid.rows[0].head){const g=u.grid.rows[0];part.push({u:{...u,r:0,h:g.h,glue:true,again:true},y});y+=g.h}
  y+=part.length?u.before:0;part.push({u,y});y+=u.h+u.after;
 };
 for(const u of units){
  if(u.kind==='break'){fresh();continue}
  for(let tries=0;part.length&&y+u.before+u.h>frame.h+.01&&tries<3;tries++){
   let i=part.length;while(i>0&&part[i-1].u.glue)i--;if(i===0||tries)i=part.length;const moved=part.splice(i).map(p=>p.u).filter(p=>!p.again);fresh();moved.forEach(put);
  }
  put(u);
 }
 const heads=[];parts.forEach((p,i)=>{for(const {u,y} of p)if(u.kind==='line'&&u.l.first&&u.l.p.level){const t=m.text.split('\n')[u.par].trim();if(t)heads.push({title:t,level:u.l.p.level,part:i,y})}});
 return {parts,heads,missing:[...new Set(missing)]};
}
