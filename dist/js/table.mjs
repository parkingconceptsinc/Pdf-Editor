// Tablas: filas de celdas {text, runs?, pars?, fill?, align?}. Cada cambio devuelve una tabla nueva.
import {styleAll,CHAR,PARA} from './richtext.mjs';
const cell=()=>({text:''}),wide=t=>t.cols.length;
export function newTable(rows,style={}){
 const n=Math.max(...rows.map(r=>r.length)),w=style.w??468,num=c=>rows.length>1&&rows.slice(1).some(r=>r[c]?.trim())&&rows.slice(1).every(r=>!r[c]?.trim()||/^[-+(]?[$€£]?\s*[\d.,]+\s*[%€$)]?$/.test(r[c].trim()));
 // La columna con textos más largos recibe más ancho.
 const long=Array.from({length:n},(_,c)=>Math.max(6,Math.min(40,...[Math.max(...rows.map(r=>(r[c]??'').length))]))),all=long.reduce((a,b)=>a+b,0),{w:_,...rest}=style;
 return {type:'table',font:'source-sans-3',size:10,color:'#20222a',leading:1.25,pad:5,head:true,headFill:'#5b1428',headColor:'#ffffff',lines:'rows',border:'#c9ccd4',...rest,cols:long.map(l=>Math.round(l/all*w*10)/10),aligns:Array.from({length:n},(_,c)=>num(c)?'right':'left'),rows:rows.map(r=>Array.from({length:n},(_,c)=>({text:r[c]??''})))};
}
export const blank=(r,c)=>Array.from({length:r},()=>Array(c).fill(''));
export const setCell=(t,r,c,patch)=>({...t,rows:t.rows.map((row,i)=>i===r?t.cols.map((_,k)=>k===c?{...cell(),...row[k],...patch}:row[k]??cell()):row)});
export const addRow=(t,at)=>({...t,rows:[...t.rows.slice(0,at),t.cols.map((_,c)=>{const like=t.rows[Math.max(t.head?1:0,at-1)]?.[c];return {text:'',...(like?.align&&{align:like.align})}}),...t.rows.slice(at)]});
export const dropRow=(t,r)=>t.rows.length<2?t:{...t,rows:t.rows.filter((_,i)=>i!==r)};
// La columna nueva toma sitio de las demás: la tabla no cambia de ancho.
export function addCol(t,at){const w=t.cols.reduce((a,b)=>a+b,0),n=wide(t),k=n/(n+1),put=(l,v)=>[...l.slice(0,at),v,...l.slice(at)];return {...t,cols:put(t.cols.map(c=>c*k),w/(n+1)),aligns:put(t.cols.map((_,c)=>t.aligns?.[c]??'left'),'left'),rows:t.rows.map(r=>put(t.cols.map((_,c)=>r[c]??cell()),cell()))}}
export function dropCol(t,c){if(wide(t)<2)return t;const w=t.cols.reduce((a,b)=>a+b,0),k=w/(w-t.cols[c]),cut=l=>l.filter((_,i)=>i!==c);return {...t,cols:cut(t.cols).map(v=>v*k),aligns:cut(t.cols.map((_,i)=>t.aligns?.[i]??'left')),rows:t.rows.map(r=>cut(t.cols.map((_,i)=>r[i]??cell())))}}
export const alignCol=(t,c,align)=>({...t,aligns:t.cols.map((_,i)=>i===c?align:t.aligns?.[i]??'left'),rows:t.rows.map(r=>r.map((x,i)=>{if(i!==c||!x?.align)return x;const {align:_,...y}=x;return y}))});
// Pega celdas a partir de una posición; la tabla crece si hace falta.
export function fillCells(t,r,c,rows){let o=t;while(o.rows.length<r+rows.length)o=addRow(o,o.rows.length);while(wide(o)<c+Math.max(...rows.map(x=>x.length)))o=addCol(o,wide(o));rows.forEach((x,i)=>x.forEach((v,k)=>{o=setCell(o,r+i,c+k,{text:v,runs:undefined,pars:undefined})}));return o}
// Formato que hereda una celda y color que tiene detrás.
export function cellLook(t,r,c){
 const x=t.rows[r]?.[c]??cell(),head=!!t.head&&r===0,body=t.head?r-1:r;
 return {base:{font:t.font,size:t.size,leading:t.leading??1.25,color:head?t.headColor??'#ffffff':t.color,bold:head||undefined,align:t.aligns?.[c]??'left',...x},back:x.fill??(head&&t.headFill?t.headFill:!head&&t.zebra&&body%2?t.zebra:null)};
}
// Filas y columnas junto a una celda. Devuelve la tabla y la celda que queda marcada, o null si no se puede.
export function tableOp(t,op,[r,c]){
 const o={row:()=>[addRow(t,r+1),r+1,c],rowup:()=>[addRow(t,r),r,c],col:()=>[addCol(t,c+1),r,c+1],colleft:()=>[addCol(t,c),r,c],droprow:()=>[dropRow(t,r),r,c],dropcol:()=>[dropCol(t,c),r,c]}[op](),[n]=o;
 return n===t?null:{table:n,cell:[Math.min(o[1],n.rows.length-1),Math.min(o[2],n.cols.length-1)]};
}
// Cambia un formato de toda la tabla o, si hay una celda marcada, solo de esa celda.
export function dressTable(m,patch,at){
 const {align,...rest}=patch,[r,c]=at??[],WHOLE=['font','size','color'],whole=Object.fromEntries(WHOLE.filter(k=>k in rest).map(k=>[k,rest[k]])),t={...m,...(Object.keys(whole).length?styleAll(m,whole):{})};
 const chars=Object.fromEntries(Object.entries(rest).filter(([k])=>CHAR.includes(k)&&!WHOLE.includes(k)&&k!=='own'));Object.assign(t,Object.fromEntries(Object.entries(rest).filter(([k])=>!CHAR.includes(k)&&!PARA.includes(k))));
 if(align)t.aligns=t.cols.map((_,i)=>!at||i===c?align:t.aligns?.[i]??'left');
 if(Object.keys(chars).length)t.rows=t.rows.map((row,i)=>row.map((x,k)=>!at||(i===r&&k===c)?styleAll(x,chars):x));return t;
}
// Cambia un ancho de columna a costa de la siguiente.
export function moveEdge(t,i,dx,min=12){const a=t.cols[i],b=t.cols[i+1],d=Math.max(min-a,Math.min(b-min,dx));return {cols:t.cols.map((w,k)=>k===i?w+d:k===i+1?w-d:w)}}
export const scaleCols=(t,w)=>{const k=w/t.cols.reduce((a,b)=>a+b,0);return {cols:t.cols.map(c=>c*k)}};
export const cellAt=(g,[u,v])=>{const f=(l,x)=>Math.max(0,Math.min(l.length-2,l.findIndex((a,i)=>i===l.length-1||x<l[i+1])));return [f(g.ys,v),f(g.xs,u)]};
