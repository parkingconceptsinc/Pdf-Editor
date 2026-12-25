// Copiar y pegar texto con formato entre la aplicación, Word, Excel y el navegador.
// De fuera solo se toma la estructura (títulos, listas, tablas, negrita…), no las letras ni los colores.
import {runsOf,parasOf,cutRuns,tidyRuns,tidyPars} from './richtext.mjs';
export const OBJ='\ufffc';
const BLOCK=new Set(['P','DIV','LI','H1','H2','H3','H4','H5','H6','BLOCKQUOTE','TR','SECTION','ARTICLE','HEADER','FOOTER','PRE','UL','OL','DT','DD','TABLE']),SKIP=new Set(['STYLE','SCRIPT','HEAD','TITLE','META','NOSCRIPT','TEMPLATE','IMG','SVG','BUTTON','INPUT','SELECT','TEXTAREA']);
const css=(el,k)=>{const m=new RegExp('(?:^|;)\\s*'+k+'\\s*:\\s*([^;]+)','i').exec(el.getAttribute('data-css')??'');return m?.[1].trim().toLowerCase()};
const flat=s=>s.replace(/[\t\n\r\f ]+/g,' ');

// doc: documento ya analizado. Devuelve {text,runs,pars}, con las tablas como bloques si `rich`.
export function fromDom(root,{rich=false}={}){
 const pars=[];let cur=null;
 const open=p=>{if(cur&&!cur.runs.length&&!cur.p)cur.p=p;else pars.push(cur={runs:[],p})},shut=()=>{if(cur&&(cur.runs.length||cur.p?.block))cur=null;else if(cur){pars.pop();cur=null}};
 const put=(t,f)=>{if(!cur){if(!t.trim())return;open(null)}const last=cur.runs.at(-1);if(t[0]===' '&&(!last||last.t.endsWith(' ')))t=t.slice(1);if(t)cur.runs.push({t,f})};
 const walk=(el,f,list)=>{
  for(const n of el.childNodes){
   if(n.nodeType===3){put(flat(n.data),f);continue}if(n.nodeType!==1||SKIP.has(n.tagName.toUpperCase()))continue;
   const tag=n.tagName.toUpperCase(),g={...f},w=css(n,'font-weight'),deco=css(n,'text-decoration')??css(n,'text-decoration-line')??'';
   if(tag==='B'||tag==='STRONG')g.bold=true;if(tag==='I'||tag==='EM')g.italic=true;if(tag==='U')g.underline=true;if(tag==='S'||tag==='STRIKE'||tag==='DEL')g.strike=true;
   if(w){if(w==='bold'||+w>=600)g.bold=true;else delete g.bold}if(css(n,'font-style')==='italic')g.italic=true;if(/underline/.test(deco))g.underline=true;if(/line-through/.test(deco))g.strike=true;
   if(tag==='BR'){const p=cur?.p??null;if(cur){pars.push(cur={runs:[],p:p&&{...p}})}continue}
   if(tag==='TABLE'){const rows=[...n.querySelectorAll('tr')].map(r=>[...r.children].filter(c=>/^T[DH]$/i.test(c.tagName)).map(c=>flat(c.textContent).trim())).filter(r=>r.length);if(rows.length){shut();if(rich&&rows[0].length>1)pars.push({runs:[{t:OBJ,f:{}}],p:{rows}});else for(const r of rows)pars.push({runs:[{t:r.join('\t'),f:{}}],p:null})}continue}
   if(!BLOCK.has(tag)){walk(n,g,list);continue}
   shut();if(tag==='UL'||tag==='OL'){walk(n,g,tag==='OL'?'number':'bullet');shut();continue}
   const p=tag==='LI'?{list:list??'bullet'}:/^H[1-6]$/.test(tag)&&rich?{style:tag==='H1'?'h1':'h2'}:tag==='BLOCKQUOTE'&&rich?{style:'quote'}:null;if(/^H[1-6]$/.test(tag))rich?delete g.bold:g.bold=true;const a=css(n,'text-align')??n.getAttribute('align');
   open(p||/^(center|right|justify)$/.test(a??'')?{...p,...(/^(center|right|justify)$/.test(a??'')&&{align:a})}:null);walk(n,g,list);shut();
  }
 };
 walk(root,{},null);shut();
 const runs=[],text=[];pars.forEach((p,i)=>{const l=p.runs;while(l.length&&!l.at(-1).t.trimEnd())l.pop();if(l.length)l.at(-1).t=l.at(-1).t.trimEnd();text.push(l.map(r=>r.t).join(''));for(const r of l)runs.push({n:r.t.length,...r.f});if(i<pars.length-1)runs.push({n:1})});
 return {text:text.join('\n'),runs:tidyRuns(runs),pars:tidyPars(pars.map(p=>p.p))};
}
export function fromHtml(html,o){return fromDom(new DOMParser().parseFromString(html.replace(/\sstyle\s*=/gi,' data-css=').replace(/<o:p>|<\/o:p>/gi,''),'text/html').body,o)}
export const fromText=t=>({text:t.replace(/\r\n?/g,'\n').replace(/\u0000/g,'').replace(/\n$/,'')});
// Celdas copiadas de una hoja de cálculo. Devuelve filas de textos, o null si no lo parece.
export function fromCells(t){
 t=t.replace(/\r\n?/g,'\n').replace(/\n$/,'');if(!t.includes('\t'))return null;const rows=[[]];let i=0;
 while(i<=t.length){let v='';if(t[i]==='"'){i++;for(;i<t.length;i++){if(t[i]==='"'){if(t[i+1]==='"')i++;else{i++;break}}v+=t[i]}}while(i<t.length&&t[i]!=='\t'&&t[i]!=='\n')v+=t[i++];rows.at(-1).push(v);if(i>=t.length)break;if(t[i]==='\n')rows.push([]);i++}
 return rows;
}
const esc=s=>s.replace(/[&<>]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;'})[c]);
export function toHtml(m){
 const runs=runsOf(m);let out='',list=null;
 for(const p of parasOf(m)){
  if(p.list!==list){if(list)out+=list==='number'?'</ol>':'</ul>';if(p.list)out+=p.list==='number'?'<ol>':'<ul>';list=p.list}
  if(p.block){if(p.block.type==='table')out+='<table>'+p.block.rows.map(r=>'<tr>'+r.map(c=>`<td>${esc(c?.text??'')}</td>`).join('')+'</tr>').join('')+'</table>';continue}
  let at=p.from,html='';for(const r of cutRuns(runs,p.from,p.to)){let t=esc(m.text.slice(at,at+=r.n));for(const [k,g] of [['bold','b'],['italic','i'],['underline','u'],['strike','s']])if(r[k]??p[k]??m[k])t=`<${g}>${t}</${g}>`;html+=t}
  const g=p.list?'li':p.style==='h1'||p.style==='title'?'h1':p.style==='h2'?'h2':'p';out+=`<${g}>${html||'<br>'}</${g}>`;
 }
 return out+(list?list==='number'?'</ol>':'</ul>':'');
}
