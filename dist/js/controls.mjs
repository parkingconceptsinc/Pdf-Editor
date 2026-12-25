// Controles que leen su valor del documento. Se actualizan sin reconstruirse,
// para no cortar un arrastre ni perder el foco mientras se escribe.
import {h,btn,icon} from './ui.mjs';
const live=new Set();
export function track(el,read){read();live.add({el,read,seen:false});return el}
export function sync(){for(const c of live)if(c.el.isConnected){c.seen=true;c.read()}else if(c.seen)live.delete(c)}
const tidy=v=>Math.round(v*100)/100,none=()=>{};

export function range(label,{get,set,end=none,min=0,max=100,step=1,unit=''}){
 const out=h('output'),i=h('input',{type:'range',min,max,step,'aria-label':label,oninput:()=>set(+i.value),onchange:end});
 return track(h('label',{class:'ctl'},h('span',{},label),i,out),()=>{const v=tidy(get());i.value=v;out.textContent=v.toLocaleString('es')+unit});
}
export function num(label,{get,set,end=none,min=-1e5,max=1e5,step=1,unit='',bare=false,tag}){
 const read=()=>{if(document.activeElement!==i){const v=get();i.value=v==null?'':tidy(v)}};
 const i=h('input',{type:'number',inputmode:'decimal',min,max,step,'aria-label':label,title:label,oninput:()=>{const v=i.valueAsNumber;if(Number.isFinite(v)&&v>=min&&v<=max)set(v)},onchange:()=>{i.value=tidy(get());end()},onkeydown:e=>{if(e.key==='Enter')i.blur()}});
 return track(bare?h('span',{class:'num-bare'},tag&&h('span',{class:'tag'},tag),i):h('label',{class:'ctl num-ctl'},h('span',{},label),i,unit&&h('small',{},unit)),read);
}
export function field(label,{get,set,end=none,lines=1,placeholder='',max}){
 const i=h(lines>1?'textarea':'input',{...(lines>1?{rows:lines}:{type:'text'}),'aria-label':label,placeholder,maxlength:max,autocomplete:'off',oninput:()=>set(i.value),onchange:end});
 return track(h('label',{class:'ctl col'},h('span',{},label),i),()=>{if(document.activeElement!==i)i.value=get()});
}
export function check(label,{get,set}){const i=h('input',{type:'checkbox',onchange:()=>set(i.checked)});return track(h('label',{class:'check'},i,label),()=>{i.checked=!!get()})}
// Una opción es [valor, texto], o {group, list} para agrupar varias. Un valor nulo deja la lista sin elegir.
export function pick(label,options,{get,set,bare=false}){
 const one=([v,t])=>h('option',{value:v},t);
 const s=h('select',{'aria-label':label,title:label,onchange:()=>set(s.value)},options.map(o=>o.group?h('optgroup',{label:o.group},o.list.map(one)):one(o)));
 return track(bare?s:h('label',{class:'ctl'},h('span',{},label),s),()=>{const v=get();s.value=v??'';if(v==null&&!options.some(o=>o[0]===''))s.selectedIndex=-1});
}
// Botones de los que solo uno está activo.
export function seg(label,options,{get,set}){
 const list=options.map(([v,t,ic])=>[v,ic?btn(t,ic,{onclick:()=>set(v)}):h('button',{type:'button',class:'btn',onclick:()=>set(v)},t)]);
 return track(h('div',{class:'seg'+(options[0][2]?' icons':''),role:'group','aria-label':label},list.map(x=>x[1])),()=>{const v=get();for(const [k,b] of list)b.setAttribute('aria-pressed',String(k===v))});
}
export function toggle(label,ic,{get,set}){const b=btn(label,ic,{onclick:()=>set(!get())});return track(b,()=>b.setAttribute('aria-pressed',String(!!get())))}
// Muestras de color, un selector libre y, si se pide, «sin color».
export function color(label,list,{get,set,end=none,prefix='',clear,tag,only=false}){
 const name=n=>prefix?`${prefix} ${n.toLowerCase()}`:n,all=[...(clear?[[null,clear]]:[]),...list].map(([c,n])=>[c,h('button',{type:'button',class:'swatch'+(c?'':' none'),'aria-label':c?name(n):n,title:c?name(n):n,css:c?{'--c':c}:{},onclick:()=>{set(c);end()}})]);
 const free=h('input',{type:'color','aria-label':`${label}: otro color`,title:'Otro color',oninput:()=>set(free.value),onchange:end});
 return track(h('div',{class:'group',role:'group','aria-label':label},tag&&h('span',{class:'tag'},tag),all.map(x=>x[1]),!only&&h('span',{class:'free'},free)),()=>{const v=get()??null;for(const [c,b] of all)b.setAttribute('aria-pressed',String(c===v));if(v&&document.activeElement!==free)free.value=v});
}
export const section=(title,...kids)=>h('section',{class:'part'},h('h3',{},title),kids);
export const empty=(title,text)=>h('div',{class:'empty'},h('b',{},title),h('p',{},text));
export const row=(label,{on=false,small,dot,ic,...rest})=>h('button',{type:'button',class:'row'+(on?' on':''),...rest},dot&&h('i',{class:'dot',css:{background:dot}}),ic&&icon(ic,18),h('span',{class:'grow'},label),small&&h('small',{},small));
