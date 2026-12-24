import test from 'node:test';
import assert from 'node:assert/strict';
import {writeFileSync,mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import jsQR from 'jsqr';
import {crop,shrink,adjust,deform,project,process,shapeOf} from '../dist/engine/warp.mjs';
import {qr} from '../dist/engine/qr.mjs';
import {zip,crc32,unique} from '../dist/js/zip.mjs';
const {platform}=globalThis.process;
const make=(w,h,f)=>{const data=new Uint8ClampedArray(w*h*4);for(let y=0;y<h;y++)for(let x=0;x<w;x++)data.set(f(x,y),(y*w+x)*4);return {w,h,data}};
const px=(i,x,y)=>[...i.data.slice((Math.floor(y)*i.w+Math.floor(x))*4,(Math.floor(y)*i.w+Math.floor(x))*4+4)];
const quad=make(200,100,(x,y)=>x<100?(y<50?[255,0,0,255]:[0,255,0,255]):(y<50?[0,0,255,255]:[255,255,0,255]));
const UNIT=[[0,0],[1,0],[1,1],[0,1]];
test('recorta y reduce conservando el contenido',()=>{const c=crop(quad,[.5,0,0,.5]);assert.deepEqual([c.w,c.h],[100,50]);assert.deepEqual(px(c,50,20),[0,0,255,255]);const s=shrink(quad,1250);assert.deepEqual([s.w,s.h],[50,25]);assert.deepEqual(px(s,10,5),[255,0,0,255])});
test('la proyección pasa por las cuatro esquinas',()=>{const q=[[.1,.2],[.9,0],[1,1],[0,.8]],f=project(q);[[0,0],[1,0],[1,1],[0,1]].forEach(([u,v],i)=>f(u,v).forEach((n,k)=>assert.ok(Math.abs(n-q[i][k])<1e-9)))});
test('sin deformar, la imagen no cambia',()=>{const o=deform(quad,{type:'corners',pts:UNIT});for(const [x,y] of [[5,5],[150,20],[30,80],[199,99],[0,0]])assert.deepEqual(px(o,x,y),px(quad,x,y));assert.ok(o.data.every((v,i)=>i%4!==3||v===255),'sin huecos')});
test('la perspectiva deja transparente lo que queda fuera',()=>{const o=deform(quad,{type:'corners',pts:[[.25,0],[.75,0],[1,1],[0,1]]});assert.equal(px(o,5,5)[3],0);assert.equal(px(o,100,50)[3],255);assert.equal(px(o,3,98)[3],255)});
test('el doblado oscurece un lado, no deja grietas y mantiene el pliegue en su sitio',()=>{
 const white=make(200,100,()=>[255,255,255,255]);
 for(const axis of ['v','h'])for(const amount of [60,-60]){const o=deform(white,{type:'fold',axis,at:.5,amount,shade:100}),a=axis==='v'?px(o,60,50):px(o,100,25),b=axis==='v'?px(o,140,50):px(o,100,75);assert.equal(a[3],255);assert.equal(b[3],255);assert.ok(Math.abs(a[0]-b[0])>30,`${axis} ${amount}: ${a} ${b}`);
  let holes=0;const [N,M]=axis==='v'?[200,100]:[100,200];for(let i=0;i<N;i++){let seen=false,gone=false;for(let k=0;k<M;k++){const on=(axis==='v'?px(o,i,k):px(o,k,i))[3]>0;if(on&&gone)holes++;if(on)seen=true;else if(seen)gone=true}}assert.equal(holes,0,`${axis} ${amount}`)}
 const flat=deform(quad,{type:'fold',axis:'v',at:.3,amount:0,shade:100});assert.deepEqual(px(flat,150,20),[0,0,255,255]);
});
test('curva y malla pasan por sus puntos',()=>{
 const c=shapeOf({type:'curve',axis:'v',amount:100},2).point;assert.ok(Math.abs(c(.5,0)[1]-.35)<1e-9);assert.equal(c(0,0)[1],0);
 const pts=[[0,0],[.5,.2],[1,0],[0,.5],[.6,.6],[1,.5],[0,1],[.5,1],[1,1]],m=shapeOf({type:'mesh',pts},1).point;pts.forEach((p,i)=>m(i%3/2,Math.floor(i/3)/2).forEach((n,k)=>assert.ok(Math.abs(n-p[k])<1e-9)));
});
test('ajustes: grises, brillo y fondo blanco transparente',()=>{
 const g=adjust(quad,{color:0});const p=px(g,10,10);assert.ok(p[0]===p[1]&&p[1]===p[2]);assert.equal(px(adjust(quad,{light:100}),10,10)[1],128);
 const sign=make(10,10,x=>x<5?[255,255,255,255]:[20,20,90,255]),o=adjust(sign,{white:40});assert.equal(px(o,2,2)[3],0);assert.deepEqual(px(o,7,2),[20,20,90,255]);
});
test('todo junto respeta el límite de píxeles',()=>{const o=process(make(400,400,()=>[9,9,9,255]),{crop:[.1,.1,.1,.1],warp:{type:'fold',axis:'v',at:.5,amount:30,shade:50}},10000);assert.ok(o.w*o.h<=10000)});
test('los códigos QR se leen: textos cortos, largos y con acentos',()=>{
 for(const t of ['A','https://ejemplo.test/copia/000123','Copia n.º 7 — señor Núñez, edición única',...[30,60,100,150,200,260,330,420,520,650].map(n=>'x7Ñ '.repeat(n).slice(0,Math.floor(n*.8)))]){
  const m=qr(t),k=4,q=4,n=(m.length+2*q)*k,d=new Uint8ClampedArray(n*n*4).fill(255);m.forEach((r,y)=>r.forEach((on,x)=>{if(on)for(let b=0;b<k;b++)for(let a=0;a<k;a++){const o=(((y+q)*k+b)*n+(x+q)*k+a)*4;d[o]=d[o+1]=d[o+2]=0}}));
  assert.equal(jsQR(d,n,n)?.data,t,`${t.length} caracteres, ${m.length} módulos`);
 }
 assert.throws(()=>qr('x'.repeat(5000)),/demasiado largo/);
});
test('el ZIP lo abre una herramienta ajena y conserva nombres y contenido',async()=>{
 assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);assert.deepEqual(unique(['a.pdf','A.pdf','b','b']),['a.pdf','A (2).pdf','b','b (2)']);
 const dir=mkdtempSync(join(tmpdir(),'rugal-zip-')),data=new TextEncoder().encode('contenido ñ');
 try{writeFileSync(join(dir,'p.zip'),new Uint8Array(await zip([{name:'Año 1.pdf',data},{name:'Año 1.pdf',data:new Uint8Array(0)}]).arrayBuffer()));
  // tar de Windows (bsdtar) lee ZIP; el tar de Git no.
  execFileSync(platform==='win32'?join(globalThis.process.env.SystemRoot,'System32','tar.exe'):'unzip',platform==='win32'?['-xf','p.zip']:['-q','p.zip'],{cwd:dir});assert.equal(readFileSync(join(dir,'Año 1.pdf'),'utf8'),'contenido ñ');assert.equal(readFileSync(join(dir,'Año 1 (2).pdf')).length,0)}
 finally{rmSync(dir,{recursive:true})}
});
