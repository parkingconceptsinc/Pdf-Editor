// Informe en PDF de lo que se hizo con una copia.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import {standard,hex,BASE} from './fonts.mjs';
import {wrap,rgb} from './compose.mjs';
const W=612,H=792,M=54,INK=[.13,.14,.17],SOFT=[.38,.4,.46];
// data: {title, lead, sections:[{title, rows:[[clave,valor]]|null, lines:[texto], mono}], foot}
export function report({title,lead,sections,foot,accent='#7a1b36'}){
 const doc=new mupdf.PDFDocument(),refs={},fonts={r:standard('sans'),b:standard('sans',true),m:standard('mono'),t:standard('serif',true)};for(const [k,f] of Object.entries(fonts))refs[k]=doc.addFont(f.font);
 const pages=[];let ops,y;const open=()=>{ops=[];pages.push(ops);y=M};open();
 const put=(text,{f='r',size=10,x=M,width=W-2*M-(x-M),color=INK,lead=1.35,after=0}={})=>{
  for(const r of wrap(text,size,width,fonts[f])){const L=size*lead;if(y+L>H-M-18)open();ops.push(`${color.join(' ')} rg BT /${f} ${size} Tf 1 0 0 -1 ${x} ${(y+size*BASE[f==='m'?'mono':f==='t'?'serif':'sans']).toFixed(2)} Tm <${r.glyphs.filter(g=>g>=0).map(hex).join('')}> Tj ET`);y+=L}y+=after};
 const keep=h=>{if(y+h>H-M-18)open()};
 put(title,{f:'t',size:23,color:rgb(accent),lead:1.15,after:6});put(lead,{color:SOFT,after:10});
 for(const s of sections){
  keep(64);y+=8;put(s.title,{f:'b',size:12.5,after:3});ops.push(`${rgb(accent).join(' ')} RG .8 w ${M} ${y} m ${W-M} ${y} l S`);y+=7;
  for(const [k,v] of s.rows??[]){const mono=/^[0-9a-f]{64}$/.test(v),at=y;const rows=wrap(String(v),mono?8.6:10,W-2*M-150,fonts[mono?'m':'r']).length;keep(rows*14+2);const top=y;put(k,{color:SOFT,width:142});const left=y;y=top;put(String(v),{x:M+150,f:mono?'m':'r',size:mono?8.6:10});y=Math.max(y,left)+2;void at}
  for(const l of s.lines??[])put(l,{f:s.mono?'m':'r',size:s.mono?8:10,after:s.mono?1:3});
 }
 pages.forEach((o,i)=>{const t=`${foot}   Página ${i+1} de ${pages.length}`,r=wrap(t,8,Infinity,fonts.r)[0];o.push(`${SOFT.join(' ')} rg BT /r 8 Tf 1 0 0 -1 ${M} ${H-M+16} Tm <${r.glyphs.map(hex).join('')}> Tj ET`);doc.insertPage(-1,doc.addPage([0,0,W,H],0,{Font:refs},`1 0 0 -1 0 ${H} cm\n`+o.join('\n')))});
 try{const info=doc.addObject({});info.put('Title',doc.newString(title));doc.getTrailer().put('Info',info);doc.subsetFonts();return doc.saveToBuffer('garbage,compress').asUint8Array().slice()}finally{doc.destroy()}
}
