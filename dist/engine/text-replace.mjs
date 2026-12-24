// Reemplaza texto dentro del contenido de una página conservando su fuente.
// Si una fuente no permite escribir el texto nuevo con exactitud, no se toca.
const decoder=new TextDecoder('windows-1252');
const CHARS=Array.from({length:256},(_,i)=>decoder.decode(new Uint8Array([i])));
const BYTES=new Map(CHARS.map((c,i)=>[c,i]));
const ESC={n:10,r:13,t:9,b:8,f:12};

export function tokenize(s){
 const out=[];let i=0;
 while(i<s.length){
  if(/[\s\0]/.test(s[i])){i++;continue}
  if(s[i]==='%'){while(i<s.length&&s[i]!=='\n'&&s[i]!=='\r')i++;continue}
  const start=i,ch=s[i++];let type='word';
  if(ch==='('){type='string';let depth=1;while(i<s.length&&depth){if(s[i]==='\\'){i+=2;continue}if(s[i]==='(')depth++;else if(s[i]===')')depth--;i++}}
  else if(ch==='<'&&s[i]!=='<'){type='hex';while(i<s.length&&s[i++]!=='>');}
  else if((ch==='<'||ch==='>')&&s[i]===ch)i++;
  else if(!'[]{}'.includes(ch)){while(i<s.length&&!/[\s\0()[\]<>{}/%]/.test(s[i]))i++;type=ch==='/'?'name':/^[+-]?\d*\.?\d*$/.test(s.slice(start,i))?'number':'word'}
  out.push({type,start,end:i,raw:s.slice(start,i)});
  // Los datos binarios de una imagen incrustada no son operadores.
  if(type==='word'&&s.slice(start,i)==='ID'){const m=/[\s\0]EI(?=[\s\0]|$)/g;m.lastIndex=i;const e=m.exec(s);i=e?e.index+3:s.length}
 }
 return out;
}
export function readString({type,raw}){
 const out=[];
 if(type==='hex'){let h=raw.slice(1,-1).replace(/[^0-9a-f]/gi,'');if(h.length%2)h+='0';for(let i=0;i<h.length;i+=2)out.push(parseInt(h.slice(i,i+2),16));return out}
 for(let i=1;i<raw.length-1;i++){
  if(raw[i]!=='\\'){out.push(raw.charCodeAt(i)&255);continue}
  const n=raw[++i];
  if(/[0-7]/.test(n)){let o=n;while(o.length<3&&/[0-7]/.test(raw[i+1]))o+=raw[++i];out.push(parseInt(o,8)&255)}
  else if(n==='\r'||n==='\n'){if(n==='\r'&&raw[i+1]==='\n')i++}
  else out.push(ESC[n]??(n.charCodeAt(0)&255));
 }
 return out;
}
const writeString=bytes=>'('+bytes.map(b=>b<32||b>126?'\\'+b.toString(8).padStart(3,'0'):b===40||b===41||b===92?'\\'+String.fromCharCode(b):String.fromCharCode(b)).join('')+')';

// Recorre cada texto que se muestra: fn({font, parts}) con las cadenas de un Tj, TJ, ' o ".
function eachShow(source,fn){
 let operands=[],font=null;const fonts=[];
 for(const t of tokenize(source)){
  if(t.type!=='word'||t.raw==='['||t.raw===']'||t.raw==='<<'||t.raw==='>>'){operands.push(t);continue}
  if(t.raw==='Tf')font=operands.find(o=>o.type==='name')?.raw.slice(1)??null;
  else if(t.raw==='q')fonts.push(font);else if(t.raw==='Q')font=fonts.pop()??font;
  else if(['Tj','TJ',"'",'"'].includes(t.raw)){const parts=operands.filter(o=>o.type==='string'||o.type==='hex');if(parts.length)fn({font,parts,operands})}
  operands=[];
 }
}
export function usedBytes(source,add){eachShow(source,({font,parts})=>{for(const p of parts)for(const b of readString(p))add(font,b)})}

// fontOf(nombre) -> {can(byte)} si la fuente admite cambios exactos, o null.
export function replaceInContent(source,fontOf,{from,to,caseSensitive}){
 const fold=s=>caseSensitive?s:[...s].map(c=>{const l=c.toLowerCase();return l.length===1?l:c}).join('');
 const next=[...to].map(c=>BYTES.get(c)),needle=fold(from),edits=[];let exact=0;
 if(!needle)return {source,exact};
 eachShow(source,({font,parts,operands})=>{
  const bytes=parts.map(readString),flat=bytes.flatMap((b,p)=>b.map((v,k)=>({v,p,k}))),text=fold(flat.map(x=>CHARS[x.v]).join(''));
  const hits=[];for(let i=text.indexOf(needle);i>=0;i=text.indexOf(needle,i+needle.length))hits.push(i);
  if(!hits.length)return;
  const f=fontOf(font);if(!f||next.some(b=>b===undefined||!f.can(b)))return;
  const inner=new Set(),fresh=bytes.map(b=>b.map(v=>[v])),touched=new Set();
  for(const h of hits){
   const span=flat.slice(h,h+needle.length);span.forEach((x,n)=>{fresh[x.p][x.k]=n?[]:next;touched.add(x.p)});
   // El ajuste entre letras que ya no existen desaparece con ellas.
   const a=parts[span[0].p].end,b=parts[span.at(-1).p].start;for(const o of operands)if(o.type==='number'&&o.start>=a&&o.end<=b)inner.add(o);
  }
  exact+=hits.length;
  for(const o of inner)edits.push({start:o.start,end:o.end,text:''});
  for(const p of touched){const v=fresh[p].flat();edits.push({start:parts[p].start,end:parts[p].end,text:v.length?writeString(v):parts.length>1?'':'()'})}
 });
 let out=source;for(const e of edits.sort((a,b)=>b.start-a.start))out=out.slice(0,e.start)+e.text+out.slice(e.end);
 return {source:out,exact};
}
