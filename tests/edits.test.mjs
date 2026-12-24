import test from 'node:test';
import assert from 'node:assert/strict';
import {newEdits,changed,History,rotate,removePages} from '../dist/js/edits.mjs';
import {size,toPage,toView} from '../dist/js/geometry.mjs';

test('deshacer y rehacer devuelven cada estado',()=>{
 const h=new History(newEdits(3));
 h.commit(rotate(h.now,[0],90));h.commit(removePages(h.now,[2]));
 assert.deepEqual(h.now.pages,[{src:0,rot:90},{src:1,rot:0}]);
 h.undo();assert.equal(h.now.pages.length,3);
 h.undo();assert.equal(h.now.pages[0].rot,0);assert.equal(h.canUndo,false);
 h.redo();h.redo();assert.equal(h.now.pages.length,2);assert.equal(h.canRedo,false);
});
test('un cambio nuevo descarta lo que se podía rehacer',()=>{
 const h=new History(newEdits(2));h.commit(rotate(h.now,[0],90));h.undo();h.commit(rotate(h.now,[1],90));
 assert.equal(h.canRedo,false);assert.equal(h.now.pages[0].rot,0);
});
test('los cambios seguidos con la misma clave se deshacen juntos',()=>{
 const h=new History(newEdits(1));
 for(const t of ['a','ab','abc'])h.commit({...h.now,notes:{r1:t}},'nota-r1');
 assert.equal(h.now.notes.r1,'abc');h.undo();assert.deepEqual(h.now.notes,{});assert.equal(h.canUndo,false);
});
test('el historial guarda como máximo 200 pasos',()=>{
 const h=new History(newEdits(1));for(let i=0;i<250;i++)h.commit(rotate(h.now,[0],90));
 let n=0;while(h.canUndo){h.undo();n++}assert.equal(n,200);
});
test('siempre queda al menos una página',()=>{
 assert.throws(()=>removePages(newEdits(2),[0,1]),/al menos una página/);
});
test('girar cuatro veces no cuenta como cambio; las notas del informe tampoco',()=>{
 let e=newEdits(2);for(let i=0;i<4;i++)e=rotate(e,[1],90);
 assert.equal(changed(e,2),false);assert.equal(changed({...e,notes:{x:'y'}},2),false);
 assert.equal(changed(rotate(e,[1],-90),2),true);assert.equal(rotate(e,[1],-90).pages[1].rot,270);
 assert.equal(changed(removePages(e,[0]),2),true);
});
test('pantalla y página se convierten sin error en los cuatro giros',()=>{
 const p={w:600,h:800};
 for(const rot of [0,90,180,270])for(const pt of [[0,0],[100,50],[600,800]])assert.deepEqual(toPage(toView(pt,p,rot),p,rot),pt);
 assert.deepEqual(size(p,90),[800,600]);
 assert.deepEqual(toView([0,0],p,90),[800,0]);assert.deepEqual(toView([0,0],p,180),[600,800]);assert.deepEqual(toView([0,0],p,270),[0,600]);
});
