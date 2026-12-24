import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../dist/js/statement.mjs';
import {MupdfEngine} from '../dist/engine/mupdf-engine.mjs';
import * as P from './pdfs.mjs';
const engine=new MupdfEngine();
const read=async(b,f)=>{await engine.open('s',P.blob(b));return S.readStatement(await engine.fields('s'),f)};
test('lee los movimientos y confirma que los saldos cuadran',async()=>{
 const st=await read(P.statement());assert.equal(st.bank,true);assert.equal(st.opening,500);assert.equal(st.closing,1657.25);
 assert.deepEqual(st.rows.map(r=>[r.date,r.description,r.deposit,r.debit,r.balance]),[['2026-12-01','Venta en caja',250,0,750],['2026-12-03','Pago de proveedor',0,80.5,669.5],['2026-12-07','=Transferencia recibida',1000,0,1669.5],['2026-12-15','Comision',0,12.25,1657.25]]);
 const c=S.check(st);assert.deepEqual(c.issues,[]);assert.ok(c.rows.every(r=>r.diff===0));assert.equal(c.total,1657.25);
});
test('señala solo el saldo que no cuadra',async()=>{
 const c=S.check(await read(P.statement({broken:true})));
 assert.deepEqual(c.rows.map(r=>r.diff),[0,0,100,0]);assert.equal(c.issues.length,1);assert.match(c.issues[0],/2026-12-07.*\$1,769\.50.*\$1,669\.50/);
});
test('señala un total del banco que no coincide con los movimientos',()=>{
 const row={key:'0:0',page:0,date:'2026-01-02',description:'x',deposit:10,debit:0,balance:110,amount:null};
 const c=S.check({bank:true,opening:100,closing:115,deposits:10,debits:null,total:null,rows:[row]});assert.equal(c.issues.length,1);assert.match(c.issues[0],/saldo final/i);
});
test('una factura sin saldos suma sus importes y los compara con el total',async()=>{
 const inv=t=>P.build([{lines:[[50,700,'Factura 2026'],[50,660,'Papel'],[300,660,'$10.50'],[50,640,'Tinta'],[300,640,'$20.00'],[50,600,'Total'],[300,600,t]]}]);
 const a=await read(inv('$30.50'));assert.equal(a.bank,false);assert.deepEqual(a.rows.map(r=>r.amount),[10.5,20]);assert.deepEqual(S.check(a).issues,[]);
 assert.match(S.check(await read(inv('$31.00'))).issues[0],/total/i);
});
test('fechas en ambos formatos y fechas imposibles',()=>{
 assert.equal(S.isoDate('03/04/2026',2026,'MDY'),'2026-03-04');assert.equal(S.isoDate('03/04/2026',2026,'DMY'),'2026-04-03');assert.equal(S.isoDate('2 de enero de 2026'),'2026-01-02');assert.equal(S.isoDate('02/30/2026',2026,'MDY'),'');
});
test('importes en formato americano, europeo y negativos',()=>{
 for(const [t,v] of [['$1,234.50',1234.5],['1.234,50',1234.5],['(12.00)',-12],['−3.10',-3.1]])assert.equal(S.amount(t),v);
});
test('el informe lleva las notas y neutraliza fórmulas',async()=>{
 const c=S.check(await read(P.statement()));const rows=S.reportRows('banco.pdf',c,{[c.rows[1].key]:'Falta recibo; "urgente"'});
 const csv=S.csv(rows);assert.ok(csv.startsWith('\ufeff'));assert.match(csv,/"'=Transferencia recibida"/);assert.match(csv,/"Falta recibo; ""urgente"""/);
 const xls=S.xls([['<a>','&'],[1.5,'=1+1']]);assert.match(xls,/&lt;a&gt;/);assert.match(xls,/ss:Type="Number">1.5</);assert.match(xls,/ss:Type="String">=1\+1</);
});
test('el módulo no ofrece ninguna función que cambie un PDF o un importe',()=>{
 assert.deepEqual(Object.keys(S).sort(),['amount','check','csv','isoDate','money','readStatement','reportRows','xls']);
});
