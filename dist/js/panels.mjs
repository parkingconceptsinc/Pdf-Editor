// Contenido del panel lateral: marcas, buscar y reemplazar, índice y conciliación.
import {h,svg,btn,icon,plural,download} from './ui.mjs';
import {toView} from './geometry.mjs';
import {NAMES} from './marks.mjs';
import {NOTES} from './edits.mjs';
import {empty} from './controls.mjs';
import {readStatement,check,reportRows,csv,xls,money} from './statement.mjs';
const pageNo=(app,src)=>app.now().pages.findIndex(p=>p.src===src)+1;

export function marksPanel(app){
 const e=app.now(),order=new Map(e.pages.map((p,i)=>[p.src,i])),list=e.marks.filter(m=>NOTES.has(m.type)&&order.has(m.page)).sort((a,b)=>order.get(a.page)-order.get(b.page)||a.at-b.at);
 if(!list.length)return empty('Todavía no hay marcas','Elige Nota, Resaltar o Lápiz y toca la página.');
 return h('ul',{class:'list'},list.map(m=>h('li',{},h('button',{type:'button',class:'row'+(app.marks.selected===m.id?' on':''),onclick:()=>app.reveal(m)},h('i',{class:'dot',css:{background:m.color}}),h('span',{class:'grow'},m.type==='note'?m.text:NAMES[m.type]),h('small',{},'Pág. '+(order.get(m.page)+1))))));
}
export function outlinePanel(app){
 const items=app.doc.info.outline;if(!items.length)return empty('Sin índice','Este PDF no incluye un índice de secciones.');
 const tree=list=>h('ul',{class:'tree'},list.map(i=>h('li',{},h('button',{type:'button',class:'row',disabled:i.page===null||!pageNo(app,i.page),onclick:()=>app.viewer.goTo(i.page)},h('span',{class:'grow'},i.title||'Sin título'),i.page!==null&&pageNo(app,i.page)>0&&h('small',{},pageNo(app,i.page))),i.items.length>0&&tree(i.items))));
 return tree(items);
}

export class Search{
 text='';to='';exactCase=false;hits=[];more=false;at=-1;#run=0;#timer;#later;
 constructor(app){this.app=app;app.viewer.addEventListener('drawn',({detail})=>this.#paint(detail))}
 view(replace){
  const app=this.app,field=h('input',{type:'search',id:'find',value:this.text,placeholder:'Texto a buscar',autocomplete:'off','aria-label':'Buscar en el documento',oninput:()=>{this.text=field.value;clearTimeout(this.#timer);this.#timer=setTimeout(()=>this.find(),250)},onkeydown:e=>{if(e.key==='Enter'){e.preventDefault();if(this.hits.length)this.step(e.shiftKey?-1:1);else this.find()}}});
  this.info=h('p',{class:'mu',role:'status'});this.list=h('ul',{class:'list'});this.offer=null;
  const parts=[h('div',{class:'field'},icon('search',18),field,btn('Resultado anterior','up',{onclick:()=>this.step(-1)}),btn('Resultado siguiente','down',{onclick:()=>this.step(1)}))];
  if(replace){
   const to=h('input',{type:'text',id:'to',value:this.to,placeholder:'Texto nuevo',autocomplete:'off','aria-label':'Reemplazar por',oninput:()=>{this.to=to.value;clearTimeout(this.#later);this.#later=setTimeout(()=>this.#count(),250)}});
   const box=h('input',{type:'checkbox',onchange:()=>{this.exactCase=box.checked;this.#count()}});box.checked=this.exactCase;
   this.offer=h('p',{class:'mu',role:'status'});this.go=btn('Reemplazar todo',null,{text:true,class:'main',disabled:true,onclick:()=>this.#replace()});
   const done=app.now().replacements;
   parts.push(h('div',{class:'field'},icon('type',18),to),h('label',{class:'check'},box,'Distinguir mayúsculas y minúsculas'),this.offer,this.go,
    done.length>0&&h('section',{},h('h3',{},'Reemplazos aplicados'),h('ul',{class:'list'},done.map((r,i)=>h('li',{class:'row'},h('span',{class:'grow'},`«${r.from}» por «${r.to}»`),btn('Quitar este reemplazo','trash',{onclick:()=>app.commit({...app.now(),replacements:app.now().replacements.filter((_,k)=>k!==i)})}))))));
  }
  queueMicrotask(()=>{this.#show();if(replace)this.#count();else if(this.text&&!this.hits.length)this.find()});
  return h('div',{class:'search'},parts,this.info,this.list);
 }
 async find(){
  const run=++this.#run,q=this.text.trim();this.at=-1;if(!q){this.hits=[];this.more=false;this.#show();this.#count();return}
  try{const r=await this.app.ask('search',q,this.app.now(),this.app.specs());if(run!==this.#run)return;this.hits=r.hits;this.more=r.more;this.#show();if(this.hits.length){const near=this.hits.findIndex(x=>pageNo(this.app,x.page)>this.app.viewer.current);this.go2(Math.max(0,near))}this.#count()}catch(e){this.app.fail(e)}
 }
 step(d){if(this.hits.length)this.go2((this.at+d+this.hits.length)%this.hits.length)}
 go2(i){
  this.at=i;const x=this.hits[i],p=this.app.viewer.page(x.page);if(p)this.app.viewer.goTo(x.page,toView([x.quads[0][0],x.quads[0][1]],p.dims,p.rot)[1]);
  this.info.textContent=`Resultado ${i+1} de ${this.hits.length}${this.more?' (se muestran los primeros 500)':''}`;
  [...this.list.children].forEach((li,k)=>li.firstChild.classList.toggle('on',k===i));this.list.children[i]?.scrollIntoView({block:'nearest'});this.paint();
 }
 #show(){
  if(!this.info)return;this.info.textContent=!this.text.trim()?'':this.hits.length?plural(this.hits.length,'resultado','resultados')+(this.more?', se muestran los primeros 500':''):'Sin resultados. Si el PDF es un escaneo, sus páginas son imágenes y no contienen texto.';
  this.list.replaceChildren(...this.hits.map((x,i)=>h('li',{},h('button',{type:'button',class:'row'+(i===this.at?' on':''),onclick:()=>this.go2(i)},h('span',{class:'grow'},x.snippet),h('small',{},'Pág. '+pageNo(this.app,x.page))))));this.paint();
 }
 async #count(){
  if(!this.offer?.isConnected)return;const r={from:this.text,to:this.to,caseSensitive:this.exactCase},stamp=JSON.stringify(r);this.stamp=stamp;this.go.disabled=true;this.offer.textContent='';
  if(!r.from.trim()||r.from===r.to)return;
  try{
   const n=await this.app.ask('countReplace',this.app.now(),r);if(this.stamp!==stamp||!this.offer.isConnected)return;
   const left=n.found-n.exact;this.offer.textContent=!n.found?'':!n.exact?'No se puede reemplazar: la fuente de este PDF no permite escribir el texto nuevo.':left?`Se cambiarán ${n.exact} de ${n.found}. ${left===1?'La otra usa':`Las otras ${left} usan`} una fuente que no permite escribir el texto nuevo.`:`Se cambiará${n.exact===1?'':'n'} ${plural(n.exact,'coincidencia','coincidencias')}. Si el texto nuevo es más largo, puede tapar lo que tenga al lado.`;
   this.go.disabled=!n.exact||!this.app.can('edit');
  }catch(e){this.app.fail(e)}
 }
 #replace(){const e=this.app.now(),r={from:this.text,to:this.to,caseSensitive:this.exactCase};this.hits=[];this.at=-1;this.text='';this.to='';this.app.commit({...e,replacements:[...e.replacements,r]})}
 clear(){this.#run++;this.hits=[];this.at=-1;this.text='';this.to='';this.paint()}
 // Tras una edición, los resultados pueden haber cambiado de sitio.
 stale(){if(this.hits.length||this.text){this.hits=[];this.at=-1;this.paint();if(this.info?.isConnected)this.find()}}
 paint(){for(const {src} of this.app.doc?.history?.now.pages??[]){const p=this.app.viewer.page(src);if(p)this.#paint(p)}}
 #paint(p){
  p.layer.querySelector('.hits')?.remove();const mine=this.hits.map((x,i)=>[x,i]).filter(([x])=>x.page===p.src);if(!mine.length)return;
  const g=svg('g',{class:'hits'});for(const [x,i] of mine)for(const q of x.quads)g.append(svg('polygon',{class:i===this.at?'on':'',points:[0,2,6,4].map(k=>toView([q[k],q[k+1]],p.dims,p.rot)).join(' ')}));p.layer.append(g);
 }
}

// Compara los movimientos con los saldos del PDF. Las notas van al informe, nunca al documento.
export async function statementPanel(app,format,setFormat){
 const doc=app.doc;doc.fields??=await app.ask('fields');const c=check(readStatement(doc.fields,format)),notes=()=>app.now().notes,name=doc.name.replace(/\.pdf$/i,'');
 const pick=h('select',{'aria-label':'Formato de fecha',onchange:()=>setFormat(pick.value)},h('option',{value:'MDY'},'Mes/día/año'),h('option',{value:'DMY'},'Día/mes/año'));pick.value=format;
 const head=h('div',{class:'line'},h('label',{class:'line'},'Fechas',pick),h('span',{class:'grow'}),btn('CSV','export',{text:true,disabled:!c.rows.length,onclick:()=>download(new Blob([csv(reportRows(doc.name,c,notes()))],{type:'text/csv;charset=utf-8'}),name+'-conciliacion.csv')}),btn('Excel','export',{text:true,disabled:!c.rows.length,onclick:()=>download(new Blob([xls(reportRows(doc.name,c,notes()))],{type:'application/vnd.ms-excel'}),name+'-conciliacion.xls')}));
 if(!c.rows.length)return h('div',{class:'statement'},head,empty('No se encontraron movimientos','La lectura busca filas con importes. Si el PDF es un escaneo, todavía no se puede leer.'));
 const result=c.issues.length?h('div',{class:'note bad',role:'status'},h('b',{},plural(c.issues.length,'diferencia por revisar','diferencias por revisar')),h('ul',{},c.issues.map(t=>h('li',{},t)))):h('div',{class:'note good',role:'status'},icon('check',18),h('span',{},c.bank?`Los saldos cuadran. Saldo final: ${money(c.total)}.`:`Los importes suman ${money(c.total)}.`));
 const cols=c.bank?['Fecha','Descripción','Depósito','Retiro','Saldo','Calculado','Nota']:['Fecha','Descripción','Importe','Nota'],m=n=>n===null?'':money(n);
 const row=r=>{
  const note=h('input',{type:'text',value:notes()[r.key]??'','aria-label':'Nota de '+(r.description||'movimiento'),oninput:()=>{const n={...notes()};if(note.value)n[r.key]=note.value;else delete n[r.key];app.commit({...app.now(),notes:n},'conciliar-'+r.key)}});
  const cells=[h('button',{type:'button',class:'go',title:'Ver en la página '+pageNo(app,r.page),onclick:()=>app.viewer.goTo(r.page)},r.date||'Sin fecha'),r.description,...(c.bank?[r.deposit?m(r.deposit):'',r.debit?m(r.debit):'',m(r.balance),m(r.expected)]:[m(r.amount)]),note];
  return h('tr',{class:r.diff?'bad':''},cells.map((v,i)=>h('td',{'data-l':cols[i],class:i>1&&i<cells.length-1?'num':''},v)));
 };
 return h('div',{class:'statement'},head,result,h('p',{class:'mu'},'El PDF no se modifica. Las notas se guardan aquí y salen en el informe.'),h('div',{class:'wide'},h('table',{},h('thead',{},h('tr',{},cols.map(t=>h('th',{scope:'col'},t)))),h('tbody',{},c.rows.map(row)))));
}
