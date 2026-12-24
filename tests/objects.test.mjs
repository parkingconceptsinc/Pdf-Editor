import test from 'node:test';
import assert from 'node:assert/strict';
import {toLocal,fromLocal,turnTo,resize,moveLineEnd,cropTo,warpPoint,snap,fromMatrix,center,FLAT} from '../dist/js/objects.mjs';
import {cleanJpeg,assetIds,hexHash} from '../dist/js/assets.mjs';
import {describe,Log,broken} from '../dist/js/log.mjs';
import {newEdits,rotate} from '../dist/js/edits.mjs';
import {encode} from '../dist/engine/compose.mjs';
const close=(a,b,t=1e-6)=>assert.ok(a.every((v,i)=>Math.abs(v-b[i])<t),`${a} / ${b}`),M={type:'image',x:100,y:50,w:80,h:40,angle:30};
test('ida y vuelta entre página y objeto',()=>close(toLocal(M,fromLocal(M,[13,7])),[13,7]));
test('girar mantiene el centro y se detiene en los ángulos rectos',()=>{const r={...M,...turnTo(M,80,40,88)};assert.equal(r.angle,90);close(center(r,80,40),center(M,80,40));assert.equal(turnTo(M,80,40,50,true).angle,45);assert.equal(turnTo(M,80,40,-181).angle,180)});
test('cambiar de tamaño deja fija la esquina contraria, también girado y proporcional',()=>{
 for(const [sx,sy,fixed] of [[1,1,[0,0]],[-1,-1,[80,40]],[1,-1,[0,40]],[-1,0,[80,0]]]){const p=fromLocal(M,[sx<0?-20:110,sy<0?-30:70]),r=resize(M,80,40,sx,sy,p,sx&&sy),n={...M,...r};close(fromLocal(n,[fixed[0]?r.w:0,fixed[1]?r.h:0]),fromLocal(M,fixed));if(sx&&sy)assert.ok(Math.abs(r.w/r.h-2)<1e-9)}
 assert.ok(resize(M,80,40,1,1,fromLocal(M,[-500,-500])).w>0);
});
test('mover un extremo de una línea no mueve el otro',()=>{const l={type:'line',x:10,y:10,w:50,h:0,angle:0};close(fromLocal({...l,...moveLineEnd(l,'a',[30,60])},[moveLineEnd(l,'a',[30,60]).w,0]),[60,10]);const b=moveLineEnd(l,'b',[10,90]);assert.deepEqual([b.x,b.y,b.angle,b.w],[10,10,90,80])});
test('recortar no desplaza lo que queda, también volteado, y se puede deshacer arrastrando',()=>{
 const m={...M,angle:0},r=cropTo(m,80,40,-1,0,[120,0]);assert.deepEqual([r.x,r.w,r.crop],[120,60,[.25,0,0,0]]);const back=cropTo({...m,...r},60,40,-1,0,[0,0]);assert.deepEqual([back.x,back.w,back.crop],[100,80,[0,0,0,0]]);
 const f=cropTo({...m,flipX:true},80,40,-1,0,[120,0]);assert.deepEqual([f.x,f.w,f.crop],[120,60,[0,0,.25,0]]);assert.ok(cropTo(m,80,40,1,1,[-900,-900]).w>7.99);
});
test('un punto de deformación fuera del marco lo amplía sin mover los demás',()=>{const m={...M,warp:{type:'corners',pts:FLAT.corners}},p=fromLocal(m,[-20,-10]),r={...m,...warpPoint(m,80,40,0,p)};close(fromLocal(r,[r.warp.pts[0][0]*r.w,r.warp.pts[0][1]*r.h]),p);close(fromLocal(r,[r.warp.pts[2][0]*r.w,r.warp.pts[2][1]*r.h]),fromLocal(m,[80,40]))});
test('ajusta a bordes y centros cercanos',()=>{const s=snap([97,10,197,60],[[0,306,612,100],[400]],5);assert.deepEqual([s.dx,s.dy,s.lines[0],s.lines[1]],[3,0,100,undefined])});
test('una imagen del PDF, también girada o reflejada, se convierte en un objeto igual',()=>{
 const see=(o,u,v)=>fromLocal(o,[(o.flipX?1-u:u)*o.w,(o.flipY?1-v:v)*o.h]);
 for(const m of [[160,0,0,-120,100,320],[0,100,50,0,20,30],[-160,0,0,-120,300,320],[100,40,30,-75,50,200]]){const o=fromMatrix(m),at=(u,v)=>[m[0]*u+m[2]*(1-v)+m[4],m[1]*u+m[3]*(1-v)+m[5]];for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]])close(see(o,u,v),at(u,v),.6)}
});
const jpeg=()=>encode({w:16,h:8,data:new Uint8ClampedArray(512).fill(200)},false);
const exif=turn=>{const t=[0x49,0x49,42,0,8,0,0,0,1,0,0x12,1,3,0,1,0,0,0,turn,0,0,0,0,0,0,0,...new TextEncoder().encode('GPS 18.4,-66.1')],d=[...new TextEncoder().encode('Exif'),0,0,...t];return [255,0xe1,(d.length+2)>>8,(d.length+2)&255,...d]};
test('un JPEG pierde EXIF, ubicación, comentarios y lo que siga a la imagen, sin recomprimir',()=>{
 const j=jpeg(),tail=[...new TextEncoder().encode('MINIATURA')],dirty=Uint8Array.from([...j.slice(0,2),...exif(6),255,0xfe,0,6,65,66,67,68,...j.slice(2),...tail]),r=cleanJpeg(dirty);assert.deepEqual([r.w,r.h,r.turn,r.comps],[16,8,6,3]);const s=Buffer.from(r.bytes).toString('latin1');for(const x of ['GPS','ABCD','MINIATURA','Exif'])assert.ok(!s.includes(x),x);assert.deepEqual(r.bytes,j);
 assert.equal(cleanJpeg(new Uint8Array([137,80,78,71])),null);assert.equal(cleanJpeg(j.slice(0,40)),null);
});
test('encuentra los archivos que usa un documento',()=>assert.deepEqual([...assetIds({marks:[{asset:'a'},{}],water:[{asset:'b'}],added:[{from:'self'},{from:'c'},{}]})],['a','b','c']));
test('el historial describe sin copiar contenido y detecta alteraciones',async()=>{
 const a=newEdits(3),b={...a,marks:[{id:'1',type:'redact',page:1,quads:[]},{id:'2',type:'text',page:2,text:'SECRETO'}]};assert.equal(describe(a,b),'Añade una censura (página 2). Añade un texto (página 3)');assert.equal(describe(a,rotate(a,[0,2],90)),'Gira 2 páginas');assert.equal(describe(a,a),'');
 const root=await hexHash(new Uint8Array(1)),l=new Log(root);l.add('Uno');l.add('Cambia una nota','k');l.add('Cambia una nota','k');await l.seal();assert.deepEqual(l.items.map(x=>!!x.hash),[true,false]);l.add('Tres');await l.seal(true);assert.equal(l.items.length,3);assert.equal(await broken(root,l.items),-1);
 assert.equal(await broken(root,l.items.map((x,i)=>i===1?{...x,text:'Otra cosa'}:x)),1);assert.equal(await broken(root,l.items.filter((_,i)=>i!==1)),1);
});
