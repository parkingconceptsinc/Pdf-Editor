import test from 'node:test';
import assert from 'node:assert/strict';
let made=[],script;
globalThis.Worker=class{constructor(){made.push(this);this.log=[]}terminate(){this.dead=true}postMessage({id,method,args}){this.log.push(method);queueMicrotask(()=>{if(this.dead)return;const r=script(this,method,args);this.onmessage({data:r.error?{id,error:r.error,fatal:r.error.code==='crash'}:{id,value:r.value}})})}};
const {Engine,RenderQueue}=await import('../dist/js/engines.mjs');
test('si el motor se queda sin memoria, se reinicia, reabre el documento y repite',async()=>{
 made=[];script=(w,m)=>m==='render'&&w===made[0]?{error:{message:'OOM',code:'crash'}}:{value:m};
 const e=new Engine('x');await e.open('a','blob');assert.equal(await e.call('render','a'),'render');assert.equal(made.length,2);assert.ok(made[0].dead);assert.deepEqual(made[1].log,['open','render']);
});
test('si vuelve a fallar, avisa en lugar de insistir',async()=>{
 made=[];script=(w,m)=>m==='open'?{value:1}:{error:{message:'OOM',code:'crash'}};const e=new Engine('x');await e.open('a','blob');await assert.rejects(e.call('render','a'),{code:'crash'});assert.equal(made.length,2);
});
test('si no se puede cargar el motor, lo dice y no culpa a la memoria',async()=>{
 made=[];script=w=>{w.onerror({preventDefault(){}});return{value:1}};await assert.rejects(new Engine('x').open('a','blob'),{code:'broken'});
});
test('un error normal no reinicia nada',async()=>{
 made=[];script=()=>({error:{message:'no',code:'permission'}});await assert.rejects(new Engine('x').call('export','a'),{code:'permission'});assert.equal(made.length,1);
});
test('dibuja primero lo visible y descarta lo sustituido',async()=>{
 const q=new RenderQueue(),log=[],job=n=>async()=>{log.push(n);return n};
 const all=[q.request('a',5,job('a')),q.request('t',1000,job('t')),q.request('v',1,job('v1')),q.request('v',0,job('v2'))];
 assert.deepEqual(await Promise.all(all),['a','t',null,'v2']);assert.deepEqual(log,['a','v2','t']);
});
