// Gráficos fractales para marcas de agua. La misma semilla da siempre el mismo dibujo.
import {qr} from './qr.mjs';
export const STYLES=[['julia','Espiral'],['frost','Escarcha'],['koch','Copo'],['circles','Círculos']];
const QUIET=4,PLATE=.42,TAU=Math.PI*2;
export function random(seed){
 let a=2166136261;for(const c of String(seed))a=Math.imul(a^c.codePointAt(0),16777619);
 return ()=>{a=a+0x6d2b79f5|0;let t=Math.imul(a^a>>>15,1|a);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296};
}
const parse=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)),blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t),step=(a,b,v)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
// El código siempre es oscuro, aunque el color elegido sea claro.
const dark=c=>{const l=c[0]*.299+c[1]*.587+c[2]*.114;return l>70?c.map(v=>v*70/l):c};

// {style, seed, color, color2, code: texto del código central, n: lado en píxeles} -> {w,h,data}
export function fractal({style='julia',seed='',color='#7a1b36',color2='#c08a2b',code,n=1200}){
 const d=new Uint8ClampedArray(n*n*4),R=random(style+seed),A=parse(color),B=parse(color2);
 ({julia,frost,koch,circles}[style]??julia)(d,n,R,A,B);
 if(code)center(d,n,qr(code),dark(A));
 return {w:n,h:n,data:d};
}
function dot(d,n,x,y,c,a){
 const o=(y*n+x)*4,b=d[o+3]/255,t=a+b*(1-a);if(t<=0)return;
 for(let k=0;k<3;k++)d[o+k]=(c[k]*a+d[o+k]*b*(1-a))/t;d[o+3]=t*255;
}
const span=(v,n)=>Math.max(0,Math.min(n-1,v));
function line(d,n,x0,y0,x1,y1,w,c,a=1){
 const dx=x1-x0,dy=y1-y0,l=dx*dx+dy*dy||1,p=w/2+1;
 for(let y=span(Math.floor(Math.min(y0,y1)-p),n),ye=span(Math.ceil(Math.max(y0,y1)+p),n);y<=ye;y++)for(let x=span(Math.floor(Math.min(x0,x1)-p),n),xe=span(Math.ceil(Math.max(x0,x1)+p),n);x<=xe;x++){
  const t=Math.max(0,Math.min(1,((x-x0)*dx+(y-y0)*dy)/l)),k=w/2+.5-Math.hypot(x-x0-t*dx,y-y0-t*dy);if(k>0)dot(d,n,x,y,c,Math.min(1,k)*a);
 }
}
function ring(d,n,cx,cy,r,w,c,fill){
 for(let y=span(Math.floor(cy-r-1),n),ye=span(Math.ceil(cy+r+1),n);y<=ye;y++)for(let x=span(Math.floor(cx-r-1),n),xe=span(Math.ceil(cx+r+1),n);x<=xe;x++){
  const q=Math.hypot(x-cx,y-cy),edge=Math.max(0,Math.min(1,w/2+.5-Math.abs(q-r+w/2))),a=Math.max(edge,q<r-w/2?fill:0);if(a>0)dot(d,n,x,y,c,a);
 }
}

// Conjunto de Julia. Es simétrico respecto al centro: basta calcular la mitad.
const SPIRALS=[[-.8,.156],[-.4,.6],[-.7018,-.3842],[-.835,-.2321],[-.7269,.1889],[-.54,.54],[.285,.01],[-.162,1.04],[-.79,.15],[.3,-.01],[-.1,.651],[-.75,.11]];
function julia(d,n,R,A,B){
 const [a,b]=SPIRALS[Math.floor(R()*SPIRALS.length)],cr=a+(R()-.5)*.008,ci=(R()<.5?-1:1)*(b+(R()-.5)*.008),turn=R()*TAU,zoom=1.36+R()*.12,cos=Math.cos(turn)*zoom,sin=Math.sin(turn)*zoom,freq=.32+R()*.3,phase=R()*TAU,MAX=110;
 for(let i=0,all=n*n;i<all/2;i++){
  const u=((i%n)+.5)/n*2-1,v=((i/n|0)+.5)/n*2-1,r=Math.hypot(u,v);if(r>1)continue;
  let x=u*cos-v*sin,y=u*sin+v*cos,k=0,xx=x*x,yy=y*y;while(k<MAX&&xx+yy<64){y=2*x*y+ci;x=xx-yy+cr;xx=x*x;yy=y*y;k++}
  const m=k<MAX?k+1-Math.log2(Math.log2(xx+yy)/2):MAX,t=.5+.5*Math.sin(m*freq+phase),alpha=step(2.500,13,m)*(k<MAX?.55+.45*t:1)*(1-step(.86,1,r));if(alpha<.02)continue;
  // Menos niveles: el dibujo se ve igual y el PDF pesa bastante menos.
  const c=blend(A,B,Math.round((k<MAX?t:0)*15)/15),al=Math.round(alpha*20)/20*255;
  for(const o of [i*4,(all-1-i)*4]){d[o]=c[0];d[o+1]=c[1];d[o+2]=c[2];d[o+3]=al}
 }
}
// Cristal de hielo: cada rama repite la forma del brazo entero.
function frost(d,n,R,A,B){
 const arms=[6,6,8,5,12][Math.floor(R()*5)],open=(38+R()*34)*Math.PI/180,steps=[5+Math.floor(R()*3),3+Math.floor(R()*3),2+Math.floor(R()*2)],len=[.34+R()*.16,.36+R()*.14,.4],taper=.45+R()*.5,list=[],half=n/2;
 const grow=(x,y,a,l,level)=>{
  list.push([x,y,x+Math.cos(a)*l,y+Math.sin(a)*l,level]);if(level>2)return;
  for(let i=1;i<=steps[level];i++){const t=i/(steps[level]+.6),s=l*len[level]*(1-t*taper);if(s*half<2)continue;for(const side of [-1,1])grow(x+Math.cos(a)*l*t,y+Math.sin(a)*l*t,a+side*open,s,level+1)}
 };
 const from=-Math.PI/2;for(let i=0;i<arms;i++)grow(0,0,from+i*TAU/arms,.88,0);
 const wide=[.0085,.0055,.0036,.0026];for(const [x0,y0,x1,y1,l] of list.reverse())line(d,n,half+x0*half,half+y0*half,half+x1*half,half+y1*half,Math.max(1.1,wide[l]*n),blend(A,B,l/3));
}
// Copos de Koch encajados, como el fondo de seguridad de un billete.
function koch(d,n,R,A,B){
 const sides=3+Math.floor(R()*4),bump=(R()<.5?1:-1)*(.2+R()*.13),rings=11+Math.floor(R()*6),twist=(R()-.5)*.24+(R()<.4?Math.PI/sides:0),half=n/2,peak=1+Math.max(0,bump)*.75;
 for(let k=0;k<rings;k++){
  const r=(.97/peak)*(1-k/(rings+1)),turn=-Math.PI/2+k*twist,order=r>.55?4:r>.25?3:2,c=blend(A,B,.5-.5*Math.cos(k/rings*TAU));
  let p=Array.from({length:sides},(_,i)=>[Math.cos(turn-i*TAU/sides)*r,Math.sin(turn-i*TAU/sides)*r]);
  for(let o=0;o<(sides>4?Math.min(3,order):order);o++)p=p.flatMap((a,i)=>{const b=p[(i+1)%p.length],dx=b[0]-a[0],dy=b[1]-a[1];return [a,[a[0]+dx/3,a[1]+dy/3],[a[0]+dx/2-dy*bump,a[1]+dy/2+dx*bump],[a[0]+dx*2/3,a[1]+dy*2/3]]});
  p.forEach((a,i)=>{const b=p[(i+1)%p.length];line(d,n,half+a[0]*half,half+a[1]*half,half+b[0]*half,half+b[1]*half,Math.max(1,n*.0026),c)});
 }
}
// Círculos de Apolonio: en cada hueco entre tres círculos cabe siempre otro.
function circles(d,n,R,A,B){
 const a=.36+R()*.14,b=1-a,turn=R()*TAU,k1=-1,k2=1/a,k3=1/b,k4=k1+k2+k3+2*Math.sqrt(Math.max(0,k1*k2+k2*k3+k3*k1));
 const r4=1/k4,x2=-(1-a),x3=1-b,da=1-r4,db=a+r4,x4=(da*da-db*db+x2*x2)/(2*x2),y4=Math.sqrt(Math.max(0,da*da-x4*x4)),seen=[],limit=n/3.2;
 const first=[[k1,0,0],[k2,x2*k2,0],[k3,x3*k3,0],[k4,x4*k4,y4*k4]],under=[k4-4*Math.sqrt(Math.max(0,k1*k2+k2*k3+k3*k1)),0,0];
 const add=(q,level)=>{seen.push([...q,level])},walk=(q,last,level)=>{if(level>13)return;for(let i=0;i<4;i++){if(i===last)continue;const o=q.filter((_,j)=>j!==i),c=[0,1,2].map(j=>2*(o[0][j]+o[1][j]+o[2][j])-q[i][j]);if(c[0]<=0||c[0]>limit)continue;add(c,level);walk(q.map((v,j)=>j===i?c:v),i,level+1)}};
 first.forEach(q=>add(q,0));walk(first,-1,1);
 const cos=Math.cos(turn),sin=Math.sin(turn),half=n/2,scale=half*.98;
 for(const [k,kx,ky,level] of seen){const x=kx/k,y=ky/k,r=Math.abs(1/k)*scale,t=k<0?0:.5-.5*Math.cos(level*1.15);ring(d,n,half+(x*cos-y*sin)*scale,half+(x*sin+y*cos)*scale,r,Math.max(1.1,Math.min(n*.006,r*.16)),blend(A,B,t),k<0?0:level%2?.5:.16)}
}
function center(d,n,m,c){
 const all=m.length+QUIET*2,px=Math.max(2,Math.floor(n*PLATE/all)),side=px*all,at=(n-side)/2|0,soft=px*2;
 for(let y=0;y<side;y++)for(let x=0;x<side;x++){
  const ex=Math.max(0,soft-Math.min(x,side-1-x)),ey=Math.max(0,soft-Math.min(y,side-1-y)),o=((at+y)*n+at+x)*4;if(Math.hypot(ex,ey)>soft)continue;
  const on=m[(y/px|0)-QUIET]?.[(x/px|0)-QUIET];d[o]=on?c[0]:255;d[o+1]=on?c[1]:255;d[o+2]=on?c[2]:255;d[o+3]=255;
 }
}
