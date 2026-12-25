// Páginas en desplazamiento continuo. Solo se dibujan las que están a la vista.
import {h,svg} from './ui.mjs';
import {size,toPage} from './geometry.mjs';
const PX=96/72,GAP=18,MIN=.1,MAX=6;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
// Medidas de una página, original o añadida.
export const dimsOf=(doc,src)=>doc.info.pages[src]??doc.history.now.added[src-doc.info.pages.length];
// Lo que cambia el dibujo de una página: si no varía, no se vuelve a dibujar.
export function pageKey(doc,p,spec){const e=doc.history.now;return JSON.stringify([p.rot,e.replacements,e.added[p.src-doc.info.pages.length],spec(doc,p.src)])}
export function paint(canvas,image){canvas.width=image.width;canvas.height=image.height;canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0)}

export class Viewer extends EventTarget{
 #doc=null;#pages=new Map();#visible=new Set();#tops=[];#observer;#timer;#place=-1;#mode='auto';
 zoom=1;
 // spec(doc,src): cambios que se dibujan en una página.
 constructor({stage,host,draw,spec}){
  super();this.stage=stage;this.host=host;this.draw=draw;this.spec=spec;
  this.#observer=new IntersectionObserver(list=>{
   for(const {target,isIntersecting} of list){const p=this.#pages.get(+target.dataset.src);if(!p||p.el!==target)continue;if(isIntersecting)this.#visible.add(p);else{this.#visible.delete(p);p.drawn=null;p.canvas.width=p.canvas.height=0}}
   this.#paint();
  },{root:stage,rootMargin:'50% 0px'});
  stage.addEventListener('scroll',()=>this.#where(),{passive:true});
  new ResizeObserver(()=>{if(this.#doc&&this.#mode!=='fixed')this.fit(this.#mode)}).observe(stage);
  stage.addEventListener('wheel',e=>{if(!e.ctrlKey)return;e.preventDefault();this.setZoom(this.zoom*Math.exp(-e.deltaY*(e.deltaMode?.05:.002)),[e.clientX,e.clientY])},{passive:false});
  this.#touch();
 }
 get scale(){return this.zoom*PX}
 get current(){return this.#place}
 page(src){return this.#pages.get(src)}
 show(doc){
  for(const p of this.#pages.values())p.el.remove();this.#observer.disconnect();this.#pages.clear();this.#visible.clear();this.#place=-1;this.#doc=doc;
  this.host.replaceChildren();if(!doc)return;
  this.stage.scrollTop=0;this.sync();if(doc.view){this.#mode=doc.view.mode;this.zoom=doc.view.zoom}else this.#mode='auto';
  if(this.#mode==='fixed')this.#layout();else this.fit(this.#mode);
  if(doc.view){this.stage.scrollTop=doc.view.top;this.stage.scrollLeft=doc.view.left}
 }
 remember(){if(this.#doc)this.#doc.view={mode:this.#mode,zoom:this.zoom,top:this.stage.scrollTop,left:this.stage.scrollLeft}}
 // Ajusta las páginas al estado actual de las ediciones.
 sync(){
  const {pages}=this.#doc.history.now,keep=new Set(pages.map(p=>p.src));let moved=false;
  for(const [src,p] of this.#pages)if(!keep.has(src)){this.#observer.unobserve(p.el);this.#visible.delete(p);p.el.remove();this.#pages.delete(src);moved=true}
  pages.forEach(({src,rot},i)=>{
   let p=this.#pages.get(src);const dims=dimsOf(this.#doc,src);if(p&&(p.dims.w!==dims.w||p.dims.h!==dims.h)){p.dims=dims;p.rot=-1}
   if(!p){const canvas=h('canvas',{width:0,height:0,'aria-hidden':'true'}),layer=svg('svg',{class:'layer',preserveAspectRatio:'none'});p={src,rot:-1,canvas,layer,boxes:{},drawn:null,dims,el:h('div',{class:'page','data-src':src,role:'img'},canvas,layer)};this.#pages.set(src,p);moved=true}
   if(p.rot!==rot){p.rot=rot;p.drawn=null;p.layer.setAttribute('viewBox',`0 0 ${size(p.dims,rot).join(' ')}`);moved=true}
   p.el.setAttribute('aria-label',`Página ${i+1} de ${pages.length}`);
   if(this.host.children[i]!==p.el){this.host.insertBefore(p.el,this.host.children[i]??null);this.#observer.observe(p.el)}
  });
  if(moved&&this.scale)this.#layout();this.#paint();
 }
 #layout(){
  const s=this.scale;let top=GAP;this.#tops=[];
  for(const {src} of this.#doc.history.now.pages){const p=this.#pages.get(src),[w,hh]=size(p.dims,p.rot);p.el.style.width=w*s+'px';p.el.style.height=hh*s+'px';this.#tops.push(top);top+=hh*s+GAP}
  this.host.style.setProperty('--s',s);this.#where();clearTimeout(this.#timer);this.#timer=setTimeout(()=>this.#paint(),120);
 }
 fit(mode){
  const all=this.#doc.history.now.pages.map(p=>size(dimsOf(this.#doc,p.src),p.rot)),w=Math.max(...all.map(p=>p[0])),hh=Math.max(...all.map(p=>p[1]));
  const width=(this.stage.clientWidth-2*GAP)/(w*PX),height=(this.stage.clientHeight-2*GAP)/(hh*PX);if(!(width>0))return;
  this.setZoom(mode==='page'?Math.min(width,height):mode==='width'?width:Math.min(width,1.25));this.#mode=mode;this.#emit('zoom');
 }
 get mode(){return this.#mode}
 setZoom(zoom,at){
  const box=this.stage.getBoundingClientRect(),[x,y]=at??[box.left+box.width/2,box.top+Math.min(box.height/2,200)];
  const el=document.elementsFromPoint(x,y).find(e=>e.classList?.contains('page'))??this.#pages.get(this.#doc.history.now.pages[Math.max(0,this.#place)]?.src)?.el;
  const a=el?.getBoundingClientRect(),fx=a&&(x-a.left)/a.width,fy=a&&(y-a.top)/a.height;
  this.zoom=clamp(zoom,MIN,MAX);this.#mode='fixed';this.#layout();
  if(a){const b=el.getBoundingClientRect();this.stage.scrollLeft+=b.left+fx*b.width-x;this.stage.scrollTop+=b.top+fy*b.height-y}
  this.#where();this.#emit('zoom');
 }
 goTo(src,y=0){
  const p=this.#pages.get(src);if(!p)return;const i=this.#doc.history.now.pages.findIndex(q=>q.src===src);
  this.stage.scrollTop=this.#tops[i]+y*this.scale-(y?this.stage.clientHeight*.3:GAP);this.#where();
 }
 #where(){
  if(!this.#tops.length)return;const mid=this.stage.scrollTop+this.stage.clientHeight*.4;let i=this.#tops.findIndex(t=>t>mid);i=(i<0?this.#tops.length:Math.max(1,i))-1;
  if(this.stage.scrollTop+this.stage.clientHeight>=this.stage.scrollHeight-2&&this.stage.scrollTop>0&&this.#tops.at(-1)<this.stage.scrollTop+this.stage.clientHeight-40)i=this.#tops.length-1;
  if(i!==this.#place){this.#place=i;this.#emit('place')}
 }
 repaint(){this.#paint()}
 #paint(){
  const doc=this.#doc;if(!doc)return;const {now}=doc.history,ratio=Math.min(devicePixelRatio||1,matchMedia('(pointer:coarse)').matches?2:3);
  for(const p of this.#visible){
   const scale=this.scale*ratio,key=scale.toFixed(4)+pageKey(doc,p,this.spec);if(p.drawn===key||p.asked===key)continue;p.asked=key;
   const near=Math.abs(now.pages.findIndex(q=>q.src===p.src)-this.#place);
   this.draw(doc,p.src,{scale,rot:p.rot},'v'+p.src,near).then(image=>{
    if(p.asked===key)p.asked=null;if(!image||this.#doc!==doc||!this.#visible.has(p))return;
    paint(p.canvas,image);p.drawn=key;p.boxes=image.boxes;p.notes=image.notes??{};p.grids=image.grids??{};p.el.classList.add('ready');this.#emit('drawn',p);
   },e=>{if(p.asked===key)p.asked=null;this.#emit('fail',e)});
  }
 }
 // Punto de la pantalla -> página y punto en coordenadas de la vista y del PDF.
 at(e,only){
  const el=only?.el??e.target.closest?.('.page');if(!el)return null;const p=this.#pages.get(+el.dataset.src);if(!p)return null;
  const b=el.getBoundingClientRect(),[w,hh]=size(p.dims,p.rot),view=[clamp((e.clientX-b.left)/b.width*w,0,w),clamp((e.clientY-b.top)/b.height*hh,0,hh)];
  return {page:p,view,point:toPage(view,p.dims,p.rot)};
 }
 // Dos dedos: acercar y desplazar, también con una herramienta de dibujo activa.
 #touch(){
  let last=null;const read=t=>({x:(t[0].clientX+t[1].clientX)/2,y:(t[0].clientY+t[1].clientY)/2,d:Math.hypot(t[0].clientX-t[1].clientX,t[0].clientY-t[1].clientY)});
  this.stage.addEventListener('touchstart',e=>{if(e.touches.length===2){last=read(e.touches);this.#emit('pinch')}},{passive:true});
  this.stage.addEventListener('touchmove',e=>{if(e.touches.length!==2||!last)return;e.preventDefault();const n=read(e.touches);this.stage.scrollLeft-=n.x-last.x;this.stage.scrollTop-=n.y-last.y;if(Math.abs(n.d-last.d)>.5)this.setZoom(this.zoom*n.d/last.d,[n.x,n.y]);last=n},{passive:false});
  for(const t of ['touchend','touchcancel'])this.stage.addEventListener(t,()=>{last=null},{passive:true});
 }
 #emit(type,detail){this.dispatchEvent(new CustomEvent(type,{detail}))}
}

// Miniaturas, para la tira inferior y para organizar páginas.
export class Thumbs{
 #doc=null;#items=new Map();#seen=new Set();#observer;
 // onmove(srcs, posición): permite ordenar arrastrando.
 constructor({host,draw,spec,name,height,onpick,onmove}){
  Object.assign(this,{host,draw,spec,name,height,onpick});if(onmove)this.#drag(onmove);
  this.#observer=new IntersectionObserver(list=>{for(const {target,isIntersecting} of list){const t=this.#items.get(+target.dataset.src);if(t)this.#seen[isIntersecting?'add':'delete'](t)}this.#paint()},{root:host,rootMargin:'100%'});
 }
 show(doc){this.#observer.disconnect();this.#items.clear();this.#seen.clear();this.host.replaceChildren();this.#doc=doc;if(doc)this.sync()}
 sync(){
  const {pages}=this.#doc.history.now,keep=new Set(pages.map(p=>p.src));
  for(const [src,t] of this.#items)if(!keep.has(src)){this.#observer.unobserve(t.el);this.#seen.delete(t);t.el.remove();this.#items.delete(src)}
  pages.forEach(({src,rot},i)=>{
   let t=this.#items.get(src);
   if(!t){const canvas=h('canvas',{width:0,height:0}),label=h('span');t={src,canvas,label,el:h('button',{type:'button',class:'thumb','data-src':src,draggable:this.name==='g'&&'true',onclick:e=>this.onpick(src,e)},canvas,label)};this.#items.set(src,t)}
   const dims=dimsOf(this.#doc,src);if(t.rot!==rot||t.w!==dims.w||t.h!==dims.h){Object.assign(t,{rot,w:dims.w,h:dims.h});const [w,hh]=size(dims,rot),k=Math.min(this.height/hh,this.height*1.4/w);t.scale=k;t.canvas.style.width=w*k+'px';t.canvas.style.height=hh*k+'px'}
   t.label.textContent=i+1;t.el.setAttribute('aria-label','Página '+(i+1));
   if(this.host.children[i]!==t.el){this.host.insertBefore(t.el,this.host.children[i]??null);this.#observer.observe(t.el)}
  });
  this.#paint();
 }
 #drag(onmove){
  let src=null,to=null;const clear=()=>{for(const el of this.host.querySelectorAll('.before,.after'))el.classList.remove('before','after')};
  this.host.addEventListener('dragstart',e=>{const el=e.target.closest?.('.thumb');if(!el)return;src=+el.dataset.src;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain','')});
  this.host.addEventListener('dragover',e=>{if(src===null)return;e.preventDefault();const el=e.target.closest('.thumb');if(!el)return;clear();const b=el.getBoundingClientRect(),after=e.clientX>b.left+b.width/2;el.classList.add(after?'after':'before');to=[...this.host.children].indexOf(el)+(after?1:0)});
  this.host.addEventListener('drop',e=>{if(src===null)return;e.preventDefault();if(to!==null)onmove(src,to)});this.host.addEventListener('dragend',()=>{src=to=null;clear()});
 }
 mark(srcs,follow){for(const [src,t] of this.#items){const on=srcs.has(src);t.el.classList.toggle('on',on);t.el.setAttribute(this.name==='g'?'aria-pressed':'aria-current',on);if(on&&follow){const a=t.el.offsetLeft-this.host.offsetLeft;if(a<this.host.scrollLeft||a+t.el.offsetWidth>this.host.scrollLeft+this.host.clientWidth)this.host.scrollLeft=a-this.host.clientWidth/2}}}
 #paint(){
  const doc=this.#doc;if(!doc||!this.host.clientHeight)return;
  for(const t of this.#seen){
   const key=pageKey(doc,t,this.spec);if(t.drawn===key||t.asked===key)continue;t.asked=key;
   this.draw(doc,t.src,{scale:t.scale*Math.min(devicePixelRatio||1,2),rot:t.rot},this.name+t.src,1000).then(image=>{if(t.asked===key)t.asked=null;if(image&&this.#doc===doc){paint(t.canvas,image);t.drawn=key}},()=>{if(t.asked===key)t.asked=null});
  }
 }
}
