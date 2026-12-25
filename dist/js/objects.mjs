// Geometría de los objetos añadidos: imagen, texto y formas.
// Un objeto es una esquina (x,y), un tamaño (w,h) y un ángulo en grados alrededor de esa esquina.
export const OBJECTS=new Set(['image','text','table','rect','ellipse','line','arrow']);
export const isLine=m=>m.type==='line'||m.type==='arrow';
export const MIN=8;
const rad=a=>a*Math.PI/180;
export const norm=a=>{a=Math.round(a*10)/10%360;return a>180?a-360:a<=-180?a+360:a};
export function toLocal({x,y,angle=0},[px,py]){const c=Math.cos(rad(angle)),s=Math.sin(rad(angle)),dx=px-x,dy=py-y;return [c*dx+s*dy,c*dy-s*dx]}
export function fromLocal({x,y,angle=0},[u,v]){const c=Math.cos(rad(angle)),s=Math.sin(rad(angle));return [x+c*u-s*v,y+s*u+c*v]}
export const center=(m,w,h)=>fromLocal(m,[w/2,h/2]);
export const corners=(m,w,h)=>[[0,0],[w,0],[w,h],[0,h]].map(p=>fromLocal(m,p));
export function contains(m,w,h,p,slack=0){const [u,v]=toLocal(m,p);return u>=-slack&&u<=w+slack&&v>=-slack&&v<=h+slack}

// Gira alrededor del centro. Se detiene en los ángulos rectos y, con `step`, cada 15 grados.
export function turnTo(m,w,h,angle,step){
 let a=norm(angle);if(step)a=norm(Math.round(a/15)*15);else for(const k of [-180,-90,0,90,180])if(Math.abs(a-k)<3)a=norm(k);
 const [cx,cy]=center(m,w,h),[x,y]=fromLocal({x:0,y:0,angle:a},[-w/2,-h/2]);return {x:cx+x,y:cy+y,angle:a};
}
// Nuevo tamaño al arrastrar un tirador (sx, sy en -1, 0, 1) hasta un punto de la página.
export function resize(m,w,h,sx,sy,point,keep){
 const [u,v]=toLocal(m,point);let l=0,t=0,r=w,b=h;
 if(sx<0)l=Math.min(u,w-MIN);if(sx>0)r=Math.max(u,MIN);if(sy<0)t=Math.min(v,h-MIN);if(sy>0)b=Math.max(v,MIN);
 if(keep&&sx&&sy){const k=Math.max((r-l)/w,(b-t)/h,MIN/Math.min(w,h));if(sx<0)l=r-w*k;else r=l+w*k;if(sy<0)t=b-h*k;else b=t+h*k}
 const [x,y]=fromLocal(m,[l,t]);return {x,y,w:r-l,h:b-t};
}
export function lineTo([ax,ay],[bx,by],step){let a=Math.atan2(by-ay,bx-ax)*180/Math.PI;const w=Math.max(MIN,Math.hypot(bx-ax,by-ay));if(step)a=Math.round(a/45)*45;return {x:ax,y:ay,w,h:0,angle:norm(a)}}
export function moveLineEnd(m,end,point,step){const far=fromLocal(m,[end==='a'?m.w:0,0]);if(end==='b')return lineTo([m.x,m.y],point,step);const l=lineTo(far,point,step),[x,y]=fromLocal(l,[l.w,0]);return {...l,x,y,angle:norm(l.angle+180)}}
// Recorta moviendo un borde: lo que queda no se desplaza ni cambia de escala.
export function cropTo(m,w,h,sx,sy,point){
 const [l,t,r,b]=m.crop??[0,0,0,0],W=w/(1-l-r),H=h/(1-t-b),[u,v]=toLocal(m,point),lim=(x,a,z)=>Math.max(a,Math.min(z,x)),fx=m.flipX,fy=m.flipY;
 // Los recortes se miden en la imagen; si está volteada, sus lados se intercambian.
 let L=fx?r:l,R=fx?l:r,T=fy?b:t,B=fy?t:b,x0=0,y0=0;
 if(sx<0){const n=lim(L+u/W,0,1-R-MIN/W);x0=(n-L)*W;L=n}if(sx>0)R=lim(R+(w-u)/W,0,1-L-MIN/W);
 if(sy<0){const n=lim(T+v/H,0,1-B-MIN/H);y0=(n-T)*H;T=n}if(sy>0)B=lim(B+(h-v)/H,0,1-T-MIN/H);
 const [x,y]=fromLocal(m,[x0,y0]);return {x,y,w:(1-L-R)*W,h:(1-T-B)*H,crop:[fx?R:L,fy?B:T,fx?L:R,fy?T:B].map(c=>Math.round(c*1e5)/1e5)};
}
// Puntos de una deformación libre: si se sale del marco, el marco crece y la imagen sigue en su sitio.
export function warpPoint(m,w,h,i,point){
 const [u,v]=toLocal(m,point),pts=m.warp.pts.map(([a,b])=>[a*w,b*h]);pts[i]=[u,v];const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),y0=Math.min(...ys),nw=Math.max(MIN,Math.max(...xs)-x0),nh=Math.max(MIN,Math.max(...ys)-y0),[x,y]=fromLocal(m,[x0,y0]);
 return {x,y,w:nw,h:nh,warp:{...m.warp,pts:pts.map(([a,b])=>[(a-x0)/nw,(b-y0)/nh])}};
}
export const FLAT={corners:[[0,0],[1,0],[1,1],[0,1]],mesh:[0,1,2].flatMap(j=>[0,1,2].map(i=>[i/2,j/2]))};
// Ajusta un movimiento a los bordes y centros de la página y de otros objetos.
export function snap(box,targets,reach){
 const out={dx:0,dy:0,lines:[]};for(const k of [0,1]){let best=reach;const mine=[box[k],(box[k]+box[k+2])/2,box[k+2]];for(const t of targets[k])for(const v of mine){const d=t-v;if(Math.abs(d)<best){best=Math.abs(d);out[k?'dy':'dx']=d;out.lines[k]=t}}}
 return out;
}
// Convierte la matriz con la que un PDF dibuja una imagen en un objeto equivalente.
export function fromMatrix(m){
 const at=(u,v)=>[m[0]*u+m[2]*v+m[4],m[1]*u+m[3]*v+m[5]],tl=at(0,1),tr=at(1,1),bl=at(0,0),ux=tr[0]-tl[0],uy=tr[1]-tl[1],vx=bl[0]-tl[0],vy=bl[1]-tl[1],flip=ux*vy-uy*vx<0,[x,y]=flip?bl:tl;
 return {x,y,w:Math.hypot(ux,uy),h:Math.hypot(vx,vy),angle:norm(Math.atan2(uy,ux)*180/Math.PI),...(flip&&{flipY:true})};
}
