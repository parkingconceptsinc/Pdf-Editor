// Todo lo que se hace con el puntero sobre la página: marcas, objetos, censura y elementos del PDF.
import {h,svg,btn} from './ui.mjs';
import {size,toPage,toView,viewRect,rectOf,quadRect} from './geometry.mjs';
import {OBJECTS,isLine,toLocal,fromLocal,contains,corners,center,turnTo,resize,moveLineEnd,lineTo,cropTo,warpPoint,snap,fromMatrix,norm} from './objects.mjs';
const INKS=[['#20222a','Negro'],['#7a1b36','Vino'],['#1769e0','Azul'],['#1f8a4c','Verde'],['#d62839','Rojo'],['#ffffff','Blanco']];
export const COLORS={note:[['#fff2a9','Amarillo'],['#d7ecff','Azul'],['#ffd9d3','Rosa'],['#dff3d8','Verde']],highlight:[['#ffd84d','Amarillo'],['#8fd0ff','Azul'],['#ffa6c9','Rosa'],['#9be28a','Verde']],ink:[['#1769e0','Azul'],['#d62839','Rojo'],['#1f8a4c','Verde'],['#20222a','Negro']],text:INKS,rect:INKS,ellipse:INKS,line:INKS,arrow:INKS};
export const NAMES={note:'Nota',highlight:'Resaltado',ink:'Trazo',text:'Texto',image:'Imagen',rect:'Cuadro',ellipse:'Elipse',line:'Línea',arrow:'Flecha',redact:'Censura'};
export const FACES={sans:'Arial,Helvetica,sans-serif',serif:'"Times New Roman",Times,serif',mono:'"Courier New",Courier,monospace'};
export const BASE={sans:.947,serif:.938,mono:.867};
const NOTE_WIDTH=180,MIN_WIDTH=60,SHAPE=[120,80],DRAWN=new Set(['ink','highlight','rect','ellipse','line','arrow','redact','area']);
const poly=q=>`${q[0]},${q[1]} ${q[2]},${q[3]} ${q[6]},${q[7]} ${q[4]},${q[5]}`,EIGHT=[[-1,-1],[0,-1],[1,-1],[1,0],[1,1],[0,1],[-1,1],[-1,0]];
const ruler=new OffscreenCanvas(1,1).getContext('2d');

export class Marks{
 selected=null;editing=null;found=null;adjust=null;#gesture=null;#box=null;#hover=null;#turns=0;
 // app: {tool, layer(tipo), style(tipo), now(), commit(edits,clave), can(), quads(), elements(src), missing(), changed(), seal(), undo()}
 constructor(viewer,app){
  this.viewer=viewer;this.app=app;const {host,stage}=viewer;
  host.addEventListener('pointerdown',e=>this.#down(e));host.addEventListener('dblclick',e=>this.#double(e));
  // Sin esto, el navegador toma el final de un trazo por un desplazamiento y pierde el toque siguiente.
  host.addEventListener('touchstart',e=>{if(e.touches.length===1&&app.can()&&DRAWN.has(app.tool)&&!e.target.closest('.note-edit'))e.preventDefault()},{passive:false});
  stage.addEventListener('pointerdown',e=>{if(!e.target.closest('.page'))this.select(null)});
  host.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!e.buttons)this.#over(e)});host.addEventListener('pointerleave',()=>this.#outline(null));
  viewer.addEventListener('drawn',({detail})=>{if(this.selected&&this.mark()?.page===detail.src&&!this.#gesture)this.#frame()});
  viewer.addEventListener('pinch',()=>this.#cancel());
 }
 mark(id=this.selected){return this.app.now().marks.find(m=>m.id===id)}
 select(id){if(this.editing&&this.editing.id!==id)this.finish();if(this.selected===id&&!(id===null&&this.found))return;this.selected=id;this.found=null;this.adjust=null;this.#outline(null);this.#frame();this.app.changed()}
 update(id,patch,key){const e=this.app.now();this.app.commit({...e,marks:e.marks.map(m=>m.id===id?{...m,...patch}:m)},key)}
 remove(id=this.selected){if(!id||!this.app.can())return;const e=this.app.now();this.#closeEditor();this.selected=null;this.adjust=null;this.app.commit({...e,marks:e.marks.filter(m=>m.id!==id)});this.#frame()}
 add(m){const e=this.app.now(),mark={id:crypto.randomUUID(),at:Date.now(),...m};this.app.commit({...e,marks:[...e.marks,mark]});return mark}
 duplicate(){const m=this.mark();if(!m||!OBJECTS.has(m.type)||!this.app.can())return;const n=this.add({...m,id:crypto.randomUUID(),at:Date.now(),x:m.x+12,y:m.y+12});this.selected=n.id;this.#frame();this.app.changed()}
 // Recortar o deformar en la página. Sin `keep`, volver a pedirlo lo cierra.
 setAdjust(a,keep=false){this.adjust=!keep&&this.adjust===a?null:a;this.#frame();this.app.changed()}
 // Delante (1) o detrás (-1) de los demás objetos.
 stack(d){const m=this.mark(),e=this.app.now();if(!m)return;const rest=e.marks.filter(x=>x!==m);this.app.commit({...e,marks:d>0?[...rest,{...m,under:false}]:[m,...rest]})}
 // Vuelve a colocar la selección después de deshacer, cambiar de documento, etc.
 refresh(){if(this.selected&&!this.mark())this.selected=null;if(this.editing&&!this.mark(this.editing.id)&&this.editing.saved)this.#closeEditor();if(!this.#gesture)this.#frame()}
 reset(){this.finish(true);this.#cancel();this.selected=null;this.found=null;this.adjust=null;this.#outline(null);this.#frame()}
 // Ancho y alto con que se ha dibujado un objeto.
 dims(m){const b=this.viewer.page(m.page)?.boxes[m.id];return b&&OBJECTS.has(m.type)?[b[2]-b[0],b[3]-b[1]]:[m.w??0,m.h??0]}

 #place(el,p,r){const [w,hh]=size(p.dims,p.rot);Object.assign(el.style,{left:r[0]/w*100+'%',top:r[1]/hh*100+'%',width:(r[2]-r[0])/w*100+'%',height:(r[3]-r[1])/hh*100+'%'})}
 #lay(el,p,m,w,hh){const [W,H]=size(p.dims,p.rot),[x,y]=toView([m.x,m.y],p.dims,p.rot);Object.assign(el.style,{left:x/W*100+'%',top:y/H*100+'%',width:w/W*100+'%',height:hh/H*100+'%',transform:`rotate(${(m.angle??0)+p.rot}deg)`,transformOrigin:'0 0'})}
 #frame(){
  this.#box?.remove();this.#box=null;const m=this.mark(),p=m&&this.viewer.page(m.page);if(!p||this.editing)return;
  if(OBJECTS.has(m.type)){this.#objectFrame(m,p);return}
  const b=p.boxes[m.id];if(!b)return;const handle=m.type==='note'&&m.rot===p.rot&&h('span',{class:'handle',title:'Cambiar el ancho','data-h':'note'});
  this.#box=h('div',{class:'frame of-'+m.type},handle);this.#place(this.#box,p,viewRect(b,p.dims,p.rot));p.el.append(this.#box);
 }
 #objectFrame(m,p){
  const [w,hh]=this.dims(m),line=isLine(m),grips=[];if(!w)return;const grip=(id,x,y,c='')=>grips.push(h('span',{class:'grip '+c,'data-h':id,css:{left:x*100+'%',top:y*100+'%'}}));
  if(this.app.can()){
   if(this.adjust==='warp'&&m.warp?.pts)m.warp.pts.forEach(([x,y],i)=>grip('w'+i,x,y,'dot-grip'));
   else if(line){grip('a',0,.5,'dot-grip');grip('b',1,.5,'dot-grip')}
   else{for(const [sx,sy] of EIGHT)if(this.adjust==='crop'||m.type!=='text'||sy===0||(sx&&sy))grip(`${this.adjust==='crop'?'c':'s'}${sx},${sy}`,(sx+1)/2,(sy+1)/2,this.adjust==='crop'?'crop-grip':sx&&sy?'':sx?'side-x':'side-y');if(!this.adjust)grips.push(h('span',{class:'grip turn','data-h':'r',title:'Girar'}))}
  }
  this.#box=h('div',{class:'frame object of-'+m.type+(this.adjust?' '+this.adjust:'')},grips);this.#lay(this.#box,p,m,w,hh);p.el.append(this.#box);
 }
 #hit(p,[x,y]){
  const t=5/this.viewer.scale;
  return this.app.now().marks.filter(m=>m.page===p.src&&this.app.layer(m.type)).reverse().find(m=>{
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
 #down(e){
  if(e.button!==0||e.target.closest('.note-edit'))return;
  if(this.editing){if(!this.finish())e.preventDefault();return}
  const at=this.viewer.at(e);if(!at)return;const touch=e.pointerType==='touch',tool=this.app.can()?this.app.tool:'move';
  if(tool==='move'||tool==='select'){
   const grip=e.target.closest('[data-h]'),inFrame=e.target.closest('.frame'),hit=inFrame?this.mark():this.#hit(at.page,at.point);
   if(grip&&hit&&OBJECTS.has(hit.type)){e.preventDefault();this.#shape(e,hit,at.page,grip.dataset.h);return}
   if(!hit){this.#nothing(e,at,touch,tool);return}
   e.preventDefault();const was=this.selected===hit.id;this.select(hit.id);if(!this.app.can()||(touch&&!was))return;
   if(OBJECTS.has(hit.type)){this.#moveObject(e,hit,at.page,was);return}
   this.#drag(e,hit,at.page,!!grip,was);return;
  }
  e.preventDefault();this.select(null);const still=run=>this.#track(e,{move(){},end:run});
  if(tool==='note')still(()=>this.#write({type:'note',page:at.page.src,x:at.point[0],y:at.point[1],w:NOTE_WIDTH,rot:at.page.rot,text:'',...this.app.style('note')},at.page));
  else if(tool==='text')still(()=>{const s=this.app.style('text'),a=norm(-at.page.rot),[x,y]=fromLocal({x:at.point[0],y:at.point[1],angle:a},[0,-s.size*.6]);this.#write({type:'text',page:at.page.src,x,y,w:0,auto:true,angle:a,align:'left',text:'',...s},at.page)});
  else if(tool==='ink')this.#ink(e,at);else if(tool==='highlight'||tool==='redact')this.#highlight(e,at,tool);else if(tool==='area')this.#area(e,at);else if(OBJECTS.has(tool))this.#draw(e,at,tool);
 }
 #nothing(e,at,touch,tool){
  const x=e.clientX,y=e.clientY,tap=async()=>{const el=tool==='select'&&await this.#find(at.page.src,at.point);if(!el){this.select(null);return}this.selected=null;this.adjust=null;this.#frame();const f=this.found={src:at.page.src,el};this.#outline(at.page,el,true);this.app.changed();f.para=await this.paragraph();if(this.found===f&&f.para)this.app.changed()};
  if(touch)this.#track(e,{move(){},end:v=>{if(Math.hypot(v.clientX-x,v.clientY-y)<8)tap()}});else this.#pan(e,tap);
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
  const start=this.viewer.at(e,p).point,[w,hh]=this.dims(m),{marks}=this.app.now(),box=rectOf(corners(m,w,hh)),targets=[[0,p.dims.w/2,p.dims.w],[0,p.dims.h/2,p.dims.h]];
  for(const o of marks)if(o!==m&&o.page===m.page&&OBJECTS.has(o.type)){const [a,b]=this.dims(o),r=rectOf(corners(o,a,b));targets[0].push(r[0],(r[0]+r[2])/2,r[2]);targets[1].push(r[1],(r[1]+r[3])/2,r[3])}
  this.#live(e,m,p,v=>{
   const now=this.viewer.at(v,p).point;let dx=now[0]-start[0],dy=now[1]-start[1];if(v.shiftKey)Math.abs(dx)>Math.abs(dy)?dy=0:dx=0;
   const s=v.altKey?{dx:0,dy:0,lines:[]}:snap([box[0]+dx,box[1]+dy,box[2]+dx,box[3]+dy],targets,5/this.viewer.scale);this.#guides(p,s.lines);return {x:m.x+dx+s.dx,y:m.y+dy+s.dy};
  },()=>{if(was&&m.type==='text')this.edit(m.id)});
 }
 #guides(p,lines){p.layer.querySelector('.guides')?.remove();if(!lines.some(v=>v!==undefined))return;const g=svg('g',{class:'guides'}),{w,h:hh}=p.dims;lines.forEach((v,k)=>{if(v===undefined)return;const [a,b]=(k?[[0,v],[w,v]]:[[v,0],[v,hh]]).map(q=>toView(q,p.dims,p.rot));g.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))});p.layer.append(g)}
 #shape(e,m,p,id){
  const [w,hh]=this.dims(m),point=v=>this.viewer.at(v,p).point;
  if(id==='a'||id==='b'){this.#live(e,m,p,v=>moveLineEnd(m,id,point(v),v.shiftKey));return}
  if(id[0]==='w'){this.#live(e,m,p,v=>warpPoint(m,w,hh,+id.slice(1),point(v)));return}
  if(id==='r'){const c=center(m,w,hh);this.#live(e,m,p,v=>{const b=p.el.getBoundingClientRect(),[W,H]=size(p.dims,p.rot),q=toPage([(v.clientX-b.left)/b.width*W,(v.clientY-b.top)/b.height*H],p.dims,p.rot);return turnTo(m,w,hh,Math.atan2(q[1]-c[1],q[0]-c[0])*180/Math.PI+90,v.shiftKey)});return}
  const [sx,sy]=id.slice(1).split(',').map(Number);
  if(id[0]==='c'){this.#live(e,m,p,v=>cropTo(m,w,hh,sx,sy,point(v)));return}
  if(m.type==='text'){
   // Una esquina cambia el tamaño de letra; un lado, el ancho del renglón.
   this.#live(e,m,p,v=>{const r=resize(m,w,hh,sx,sy,point(v),true);if(!sy)return {x:r.x,y:r.y,w:Math.max(m.size,r.w),auto:false};const k=Math.max(4/m.size,r.w/w);return {x:r.x,y:r.y,w:m.auto?m.w:m.w*k,size:Math.round(m.size*k*10)/10}});return;
  }
  this.#live(e,m,p,v=>resize(m,w,hh,sx,sy,point(v),m.type==='image'?!v.shiftKey:v.shiftKey));
 }
 nudge(vx,vy){
  const m=this.mark(),p=m&&this.viewer.page(m.page);if(!p?.boxes[m.id]||m.quads||!this.app.can())return false;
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
 #double(e){const at=this.viewer.at(e);if(!at||!this.app.can())return;if(this.found)this.lift();else if(this.mark()?.type==='text')this.edit()}
 // Renglones del mismo párrafo, si comparten letra e interlineado.
 async paragraph(){
  const {src,el}=this.found??{};if(el?.kind!=='text'||el.angle||!el.same)return null;const all=(await this.app.elements(src)).filter(e=>e.kind==='text'&&e.block===el.block&&!e.angle).sort((a,b)=>a.y-b.y);
  const gap=all[1]?.y-all[0]?.y,ok=all.length>1&&all.every((l,i)=>l.same&&l.own===el.own&&Math.abs(l.size-el.size)<.3&&l.color===el.color&&(!i||Math.abs(l.y-all[i-1].y-gap)<gap*.12))&&gap<el.size*2.2;return ok?{list:all,gap}:null;
 }
 drop(){const {src,el}=this.found??{};if(!el)return;const e=this.app.now();this.found=null;this.#outline(null);this.app.commit({...e,erased:[...e.erased,gone(src,el)]})}
 // Saca el elemento del PDF y pone en su lugar un objeto igual que se puede editar.
 async lift(whole=false){
  const f=this.found;if(!f)return;const {src,el}=f,e=this.app.now();let mark,erased=[gone(src,el)];
  if(el.kind==='image'){const x=await this.app.extract(src,el.n);if(!x||this.found!==f)return;const texts=(await this.app.elements(src)).some(t=>t.kind==='text'&&overlap(quadRect(t.quad),quadRect(el.quad)));mark={type:'image',asset:x.id,...fromMatrix(el.m),opacity:1,under:texts}}
  else{
   const para=whole&&f.para,list=para?.list??[el],long=l=>Math.hypot(l.quad[2]-l.quad[0],l.quad[3]-l.quad[1]),face={font:el.font,bold:el.bold,italic:el.italic,size:Math.round(el.size*100)/100,color:el.color,own:{page:src,name:el.own},align:'left',opacity:1},leading=para?para.gap/el.size:1.2;
   const left=Math.min(...list.map(l=>l.x)),up=el.size*BASE[el.font]+(leading-1.2)*el.size/2,[x,y]=fromLocal({x:para?left:el.x,y:list[0].y,angle:el.angle},[0,-up]);
   mark={type:'text',x,y,angle:el.angle,auto:!para,w:para?Math.max(...list.map(l=>l.x-left+long(l)))+1.5:0,text:list.map(l=>l.text).join(' ').replace(/(\p{L})- (?=\p{Ll})/gu,'$1-'),leading,...face};erased=list.map(l=>gone(src,l));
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

 // --- Escribir notas y textos ---
 edit(id=this.selected){const m=this.mark(id);if((m?.type==='note'||m?.type==='text')&&this.app.can())this.#write(m,this.viewer.page(m.page))}
 #write(m,p){
  const id=m.id??crypto.randomUUID(),free=m.type==='text',what=free?'Texto':'Texto de la nota',area=h('textarea',{rows:1,'aria-label':what,placeholder:free?'Escribe aquí':'Escribe una nota',value:m.text,spellcheck:'true'}),warn=h('div',{class:'glyphs',role:'alert',hidden:true}),el=h('div',{class:'note-edit'+(free?' free':'')},area,warn);
  this.editing={id,el,area,warn,mark:{at:Date.now(),...m,id},saved:!!m.id,key:'nota-'+id+'-'+Date.now()};this.selected=id;this.adjust=null;this.#box?.remove();this.#box=null;
  if(free)this.#dress();else{const b=p.boxes[id]?viewRect(p.boxes[id],p.dims,p.rot):null,[vx,vy]=b??toView([m.x,m.y],p.dims,p.rot),[W]=size(p.dims,p.rot),x=Math.max(0,Math.min(vx,W-m.w));this.#place(el,p,[x,vy,x,vy]);for(const [k,v] of [['--w',m.w],['--fs',m.size],['background',m.color]])el.style.setProperty(k,v)}
  el.style.width=el.style.height='';
  // En pantallas táctiles la página se acerca mientras se escribe, para que la letra sea legible.
  const v=this.viewer,px=m.size*v.scale;if(px<14&&matchMedia('(pointer:coarse)').matches){this.editing.back=v.mode;v.setZoom(v.zoom*14/px)}
  const grow=this.editing.grow=()=>{if(free)this.#dress();area.style.height='auto';area.style.height=area.scrollHeight+'px'};
  area.addEventListener('input',()=>{grow();warn.hidden=true;this.#store()});
  area.addEventListener('keydown',e=>{e.stopPropagation();if(e.key==='Escape'||(e.key==='Enter'&&(e.ctrlKey||e.metaKey))){e.preventDefault();this.finish()}});
  p.el.append(el);grow();if(free)this.viewer.repaint();area.focus({preventScroll:true});area.setSelectionRange(area.value.length,area.value.length);el.scrollIntoView({block:'nearest',inline:'nearest'});this.app.changed();
 }
 // Da al cuadro de escritura el mismo aspecto que tendrá el texto en la página.
 #dress(){
  const {el,area,mark:m}=this.editing,p=this.viewer.page(m.page),L=m.leading??1.2;let w=m.w;ruler.font=`${m.italic?'italic ':''}${m.bold?'bold ':''}100px ${FACES[m.font]}`;
  if(m.auto)w=Math.max(m.size*3,...(area.value||'Escribe aquí').split('\n').map(t=>ruler.measureText(t).width*m.size/100))+m.size*.3;
  this.#lay(el,p,m,w,0);el.style.height='';for(const [k,v] of Object.entries({'--w':w,'--fs':m.size,'--lead':L,'--face':FACES[m.font],background:m.fill||'transparent',color:m.color}))el.style.setProperty(k,v);
  Object.assign(area.style,{fontWeight:m.bold?'700':'400',fontStyle:m.italic?'italic':'normal',textAlign:m.align,textDecoration:m.underline?'underline':'none',whiteSpace:m.auto?'pre':'pre-wrap'});area.classList.toggle('padded',!!m.fill);
 }
 // Lo escrito se guarda mientras se escribe, sin esperar a cerrar la nota.
 #store(){
  const n=this.editing,text=n.area.value,e=this.app.now(),exists=e.marks.some(m=>m.id===n.id);
  if(!exists&&!text.trim())return;n.saved=true;
  this.app.commit({...e,marks:exists?e.marks.map(m=>m.id===n.id?{...m,text}:m):[...e.marks,{...n.mark,text}]},n.key);
 }
 restyle(patch){const n=this.editing;if(!n){if(this.selected)this.update(this.selected,patch,'estilo-'+this.selected+Object.keys(patch));return}Object.assign(n.mark,patch);if(n.mark.type==='note'){if(patch.color)n.el.style.background=patch.color;if(patch.size)n.el.style.setProperty('--fs',patch.size)}if(this.mark(n.id))this.update(n.id,patch,n.key);n.grow();if(!/^(INPUT|SELECT)$/.test(document.activeElement?.tagName))n.area.focus()}
 #closeEditor(){const n=this.editing,back=n?.back;n?.el.remove();this.editing=null;if(n?.mark.type==='text')this.viewer.repaint();if(back&&back!=='fixed')this.viewer.fit(back)}
 // Cierra la nota. Devuelve false si queda abierta porque tiene caracteres que el PDF no puede mostrar.
 finish(force=false){
  const n=this.editing;if(!n)return true;const text=n.area.value;
  if(!text.trim()){this.#closeEditor();if(this.mark(n.id)){this.remove(n.id)}else{this.selected=null;this.app.changed()}return true}
  if(!force){
   this.app.missing(text,n.mark.type==='text'?n.mark:undefined).then(bad=>{
    if(this.editing!==n)return;
    if(bad.length){n.warn.replaceChildren(h('p',{},`El PDF no puede mostrar ${bad.length>1?'estos caracteres':'este carácter'}: ${bad.join(' ')}`),btn(bad.length>1?'Quitarlos':'Quitarlo',null,{text:true,onclick:()=>{const drop=new Set(bad);n.area.value=[...n.area.value].filter(c=>!drop.has(c)&&!/[\u200d\ufe0f]/.test(c)).join('');n.area.dispatchEvent(new Event('input'));this.finish()}}));n.warn.hidden=false;n.area.focus();return}
    this.#closeEditor();if(n.mark.type==='text')this.app.done(n.id);this.#frame();this.app.changed();
   });return false;
  }
  this.#closeEditor();this.#frame();return true;
 }
}
const gone=(page,el)=>el.kind==='image'?{page,kind:'image',n:el.n}:{page,kind:'text',quads:[el.quad]};
const overlap=(a,b)=>a[0]<b[2]&&a[2]>b[0]&&a[1]<b[3]&&a[3]>b[1];
