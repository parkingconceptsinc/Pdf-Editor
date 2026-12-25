// Reglas y guías del modo Editar. Miden la página que se está viendo. Nada de esto sale en la copia.
import {h,svg} from './ui.mjs';
import {size,toView} from './geometry.mjs';
export const UNITS={mm:72/25.4,in:72,pt:1};
const THICK=22,STEPS={mm:[1,2,5,10,20,50,100],in:[.125,.25,.5,1,2,5],pt:[5,10,20,50,100,200]};
export class Rulers{
 constructor(view,app){
  this.app=app;const make=(c,axis)=>{const el=h('canvas',{class:'ruler '+c,'aria-hidden':'true',title:'Arrastra hacia la página para crear una guía'});el.addEventListener('pointerdown',e=>{const p=this.page;if(!p||!app.can())return;e.preventDefault();app.marks.dragGuide(e,p,null,axis)});view.append(el);return el};
  this.top=make('top','y');this.left=make('left','x');const {viewer}=app;viewer.stage.addEventListener('scroll',()=>this.#later(),{passive:true});for(const t of ['zoom','place'])viewer.addEventListener(t,()=>this.#later());new ResizeObserver(()=>this.#later()).observe(viewer.stage);
 }
 #frame=0;#later(){if(this.on)this.#frame||=requestAnimationFrame(()=>{this.#frame=0;this.#draw()})}
 get on(){const {app}=this;return app.rulers&&app.mode==='edit'&&app.doc?.status==='ready'}
 get page(){const {app}=this;return app.viewer.page(app.now().pages[Math.max(0,app.viewer.current)]?.src)}
 sync(){
  const {app,on}=this;document.body.toggleAttribute('data-rulers',on);if(app.doc?.status!=='ready')return;const {pages,guides}=app.now(),key=JSON.stringify([on,app.doc.id,pages,guides]);
  if(key!==this.key||[...pages].some(({src})=>on&&guides.some(g=>g.page===src)&&!app.viewer.page(src)?.layer.querySelector('.set-guides'))){
   this.key=key;for(const {src} of pages){const p=app.viewer.page(src);if(!p)continue;p.layer.querySelector('.set-guides')?.remove();const mine=on?guides.filter(g=>g.page===src):[];if(!mine.length)continue;
    p.layer.append(Object.assign(svg('g',{class:'set-guides'}),{}));const box=p.layer.lastChild,{w,h:hh}=p.dims;for(const g of mine){const [a,b]=(g.axis==='x'?[[g.at,0],[g.at,hh]]:[[0,g.at],[w,g.at]]).map(q=>toView(q,p.dims,p.rot));box.append(svg('line',{x1:a[0],y1:a[1],x2:b[0],y2:b[1]}))}}
  }
  if(on)this.#draw();
 }
 #draw(){
  const {app}=this,p=this.page;if(!p)return;const {stage,scale}=app.viewer,s=stage.getBoundingClientRect(),b=p.el.getBoundingClientRect(),unit=app.unit,per=UNITS[unit]*scale,[W,H]=size(p.dims,p.rot),ratio=devicePixelRatio||1,look=getComputedStyle(document.body),ink=look.getPropertyValue('--mu'),back=look.getPropertyValue('--fd');
  const step=STEPS[unit].find(v=>v*per>=(unit==='in'?6:5))??STEPS[unit].at(-1),label=STEPS[unit].find(v=>v*per>=44&&Math.abs(v/step-Math.round(v/step))<1e-6)??STEPS[unit].at(-1);
  this.top.style.top=this.left.style.top=stage.offsetTop-THICK+'px';
  for(const [el,flat,len,from,total] of [[this.top,true,s.width+THICK,b.left-s.left+THICK,W],[this.left,false,s.height+THICK,b.top-s.top+THICK,H]]){
   const w=flat?len:THICK,hh=flat?THICK:len;el.style.width=w+'px';el.style.height=hh+'px';el.width=Math.round(w*ratio);el.height=Math.round(hh*ratio);const x=el.getContext('2d');x.scale(ratio,ratio);x.fillStyle=look.getPropertyValue('--c2');x.fillRect(0,0,w,hh);
   const end=total*scale;x.save();x.beginPath();flat?x.rect(THICK,0,len,THICK):x.rect(0,THICK,THICK,len);x.clip();x.fillStyle=back;flat?x.fillRect(from,0,end,THICK):x.fillRect(0,from,THICK,end);x.fillStyle=x.strokeStyle=ink;x.font='10px "Segoe UI",Roboto,sans-serif';x.beginPath();
   for(let i=0,n=Math.floor(total/UNITS[unit]/step+1e-6);i<=n;i++){const v=i*step,at=Math.round(from+v*per)+.5;if(at<THICK-40||at>len+40)continue;const big=Math.abs(v/label-Math.round(v/label))<1e-6,l=big?12:5;flat?(x.moveTo(at,THICK),x.lineTo(at,THICK-l)):(x.moveTo(THICK,at),x.lineTo(THICK-l,at));
    if(big){const t=String(Math.round(v*100)/100);if(flat)x.fillText(t,at+3,10);else{x.save();x.translate(10,at+3);x.rotate(-Math.PI/2);x.textAlign='right';x.fillText(t,0,0);x.restore()}}}
   x.stroke();x.restore();
  }
 }
}
