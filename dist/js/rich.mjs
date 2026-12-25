// Editor de texto con formato. El navegador atiende el teclado, también el predictivo del teléfono;
// todo lo demás (Intro, pegar, dar formato, deshacer) se hace sobre el texto con formato y se vuelve a pintar.
import {h} from './ui.mjs';
import {parasOf,runsOf,cutRuns,segments,tidyRuns,tidyPars,styleRange,stylePars,splice,slice,common,marker,numbers,MARKER,CHAR} from './richtext.mjs';
import {fromHtml,fromText,toHtml,OBJ} from './paste.mjs';
const ZW='\u200b',NATIVE='text/x-rugal',px=v=>`calc(var(--s)*${v}px)`,TIDY='p,span[data-r],br',PAUSE=1000;
const TOGGLES={formatBold:'bold',formatItalic:'italic',formatUnderline:'underline',formatStrikeThrough:'strike'};

export class RichEditor{
 #m;#sel=[0,0];#past=[];#future=[];#kind='';#time=0;#ime=false;#off;
 // model: {text,runs,pars,...formato}. look(párrafo): formato que hereda cada párrafo.
 // rich: admite títulos y tablas al pegar. sticky: con el cursor, el formato afecta a lo que se escriba.
 constructor({model,css,label,hint='',look,block,rich=false,sticky=false,history=true,next=p=>p,onchange,onselect=()=>{},onkey=()=>false}){
  Object.assign(this,{css,block,rich,sticky,history,next,onchange,onselect,onkey});this.look=look??(p=>({...this.#m,...p}));this.#m=model;
  const el=this.el=h('div',{class:'rich',contenteditable:'true',role:'textbox','aria-multiline':'true','aria-label':label,spellcheck:'true',tabindex:0,'data-hint':hint});
  // Una tabla lleva dentro su propio editor: lo que ocurre en él no es de este.
  const on=(t,run)=>el.addEventListener(t,e=>{if(e.target.closest?.('.rich')===el)run(e)});
  on('beforeinput',e=>this.#before(e));on('input',()=>{if(!this.#ime)this.#after()});
  on('compositionstart',()=>{this.#ime=true});on('compositionend',()=>{this.#ime=false;queueMicrotask(()=>this.#after())});
  on('keydown',e=>{this.#look();if(this.onkey(e)){e.preventDefault();return}if(this.history){e.stopPropagation();const k=e.key.toLowerCase();if((e.ctrlKey||e.metaKey)&&!e.altKey&&(k==='z'||k==='y')){e.preventDefault();this.step(k==='y'||e.shiftKey?1:-1)}}});
  for(const t of ['copy','cut'])on(t,e=>this.#copy(e,t==='cut'));on('paste',e=>{e.preventDefault();e.stopPropagation();this.paste(e.clipboardData)});
  on('drop',e=>{e.preventDefault()});el.addEventListener('blur',()=>this.#show(true));el.addEventListener('focus',()=>this.#show(false));
  const sel=()=>this.#look();
  document.addEventListener('selectionchange',sel);this.#off=()=>document.removeEventListener('selectionchange',sel);this.#paint();
 }
 // El navegador avisa tarde de que el cursor se movió: antes de cambiar el texto se mira dónde está de verdad.
 #look(){
  const el=this.el;if(!el.isConnected)return;const s=getSelection();if(!s.rangeCount||!el.contains(s.anchorNode)||!el.contains(s.focusNode)||document.activeElement!==el)return;const r=s.getRangeAt(0),a=this.#offset(r.startContainer,r.startOffset),b=r.collapsed?a:this.#offset(r.endContainer,r.endOffset);
  if(a!==this.#sel[0]||b!==this.#sel[1]){this.#sel=[a,b];if(this.#kind==='type'&&performance.now()-this.#time>50)this.#kind='';this.onselect()}
 }
 // Pone al día el cursor antes de usar `range` en un clic: el aviso del navegador llega después.
 read(){this.#look()}
 destroy(){this.#off();globalThis.CSS?.highlights?.delete('rugal');this.el.remove()}
 get model(){return this.#m}get text(){return this.#m.text}
 get range(){return [...this.#sel]}
 get props(){return common(this.#m,...this.#sel,this.look)}
 // Párrafo donde está el cursor.
 get at(){return parasOf(this.#m).findIndex(p=>this.#sel[0]<=p.to)}
 focus(){this.el.focus({preventScroll:true});this.#put(...this.#sel)}
 select(a,b=a){this.#sel=[a,b];if(document.activeElement===this.el)this.#put(a,b)}
 end(){this.select(this.#m.text.length)}
 // Sustituye el contenido desde fuera (deshacer, cambio de estilo) sin avisar.
 set(m){const keep=document.activeElement===this.el,n=m.text.length;this.#m=m;this.#sel=this.#sel.map(v=>Math.min(v,n));this.#paint();if(keep)this.#put(...this.#sel);else this.#show(true)}
 // --- Cambios ---
 #commit(next,sel=this.#sel,kind='edit',painted=false){
  const now=performance.now();if(this.history&&!(kind==='type'&&this.#kind==='type'&&now-this.#time<PAUSE)){this.#past.push([this.#m,this.#sel]);this.#future=[]}
  const fresh=!(kind==='type'&&this.#kind==='type'&&now-this.#time<PAUSE);this.#kind=kind;this.#time=now;this.#m=next;this.#sel=sel;if(!painted){this.#paint();if(document.activeElement===this.el)this.#put(...sel);else this.#show(true)}this.onchange(next,fresh);this.onselect();
 }
 step(d){const [from,to]=d<0?[this.#past,this.#future]:[this.#future,this.#past];if(!from.length)return;to.push([this.#m,this.#sel]);const [m,s]=from.pop();this.#m=m;this.#sel=s;this.#kind='';this.#paint();this.#put(...s);this.onchange(m,true);this.onselect()}
 // Formato de letra de lo elegido. Devuelve false si no hay nada elegido y no es «sticky».
 style(patch){
  const [a,b]=this.#sel;if(a!==b){this.#commit(styleRange(this.#m,a,b,patch));return true}if(!this.sticky)return false;
  const s=getSelection();if(document.activeElement!==this.el){this.focus()}const r=s.getRangeAt(0),was=cutRuns(runsOf(this.#m),Math.max(0,a-1),Math.max(1,a))[0]??{},{n:_,...old}=this.#pending()??was,span=this.#span(ZW,{...old,...patch},parasOf(this.#m)[this.at]);
  r.insertNode(span);s.collapse(span.firstChild,1);this.onselect();return true;
 }
 #pending(){const n=getSelection().anchorNode,s=n?.nodeType===3&&n.data===ZW&&n.parentElement?.closest('[data-r]');return s?JSON.parse(s.dataset.r):null}
 // Formato del cursor, contando el que se acaba de pedir y todavía no tiene letras.
 get caret(){const p=this.sticky&&this.#sel[0]===this.#sel[1]&&this.#pending();return p?{...this.props,...p}:this.props}
 para(patch){const [a,b]=this.#sel;this.#commit(stylePars(this.#m,a,b,patch))}
 toggle(k){const v=this.caret[k]!==true,patch={[k]:v,...(k==='bold'||k==='italic'?{own:undefined}:{})};if(!this.style(patch))this.onselect(patch)}
 // Escribe o pega en el lugar del cursor. piece: {text,runs,pars}.
 insert(piece,kind='edit'){
  const [a,b]=this.#sel,all=parasOf(this.#m),i=all.findIndex(p=>a<=p.to),old=this.#m.pars?.[i]??null,gone=old?.block&&b>a&&all[i].from===a,base=gone?null:old,n=piece.text.split('\n').length;
  const pars=piece.pars?piece.pars:gone||n>1?Array.from({length:n},()=>base?.block?null:base):undefined;let next=splice(this.#m,a,b,{...piece,...(pars&&{pars})});
  this.#commit(this.#whole(next),[a+piece.text.length,a+piece.text.length],kind);
 }
 // Un bloque siempre tiene un párrafo detrás donde seguir escribiendo.
 #whole(m){const last=m.pars?.at(-1);return last?.block&&m.pars.length===m.text.split('\n').length?splice(m,m.text.length,m.text.length,{text:'\n',pars:[last,null]}):m}
 addBlock(block){
  const all=parasOf(this.#m),p=all[this.at]??all.at(-1),empty=!p.text&&!p.block,i=this.at,old=this.#m.pars?.[i]??null,m=empty?splice(this.#m,p.from,p.to,{text:OBJ+'\n',pars:[{block},null]}):splice(this.#m,p.to,p.to,{text:'\n'+OBJ+'\n',pars:[old,{block},null],runs:[{n:3}]});
  const at=(empty?p.from:p.to+1)+2;this.#commit(this.#whole(m),[at,at]);
 }
 setBlock(i,block){this.#commit({...this.#m,pars:parasOf(this.#m).map((_,k)=>k===i?{...this.#m.pars[k],block}:this.#m.pars?.[k]??null)})}
 // Guarda un bloque que ya muestra su cambio: no se vuelve a pintar y el cursor que tenga dentro no se pierde.
 keepBlock(i,block,fresh){const pars=parasOf(this.#m).map((_,k)=>k===i?{...this.#m.pars[k],block}:this.#m.pars?.[k]??null),e=this.el.children[i];this.#m={...this.#m,pars};e.dataset.p=JSON.stringify(pars[i]);e.key=blockKey(pars[i],i);this.onchange(this.#m,fresh)}
 // Aplica un estilo a los párrafos elegidos y quita el formato suelto que lo taparía.
 named(par,drop){
  const [a,b]=this.#sel,ps=parasOf(this.#m).filter(p=>p.to>=a&&p.from<=b),from=ps[0].from,to=ps.at(-1).to,runs=runsOf(this.#m),m=stylePars(this.#m,a,b,par),bare=r=>{const o={...r};for(const k of drop)delete o[k];return o};
  this.#commit({...m,runs:tidyRuns([...cutRuns(runs,0,from),...cutRuns(runs,from,to).map(bare),...cutRuns(runs,to,m.text.length)])});
 }
 dropBlock(i){const all=parasOf(this.#m),p=all[i],q=all[i+1];this.#commit(splice(this.#m,p.from,q?q.from:p.to,{text:'',pars:[q?this.#m.pars?.[i+1]??null:null]}),[p.from,p.from])}
 // Quita del texto los caracteres que el PDF no puede mostrar.
 drop(set){let m=this.#m,at=0;for(const c of [...m.text]){if(set.has(c)||/[\u200d\ufe0f]/.test(c))m=splice(m,at,at+c.length,{text:''});else at+=c.length}this.#commit(m,[m.text.length,m.text.length])}
 paste(data){
  this.#look();const own=data.getData(NATIVE);let piece=null;if(own)try{piece=JSON.parse(own)}catch{}
  if(!piece&&this.onpaste?.(data))return;
  if(!piece){const html=data.getData('text/html');if(html)piece=fromHtml(html,{rich:this.rich});if(!piece?.text)piece=fromText(data.getData('text/plain'))}
  if(!this.rich&&piece.pars)piece={...piece,...this.#plain(piece)};if(this.table&&piece.pars)piece={...piece,pars:piece.pars.map(p=>p?.rows?{block:this.table(p.rows)}:p)};if(piece.text)this.insert(piece);
 }
 // En un cuadro de texto no caben tablas ni imágenes: se quedan fuera.
 #plain({text,runs,pars}){let m={text,runs,pars};for(let i=pars.length-1;i>=0;i--)if(pars[i]?.block){const p=parasOf(m),e=p[i+1]?p[i+1].from:p[i].to;m=splice(m,p[i].from,e,{text:'',pars:[m.pars?.[i+1]??null]})}return {...m,pars:m.pars&&tidyPars(m.pars.map(p=>{if(!p)return p;const {style,...q}=p;return q}))}}
 #copy(e,cut){this.#look();const [a,b]=this.#sel;if(a===b)return;e.preventDefault();e.stopPropagation();const p={...slice(this.#m,a,b)};e.clipboardData.setData(NATIVE,JSON.stringify(p));e.clipboardData.setData('text/plain',p.text.replaceAll(OBJ,''));e.clipboardData.setData('text/html',toHtml(p));if(cut)this.insert({text:''})}
 #enter(){
  const [a,b]=this.#sel,all=parasOf(this.#m),i=this.at,p=all[i],old=this.#m.pars?.[i]??null;
  if(a===b&&p.list&&!p.text){this.para({list:undefined});return}
  if(old?.block){this.insert({text:'\n',pars:a===p.from?[null,old]:[old,null]});return}const {start,...same}=old??{},tail=a===b&&a===p.to&&p.text,after=tail?this.next(same):same;this.insert({text:'\n',pars:[old,Object.keys(after).length?after:null]});
 }
 #before(e){
  this.#look();const t=e.inputType,[a,b]=this.#sel,all=parasOf(this.#m),i=all.findIndex(p=>a<=p.to),j=all.findIndex(p=>b<=p.to),stop=run=>{if(!e.cancelable)return;e.preventDefault();run()};
  if(t==='historyUndo'||t==='historyRedo'){stop(()=>this.history?this.step(t==='historyUndo'?-1:1):this.onundo?.(t==='historyUndo'?-1:1));return}
  if(TOGGLES[t]){stop(()=>this.toggle(TOGGLES[t]));return}if(t.startsWith('format')||t==='insertFromPaste'||t==='insertFromDrop'||t==='deleteByDrag'){stop(()=>{});return}
  if(t==='insertParagraph'||t==='insertLineBreak'){stop(()=>this.#enter());return}
  if(t==='insertText'){if(a!==b||/\n/.test(e.data??'')||all[i].block)stop(()=>{if(all[i].block&&a===b)this.#sel=[all[i].to,all[i].to];this.insert(all[i].block&&a===b?{text:'\n'+e.data,pars:[this.#m.pars[i],null]}:fromText(e.data??''),'edit')});return}
  if(!t.startsWith('delete'))return;if(a!==b){if(i!==j||all[i].block||t!=='deleteContentBackward'||a===all[i].from&&b===all[i].to)stop(()=>this.insert({text:'',...(all[i].block&&{pars:[null]})}));return}
  const back=/Backward$/.test(t),p=all[i];
  if(back&&a===p.from){stop(()=>{const o=all[i-1];if(p.list){this.para({list:undefined});return}if(!o)return;if(o.block){this.dropBlock(i-1);return}this.#sel=[o.to,p.from];const to=o.to;this.#commit(splice(this.#m,o.to,p.from,{text:'',...(!o.text&&{pars:[this.#m.pars?.[i]??null]})}),[to,to])});return}
  if(!back&&a===p.to){stop(()=>{const q=all[i+1];if(!q)return;if(q.block){this.dropBlock(i+1);this.select(a);return}this.#commit(splice(this.#m,p.to,q.from,{text:'',...(!p.text&&{pars:[this.#m.pars?.[i+1]??null]})}),[a,a])})}
 }
 // Lee lo que ha escrito el navegador. Solo repinta si dejó algo que no es de este editor.
 #after(){
  const next=this.#read(),s=getSelection(),inside=s.rangeCount&&this.el.contains(s.focusNode)&&s.focusNode!==this.el;let top=inside?s.focusNode:null;while(top&&top.parentNode!==this.el)top=top.parentNode;if(top)top.key=null;
  const at=inside?this.#offset(s.focusNode,s.focusOffset,next):next.text.length,messy=[...this.el.querySelectorAll('*')].some(n=>!n.closest('.block')&&!n.matches(TIDY))||[...this.el.childNodes].some(n=>n.nodeType!==1||(!n.matches('p[data-p]')&&!n.matches('.block')));
  if(next.text===this.#m.text&&!messy)return;this.#commit({...this.#m,...next},[at,at],'type',!messy);if(!messy)this.#marks();
 }
 #read(){
  const text=[],runs=[],pars=[];const add=(nodes,p)=>{let t='';for(const root of nodes){const w=document.createTreeWalker(root,4);let n=root.nodeType===3?root:w.nextNode();while(n){const v=n.data.replace(/[\u200b\n\r]/g,'');if(v){const s=n.parentElement.closest('[data-r]');runs.push({...(s&&this.el.contains(s)?JSON.parse(s.dataset.r):{}),n:v.length});t+=v}n=n===root?null:w.nextNode()}}text.push(t);pars.push(p)};let loose=[];
  const flush=()=>{if(loose.length){if(text.length)runs.push({n:1});add(loose,null);loose=[]}};
  for(const n of this.el.childNodes){if(n.nodeType===1&&n.matches('p,div')){flush();if(text.length)runs.push({n:1});const p=n.dataset.p?JSON.parse(n.dataset.p):null;if(p?.block){runs.push({n:1});text.push(OBJ);pars.push(p)}else add([n],p)}else if(n.nodeType===3?n.data.trim():n.nodeName!=='BR')loose.push(n)}
  flush();if(!text.length){text.push('');pars.push(null)}return {text:text.join('\n'),runs:tidyRuns(runs),pars:tidyPars(pars)};
 }
 // --- Pintar ---
 #span(text,run,par){return drawSpan(this.css,this.look(par??{}),text,run)}
 #paint(){
  const m=this.#m,runs=runsOf(m),old=new Map([...this.el.children].filter(e=>e.key).map(e=>[e.key,e])),out=parasOf(m).map((p,i)=>{
   const par=m.pars?.[i]??null,list=segments(runs,p.from,p.to),v=this.look(par??{}),key=p.block?blockKey(par,i):JSON.stringify([par,p.text,list.map(({from,to,...r})=>[to-from,r]),v.font,v.size,v.bold,v.italic,v.underline,v.strike,v.color,v.align,v.leading,v.before,v.after,v.indent,v.first,v.tracking]);
   // Los bloques conocen su posición: se repintan si cambia.
   const had=old.get(key);if(had){old.delete(key);return had}
   const e=p.block?h('div',{class:'block',contenteditable:'false','data-p':JSON.stringify(par)},this.block?.(p.block,i)):drawPara(this.css,m.text,p,par,list,v);e.key=key;return e;
  });
  this.el.replaceChildren(...out);this.#marks();
 }
 #marks(){
  const all=parasOf(this.#m),nums=numbers(all);this.el.toggleAttribute('data-empty',!this.#m.text);
  [...this.el.children].forEach((e,i)=>{const t=all[i]?marker(all[i],nums[i]):'';if((e.dataset.mark??'')!==t)t?e.dataset.mark=t:delete e.dataset.mark});
 }
 // --- Cursor ---
 #offset(node,off,m=this.#m){
  const all=parasOf(m),kids=[...this.el.childNodes];if(node===this.el)return off>=kids.length?m.text.length:all[off]?.from??m.text.length;
  let top=node;while(top.parentNode!==this.el)top=top.parentNode;const i=kids.indexOf(top),p=all[i];if(!p)return m.text.length;if(p.block)return p.from;
  const r=document.createRange();r.selectNodeContents(top);r.setEnd(node,off);return Math.min(p.to,p.from+r.toString().replace(/[\u200b\n\r]/g,'').length);
 }
 #point(v){
  const all=parasOf(this.#m),i=all.findIndex(p=>v<=p.to),el=this.el.children[i<0?all.length-1:i];if(!el)return [this.el,0];if(el.matches('.block'))return [this.el,i];let left=v-all[i].from;const w=document.createTreeWalker(el,4);let n,last=null;
  while(n=w.nextNode()){const len=n.data.replaceAll(ZW,'').length;last=n;if(left<=len){let k=0,i=0;while(i<n.data.length&&(k<left||n.data[i]===ZW))if(n.data[i++]!==ZW)k++;return [n,i]}left-=len}return last?[last,last.data.length]:[el,0];
 }
 // Rectángulo en pantalla de una letra de un párrafo, o de una fila de una tabla.
 spot(par,at=0,row){
  const el=this.el.children[par];if(!el)return null;if(el.matches('.block'))return ((row&&el.querySelector(`[data-row="${row}"]`))||el).getBoundingClientRect();
  if(at){const p=parasOf(this.#m)[par],[n,o]=this.#point(Math.min(p.to,p.from+at)),r=document.createRange();if(n.nodeType===3){r.setStart(n,o);r.setEnd(n,Math.min(n.data.length,o+1));const b=r.getBoundingClientRect();if(b.height)return b}}return el.getBoundingClientRect();
 }
 #put(a,b){const s=getSelection(),r=document.createRange();r.setStart(...this.#point(a));r.setEnd(...this.#point(b));s.removeAllRanges();s.addRange(r);this.onput?.(r)}
 // Mientras se usa un control de la barra, lo elegido sigue a la vista.
 #show(on){const H=globalThis.CSS?.highlights;if(!H)return;H.delete('rugal');const [a,b]=this.#sel;if(on&&a!==b&&this.el.isConnected){const r=document.createRange();r.setStart(...this.#point(a));r.setEnd(...this.#point(b));H.set('rugal',new Highlight(r))}}
}
// --- Dibujo compartido con lo que se muestra sin editar ---
const blockKey=(par,i)=>'bloque '+i+JSON.stringify(par);
function drawSpan(css,base,text,run){
 const s=h('span',{'data-r':JSON.stringify(run)}),v={...base,...run};s.textContent=text;
 Object.assign(s.style,{fontFamily:css(v.font),fontSize:px(v.size),fontWeight:v.bold?'700':'400',fontStyle:v.italic?'italic':'normal',color:v.color,letterSpacing:v.tracking?v.tracking/1000+'em':'normal',textDecoration:[v.underline&&'underline',v.strike&&'line-through'].filter(Boolean).join(' ')||'none'});return s;
}
function drawPara(css,text,p,par,list,v){
 const e=h('p',{'data-p':par?JSON.stringify(par):''});if(p.text)e.append(...list.map(({from,to,...r})=>drawSpan(css,v,text.slice(from,to),r)));else e.append(h('br'));
 const least=Math.min(...(list.length?list.map(r=>r.size??v.size):[v.size])),left=(v.indent??0)+(v.list?MARKER:0);
 Object.assign(e.style,{textAlign:v.align??'left',lineHeight:v.leading??1.2,paddingTop:px(v.before??0),paddingBottom:px(v.after??0),paddingLeft:px(left),textIndent:px(v.first??0),fontSize:px(least),fontFamily:css(v.font),color:v.color,fontWeight:v.bold?'700':'400',fontStyle:v.italic?'italic':'normal'});e.style.setProperty('--in',v.indent??0);return e;
}
// Texto con formato, solo para verlo.
export function drawText(m,css){const runs=runsOf(m),all=parasOf(m),nums=numbers(all);return all.map((p,i)=>{const par=m.pars?.[i]??null,e=drawPara(css,m.text,p,par,segments(runs,p.from,p.to),{...m,...par}),t=marker(p,nums[i]);if(t)e.dataset.mark=t;return e})}
