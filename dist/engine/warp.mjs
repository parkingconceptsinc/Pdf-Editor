// Tratamiento de imágenes en píxeles RGBA (sin premultiplicar): recorte, ajustes y deformación.
const clamp=(v,a,b)=>v<a?a:v>b?b:v;
const FINE=1.2e6,GRID=24,MAX_FOLD=1.15,DISTANCE=3;

export function crop({w,h,data},[l,t,r,b]){
 const x0=clamp(Math.round(l*w),0,w-1),y0=clamp(Math.round(t*h),0,h-1),x1=clamp(Math.round((1-r)*w),x0+1,w),y1=clamp(Math.round((1-b)*h),y0+1,h),cw=x1-x0,ch=y1-y0,out=new Uint8ClampedArray(cw*ch*4);
 for(let y=0;y<ch;y++)out.set(data.subarray(((y+y0)*w+x0)*4,((y+y0)*w+x1)*4),y*cw*4);
 return {w:cw,h:ch,data:out};
}
// Reduce por bloques hasta no superar `limit` píxeles.
export function shrink(img,limit){
 const {w,h,data}=img;if(w*h<=limit)return img;
 const k=Math.sqrt(limit/(w*h)),nw=Math.max(1,Math.floor(w*k)),nh=Math.max(1,Math.floor(h*k)),out=new Uint8ClampedArray(nw*nh*4);
 for(let y=0;y<nh;y++){
  const y0=Math.floor(y*h/nh),y1=Math.max(y0+1,Math.floor((y+1)*h/nh));
  for(let x=0;x<nw;x++){
   const x0=Math.floor(x*w/nw),x1=Math.max(x0+1,Math.floor((x+1)*w/nw));let r=0,g=0,b=0,a=0;
   for(let j=y0;j<y1;j++)for(let i=(j*w+x0)*4,e=(j*w+x1)*4;i<e;i+=4){const v=data[i+3];r+=data[i]*v;g+=data[i+1]*v;b+=data[i+2]*v;a+=v}
   const o=(y*nw+x)*4;if(a){out[o]=r/a;out[o+1]=g/a;out[o+2]=b/a;out[o+3]=a/((x1-x0)*(y1-y0))}
  }
 }
 return {w:nw,h:nh,data:out};
}
// light y contrast: -100..100; color: 0 (grises)..200; white: 0..100, vuelve transparente el fondo claro.
export function adjust({w,h,data},{light=0,contrast=0,color=100,white=0}){
 const out=new Uint8ClampedArray(data.length),k=contrast>=0?1+contrast/50:1+contrast/100,add=light*1.28,s=color/100,edge=255-white*1.6;
 for(let i=0;i<data.length;i+=4){
  let r=data[i],g=data[i+1],b=data[i+2],a=data[i+3];
  if(white){const m=Math.min(r,g,b);if(m>edge)a*=clamp((255-m)/Math.max(1,255-edge)-.25,0,1)}
  if(s!==1){const y=.299*r+.587*g+.114*b;r=y+(r-y)*s;g=y+(g-y)*s;b=y+(b-y)*s}
  out[i]=(r-128)*k+128+add;out[i+1]=(g-128)*k+128+add;out[i+2]=(b-128)*k+128+add;out[i+3]=a;
 }
 return {w,h,data:out};
}

// Proyección del cuadrado unidad sobre cuatro esquinas: arriba-izq., arriba-der., abajo-der., abajo-izq.
export function project([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]){
 const dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2,sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,d=dx1*dy2-dx2*dy1;
 const g=d?(sx*dy2-dx2*sy)/d:0,h=d?(dx1*sy-sx*dy1)/d:0,a=x1-x0+g*x1,b=x3-x0+h*x3,c=y1-y0+g*y1,e=y3-y0+h*y3;
 return (u,v)=>{const w=g*u+h*v+1;return [(a*u+b*v+x0)/w,(c*u+e*v+y0)/w]};
}
// Hoja doblada por una línea y vista en perspectiva. `amount` negativo aleja el pliegue.
function fold({axis='v',at=.5,amount=50,shade=60},ratio){
 const flip=axis==='h',L=flip?1/ratio:ratio,a=clamp(at,.05,.95)*L,b=L-a,t=Math.abs(amount)/100*MAX_FOLD,dir=amount<0?1:-1,D=DISTANCE*Math.max(1,L);
 const see=(x,y,z)=>{const f=D/(D-z);return [x*f,y*f]},A=[-a*Math.cos(t),dir*a*Math.sin(t)],B=[b*Math.cos(t),dir*b*Math.sin(t)];
 const pts=[see(A[0],-.5,A[1]),see(0,-.5,0),see(B[0],-.5,B[1]),see(B[0],.5,B[1]),see(0,.5,0),see(A[0],.5,A[1])];
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]),x0=Math.min(...xs),x1=Math.max(...xs),y0=Math.min(...ys),y1=Math.max(...ys),k=Math.min(L/(x1-x0),1/(y1-y0));
 const [p,q,r,s,m,n]=pts.map(([x,y])=>[.5+(x-(x0+x1)/2)*k/L,.5+(y-(y0+y1)/2)*k]),one=project([p,q,m,n]),two=project([q,r,s,m]),c=clamp(at,.05,.95),dark=shade/100*Math.abs(amount)/100;
 const point=(u,v)=>u<=c?one(u/c,v):two((u-c)/(1-c),v),light=u=>1-dark*((u>c)===(amount>0)?.38:.06)-dark*.3*Math.exp(-Math.abs(u-c)/.05);
 return flip?{point:(u,v)=>{const [x,y]=point(v,u);return [y,x]},light:(u,v)=>light(v),cuts:[[],[c]]}:{point,light:u=>light(u),cuts:[[c],[]]};
}
// Arco suave: los bordes se quedan y el centro se desplaza.
function curve({axis='v',amount=50}){
 const k=clamp(amount/100,-1,1)*.35,room=1-Math.abs(k),off=u=>k*(1-(2*u-1)**2)+(k<0?-k:0);
 return {point:axis==='h'?(u,v)=>[off(v)+u*room,v]:(u,v)=>[u,off(u)+v*room]};
}
// Nueve puntos por los que pasa la imagen.
function mesh({pts}){
 const w=t=>[2*(t-.5)*(t-1),-4*t*(t-1),2*t*(t-.5)];
 return {point:(u,v)=>{const a=w(u),b=w(v);let x=0,y=0;for(let j=0;j<3;j++)for(let i=0;i<3;i++){const k=a[i]*b[j],p=pts[j*3+i];x+=k*p[0];y+=k*p[1]}return [x,y]}};
}
export const shapeOf=(warp,ratio)=>warp.type==='corners'?{point:project(warp.pts)}:warp.type==='fold'?fold(warp,ratio):warp.type==='curve'?curve(warp):mesh(warp);

// Dibuja la imagen deformada en un lienzo de ow x oh. Las coordenadas de salida van de 0 a 1.
export function deform({w,h,data},warp,ow=w,oh=h){
 const {point,light,cuts=[[],[]]}=shapeOf(warp,w/h),out=new Uint8ClampedArray(ow*oh*4);
 const steps=extra=>[...new Set([...Array.from({length:GRID+1},(_,i)=>i/GRID),...extra])].sort((a,b)=>a-b),us=steps(cuts[0]),vs=steps(cuts[1]);
 const rows=vs.map(v=>us.map(u=>{const [x,y]=point(u,v);return [x*ow,y*oh,u*w,v*h]}));
 const tri=(a,b,c,shadeAt)=>{
  const area=(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);if(!area||!Number.isFinite(area))return;
  const x0=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])-.5)),x1=Math.min(ow-1,Math.ceil(Math.max(a[0],b[0],c[0]))),y0=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])-.5)),y1=Math.min(oh-1,Math.ceil(Math.max(a[1],b[1],c[1])));
  for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
   const px=x+.5,py=y+.5,p=((b[0]-px)*(c[1]-py)-(b[1]-py)*(c[0]-px))/area,q=((c[0]-px)*(a[1]-py)-(c[1]-py)*(a[0]-px))/area,r=1-p-q;
   if(p<-1e-6||q<-1e-6||r<-1e-6)continue;
   const sx=clamp(p*a[2]+q*b[2]+r*c[2]-.5,0,w-1),sy=clamp(p*a[3]+q*b[3]+r*c[3]-.5,0,h-1),ix=Math.min(w-1,sx|0),iy=Math.min(h-1,sy|0),fx=sx-ix,fy=sy-iy,jx=ix+1<w?4:0,jy=iy+1<h?w*4:0;
   const i=(iy*w+ix)*4,o=(y*ow+x)*4,k0=(1-fx)*(1-fy)*data[i+3],k1=fx*(1-fy)*data[i+jx+3],k2=(1-fx)*fy*data[i+jy+3],k3=fx*fy*data[i+jx+jy+3],al=k0+k1+k2+k3;
   if(!al){out[o+3]=0;continue}
   const s=shadeAt/al;for(let n=0;n<3;n++)out[o+n]=(data[i+n]*k0+data[i+jx+n]*k1+data[i+jy+n]*k2+data[i+jx+jy+n]*k3)*s;out[o+3]=al;
  }
 };
 for(let j=0;j<vs.length-1;j++)for(let i=0;i<us.length-1;i++){const s=light?light((us[i]+us[i+1])/2,(vs[j]+vs[j+1])/2):1,a=rows[j][i],b=rows[j][i+1],c=rows[j+1][i+1],d=rows[j+1][i];tri(a,b,c,s);tri(a,c,d,s)}
 return {w:ow,h:oh,data:out};
}
export const plain=a=>!a||(!a.light&&!a.contrast&&(a.color??100)===100&&!a.white);
export function process(img,{crop:c,adjust:a,warp},limit){
 if(c?.some(v=>v>0))img=crop(img,c);img=shrink(img,limit);if(!plain(a))img=adjust(img,a);if(!warp)return img;
 // Una imagen pequeña se amplía al deformarla: así sus bordes inclinados no salen escalonados.
 const k=Math.max(1,Math.min(3,Math.sqrt(Math.min(limit,FINE)/(img.w*img.h))));return deform(img,warp,Math.round(img.w*k),Math.round(img.h*k));
}
