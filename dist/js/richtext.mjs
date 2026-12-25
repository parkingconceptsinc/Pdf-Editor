// Texto con formato. Lo comparten los cuadros de texto, las celdas y los documentos largos.
//   text: la cadena completa; los párrafos se separan con \n.
//   runs: [{n, ...formato}], tramos seguidos que cubren la cadena. Sin runs, todo es igual.
//   pars: [{...formato}|null], uno por párrafo. Sin pars, todos son iguales.
// Los valores que faltan se toman del objeto.
export const CHAR=['font','size','bold','italic','underline','strike','color','tracking','own'];
export const PARA=['align','leading','before','after','indent','first','list','start','style'];
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const props=({n,...p})=>p;
export const runsOf=m=>m.runs?.length?m.runs:[{n:m.text.length}];
// Une tramos iguales y quita los vacíos. Devuelve undefined si no hay formato propio.
export function tidyRuns(runs){
 const out=[];for(const r of runs){if(!r.n)continue;const l=out.at(-1);if(l&&same(props(l),props(r)))l.n+=r.n;else out.push({...r})}
 return out.some(r=>Object.keys(r).length>1)?out:undefined;
}
export const tidyPars=pars=>pars.some(p=>p&&Object.keys(p).length)?pars.map(p=>p&&Object.keys(p).length?p:null):undefined;
// Trozo [a,b) de una lista de tramos.
export function cutRuns(runs,a,b){const out=[];let at=0;for(const r of runs){const x=Math.max(a,at),y=Math.min(b,at+r.n);if(y>x)out.push({...r,n:y-x});at+=r.n}return out}
// Los mismos tramos con su posición: [{from,to,...formato}].
export function segments(runs,a,b){const out=[];let at=0;for(const {n,...p} of runs){const x=Math.max(a,at),y=Math.min(b,at+n);if(y>x)out.push({...p,from:x,to:y});at+=n}return out}
export function parasOf(m){let at=0;return m.text.split('\n').map((t,i)=>{const p={from:at,to:at+t.length,text:t,...(m.pars?.[i]??{})};at+=t.length+1;return p})}
const clean=(p,base)=>{const o={};for(const k in p)if(p[k]!==undefined&&!same(p[k],base[k]))o[k]=p[k];return o};
// Formato de letra en [a,b). Lo que coincide con el objeto no se repite.
export function styleRange(m,a,b,patch){
 const runs=runsOf(m),n=m.text.length,mid=cutRuns(runs,a,b).map(r=>({n:r.n,...clean({...props(r),...patch},m)}));
 return {...m,runs:tidyRuns([...cutRuns(runs,0,a),...mid,...cutRuns(runs,b,n)])};
}
// Formato de los párrafos que toca [a,b].
export function stylePars(m,a,b,patch){
 const list=parasOf(m),pars=list.map((p,i)=>{const old=m.pars?.[i]??null;return p.to<a||p.from>b?old:clean({...old,...(typeof patch==='function'?patch(old??{},p):patch)},{})});return {...m,pars:tidyPars(pars)};
}
// Cambia todo el objeto: lo que se fija deja de tener excepciones.
export function styleAll(m,patch){
 const keys=Object.keys(patch),drop=o=>{const c={...o};for(const k of keys)delete c[k];return c},out={...m,...patch};
 if(m.runs&&keys.some(k=>CHAR.includes(k)))out.runs=tidyRuns(m.runs.map(drop));if(m.pars&&keys.some(k=>PARA.includes(k)))out.pars=tidyPars(m.pars.map(p=>p&&drop(p)));return out;
}
// Formato común en [a,b]; lo que varía queda como `null`. Con el cursor, el de la letra anterior.
export function rangeProps(m,a,b){
 const runs=runsOf(m),hit=a===b?cutRuns(runs,Math.max(0,a-1),Math.max(1,a)):cutRuns(runs,a,b),pars=parasOf(m).filter(p=>p.to>=a&&p.from<=b),out={};
 const join=(keys,list)=>{for(const k of keys){const v=list.map(x=>x[k]===undefined?m[k]:x[k]);out[k]=v.every(x=>same(x,v[0]))?v[0]:null}};join(CHAR,hit.length?hit:[{}]);join(PARA,pars.length?pars:[{}]);return out;
}
// Formato real en [a,b], con lo que cada párrafo hereda. look(párrafo) da esos valores.
export function common(m,a,b,look=p=>({...m,...p})){
 const runs=runsOf(m),seen=[],bases=[];
 for(const p of parasOf(m)){
  if(p.to<a||p.from>b)continue;const {from,to,text,...own}=p,base=look(own);bases.push({...base,...own});
  const list=a===b?segments(runs,p.from,p.to).filter(s=>s.from<a&&s.to>=a||a===p.from&&s.from===a):segments(runs,Math.max(a,p.from),Math.min(b,p.to));
  for(const {from,to,...r} of list){const v={...base,...own,...r};if(!('own' in r)&&('font' in r||'bold' in r||'italic' in r))v.own=undefined;seen.push(v)}
  if(!list.length&&(a===b||p.from===p.to))seen.push({...base,...own});
 }
 const out={};for(const [keys,list] of [[CHAR,seen.length?seen:[look({})]],[PARA,bases.length?bases:[look({})]]])for(const k of keys)out[k]=list.every(x=>same(x[k]??null,list[0][k]??null))?list[0][k]:null;return out;
}
// Sustituye [a,b) por otro texto con formato. Dentro de un párrafo, lo pegado toma el formato de ese párrafo.
export function splice(m,a,b,piece){
 const all=parasOf(m),i=all.findIndex(p=>a<=p.to),j=all.findIndex(p=>b<=p.to),runs=runsOf(m),count=piece.text.split('\n').length,mid=Array.from({length:count},(_,k)=>piece.pars?.[k]??null),old=k=>m.pars?.[k]??null;
 if(all[i].from!==a||!piece.pars)mid[0]=old(i);
 const like=cutRuns(runs,Math.max(0,a-1),Math.max(1,a))[0]??{},near=piece.runs??[{...like,n:piece.text.length}];
 return {...m,text:m.text.slice(0,a)+piece.text+m.text.slice(b),runs:tidyRuns([...cutRuns(runs,0,a),...near,...cutRuns(runs,b,m.text.length)]),pars:tidyPars([...all.slice(0,i).map((_,k)=>old(k)),...mid,...all.slice(j+1).map((_,k)=>old(j+1+k))])};
}
// Apariciones de un texto, y su sustitución con el formato que tenían.
export function matches(text,q,exact){const out=[],[t,s]=exact?[text,q]:[text.toLowerCase(),q.toLowerCase()];if(!s||t.length!==text.length)return out;for(let i=t.indexOf(s);i>=0;i=t.indexOf(s,i+s.length))out.push(i);return out}
export function swap(m,q,to,exact){for(const i of matches(m.text,q,exact).reverse()){const {n,...like}=cutRuns(runsOf(m),i,i+1)[0]??{};m=splice(m,i,i+q.length,{text:to,runs:[{...like,n:to.length}]})}return m}
// Familias de letra que usa un texto.
export const familiesOf=m=>new Set([m.font,...(m.runs??[]).map(r=>r.font),...(m.pars??[]).map(p=>p?.font)].filter(Boolean));

// Familias que necesita un documento entero.
export function fontsIn(edits){
 const out=new Set(),add=m=>{for(const f of familiesOf(m))out.add(f)},table=t=>{add(t);for(const r of t.rows)for(const c of r)if(c)add({...c,text:c.text??''})};
 for(const m of edits.marks)if(m.type==='table')table(m);else if(m.type==='text')add(m);
 if(edits.story){add(edits.story);for(const s of Object.values(stylesOf(edits)))out.add(s.font);for(const p of edits.story.pars??[])if(p?.block?.type==='table')table(p.block)}return out;
}
// Formato suelto que un estilo sustituye. La negrita o la cursiva de una palabra se respetan.
export const LOOSE=['font','size','color','tracking','own'];
// Viñeta o número de un párrafo, y sitio que ocupa.
export const MARKER=18;
export const marker=(p,num)=>p.list==='bullet'?'•':p.list==='number'?num+'.':'';
export function numbers(pars){let k=0;return pars.map(p=>p.list==='number'?(k=p.start??k+1):(k=0))}
// Trozo [a,b) como texto con formato propio, para copiar y pegar.
export function slice(m,a,b){const list=parasOf(m).map((p,i)=>[p,i]).filter(([p])=>p.to>=a&&p.from<=b);return {text:m.text.slice(a,b),runs:tidyRuns(cutRuns(runsOf(m),a,b)),pars:tidyPars(list.map(([,i])=>m.pars?.[i]??null))}}

// --- Estilos con nombre ---
const INK='#20222a',WINE='#5b1428';
export const DEFAULT_STYLES={
 title:{name:'Título',font:'source-serif-4',size:32,bold:true,color:WINE,leading:1.1,after:6,align:'left',keep:true},
 subtitle:{name:'Subtítulo',font:'source-sans-3',size:15,color:'#5a5e6b',leading:1.3,after:18,align:'left',keep:true},
 h1:{name:'Título de sección',font:'source-serif-4',size:20,bold:true,color:WINE,leading:1.15,before:18,after:6,align:'left',keep:true,level:1},
 h2:{name:'Subtítulo de sección',font:'source-sans-3',size:13.5,bold:true,color:INK,leading:1.25,before:12,after:3,align:'left',keep:true,level:2},
 body:{name:'Texto',font:'source-sans-3',size:11,color:INK,leading:1.45,after:8,align:'left'},
 quote:{name:'Cita',font:'source-serif-4',size:11.5,italic:true,color:'#5a5e6b',leading:1.45,before:4,after:12,indent:24,align:'left'},
 small:{name:'Letra pequeña',font:'source-sans-3',size:9,color:'#5a5e6b',leading:1.35,after:4,align:'left'},
};
const BLANK={bold:false,italic:false,underline:false,strike:false,tracking:0,before:0,after:0,indent:0,first:0};
export const stylesOf=edits=>({...DEFAULT_STYLES,...edits?.styles});
// Valores que un estilo da a un texto. Los que no menciona vuelven a lo normal.
export function styleProps(s){const {name,keep,level,...p}=s;return {...BLANK,...p}}
// Resuelve los estilos de un documento largo: el compositor recibe valores, no nombres.
export function resolve(story,styles){
 const get=id=>styles[id]??styles.body,base=styleProps(get('body'));
 return {...base,text:story.text,runs:story.runs,pars:story.text.split('\n').map((_,i)=>{const p=story.pars?.[i]??{},s=get(p.style);return {...styleProps(s),...(s.keep&&{keep:true}),...(s.level&&{level:s.level}),...p}})};
}
// Aplica un estilo a un objeto de texto completo.
export const wear=(m,id,s)=>styleAll(m,{...styleProps(s),own:undefined,style:id});
// Cambia un estilo y todos los textos que lo usan. Los documentos largos lo leen al dibujarse.
export function setStyle(edits,id,s){
 const p=styleProps(s),fit=m=>{if(m.type!=='text')return m;let n=m;if(m.style===id)n=wear(m,id,s);if(m.pars?.some(x=>x?.style===id))n={...n,pars:n.pars.map(x=>x?.style===id?{...x,...p}:x)};return n};
 return {...edits,styles:{...edits.styles,[id]:s},marks:edits.marks.map(fit)};
}
// Colores que ya usa el documento, del más usado al menos usado.
export function coloursOf(edits){
 const n=new Map(),add=c=>{if(/^#[0-9a-f]{6}$/i.test(c??''))n.set(c.toLowerCase(),(n.get(c.toLowerCase())??0)+1)},walk=m=>{add(m.color);add(m.fill);for(const r of m.runs??[])add(r.color);for(const p of m.pars??[]){add(p?.color);if(p?.block)walk(p.block)}for(const c of [m.headFill,m.headColor,m.zebra])add(c);for(const r of m.rows??[])for(const c of r)add(c?.fill)};
 for(const m of edits.marks)if(m.type!=='redact')walk(m);for(const w of edits.water)add(w.color);if(edits.story){walk(edits.story);for(const s of Object.values(stylesOf(edits)))add(s.color)}
 return [...n].sort((a,b)=>b[1]-a[1]).map(x=>x[0]).slice(0,10);
}
