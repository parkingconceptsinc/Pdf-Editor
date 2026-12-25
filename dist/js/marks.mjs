// Todo lo que se hace con el puntero sobre la página: marcas, objetos, censura y elementos del PDF.
import {h,svg,btn} from './ui.mjs';
import {RichEditor} from './rich.mjs';
import {styleAll,stylePars,styleProps,tidyRuns,wear,LOOSE,CHAR,PARA} from './richtext.mjs';
import {cellAt,cellLook,setCell,addRow,moveEdge,scaleCols,fillCells,newTable,blank,tableOp,dressTable} from './table.mjs';
import {fromCells} from './paste.mjs';
import {size,toPage,toView,viewRect,rectOf,quadRect} from './geometry.mjs';
import {OBJECTS,isLine,toLocal,fromLocal,contains,corners,center,turnTo,resize,moveLineEnd,lineTo,cropTo,warpPoint,snap,fromMatrix,norm} from './objects.mjs';
const INKS=[['#20222a','Negro'],['#7a1b36','Vino'],['#1769e0','Azul'],['#1f8a4c','Verde'],['#d62839','Rojo'],['#ffffff','Blanco']];
export const COLORS={note:[['#fff2a9','Amarillo'],['#d7ecff','Azul'],['#ffd9d3','Rosa'],['#dff3d8','Verde']],highlight:[['#ffd84d','Amarillo'],['#8fd0ff','Azul'],['#ffa6c9','Rosa'],['#9be28a','Verde']],ink:[['#1769e0','Azul'],['#d62839','Rojo'],['#1f8a4c','Verde'],['#20222a','Negro']],text:INKS,rect:INKS,ellipse:INKS,line:INKS,arrow:INKS,table:INKS};
export const NAMES={note:'Nota',highlight:'Resaltado',ink:'Trazo',text:'Texto',image:'Imagen',table:'Tabla',rect:'Cuadro',ellipse:'Elipse',line:'Línea',arrow:'Flecha',redact:'Censura'};
export const BASE={sans:.947,serif:.938,mono:.867};
const NOTE_WIDTH=180,MIN_WIDTH=60,SHAPE=[120,80],DRAWN=new Set(['ink','highlight','rect','ellipse','line','arrow','redact','area']);
const poly=q=>`${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}`,EIGHT=[[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];

export class Marks{
 selected=null;also=new Set();cell=null;multi=false;editing=null;found=null;adjust=null;#gesture=null;#box=null;#members=[];#hover=null;#turns=0;
 // app: {tool, layer(tipo), style(tipo), now(), commit(edits,clave), can(), quads(), elements(src), missing(), changed(), seal(), undo()}
 constructor(viewer,app){
  this.viewer=viewer;this.app=app;const {host,stage}=viewer;
  host.addEventListener('pointerdown',e=>this.#down(e));host.addEventListener('dblclick',e=>this.#double(e));
  // Sin esto, el navegador toma el final de un trazo por un desplazamiento y pierde el toque siguiente.
  host.addEventListener('touchstart',e=>{if(e.touches.length===1&&app.can()&&DRAWN.has(app.tool)&&!e.target.closest('.note-edit'))e.preventDefault()},{passive:false});
  stage.addEventListener('pointerdown',e=>{if(!e.target.closest('.page'))this.select(null)});
  host.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!e.buttons)this.#over(e)});host.addEventListener('pointerleave',()=>this.#outline(null));
  viewer.addEventListener('drawn',({detail})=>{if(this.selected&&this.mark()?.page===detail.src&&!this.#gesture)this.#frame();if(this.editing?.cell&&detail.src===this.editing.mark.page)this.editing.grow()});
  viewer.addEventListener('pinch',()=>this.#cancel());
 }
 mark(id=this.selected){return this.app.now().marks.find(m=>m.id===id)}
 get many(){return this.also.size>0}
 // Todo lo elegido, en el orden en que se dibuja.
 get all(){const on=new Set([this.selected,...this.also]);return this.app.now().marks.filter(m=>on.has(m.id))}
 #group(m){return m?.group?this.app.now().marks.filter(o=>o.group===m.group&&o.page===m.page).map(o=>o.id):m?[m.id]:[]}
 // `add` suma o quita de lo que ya estaba elegido. Los objetos agrupados se eligen juntos.
 select(id,{add=false,alone=false}={}){
  if(this.editing&&this.editing.id!==id)this.finish();const m=this.mark(id),ids=alone?[id]:this.#group(m);
  if(add&&m&&this.selected&&this.mark()?.page===m.page&&OBJECTS.has(m.type)){
   const now=new Set([this.selected,...this.also]);if(now.has(id))ids.forEach(i=>now.delete(i));else ids.forEach(i=>now.add(i));const list=[...now];this.selected=list.pop()??null;this.also=new Set(list);
  }else{const also=ids.filter(i=>i!==id);if(this.selected===id&&!(id===null&&this.found)&&also.length===this.also.size&&also.every(i=>this.also.has(i)))return;this.selected=id;this.also=new Set(also);this.cell=null}
  this.found=null;this.adjust=null;this.#outline(null);this.#frame();this.app.changed();
 }
 pick(ids){this.selected=ids.at(-1)??null;this.also=new Set(ids.slice(0,-1));this.found=null;this.adjust=null;this.cell=null;this.#outline(null);this.#frame();this.app.changed()}
 updateAll(fn,key){const e=this.app.now(),on=new Set([this.selected,...this.also]);this.app.commit({...e,marks:e.marks.map(m=>on.has(m.id)?{...m,...fn(m)}:m)},key)}
 update(id,patch,key){const e=this.app.now();this.app.commit({...e,marks:e.marks.map(m=>m.id===id?{...m,...patch}:m)},key)}
 remove(id=this.selected){if(!id||!this.app.can())return;const e=this.app.now();const gone=id===this.selected?new Set([id,...this.also]):new Set([id]);this.#closeEditor();this.selected=null;this.also=new Set();this.adjust=null;this.cell=null;this.app.commit({...e,marks:e.marks.filter(m=>!gone.has(m.id))});this.#frame()}
 add(m){const e=this.app.now(),mark={id:crypto.randomUUID(),at:Date.now(),...m};this.app.commit({...e,marks:[...e.marks,mark]});return mark}
 duplicate(){const list=this.all;if(!list.length||!OBJECTS.has(list[0].type)||!this.app.can())return;this.put(list,12)}
 // Añade copias de unos objetos y las deja elegidas.
 put(list,move=0,page){
  const groups=new Map(),fresh=g=>groups.get(g)??groups.set(g,crypto.randomUUID()).get(g),e=this.app.now(),made=list.map(m=>({...m,id:crypto.randomUUID(),at:Date.now(),x:m.x+move,y:m.y+move,...(page!==undefined&&{page}),...(m.group&&{group:fresh(m.group)}),locked:undefined}));
  this.app.commit({...e,marks:[...e.marks,...made]});this.pick(made.map(m=>m.id));
 }
 // Agrupar, alinear y repartir lo elegido.
 group(on){const g=on?crypto.randomUUID():undefined;this.updateAll(()=>({group:g}));this.#frame();this.app.changed()}
 get grouped(){const l=this.all;return l.length>1&&l.every(m=>m.group&&m.group===l[0].group)}
 #rect(m){return rectOf(corners(m,...this.dims(m)))}
 arrange(how){
  const p=this.viewer.page(this.mark()?.page);if(!p)return;const view=m=>viewRect(this.#rect(m),p.dims,p.rot),list=this.all.filter(m=>!m.locked),r=new Map(list.map(m=>[m.id,view(m)])),all=rectOf([...r.values()].flatMap(b=>[[b[0],b[1]],[b[2],b[3]]])),[W,H]=size(p.dims,p.rot),one=list.length===1,box=one?[0,0,W,H]:all,to=new Map();
  const k=/^(left|center|right|spreadx)$/.test(how)?0:1;
  if(how.startsWith('spread')){const s=[...list].sort((a,b)=>r.get(a.id)[k]-r.get(b.id)[k]),used=s.reduce((t,m)=>t+r.get(m.id)[k+2]-r.get(m.id)[k],0),gap=(all[k+2]-all[k]-used)/(s.length-1);let at=all[k];for(const m of s){const b=r.get(m.id);to.set(m.id,at-b[k]);at+=b[k+2]-b[k]+gap}}
  else for(const m of list){const b=r.get(m.id);to.set(m.id,/left|top/.test(how)?box[k]-b[k]:/right|bottom/.test(how)?box[k+2]-b[k+2]:(box[k]+box[k+2]-b[k]-b[k+2])/2)}
  const o=toPage([0,0],p.dims,p.rot);this.updateAll(m=>{const v=to.get(m.id);if(v===undefined)return {};const d=toPage(k?[0,v]:[v,0],p.dims,p.rot);return {x:m.x+d[0]-o[0],y:m.y+d[1]-o[1]}});
 }
 // Recortar o deformar en la página. Sin `keep`, volver a pedirlo lo cierra.
 setAdjust(a,keep=false){this.adjust=!keep&&this.adjust===a?null:a;this.#frame();this.app.changed()}
 // Delante (1) o detrás (-1) de los demás objetos.
 stack(d){const e=this.app.now(),list=this.all;if(!list.length)return;const rest=e.marks.filter(x=>!list.includes(x));this.app.commit({...e,marks:d>0?[...rest,...list.map(m=>({...m,under:false}))]:[...list,...rest]})}
 // Sube o baja un puesto entre los objetos de su página.
 step(id,d){const e=this.app.now(),m=this.mark(id),near=e.marks.filter(x=>x.page===m.page&&OBJECTS.has(x.type)),o=near[near.indexOf(m)+d];if(!o)return;const rest=e.marks.filter(x=>x!==m),at=rest.indexOf(o)+(d>0?1:0);this.app.commit({...e,marks:[...rest.slice(0,at),{...m,...(d>0&&{under:false})},...rest.slice(at)]})}
 // Vuelve a colocar la selección después de deshacer, cambiar de documento, etc.
 refresh(){const on=new Set(this.app.now().marks.map(m=>m.id));for(const i of this.also)if(!on.has(i))this.also.delete(i);if(this.selected&&!on.has(this.selected)){this.selected=[...this.also].pop()??null;this.also.delete(this.selected)}if(this.editing&&!this.mark(this.editing.id)&&this.editing.saved)this.#closeEditor();if(!this.#gesture)this.#frame()}
 reset(){this.finish(true);this.#cancel();this.selected=null;this.also=new Set();this.cell=null;this.multi=false;this.found=null;this.adjust=null;this.#outline(null);this.#frame()}
 // Ancho y alto con que se ha dibujado un objeto.
 dims(m){const b=this.viewer.page(m.page)?.boxes[m.id];return b&&OBJECTS.has(m.type)?[b[2]-b[0],b[3]-b[1]]:[m.w??0,m.h??0]}

 #place(el,p,r){const [w,hh]=size(p.dims,p.rot);Object.assign(el.style,{left:r[0]/w*100+'%',top:r[1]/hh*100+'%',width:(r[2]-r[0])/w*100+'%',height:(r[3]-r[1])/hh*100+'%'})}
 #lay(el,p,m,w,hh){const [W,H]=size(p.dims,p.rot),[x,y]=toView([m.x,m.y],p.dims,p.rot);Object.assign(el.style,{left:x/W*100+'%',top:y/H*100+'%',width:w/W*100+'%',height:hh/H*100+'%',transform:`rotate(${(m.angle??0)+p.rot}deg)`,transformOrigin:'0 0'})}
 #frame(){
  this.#box?.remove();this.#box=null;for(const b of this.#members)b.remove();this.#members=[];const m=this.mark(),p=m&&this.viewer.page(m.page);if(!p||this.editing)return;
  if(this.many){for(const o of this.all){const [w,hh]=this.dims(o);if(!w)continue;const b=h('div',{class:'frame object member','data-id':o.id});this.#lay(b,p,o,w,hh);p.el.append(b);this.#members.push(b)}return}
  if(OBJECTS.has(m.type)){this.#objectFrame(m,p);return}
  const b=p.boxes[m.id];if(!b)return;const handle=m.type==='note'&&m.rot===p.rot&&h('span',{class:'handle',title:'Cambiar el ancho','data-h':'note'});
  this.#box=h('div',{class:'frame of-'+m.type},handle);this.#place(this.#box,p,viewRect(b,p.dims,p.rot));p.el.append(this.#box);
 }
 #objectFrame(m,p){
  const [w,hh]=this.dims(m),line=isLine(m),grips=[];if(!w)return;const grip=(id,x,y,c='')=>grips.push(h('span',{class:'grip '+c,'data-h':id,css:{left:x*100+'%',top:y*100+'%'}}));
  if(this.app.can()&&!m.locked){
   if(this.adjust==='warp'&&m.warp?.pts)m.warp.pts.forEach(([x,y],i)=>grip('w'+i,x,y,'dot-grip'));
   else if(line){grip('a',0,.5,'dot-grip');grip('b',1,.5,'dot-grip')}
   else{const tight=v=>v*this.viewer.scale<44;for(const [sx,sy] of EIGHT)if(!this.adjust&&(!sx&&tight(w)||!sy&&tight(hh)))continue;else if(this.adjust==='crop'||(m.type!=='text'&&m.type!=='table')||sy===0||(sx&&sy))grip(`${this.adjust==='crop'?'c':'s'}${sx},${sy}`,(sx+1)/2,(sy+1)/2,this.adjust==='crop'?'crop-grip':sx&&sy?'':sx?'side-x':'side-y');if(!this.adjust)grips.push(h('span',{class:'grip turn','data-h':'r',title:'Girar'}));const g=p.grids?.[m.id];if(g&&m.type==='table')for(let i=1;i<g.xs.length-1;i++)grip('k'+(i-1),g.xs[i]/w,0,'edge')}
  }
  if(m.type==='table'&&this.cell){const g=p.grids?.[m.id],[r,c]=this.cell;if(g&&g.ys[r+1]&&g.xs[c+1])grips.push(h('span',{class:'cell-on',css:{left:g.xs[c]/w*100+'%',top:g.ys[r]/hh*100+'%',width:(g.xs[c+1]-g.xs[c])/w*100+'%',height:(g.ys[r+1]-g.ys[r])/hh*100+'%'}}))}
  this.#box=h('div',{class:'frame object of-'+m.type+(this.adjust?' '+this.adjust:'')+(m.locked?' locked':'')},grips);this.#lay(this.#box,p,m,w,hh);p.el.append(this.#box);
 }
 #hit(p,[x,y]){
  const t=5/this.viewer.scale;
  return this.app.now().marks.filter(m=>m.page===p.src&&!m.hidden&&!m.locked&&this.app.layer(m.type)).reverse().find(m=>{
   const b=p.boxes[m.id];if(!b)return false;
   if(OBJECTS.has(m.type))return contains(m,b[2]-b[0],b[3]-b[1],[x,y],isLine(m)?Math.max(t*1.6,m.width/2):t/2);
   if(x<b[0]-t||x>b[2]+t||y<b[1]-t||y>b[3]+t)return false;
   if(m.quads)return m.quads.some(q=>{const r=quadRect(q);return x>=r[0]-t&&x<=r[2]+t&&y>=r[1]-t&&y<=r[3]+t});
   if(m.type==='ink'){const near=m.width/2+2*t;return m.strokes.some(s=>s.some((c,i)=>{const d=s[i+1]??c,l=(d[0]-c[0])**2+(d[1]-c[1])**2,k=l?Math.max(0,Math.min(1,((x-c[0])*(d[0]-c[0])+(y-c[1])*(d[1]-c[1]))/l)):0;return Math.hypot(x-c[0]-k*(d[0]-c[0]),y-c[1]-k*(d[1]-c[1]))<=near}))}
   return true;
  });
 }
 #track(e,{move,end,cancel}){
  const id=e.pointerId,ac=new AbortController(),o={signal:ac.signal};this.#cancel();
  const stop=()=>{ac.abort();this.#gesture=null};this.#gesture=()=>{stop();cancel?.()};
  window.addEventListener('pointermove',v=>{if(v.pointerId===id)move(v)},o);
  window.addEventListener('pointerup',v=>{if(v.pointerId===id){stop();end(v)}},o);
  window.addEventListener('pointercancel',v=>{if(v.pointerId===id)this.#cancel()},o);
 }
 #cancel(){const g=this.#gesture;this.#gesture=null;g?.()}
 // Lo recién puesto aún no está dibujado: el segundo toque de un doble clic lo deseleccionaría.
 #placed={t:-1e9,x:0,y:0};
 #down(e){
  if(e.button!==0||e.target.closest('.note-edit'))return;const last=this.#placed;if(performance.now()-last.t<450&&Math.hypot(e.clientX-last.x,e.clientY-last.y)<8){e.preventDefault();return}
  if(this.editing){if(!this.finish())e.preventDefault();return}
  const at=this.viewer.at(e);if(!at)return;const touch=e.pointerType==='touch',tool=this.app.can()?this.app.tool:'move';
  if(tool==='move'||tool==='select'){
   const grip=e.target.closest('[data-h]'),inFrame=e.target.closest('.frame'),add=tool==='select'&&(e.shiftKey||this.multi)&&!grip,one=inFrame?.dataset.id,hit=inFrame&&!add?(one?this.mark(one):this.mark()):this.#hit(at.page,at.point);
   if(grip&&hit&&OBJECTS.has(hit.type)){e.preventDefault();this.#shape(e,hit,at.page,grip.dataset.h);return}
   if(!hit){const g=tool==='select'&&this.#guideAt(at,touch);if(g){e.preventDefault();this.dragGuide(e,at.page,g);return}this.#nothing(e,at,touch,tool);return}
   if(add&&OBJECTS.has(hit.type)){e.preventDefault();this.select(hit.id,{add:true});return}
   e.preventDefault();const was=this.selected===hit.id||this.also.has(hit.id);if(!was)this.select(hit.id);if(!this.app.can()||hit.locked||(touch&&!was))return;
   if(OBJECTS.has(hit.type)){this.#moveObject(e,hit,at.page,was);return}
   this.#drag(e,hit,at.page,!!grip,was);return;
  }
  e.preventDefault();this.select(null);const still=run=>this.#track(e,{move(){},end:v=>{this.#placed={t:performance.now(),x:v.clientX,y:v.clientY};run()}});
  if(tool==='note')still(()=>this.#write({type:'note',page:at.page.src,x:at.point[0],y:at.point[1],w:NOTE_WIDTH,rot:at.page.rot,text:'',...this.app.style('note')},at.page));
  else if(tool==='table')still(()=>this.#newTable(at));
  else if(tool==='text')still(()=>{const s=this.app.style('text'),a=norm(-at.page.rot),[x,y]=fromLocal({x:at.point[0],y:at.point[1],angle:a},[0,-s.size*.6]);this.#writeText({type:'text',page:at.page.src,x,y,w:0,auto:true,angle:a,align:'left',text:'',...s},at.page)});
  else if(tool==='ink')this.#ink(e,at);else if(tool==='highlight'||tool==='redact')this.#highlight(e,at,tool);else if(tool==='area')this.#area(e,at);else if(OBJECTS.has(tool))this.#draw(e,at,tool);
 }
 #making=false;
 async #newTable(at,rows=blank(4,3)){
  if(this.#making)return;const s=this.app.style('table');this.#making=true;try{if(!await this.app.fontReady(s.font))s.font='sans'}finally{this.#making=false}if(this.viewer.page(at.page.src)!==at.page)return;const p=at.page,a=norm(-p.rot),[W]=size(p.dims,p.rot),w=Math.min(W-at.view[0]-24,Math.max(200,W*.7)),x0=w<160?Math.max(24,W-24-Math.min(W-48,W*.7)):at.view[0],[x,y]=toPage([x0,at.view[1]],p.dims,p.rot),m=this.add({...newTable(rows,{...s,w:w<160?Math.min(W-48,W*.7):w}),page:p.src,x,y,angle:a,opacity:1});this.app.done(m.id);
  if(rows.every(r=>r.every(v=>!v)))this.#laid(m.id,()=>this.edit(m.id,[0,0]));
 }
 // Espera a que la página muestre la tabla con sus filas y columnas de ahora.
 #laid(id,run){
  const go=()=>{const t=this.mark(id),g=t&&this.viewer.page(t.page)?.grids?.[id];if(!t||this.selected!==id||this.editing)return;if(g?.ys.length===t.rows.length+1&&g.xs.length===t.cols.length+1)run();else this.viewer.addEventListener('drawn',go,{once:true})};go();
 }
 // Añade o quita filas y columnas junto a la celda marcada.
 table(op){
  const n=this.editing,id=n?.id??this.selected,t=this.mark(id);if(t?.type!=='table'||!this.app.can())return;const r=tableOp(t,op,n?.cell??this.cell??[t.rows.length-1,t.cols.length-1]);if(!r)return;const {rows,cols,aligns}=r.table;
  this.finish(true);this.update(id,{rows,cols,aligns});this.cell=r.cell;if(n)this.#laid(id,()=>this.edit(id,r.cell));else this.#frame();this.app.changed();
 }
 // Celdas pegadas de una hoja de cálculo, en el centro de lo que se ve.
 pasteTable(rows,at){this.#newTable(at,rows)}
 #nothing(e,at,touch,tool){
  const x=e.clientX,y=e.clientY,tap=async()=>{const el=tool==='select'&&await this.#find(at.page.src,at.point);if(!el){this.select(null);return}this.selected=null;this.also=new Set();this.adjust=null;this.cell=null;this.#frame();const f=this.found={src:at.page.src,el};this.#outline(at.page,el,true);this.app.changed();f.para=await this.paragraph();if(this.found===f&&f.para)this.app.changed()};
  if(touch)this.#track(e,{move(){},end:v=>{if(Math.hypot(v.clientX-x,v.clientY-y)<8)tap()}});else if(tool==='select'&&this.app.can())this.#marquee(e,at,tap);else this.#pan(e,tap);
 }
 // Rodea objetos con el ratón para elegirlos juntos.
 #marquee(e,at,tap){
  const p=at.page,r=svg('rect',{class:'marquee'});let box=null;const keep=e.shiftKey?this.all.map(m=>m.id):[];
  this.#track(e,{move:v=>{const q=this.viewer.at(v,p).view;if(!box&&Math.hypot(v.clientX-e.clientX,v.clientY-e.clientY)<4)return;if(!box)p.layer.append(r);box=rectOf([at.view,q]);for(const [k,x] of [['x',box[0]],['y',box[1]],['width',box[2]-box[0]],['height',box[3]-box[1]]])r.setAttribute(k,x)},
   end:()=>{r.remove();if(!box){tap();return}const ids=new Set(keep);for(const m of this.app.now().marks)if(m.page===p.src&&!m.locked&&!m.hidden&&this.app.layer(m.type)&&p.boxes[m.id]){const b=viewRect(this.#rect(m),p.dims,p.rot);if(b[0]<box[2]&&b[2]>box[0]&&b[1]<box[3]&&b[3]>box[1])for(const i of this.#group(m))ids.add(i)}this.pick([...ids])},cancel:()=>r.remove()});
 }
 // --- Guías: líneas de ayuda que nunca salen en la copia ---
 #guideAt(at,touch){const t=(touch?14:5)/this.viewer.scale;return this.app.rulers&&this.app.can()?this.app.now().guides.find(g=>g.page===at.page.src&&Math.abs(at.point[g.axis==='x'?0:1]-g.at)<t):null}
 // Crea o mueve una guía. Al soltarla fuera de la página, se quita.
 dragGuide(e,p,g,axis){
  const id=g?.id??crypto.randomUUID(),key='gesto-guia-'+(++this.#turns);let did=false;if(!g){const side=p.rot%180?(axis==='x'?'y':'x'):axis;g={id,page:p.src,axis:side,at:0}}
  const move=v=>{const b=p.el.getBoundingClientRect(),[W,H]=size(p.dims,p.rot),q=toPage([(v.clientX-b.left)/b.width*W,(v.clientY-b.top)/b.height*H],p.dims,p.rot),n=Math.round(q[g.axis==='x'?0:1]*2)/2,out=n<0||n>(g.axis==='x'?p.dims.w:p.dims.h),now=this.app.now();did=true;this.app.commit({...now,guides:[...now.guides.filter(x=>x.id!==id),...(out?[]:[{...g,at:n}])]},key)};
  this.#track(e,{move,end:()=>this.app.seal(),cancel:()=>{if(did)this.app.undo()}});
 }
 #pan(e,tap){const {stage}=this.viewer,x=e.clientX+stage.scrollLeft,y=e.clientY+stage.scrollTop,sx=e.clientX,sy=e.clientY;let on=false;const done=()=>stage.classList.remove('grab');this.#track(e,{move:v=>{if(!on&&Math.hypot(v.clientX-sx,v.clientY-sy)<4)return;if(!on){on=true;stage.classList.add('grab')}stage.scrollLeft=x-v.clientX;stage.scrollTop=y-v.clientY},end:()=>{done();if(!on)tap()},cancel:done})}

 // --- Objetos: mover, cambiar de tamaño, girar, recortar y deformar, con la página en vivo ---
 // change(evento) devuelve los cambios del objeto. Todo el gesto es un solo paso de deshacer.
 #live(e,m,p,change,tap){
  const key=`gesto-${m.id}-${++this.#turns}`,x=e.clientX,y=e.clientY;let last=null,frame=0,did=false;
  const run=()=>{frame=0;const v=last;last=null;if(!v)return;const patch=change(v);if(!patch)return;did=true;this.update(m.id,patch,key);const now=this.mark(m.id);if(this.#box&&now){const [w,hh]=patch.w!==undefined&&m.type!=='text'?[patch.w,patch.h]:this.dims(now);this.#lay(this.#box,p,now,patch.w??w,hh);if(patch.warp)[...this.#box.querySelectorAll('.dot-grip')].forEach((g,i)=>{g.style.left=now.warp.pts[i][0]*100+'%';g.style.top=now.warp.pts[i][1]*100+'%'})}};
  this.#track(e,{move:v=>{if(!did&&!last&&Math.hypot(v.clientX-x,v.clientY-y)<4)return;last=v;frame||=requestAnimationFrame(run)},end:()=>{cancelAnimationFrame(frame);run();this.#guides(p,[]);this.app.seal();if(!did)tap?.();else this.#frame()},cancel:()=>{cancelAnimationFrame(frame);this.#guides(p,[]);if(did)this.app.undo();this.#frame()}});
 }
 #moveObject(e,m,p,was){
  if(this.many){this.#moveMany(e,m,p,was);return}
  const start=this.viewer.at(e,p).point,[w,hh]=this.dims(m),{marks,guides}=this.app.now(),box=rectOf(corners(m,w,hh)),targets=[[0,p.dims.w/2,p.dims.w],[0,p.dims.h/2,p.dims.h]];
  if(this.app.rulers)for(const g of guides)if(g.page===m.page)targets[g.axis==='x'?0:1].push(g.at);
  for(const o of marks)if(o!==m&&!o.hidden&&o.page===m.page&&OBJECTS.has(o.type)){const [a,b]=this.dims(o),r=rectOf(corners(o,a,b));targets[0].push(r[0],(r[0]+r[2])/2,r[2]);targets[1].push(r[1],(r[1]+r[3])/2,r[3])}
  this.#live(e,m,p,v=>{
   const now=this.viewer.at(v,p).point;let dx=now[0]-start[0],dy=now[1]-start[1];if(v.shiftKey)Math.abs(dx)>Math.abs(dy)?dy=0:dx=0;
   const s=v.altKey?{dx:0,dy:0,lines:[]}:snap([box[0]+dx,box[1]+dy,box[2]+dx,box[3]+dy],targets,5/this.viewer.scale);this.#guides(p,s.lines);return {x:m.x+dx+s.dx,y:m.y+dy+s.dy};
  },()=>{if(was&&m.type==='text')this.edit(m.id);else if(was&&m.type==='table')this.edit(m.id,this.#cellOf(m,p,e))});
 }
 #moveMany(e,m,p,was){
  const start=this.viewer.at(e,p).point,from=new Map(this.all.filter(o=>!o.locked).map(o=>[o.id,o])),box=rectOf([...from.values()].flatMap(o=>corners(o,...this.dims(o)))),targets=[[0,p.dims.w/2,p.dims.w],[0,p.dims.h/2,p.dims.h]],key='gesto-varios-'+(++this.#turns),x=e.clientX,y=e.clientY;let did=false,last=null,frame=0;
  for(const o of this.app.now().marks)if(!from.has(o.id)&&!o.hidden&&o.page===m.page&&OBJECTS.has(o.type)){const r=this.#rect(o);targets[0].push(r[0],r[2]);targets[1].push(r[1],r[3])}
  const run=()=>{frame=0;const v=last;last=null;if(!v)return;did=true;const q=this.viewer.at(v,p).point;let dx=q[0]-start[0],dy=q[1]-start[1];if(v.shiftKey)Math.abs(dx)>Math.abs(dy)?dy=0:dx=0;const s=v.altKey?{dx:0,dy:0,lines:[]}:snap([box[0]+dx,box[1]+dy,box[2]+dx,box[3]+dy],targets,5/this.viewer.scale);this.#guides(p,s.lines);this.updateAll(o=>{const a=from.get(o.id);return a?{x:a.x+dx+s.dx,y:a.y+dy+s.dy}:{}},key);for(const b of this.#members){const o=this.mark(b.dataset.id);if(o)this.#lay(b,p,o,...this.dims(o))}};
  this.#track(e,{move:v=>{if(!did&&!last&&Math.hypot(v.clientX-x,v.clientY-y)<4)return;last=v;frame||=requestAnimationFrame(run)},end:()=>{cancelAnimationFrame(frame);run();this.#guides(p,[]);this.app.seal();if(did)this.#frame();else if(was)this.select(m.id,{alone:true})},cancel:()=>{cancelAnimationFrame(frame);this.#guides(p,[]);if(did)this.app.undo();this.#frame()}});
 }
 #cellOf(m,p,e){const g=p.grids?.[m.id];return g?cellAt(g,toLocal(m,this.viewer.at(e,p).point)):[0,0]}
 #guides(p,lines){p.layer.querySelector('.guides')?.remove();if(!lines.some(v=>v!==undefined))return;const g=svg('g',{class:'guides'}),{w,h:hh}=p.dims;lines.forEach((v,k)=>{if(v===undefined)return;const [a,b]=(k?[[0,v],[w,v]]:[[v,0],[v,hh]]).map(q=>toView(q,p.dims,p.rot));g.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))});p.layer.append(g)}
 #shape(e,m,p,id){
  const [w,hh]=this.dims(m),point=v=>this.viewer.at(v,p).point;
  if(id==='a'||id==='b'){this.#live(e,m,p,v=>moveLineEnd(m,id,point(v),v.shiftKey));return}
  if(id[0]==='k'){const i=+id.slice(1),x0=toLocal(m,point(e))[0];this.#live(e,m,p,v=>moveEdge(m,i,toLocal(m,point(v))[0]-x0));return}
  if(id[0]==='w'){this.#live(e,m,p,v=>warpPoint(m,w,hh,+id.slice(1),point(v)));return}
  if(id==='r'){const c=center(m,w,hh);this.#live(e,m,p,v=>{const b=p.el.getBoundingClientRect(),[W,H]=size(p.dims,p.rot),q=toPage([(v.clientX-b.left)/b.width*W,(v.clientY-b.top)/b.height*H],p.dims,p.rot);return turnTo(m,w,hh,Math.atan2(q[1]-c[1],q[0]-c[0])*180/Math.PI+90,v.shiftKey)});return}
  const [sx,sy]=id.slice(1).split(',').map(Number);
  if(id[0]==='c'){this.#live(e,m,p,v=>cropTo(m,w,hh,sx,sy,point(v)));return}
  if(m.type==='table'){this.#live(e,m,p,v=>{const r=resize(m,w,hh,sx,sy,point(v),!!sy),k=r.w/w;return {x:r.x,...(sy<0&&{y:r.y}),...scaleCols(m,Math.max(12*m.cols.length,r.w)),...(sy&&{size:Math.max(4,Math.round(m.size*k*10)/10),pad:Math.round((m.pad??5)*k*10)/10})}});return}
  if(m.type==='text'){
   // Una esquina cambia el tamaño de letra; un lado, el ancho del renglón.
   this.#live(e,m,p,v=>{const r=resize(m,w,hh,sx,sy,point(v),true);if(!sy)return {x:r.x,y:r.y,w:Math.max(m.size,r.w),auto:false};const k=Math.max(4/m.size,r.w/w);return {x:r.x,y:r.y,w:m.auto?m.w:m.w*k,size:Math.round(m.size*k*10)/10,...(m.runs?.some(r=>r.size)&&{runs:m.runs.map(r=>r.size?{...r,size:Math.round(r.size*k*10)/10}:r)}),...(m.pars?.some(q=>q?.size)&&{pars:m.pars.map(q=>q?.size?{...q,size:Math.round(q.size*k*10)/10}:q)})}});return;
  }
  this.#live(e,m,p,v=>resize(m,w,hh,sx,sy,point(v),m.type==='image'?!v.shiftKey:v.shiftKey));
 }
 nudge(vx,vy){
  const m=this.mark(),p=m&&this.viewer.page(m.page);if(!p?.boxes[m.id]||m.quads||m.locked||!this.app.can())return false;
  if(this.many){const o=toPage([0,0],p.dims,p.rot),d=toPage([vx,vy],p.dims,p.rot);this.updateAll(a=>a.locked?{}:{x:a.x+d[0]-o[0],y:a.y+d[1]-o[1]},'mover-varios');return true}
  if(OBJECTS.has(m.type)){const o=toPage([0,0],p.dims,p.rot),d=toPage([vx,vy],p.dims,p.rot);this.update(m.id,{x:m.x+d[0]-o[0],y:m.y+d[1]-o[1]},'mover-'+m.id);return true}
  this.#shift(m,p,[vx,vy]);return true;
 }
 // Gira alrededor del centro, desde un botón o un campo.
 turn(angle){const m=this.mark();if(m)this.update(m.id,turnTo(m,...this.dims(m),angle),'giro-'+m.id)}
 #draw(e,at,type){
  const s=this.app.style(type),line=type==='line'||type==='arrow',from=at.point,a=norm(-at.page.rot),[W,H]=SHAPE,base={type,page:at.page.src,...s};let m=null;const key='dibujo-'+(++this.#turns);
  const make=v=>{
   const p=this.viewer.at(v,at.page).point;if(line)return lineTo(from,p,v.shiftKey);
   let [u,w]=toLocal({x:from[0],y:from[1],angle:a},p);if(v.shiftKey){const k=Math.max(Math.abs(u),Math.abs(w));u=Math.sign(u||1)*k;w=Math.sign(w||1)*k}const [x,y]=fromLocal({x:from[0],y:from[1],angle:a},[Math.min(0,u),Math.min(0,w)]);return {x,y,w:Math.max(8,Math.abs(u)),h:Math.max(8,Math.abs(w)),angle:a};
  };
  const put=g=>{const now=this.app.now();if(m)this.update(m.id,g,key);else{m={id:crypto.randomUUID(),at:Date.now(),...base,...g};this.app.commit({...now,marks:[...now.marks,m]},key)}};let last=null,frame=0;
  this.#track(e,{move:v=>{if(!m&&Math.hypot(v.clientX-e.clientX,v.clientY-e.clientY)<5)return;last=v;frame||=requestAnimationFrame(()=>{frame=0;put(make(last))})},
   end:v=>{cancelAnimationFrame(frame);if(last)put(make(v));else{const [x,y]=line?from:fromLocal({x:from[0],y:from[1],angle:a},[-W/2,-H/2]);put({x,y,w:W,h:line?0:H,angle:a})}this.app.seal();this.app.done(m.id)},
   cancel:()=>{cancelAnimationFrame(frame);if(m)this.app.undo()}});
 }

 // --- Texto e imágenes que ya estaban en el PDF ---
 async #find(src,[x,y]){
  const t=2/this.viewer.scale;let list;try{list=await this.app.elements(src)}catch{return null}
  const inside=q=>{const r=quadRect(q);return x>=r[0]-t&&x<=r[2]+t&&y>=r[1]-t&&y<=r[3]+t},area=q=>{const r=quadRect(q);return (r[2]-r[0])*(r[3]-r[1])};
  return list.filter(e=>inside(e.quad)).sort((a,b)=>(a.kind==='image')-(b.kind==='image')||area(a.quad)-area(b.quad))[0]??null;
 }
 async #over(e){
  if(this.app.tool!=='select'||!this.app.can()||this.found||this.editing||e.target.closest('.frame')){if(!this.found)this.#outline(null);return}
  const at=this.viewer.at(e);if(!at||this.#hit(at.page,at.point)){this.#outline(null);return}const id=this.#overId=(this.#overId??0)+1,el=await this.#find(at.page.src,at.point);if(id===this.#overId&&!this.found)this.#outline(el&&at.page,el);
 }
 #overId;
 #outline(p,el,on=false){this.#hover?.remove();this.#hover=null;if(!p||!el)return;this.#hover=svg('polygon',{class:'element'+(on?' on':''),points:poly([0,2,4,6].flatMap(i=>toView([el.quad[i],el.quad[i+1]],p.dims,p.rot)))});p.layer.append(this.#hover)}
 #double(e){const at=this.viewer.at(e);if(!at||!this.app.can())return;if(this.editing)return;if(this.found)this.lift();else if(this.mark()?.type==='text'&&!this.mark().locked)this.edit();else if(this.mark()?.type==='table'&&!this.mark().locked)this.edit(this.selected,this.#cellOf(this.mark(),at.page,e))}
 // Renglones del mismo párrafo, si comparten letra e interlineado.
 async paragraph(){
  const {src,el}=this.found??{};if(el?.kind!=='text'||el.angle)return null;const all=(await this.app.elements(src)).filter(e=>e.kind==='text'&&e.block===el.block&&!e.angle).sort((a,b)=>a.y-b.y);
  const gap=all[1]?.y-all[0]?.y,ok=all.length>1&&all.every((l,i)=>Math.abs(l.size-el.size)<.3&&(!i||Math.abs(l.y-all[i-1].y-gap)<gap*.12))&&gap<el.size*2.2;return ok?{list:all,gap}:null;
 }
 drop(){const {src,el}=this.found??{};if(!el)return;const e=this.app.now();this.found=null;this.#outline(null);this.app.commit({...e,erased:[...e.erased,gone(src,el)]})}
 // Saca el elemento del PDF y pone en su lugar un objeto igual que se puede editar.
 async lift(whole=false){
  const f=this.found;if(!f)return;const {src,el}=f,e=this.app.now();let mark,erased=[gone(src,el)];
  if(el.kind==='image'){const x=await this.app.extract(src,el.n);if(!x||this.found!==f)return;const texts=(await this.app.elements(src)).some(t=>t.kind==='text'&&overlap(quadRect(t.quad),quadRect(el.quad)));mark={type:'image',asset:x.id,...fromMatrix(el.m),opacity:1,under:texts}}
  else{
   const para=whole&&f.para,list=para?.list??[el],long=l=>Math.hypot(l.quad[2]-l.quad[0],l.quad[3]-l.quad[1]),{base,text,runs}=joined(src,list),face={...base,opacity:1},leading=para?para.gap/el.size:1.2;
   const left=Math.min(...list.map(l=>l.x)),shape=para?shapeOf(list.map(l=>[l.x,l.x+long(l)])):{align:'left'},up=el.size*BASE[el.font]+(leading-1.2)*el.size/2,[x,y]=fromLocal({x:para?left:el.x,y:list[0].y,angle:el.angle},[0,-up]);
   mark={type:'text',x,y,angle:el.angle,auto:!para,w:para?Math.max(...list.map(l=>l.x-left+long(l)))+1.5:0,text,runs,leading,...face,...shape};erased=list.map(l=>gone(src,l));
  }
  this.found=null;this.#outline(null);mark={id:crypto.randomUUID(),at:Date.now(),page:src,...mark};this.app.commit({...e,erased:[...e.erased,...erased],marks:mark.under?[mark,...e.marks]:[...e.marks,mark]});this.selected=mark.id;this.app.changed();if(mark.type==='text')this.edit(mark.id);
 }

 // --- Marcas de revisión ---
 #drag(e,m,p,resize,was){
  if(m.quads)return;const from=viewRect(p.boxes[m.id],p.dims,p.rot),start=this.viewer.at(e,p).view,[W,H]=size(p.dims,p.rot);let to=null;
  this.#track(e,{
   move:v=>{
    const at=this.viewer.at(v,p).view,dx=at[0]-start[0],dy=at[1]-start[1];if(!to&&Math.hypot(dx,dy)*this.viewer.scale<4)return;
    const x=Math.max(0,Math.min(W-from[2]+from[0],from[0]+dx)),y=Math.max(0,Math.min(H-from[3]+from[1],from[1]+dy));
    to=resize?[from[0],from[1],Math.min(W,Math.max(from[0]+MIN_WIDTH,from[2]+dx)),from[3]]:[x,y,x+from[2]-from[0],y+from[3]-from[1]];if(this.#box)this.#place(this.#box,p,to);
   },
   end:()=>{if(!to){if(was&&m.type==='note'&&!resize)this.edit(m.id);return}if(resize)this.update(m.id,{w:to[2]-to[0]});else this.#shift(m,p,[to[0]-from[0],to[1]-from[1]])},
   cancel:()=>this.#frame(),
  });
 }
 // Desplaza una marca una distancia dada en la vista actual.
 #shift(m,p,[vx,vy]){
  const o=toPage([0,0],p.dims,p.rot),d=toPage([vx,vy],p.dims,p.rot),dx=d[0]-o[0],dy=d[1]-o[1];
  if(m.type==='ink'){this.update(m.id,{strokes:m.strokes.map(s=>s.map(([x,y])=>[x+dx,y+dy]))},'mover-'+m.id);return}
  // Parte de la posición guardada, no de la dibujada: varias pulsaciones seguidas llegan antes que el dibujo.
  const b=viewRect(p.boxes[m.id],p.dims,m.rot),[W,H]=size(p.dims,m.rot),v=toView([m.x,m.y],p.dims,m.rot),keep=(n,max)=>Math.max(0,Math.min(n,max)),[x,y]=toPage([keep(v[0],W-b[2]+b[0]),keep(v[1],H-b[3]+b[1])],p.dims,m.rot);this.update(m.id,{x:x+dx,y:y+dy},'mover-'+m.id);
 }
 #ink(e,at){
  const {color,width}=this.app.style('ink'),pts=[at.view],line=svg('polyline',{fill:'none',stroke:color,'stroke-width':width,'stroke-linecap':'round','stroke-linejoin':'round'});at.page.layer.append(line);
  const add=v=>{const q=this.viewer.at(v,at.page).view,l=pts.at(-1);if(Math.hypot(q[0]-l[0],q[1]-l[1])>.7)pts.push(q)};
  const draw=()=>line.setAttribute('points',(pts.length>1?pts:[pts[0],[pts[0][0]+.1,pts[0][1]]]).join(' '));draw();
  this.#track(e,{
   move:v=>{for(const c of v.getCoalescedEvents?.()??[v])add(c);draw()},
   end:()=>{this.add({type:'ink',page:at.page.src,strokes:[pts.map(q=>toPage(q,at.page.dims,at.page.rot))],color,width});this.#clearWhenDrawn(line,at.page)},
   cancel:()=>line.remove(),
  });
 }
 #highlight(e,at,type){
  const {color}=type==='redact'?{color:'#000000'}:this.app.style('highlight'),g=svg('g',{fill:color,class:type==='redact'?'veil':'mult'}),p=at.page;p.layer.append(g);let quads=[],busy=false,next=null;
  const ask=async to=>{
   if(busy){next=to;return}busy=true;
   try{quads=await this.app.quads(p.src,at.point,to);g.replaceChildren(...quads.map(q=>svg('polygon',{points:[0,2,6,4].map(i=>toView([q[i],q[i+1]],p.dims,p.rot)).join(' ')})))}catch{quads=[]}
   busy=false;if(next){const n=next;next=null;await ask(n)}
  };
  let last=null;
  this.#track(e,{
   move:v=>{last=this.viewer.at(v,p).point;ask(last)},
   end:async()=>{if(!last){g.remove();return}while(busy)await new Promise(r=>setTimeout(r,10));if(!quads.length){g.remove();return}this.add(type==='redact'?{type,page:p.src,quads}:{type:'highlight',page:p.src,quads,color});this.#clearWhenDrawn(g,p)},
   cancel:()=>{next=null;g.remove()},
  });
 }
 #area(e,at){
  const p=at.page,g=svg('g',{class:'veil'}),r=svg('rect');g.append(r);p.layer.append(g);let box=null;
  this.#track(e,{move:v=>{const q=this.viewer.at(v,p).view;box=rectOf([at.view,q]);for(const [k,x] of [['x',box[0]],['y',box[1]],['width',box[2]-box[0]],['height',box[3]-box[1]]])r.setAttribute(k,x)},
   end:()=>{if(!box||box[2]-box[0]<4||box[3]-box[1]<4){g.remove();return}const [a,b]=[toPage([box[0],box[1]],p.dims,p.rot),toPage([box[2],box[3]],p.dims,p.rot)],[x0,y0,x1,y1]=rectOf([a,b]);this.add({type:'redact',page:p.src,quads:[[x0,y0,x1,y0,x0,y1,x1,y1]]});this.#clearWhenDrawn(g,p)},cancel:()=>g.remove()});
 }
 #clearWhenDrawn(el,p){const done=({detail})=>{if(detail&&detail!==p)return;el.remove();this.viewer.removeEventListener('drawn',done)};this.viewer.addEventListener('drawn',done);setTimeout(()=>done({}),3000)}

 // --- Escribir notas, textos y celdas ---
 edit(id=this.selected,cell){
  const m=this.mark(id);if(!m||!this.app.can()||m.locked)return;const p=this.viewer.page(m.page);this.also=new Set();
  if(m.type==='note')this.#write(m,p);else if(m.type==='text')this.#writeText(m,p);else if(m.type==='table')this.#writeCell(m,p,cell??this.cell??[0,0]);
 }
 // Prepara el cuadro de escritura. `n` es lo que se está editando.
 #begin(n,p){
  this.editing={warn:h('div',{class:'glyphs',role:'alert',hidden:true}),...n};this.selected=n.id;this.adjust=null;this.#box?.remove();this.#box=null;for(const b of this.#members)b.remove();this.#members=[];const e=this.editing;e.el=h('div',{class:'note-edit '+n.kind},n.rich?.el??n.area,e.warn);
  // En pantallas táctiles la página se acerca mientras se escribe, para que la letra sea legible.
  const v=this.viewer,px=(n.size??n.mark.size)*v.scale;if(px<14&&matchMedia('(pointer:coarse)').matches){e.back=v.mode;v.setZoom(v.zoom*14/px)}p.el.append(e.el);e.grow();
 }
 #ready(){const n=this.editing;n.rich?(n.rich.end(),n.rich.focus()):(n.area.focus({preventScroll:true}),n.area.setSelectionRange(n.area.value.length,n.area.value.length));n.el.scrollIntoView({block:'nearest',inline:'nearest'});this.app.changed()}
 #write(m,p){
  const id=m.id??crypto.randomUUID(),area=h('textarea',{rows:1,'aria-label':'Texto de la nota',placeholder:'Escribe una nota',value:m.text,spellcheck:'true'}),grow=()=>{area.style.height='auto';area.style.height=area.scrollHeight+'px'};
  this.#begin({id,area,kind:'',grow,mark:{at:Date.now(),...m,id},saved:!!m.id,key:'nota-'+id+'-'+Date.now()},p);const {el,warn}=this.editing;
  const b=p.boxes[id]?viewRect(p.boxes[id],p.dims,p.rot):null,[vx,vy]=b??toView([m.x,m.y],p.dims,p.rot),[W]=size(p.dims,p.rot),x=Math.max(0,Math.min(vx,W-m.w));this.#place(el,p,[x,vy,x,vy]);for(const [k,v] of [['--w',m.w],['--fs',m.size],['background',m.color]])el.style.setProperty(k,v);el.style.width=el.style.height='';
  area.addEventListener('input',()=>{grow();warn.hidden=true;this.#store({text:area.value})});area.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();this.finish()}});grow();this.#ready();
 }
 #rich(o){
  return new RichEditor({css:f=>this.app.fontCss(f),onselect:patch=>{if(patch)this.restyle(patch);else this.app.changed()},...o,onkey:e=>{if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.stopPropagation();this.finish();return true}return o.onkey?.(e)??false}});
 }
 #writeText(m,p){
  const id=m.id??crypto.randomUUID(),mark={at:Date.now(),...m,id},rich=this.#rich({model:mark,label:'Texto',hint:'Escribe aquí',onchange:({text,runs,pars})=>{const n=this.editing;Object.assign(n.mark,{text,runs,pars});n.grow();n.warn.hidden=true;this.#store({text,runs,pars})}});
  this.#begin({id,rich,kind:'free',grow:()=>this.#dress(),mark,saved:!!m.id,key:'nota-'+id+'-'+Date.now()},p);this.viewer.repaint();this.#ready();
 }
 // Da al cuadro de escritura el mismo sitio que tendrá el texto en la página.
 #dress(){
  const {el,rich,mark:m}=this.editing,p=this.viewer.page(m.page);this.#lay(el,p,m,m.auto?0:m.w,0);el.style.height='';if(m.auto)el.style.width='max-content';
  el.style.background=m.fill||'transparent';el.style.borderRadius=`calc(var(--s)*${m.radius??0}px)`;const pad=m.pad??(m.fill?6:0),cols=m.auto?1:m.cols??1;Object.assign(rich.el.style,{padding:`calc(var(--s)*${pad}px)`,whiteSpace:m.auto?'pre':'pre-wrap',minWidth:`calc(var(--s)*${m.size*3}px)`,columnCount:cols>1?cols:'auto',columnGap:`calc(var(--s)*${m.gap??16}px)`});
 }
 // Una celda se escribe encima de la tabla, con su mismo fondo.
 #writeCell(m,p,[r,c]){
  r=Math.min(r,m.rows.length-1);c=Math.min(c,m.cols.length-1);this.cell=[r,c];const id=m.id,look=t=>cellLook(t,r,c),v=look(m);
  const rich=this.#rich({model:v.base,label:`Celda, fila ${r+1}, columna ${c+1}`,onchange:({text,runs,pars})=>{this.editing.warn.hidden=true;this.update(id,{rows:setCell(this.mark(id),r,c,{text,runs,pars}).rows},this.editing.key)},onkey:e=>{if(e.key!=='Tab')return false;e.stopPropagation();this.nextCell(e.shiftKey?-1:1);return true}});
  rich.onpaste=data=>{const rows=fromCells(data.getData('text/plain'));if(!rows)return false;const t=fillCells(this.mark(id),r,c,rows);this.update(id,{rows:t.rows,cols:t.cols,aligns:t.aligns});this.finish(true);this.edit(id,[r,c]);return true};
  const grow=()=>{const t=this.mark(id),g=this.viewer.page(t.page)?.grids?.[id],{back,base}=look(t);if(!g||!g.ys[r+1])return;const [x,y]=fromLocal(t,[g.xs[c],g.ys[r]]);this.#lay(this.editing.el,p,{...t,x,y},g.xs[c+1]-g.xs[c],0);Object.assign(this.editing.el.style,{height:'',minHeight:`calc(var(--s)*${g.ys[r+1]-g.ys[r]}px)`,background:back??'#ffffff'});rich.el.style.padding=`calc(var(--s)*${(t.pad??5)*.8}px) calc(var(--s)*${t.pad??5}px)`;if(JSON.stringify(base)!==this.editing.base){this.editing.base=JSON.stringify(base);if(rich.text===base.text)rich.set(base)}};
  this.#begin({id,rich,kind:'free cell',cell:[r,c],grow,mark:m,size:v.base.size,saved:true,key:'celda-'+id+'-'+r+'-'+c+'-'+Date.now()},p);this.#ready();
 }
 // Pasa a la celda siguiente; tras la última, añade una fila.
 nextCell(d=1){
  const n=this.editing,t=this.mark(n?.id??this.selected);if(!t)return;const [r,c]=n?.cell??this.cell??[0,0],w=t.cols.length,i=r*w+c+d;if(i<0)return;this.finish(true);
  if(i>=t.rows.length*w)this.update(t.id,{rows:addRow(t,t.rows.length).rows});const to=[Math.floor(i/w),i%w];this.#laid(t.id,()=>this.edit(t.id,to));
 }
 // Lo escrito se guarda mientras se escribe, sin esperar a cerrar.
 #store(patch){
  const n=this.editing,e=this.app.now(),exists=e.marks.some(m=>m.id===n.id);
  if(!exists&&!patch.text.trim())return;n.saved=true;
  this.app.commit({...e,marks:exists?e.marks.map(m=>m.id===n.id?{...m,...patch}:m):[...e.marks,{...n.mark,...patch}]},n.key);
 }
 // Cambia el formato de lo que se está editando o de lo elegido.
 restyle(patch){
  const n=this.editing;
  if(!n){if(this.selected)this.updateAll(m=>dressed(m,patch,this.cell),'estilo-'+this.selected+Object.keys(patch));return}
  const back=()=>{if(!/^(INPUT|SELECT)$/.test(document.activeElement?.tagName))(n.rich??n.area).focus()};
  if(n.rich){
   const [a,b]=n.rich.range,keys=Object.keys(patch),chars=keys.every(k=>CHAR.includes(k)),pars=keys.every(k=>PARA.includes(k)||CHAR.includes(k));
   if(n.cell){if(a!==b&&chars)n.rich.style(patch);else{const [r,c]=n.cell;this.update(n.id,{rows:setCell(this.mark(n.id),r,c,styleAll(this.mark(n.id).rows[r][c]??{text:''},patch)).rows},n.key);n.grow()}back();return}
   if(a!==b&&chars){n.rich.style(patch);back();return}
   if(pars&&(a!==b||'list' in patch)){n.rich.para(patch);back();return}
   Object.assign(n.mark,styleAll({...n.mark},patch));n.rich.set({...n.mark});if(this.mark(n.id))this.update(n.id,n.mark,n.key);n.grow();back();return;
  }
  Object.assign(n.mark,patch);if(patch.color)n.el.style.background=patch.color;if(patch.size)n.el.style.setProperty('--fs',patch.size);if(this.mark(n.id))this.update(n.id,patch,n.key);n.grow();back();
 }
 // Aplica un estilo con nombre a lo elegido.
 wear(id,s){
  const n=this.editing;if(!n?.rich||n.cell){this.updateAll(m=>m.type==='text'?wear(m,id,s):{});return}const [a,b]=n.rich.range;
  if(a!==b||n.rich.text.includes('\n'))n.rich.named({...styleProps(s),style:id},LOOSE);else{Object.assign(n.mark,wear({...n.mark},id,s));n.rich.set({...n.mark});if(this.mark(n.id))this.update(n.id,n.mark,n.key);n.grow()}n.rich.focus();
 }
 #closeEditor(){const n=this.editing,back=n?.back;n?.rich?.destroy();n?.el.remove();this.editing=null;if(n?.kind==='free')this.viewer.repaint();if(back&&back!=='fixed')this.viewer.fit(back)}
 // Cierra lo que se escribe. Devuelve false si queda abierto porque tiene caracteres que el PDF no puede mostrar.
 finish(force=false){
  const n=this.editing;if(!n)return true;const text=n.rich?n.rich.text:n.area.value;
  if(!text.trim()&&!n.cell){this.#closeEditor();if(this.mark(n.id)){this.remove(n.id)}else{this.selected=null;this.app.changed()}return true}
  if(!force&&text.trim()){
   const own=n.mark.own||n.mark.runs?.some(r=>r.own);(own&&!n.cell?Promise.resolve([]):this.app.missing(text,n.rich?{...n.rich.model,type:'text'}:undefined)).then(bad=>{
    if(this.editing!==n)return;
    if(bad.length){n.warn.replaceChildren(h('p',{},`El PDF no puede mostrar ${bad.length>1?'estos caracteres':'este carácter'}: ${bad.join(' ')}`),btn(bad.length>1?'Quitarlos':'Quitarlo',null,{text:true,onclick:()=>{const drop=new Set(bad);if(n.rich)n.rich.drop(drop);else{n.area.value=[...n.area.value].filter(c=>!drop.has(c)&&!/[\u200d\ufe0f]/.test(c)).join('');n.area.dispatchEvent(new Event('input'))}this.finish()}}));n.warn.hidden=false;(n.rich??n.area).focus();return}
    this.#closeEditor();if(n.rich)this.app.done(n.id);this.#frame();this.app.changed();
   });return false;
  }
  this.#closeEditor();if(n.cell&&!force)this.app.done(n.id);this.#frame();return true;
 }
}
// Cambio de formato en un objeto que no se está escribiendo.
function dressed(m,patch,cell){
 if(m.type==='text')return 'list' in patch?{pars:stylePars(m,0,m.text.length,patch).pars}:styleAll(m,patch);
 return m.type==='table'?dressTable(m,patch,cell):patch;
}
// Une renglones del PDF en un párrafo, con la letra más usada como base y el resto como excepciones.
function joined(page,list){
 const look=r=>({font:r.font,bold:r.bold,italic:r.italic,size:Math.round(r.size*100)/100,color:r.color,own:{page,name:r.own}}),runs=[],seen=new Map();let text='';
 for(const l of list){const glue=text&&!(/\p{L}-$/u.test(text)&&/^\p{Ll}/u.test(l.text));if(glue){text+=' ';runs.at(-1).n++}text+=l.text;for(const r of l.runs??[{...l,n:l.text.length}])runs.push({n:r.n,...look(r)})}
 for(const {n,...r} of runs){const k=JSON.stringify(r);seen.set(k,(seen.get(k)??0)+n)}const base=JSON.parse([...seen].sort((a,b)=>b[1]-a[1])[0][0]);
 return {base,text,runs:tidyRuns(runs.map(({n,...r})=>{const o={n};for(const k in r)if(JSON.stringify(r[k])!==JSON.stringify(base[k]))o[k]=r[k];return o}))};
}
// Alineación de un párrafo según los bordes de sus renglones.
function shapeOf(rows){
 const near=(l,t=1.5)=>Math.max(...l)-Math.min(...l)<t,L=rows.map(r=>r[0]),R=rows.map(r=>r[1]),rest=L.slice(1),first=L[0]-Math.min(...rest),same=near(rest);
 if(same&&(Math.abs(first)<1.5||(first>1.5&&first<72))){const full=rows.length>2&&near(R.slice(0,-1),2);return {align:full?'justify':'left',...(first>1.5&&{first})}}
 if(near(R))return {align:'right'};if(near(rows.map(r=>r[0]+r[1]),4))return {align:'center'};return {align:'left'};
}
const gone=(page,el)=>el.kind==='image'?{page,kind:'image',n:el.n}:{page,kind:'text',quads:[el.quad]};
const overlap=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
