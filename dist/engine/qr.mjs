// Código QR en modo byte con corrección media (15 %). Versiones 1 a 20.
const ECC=[0,10,16,26,18,24,16,18,22,22,26,30,22,22,24,24,28,28,26,26,26],BLOCKS=[0,1,1,1,2,2,4,4,4,5,5,5,8,9,9,10,10,11,13,14,16];
const EXP=new Uint8Array(512),LOG=new Uint8Array(256);{let x=1;for(let i=0;i<255;i++){EXP[i]=EXP[i+255]=x;LOG[x]=i;x<<=1;if(x&256)x^=285}}
const mul=(a,b)=>a&&b?EXP[LOG[a]+LOG[b]]:0;
const aligns=v=>{if(v===1)return [];const n=(v/7|0)+2,last=v*4+10,step=Math.ceil((last-6)/(n*2-2))*2,out=[6];for(let p=last;out.length<n;p-=step)out.splice(1,0,p);return out};
const raw=v=>{let n=(16*v+128)*v+64;if(v>1){const a=(v/7|0)+2;n-=(25*a-10)*a-55;if(v>6)n-=36}return n>>3};
function remainder(data,n){
 const gen=new Uint8Array(n);gen[n-1]=1;let r=1;for(let i=0;i<n;i++){for(let j=0;j<n;j++){gen[j]=mul(gen[j],r);if(j+1<n)gen[j]^=gen[j+1]}r=mul(r,2)}
 const out=new Uint8Array(n);for(const b of data){const f=b^out[0];out.copyWithin(0,1);out[n-1]=0;for(let i=0;i<n;i++)out[i]^=mul(gen[i],f)}return out;
}
// Devuelve una matriz de booleanos: true es un módulo oscuro.
export function qr(text){
 const bytes=new TextEncoder().encode(text);let v=1;
 const room=v=>raw(v)-ECC[v]*BLOCKS[v],need=v=>4+(v<10?8:16)+bytes.length*8;while(v<=20&&need(v)>room(v)*8)v++;
 if(v>20)throw Object.assign(Error('El texto es demasiado largo para un código QR.'),{code:'qr'});
 const bits=[],put=(x,n)=>{for(let i=n-1;i>=0;i--)bits.push(x>>>i&1)};put(4,4);put(bytes.length,v<10?8:16);for(const b of bytes)put(b,8);
 const cap=room(v)*8;put(0,Math.min(4,cap-bits.length));while(bits.length%8)bits.push(0);for(let p=236;bits.length<cap;p^=253)put(p,8);
 const data=Uint8Array.from({length:cap/8},(_,i)=>bits.slice(i*8,i*8+8).reduce((a,b)=>a<<1|b,0));
 const nb=BLOCKS[v],ne=ECC[v],total=raw(v),short=nb-total%nb,len=(total/nb|0)-ne,blocks=[];
 for(let i=0,k=0;i<nb;i++){const d=data.slice(k,k+=len+(i<short?0:1));blocks.push([d,remainder(d,ne)])}
 const code=[];for(let i=0;i<=len;i++)for(const [d] of blocks)if(i<d.length)code.push(d[i]);for(let i=0;i<ne;i++)for(const [,e] of blocks)code.push(e[i]);
 const n=v*4+17,m=Array.from({length:n},()=>Array(n).fill(false)),fixed=Array.from({length:n},()=>Array(n).fill(false));
 const set=(x,y,on)=>{if(x>=0&&y>=0&&x<n&&y<n){m[y][x]=on;fixed[y][x]=true}};
 for(let i=0;i<n;i++){set(6,i,i%2===0);set(i,6,i%2===0)}
 for(const [cx,cy] of [[3,3],[n-4,3],[3,n-4]])for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){const d=Math.max(Math.abs(x),Math.abs(y));set(cx+x,cy+y,d!==2&&d!==4)}
 const al=aligns(v);al.forEach((x,i)=>al.forEach((y,j)=>{if((i===0&&j===0)||(i===0&&j===al.length-1)||(i===al.length-1&&j===0))return;for(let b=-2;b<=2;b++)for(let a=-2;a<=2;a++)set(x+a,y+b,Math.max(Math.abs(a),Math.abs(b))!==1)}));
 const format=mask=>{let r=mask;for(let i=0;i<10;i++)r=r<<1^(r>>9)*0x537;const f=(mask<<10|r)^0x5412,b=i=>(f>>i&1)===1;
  for(let i=0;i<6;i++)set(8,i,b(i));set(8,7,b(6));set(8,8,b(7));set(7,8,b(8));for(let i=9;i<15;i++)set(14-i,8,b(i));for(let i=0;i<8;i++)set(n-1-i,8,b(i));for(let i=8;i<15;i++)set(8,n-15+i,b(i));set(8,n-8,true)};
 format(0);
 if(v>6){let r=v;for(let i=0;i<12;i++)r=r<<1^(r>>11)*0x1f25;const f=v<<12|r;for(let i=0;i<18;i++){const on=(f>>i&1)===1,a=n-11+i%3,b=i/3|0;set(a,b,on);set(b,a,on)}}
 let i=0;for(let right=n-1;right>=1;right-=2){if(right===6)right=5;for(let k=0;k<n;k++)for(let j=0;j<2;j++){const x=right-j,y=(right+1&2)===0?n-1-k:k;if(!fixed[y][x]&&i<code.length*8){m[y][x]=(code[i>>3]>>7-(i&7)&1)===1;i++}}}
 const masks=[(x,y)=>(x+y)%2,(x,y)=>y%2,x=>x%3,(x,y)=>(x+y)%3,(x,y)=>((x/3|0)+(y/2|0))%2,(x,y)=>x*y%2+x*y%3,(x,y)=>(x*y%2+x*y%3)%2,(x,y)=>((x+y)%2+x*y%3)%2];
 const flip=k=>{for(let y=0;y<n;y++)for(let x=0;x<n;x++)if(!fixed[y][x]&&masks[k](x,y)===0)m[y][x]=!m[y][x]};
 const score=()=>{let s=0,dark=0;for(const by of [(a,b)=>m[a][b],(a,b)=>m[b][a]])for(let a=0;a<n;a++){let run=0,last=null,line='';for(let b=0;b<n;b++){const c=by(a,b);line+=+c;if(c===last){run++;if(run===5)s+=3;else if(run>5)s++}else{run=1;last=c}}for(let p=line.indexOf('1011101');p>=0;p=line.indexOf('1011101',p+1))if(/^0{4}/.test(line.slice(p+7))||/0{4}$/.test(line.slice(0,p)))s+=40}
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){dark+=m[y][x];if(x+1<n&&y+1<n&&m[y][x]===m[y][x+1]&&m[y][x]===m[y+1][x]&&m[y][x]===m[y+1][x+1])s+=3}return s+Math.floor(Math.abs(dark*20/(n*n)-10))*10};
 let best=0,low=Infinity;for(let k=0;k<8;k++){format(k);flip(k);const s=score();if(s<low){low=s;best=k}flip(k)}
 format(best);flip(best);return m;
}
