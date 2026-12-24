// PDF sintéticos para las pruebas. Ningún documento real entra en el repositorio.
import * as m from '../dist/vendor/mupdf/mupdf.js';
const bytes=(doc,opt='compress')=>doc.saveToBuffer(opt).asUint8Array().slice();
const esc=s=>s.replace(/[\\()]/g,'\\$&').replace(/[\x80-\xff]/g,c=>'\\'+c.charCodeAt(0).toString(8).padStart(3,'0'));
export const blob=b=>new Blob([b],{type:'application/pdf'});
export function build(pages,{after,save}={}){
 const doc=new m.PDFDocument();const font=doc.addSimpleFont(new m.Font('Helvetica'),'Latin');
 for(const p of pages){
  const {box=[0,0,612,792],rot=0,crop,content='',lines=[]}=typeof p==='string'?{lines:[[72,720,p]]}:p;
  const body=lines.map(([x,y,t,s=12])=>`BT /F1 ${s} Tf 1 0 0 1 ${x} ${y} Tm (${esc(t)}) Tj ET`).join('\n')+'\n'+content;
  const obj=doc.addPage(box,rot,{Font:{F1:font}},body);if(crop)obj.put('CropBox',crop);doc.insertPage(-1,obj);
 }
 after?.(doc,m);return bytes(doc,save);
}
export const simple=(n=1)=>build(Array.from({length:n},(_,i)=>`Pagina ${i+1} de prueba`));
export const protectedPdf=(user,owner,permissions=-1)=>{const d=m.PDFDocument.openDocument(simple(2),'application/pdf');return bytes(d,`encrypt=aes-256${user?',user-password='+user:''},owner-password=${owner},permissions=${permissions}`)};
export const signed=()=>build(['Contrato firmado'],{after(doc){
 const sig=doc.addObject({Type:'Sig',Filter:'Adobe.PPKLite',SubFilter:'adbe.pkcs7.detached'});
 const f=doc.addObject({Type:'Annot',Subtype:'Widget',FT:'Sig',T:doc.newString('Firma1'),Rect:[0,0,0,0],V:sig});
 doc.getTrailer().get('Root').put('AcroForm',{Fields:[f],SigFlags:3});
}});
export const unicodeFont=t=>build([''],{after(doc){
 const f=doc.addFont(new m.Font('Helvetica')),font=new m.Font('Helvetica');
 const hex=[...t].map(c=>font.encodeCharacter(c.codePointAt(0)).toString(16).padStart(4,'0')).join('');
 const p=doc.findPage(0);p.get('Resources').put('Font',{F1:f});p.put('Contents',doc.addStream(`BT /F1 14 Tf 72 700 Td <${hex}> Tj ET`,{}));
}});
const cash=n=>n.toLocaleString('en-US',{minimumFractionDigits:2});
// Statement inventado con las mismas columnas que reconoce la lectura.
export function statement({broken=false}={}){
 const rows=[['12/01','Venta en caja',250,0],['12/03','Pago de proveedor',0,80.5],['12/07','=Transferencia recibida',1000,0],['12/15','Comision',0,12.25]];
 const L=[[50,740,'Banco de Ejemplo'],[50,722,'Periodo 2026'],[50,700,'Saldo inicial al 12/01'],[300,700,'$500.00'],[50,684,'Depósitos/Adiciones '],[300,684,'1,250.00'],[50,668,'Retiros/Deducciones '],[300,668,'-92.75'],[50,652,'Saldo final al 12/31'],[300,652,'$1,657.25'],[50,620,'Fecha'],[130,620,'Descripción'],[360,620,'Depósitos/'],[440,620,'Retiros/'],[520,620,'Saldo']];
 let bal=500,y=596;
 rows.forEach(([d,t,dep,deb],i)=>{bal=Math.round((bal+dep-deb)*100)/100;L.push([50,y,d],[130,y,t]);if(dep)L.push([360,y,cash(dep)]);if(deb)L.push([440,y,cash(deb)]);L.push([520,y,cash(broken&&i===2?bal+100:bal)]);y-=18});
 L.push([50,y,'Totales'],[360,y,'1,250.00'],[440,y,'92.75']);
 return build([{lines:L.map(l=>[...l,10])}]);
}
export {m as mupdf};
