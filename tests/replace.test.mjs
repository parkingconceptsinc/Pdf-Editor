import test from 'node:test';
import assert from 'node:assert/strict';
import {replaceInContent} from '../dist/engine/text-replace.mjs';
const ok={can:()=>true},run=(s,from,to,cs=true,font=()=>ok)=>replaceInContent(s,font,{from,to,caseSensitive:cs});
test('reemplaza en Tj, en hexadecimal y sin distinguir mayúsculas',()=>{
 assert.deepEqual(run('BT /F1 9 Tf (Hola mundo) Tj ET','mundo','equipo'),{source:'BT /F1 9 Tf (Hola equipo) Tj ET',exact:1});
 assert.equal(run('BT /F1 9 Tf <486F6C61> Tj ET','Hola','Ey').source,'BT /F1 9 Tf (Ey) Tj ET');
 assert.equal(run('BT /F1 9 Tf (HOLA hola) Tj ET','hola','x',false).exact,2);
});
test('reemplaza un texto repartido en un TJ y conserva el resto del ajuste',()=>{
 assert.equal(run('BT /F1 9 Tf [(Ho)20(la)-30( mu)5(ndo)] TJ ET','Hola','Buen').source,'BT /F1 9 Tf [(Buen)-30( mu)5(ndo)] TJ ET');
});
test('escapa paréntesis y acentos',()=>{
 assert.equal(run('BT /F1 9 Tf (a \\(b\\) c) Tj ET','(b)','(ñ)').source,'BT /F1 9 Tf (a \\(\\361\\) c) Tj ET');
});
test('no toca imágenes incrustadas, comentarios ni fuentes incompatibles',()=>{
 const s='q BI /W 1 ID (Hola) Tj xx EI Q % (Hola) Tj\nBT /F2 9 Tf (Hola) Tj ET';
 assert.deepEqual(run(s,'Hola','x',true,n=>n==='F1'?ok:null),{source:s,exact:0});
});
test('no reemplaza si la fuente no incluye los caracteres nuevos',()=>{
 const s='BT /F1 9 Tf (Hola) Tj ET';assert.deepEqual(run(s,'Hola','Hz',true,()=>({can:b=>b!==122})),{source:s,exact:0});
});
