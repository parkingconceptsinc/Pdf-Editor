// Conciliación: lee movimientos, comprueba saldos y prepara un informe aparte.
// Este módulo solo lee. El PDF del banco nunca se modifica.
const MONTHS=['enero','febrero','marzo','abril','mayo','junio','julio','agosto','septiembre','octubre','noviembre','diciembre'];
const cents=n=>Math.round((n+Number.EPSILON)*100)/100;
export const money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n);
export function amount(s){
 let v=s.trim().replace(/[$€£\s]/g,'').replace('−','-');const neg=/^-?\(.*\)$/.test(v);v=v.replace(/[()]/g,'');
 v=/,\d{2}$/.test(v)?v.replace(/\./g,'').replace(',','.'):v.replace(/,/g,'');const n=Number(v);return Number.isFinite(n)?(neg?-Math.abs(n):n):NaN;
}
const isMoney=s=>/^[-−]?\s*[$€£]?\s*[-−]?\(?\s*[$€£]?\d[\d.,]*[.,]\d{2}\)?$/.test(s);
export function isoDate(s,year=new Date().getFullYear(),format='MDY'){
 let m,y,mo,d;
 if((m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)))[,y,mo,d]=m;
 else if((m=s.match(/^(\d{1,2}) de (\p{L}+) de (\d{4})$/iu))){d=m[1];mo=MONTHS.indexOf(m[2].toLowerCase())+1;y=m[3]}
 else if((m=s.match(/^(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2}|\d{4}))?$/))){[mo,d]=format==='MDY'?[m[1],m[2]]:[m[2],m[1]];y=m[3]?(m[3].length===2?'20'+m[3]:m[3]):year}
 else return '';
 const t=new Date(Date.UTC(+y,+mo-1,+d));return t.getUTCFullYear()===+y&&t.getUTCMonth()===+mo-1&&t.getUTCDate()===+d?t.toISOString().slice(0,10):'';
}
function lines(fields){
 const out=[];
 for(const f of [...fields].sort((a,b)=>a.baseline-b.baseline||a.x-b.x)){let l=out.find(l=>Math.abs(l.y-f.baseline)<1.8);if(!l)out.push(l={y:f.baseline,f:[]});l.f.push(f)}
 for(const l of out)l.f.sort((a,b)=>a.x-b.x);return out;
}
const DEPOSITS=/^(Depósitos|Deposits)\/?$/i,DEBITS=/^(Retiros|Withdrawals)\/?$/i,BALANCE=/^(Saldo|Balance)$/i;

export function readStatement(pages,format='MDY'){
 const all=pages.flatMap(p=>p.fields),year=+(all.map(f=>f.text).join(' ').match(/\b20\d{2}\b/)?.[0]??new Date().getFullYear());
 const st={bank:false,opening:null,closing:null,deposits:null,debits:null,total:null,rows:[]};
 let cols=null;
 for(const p of pages){const dep=p.fields.find(f=>DEPOSITS.test(f.text)),deb=p.fields.find(f=>DEBITS.test(f.text)),bal=dep&&p.fields.find(f=>BALANCE.test(f.text)&&Math.abs(f.baseline-dep.baseline)<5);if(dep&&deb&&bal){cols={dep:dep.x,deb:deb.x,bal:bal.x};break}}
 st.bank=!!cols;
 const add=(page,row)=>st.rows.push({key:`${page}:${st.rows.length}`,page,date:'',description:'',deposit:0,debit:0,balance:null,amount:null,...row});
 for(const p of pages){
  const ls=lines(p.fields),nums=l=>l.f.filter(f=>isMoney(f.text));
  if(cols){
   for(const l of ls)for(const [key,re] of [['opening',/^(Saldo inicial al|Beginning balance)/i],['deposits',/^(Depósitos\/Adiciones|Deposits\/Additions)$/i],['debits',/^(Retiros\/Deducciones|Withdrawals\/Subtractions)$/i],['closing',/^(Saldo final al|Ending balance)/i]]){
    const label=l.f.find(f=>re.test(f.text)),v=label&&nums(l).find(f=>f.x>label.x+label.width);if(v&&st[key]===null)st[key]=key==='debits'?Math.abs(amount(v.text)):amount(v.text);
   }
   const head=p.fields.find(f=>DEPOSITS.test(f.text));if(!head)continue;
   const a=(cols.dep+cols.deb)/2,b=(cols.deb+cols.bal)/2;let open=false;
   for(const l of ls){
    if(l.y<head.baseline+8)continue;
    if(l.f.some(f=>/^(Totales|Totals)$/i.test(f.text)))break;
    const day=l.f.find(f=>f.x<p.width*.19&&/^\d{1,2}\/\d{1,2}(\/\d{2,4})?$/.test(f.text)),n=nums(l).filter(f=>f.x>cols.dep-60);
    const words=l.f.filter(f=>f!==day&&f.x>p.width*.19&&f.x<cols.dep-20&&!n.includes(f)).map(f=>f.text).join(' ');
    if(day&&n.length){const pick=t=>{const f=n.find(t);return f?amount(f.text):null};add(p.index,{date:isoDate(day.text,year,format),description:words,deposit:pick(f=>f.x<a)??0,debit:Math.abs(pick(f=>f.x>=a&&f.x<b)??0),balance:pick(f=>f.x>=b)});open=true}
    else if(open&&words&&!n.length)st.rows.at(-1).description+=' '+words;
   }
  }else for(const l of ls){
   const n=nums(l);if(!n.length)continue;const text=l.f.map(f=>f.text).join(' ');
   if(l.f.some(f=>/^total(\s+general)?\s*:?$/i.test(f.text))){st.total=amount(n.at(-1).text);continue}
   const day=l.f.find(f=>isoDate(f.text,year,format));if(/\b(total|subtotal|saldo|balance|tax|impuesto)\b/i.test(text)||(!day&&l.f.length<2))continue;
   add(p.index,{date:day?isoDate(day.text,year,format):'',description:l.f.filter(f=>f!==day&&!isMoney(f.text)).map(f=>f.text).join(' '),amount:amount(n.at(-1).text)});
  }
 }
 return st;
}

// Compara cada saldo del PDF con el que resulta de los movimientos anteriores.
export function check(st){
 const issues=[],rows=[];
 if(!st.bank){
  const total=cents(st.rows.reduce((s,r)=>s+r.amount,0));if(st.total!==null&&st.total!==total)issues.push(`El total del documento es ${money(st.total)}, pero los importes suman ${money(total)}.`);
  return {bank:false,rows:st.rows.map(r=>({...r,expected:null,diff:null})),issues,total};
 }
 let run=st.opening,last=st.opening;
 for(const r of st.rows){
  const move=r.deposit-r.debit,expected=run===null?null:cents(run+move),fromLast=last===null?null:cents(last+move);let diff=null;
  if(r.balance!==null){
   if(expected===null||r.balance===expected){run=r.balance;diff=expected===null?null:0}
   else if(r.balance===fromLast){run=r.balance;diff=0}
   else{run=expected;diff=cents(r.balance-expected);issues.push(`${r.date||'Sin fecha'}, ${r.description}: el PDF muestra ${money(r.balance)} y el cálculo da ${money(expected)}.`)}
   last=r.balance;
  }else{run=expected;last=fromLast}
  rows.push({...r,expected,diff});
 }
 const sum=k=>cents(st.rows.reduce((s,r)=>s+r[k],0));
 for(const [key,name] of [['deposits','depósitos'],['debits','retiros']]){const v=sum(key==='deposits'?'deposit':'debit');if(st[key]!==null&&st[key]!==v)issues.push(`El resumen indica ${money(st[key])} en ${name}, pero los movimientos suman ${money(v)}.`)}
 if(st.closing!==null&&run!==null&&st.closing!==run)issues.push(`El saldo final del resumen es ${money(st.closing)}, pero el cálculo da ${money(run)}.`);
 return {bank:true,rows,issues,total:run??0};
}
export function reportRows(name,checked,notes={}){
 const v=n=>n??'';
 return [['Documento','Página','Fecha','Descripción','Depósito','Retiro','Importe','Saldo en el PDF','Saldo calculado','Diferencia','Nota'],
  ...checked.rows.map(r=>[name,r.page+1,r.date,r.description,checked.bank?r.deposit:'',checked.bank?r.debit:'',v(r.amount),v(r.balance),v(r.expected),v(r.diff),notes[r.key]??'']),
  ...checked.issues.map(t=>[name,'','','Aviso','','','','','','',t])];
}
export const csv=rows=>'\ufeff'+rows.map(r=>r.map(v=>{let s=String(v);if(typeof v==='string'&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(',')).join('\r\n');
export function xls(rows){
 const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'');
 const body=rows.map((r,i)=>'<Row>'+r.map(v=>`<Cell${i?'':' ss:StyleID="H"'}><Data ss:Type="${typeof v==='number'?'Number':'String'}">${esc(v)}</Data></Cell>`).join('')+'</Row>').join('');
 return '<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="H"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#5B1428" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="Conciliación"><Table><Column ss:Width="160"/><Column ss:Width="50"/><Column ss:Width="75"/><Column ss:Width="320"/>'+body+'</Table></Worksheet></Workbook>';
}
