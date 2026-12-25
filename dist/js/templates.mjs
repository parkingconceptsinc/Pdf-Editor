// Documentos nuevos. Cada plantilla devuelve las ediciones con las que empieza el documento.
// Lo que va entre corchetes es un dato por rellenar: al tocarlo se elige entero y se avisa si queda alguno al exportar.
import {newEdits,frameOf} from './edits.mjs';
import {newStory,FIELD} from './write.mjs';
import {DEFAULT_STYLES,tidyRuns,tidyPars} from './richtext.mjs';
import {newTable} from './table.mjs';
import {OBJ} from './paste.mjs';
import {h,svg} from './ui.mjs';
export const TINTS=[['#5b1428','Vino'],['#1f3f77','Azul'],['#1d5c3a','Verde'],['#7a4a12','Bronce'],['#20222a','Negro']];
const day=()=>new Date().toLocaleDateString('es',{day:'numeric',month:'long',year:'numeric'});
// Línea: [estilo, texto, formato de párrafo, formato de letra]. Bloque: {block}.
export function build(lines){
 const text=[],runs=[],pars=[];lines.forEach((l,i)=>{if(i)runs.push({n:1});if(l.block){text.push(OBJ);runs.push({n:1});pars.push(l);return}const [style,t,par,run]=l;text.push(t);runs.push({...run,n:t.length});pars.push({...(style!=='body'&&{style}),...par})});
 return {text:text.join('\n'),runs:tidyRuns(runs),pars:tidyPars(pars)};
}
const TIGHT={after:0},page=(align='center')=>({text:'Página {pagina} de {total}',align});
const table=(frame,tint,rows,cols,aligns)=>{const t=newTable(rows,{w:frame.w,headFill:tint}),all=cols.reduce((a,b)=>a+b,0);return {block:{...t,cols:cols.map(c=>c/all*frame.w),aligns}}};
const STORIES={
 text:()=>({lines:[['body','']]}),
 letter:({tint})=>({fields:true,lines:[
  ['body','[Tu empresa]',TIGHT,{bold:true,size:17,color:tint,font:'source-serif-4'}],['small','[Dirección]',TIGHT],['small','[Teléfono y correo]',{after:30}],
  ['body',day(),{after:24}],['body','[Nombre del destinatario]',TIGHT],['body','[Cargo y empresa]',TIGHT],['body','[Dirección del destinatario]',{after:24}],
  ['body','Hola, [Nombre]:'],['body','[Explica en una o dos frases por qué escribes.]'],['body','[Da los detalles que la otra persona necesita para entenderlo o decidir.]'],['body','[Di qué esperas que haga y para cuándo.]',{after:20}],
  ['body','Atentamente,',{after:44}],['body','[Tu nombre]',TIGHT,{bold:true}],['body','[Tu cargo]']]}),
 report:({tint,frame})=>({fields:true,footer:page(),lines:[
  ['title','[Título del informe]'],['subtitle','[Autor]. '+day()],
  ['h1','Resumen'],['body','[Resume en un párrafo la conclusión principal y qué recomiendas.]'],
  ['h1','Antecedentes'],['body','[Cuenta qué se quería averiguar, por qué y con qué información.]'],
  ['h1','Resultados'],['body','[Presenta lo que encontraste, empezando por lo más importante.]'],table(frame,tint,[['Indicador','Antes','Después'],['[Indicador]','',''],['','',''],['','','']],[2,1,1],['left','right','right']),
  ['h1','Recomendaciones'],['body','[Primera recomendación]',{list:'bullet',after:3}],['body','[Segunda recomendación]',{list:'bullet'}]]}),
 quote:({tint,frame})=>({fields:true,footer:page('right'),lines:[
  ['body','[Tu empresa]',TIGHT,{bold:true,size:17,color:tint,font:'source-serif-4'}],['small','[Dirección, teléfono y correo]',{after:26}],
  ['title','Presupuesto'],['subtitle','N.º [Número]. '+day()],
  ['h2','Para'],['body','[Nombre del cliente]',TIGHT],['body','[Dirección del cliente]',{after:18}],
  table(frame,tint,[['Concepto','Cantidad','Precio','Importe'],['[Producto o servicio]','','',''],['','','',''],['','','',''],['Total','','','']],[3.2,1,1.1,1.1],['left','right','right','right']),
  ['h2','Condiciones'],['body','[Plazo de entrega, forma de pago y fecha hasta la que vale la oferta.]']]}),
 proposal:({tint,frame})=>({fields:true,header:{text:'{archivo}',align:'right'},footer:page(),lines:[
  ['h1','Qué necesitas'],['body','[Describe el problema con las palabras del cliente.]'],
  ['h1','Qué proponemos'],['body','[Explica la solución y qué cambia para el cliente.]'],
  ['h1','Plan de trabajo'],table(frame,tint,[['Fase','Qué se entrega','Fecha'],['[Primera fase]','',''],['','',''],['','','']],[1.4,2.4,1],['left','left','left']),
  ['h1','Inversión'],['body','[Precio total, qué incluye y cómo se paga.]'],
  ['h1','Próximos pasos'],['body','[Qué hay que aprobar]',{list:'number',after:3}],['body','[Cuándo se empieza]',{list:'number'}]]}),
};
// Portada de una propuesta: objetos normales, que se editan en «Editar».
function cover({w,h:hh,tint}){
 const box=o=>({id:crypto.randomUUID(),at:Date.now(),page:0,angle:0,opacity:1,...o}),text=o=>box({type:'text',font:'source-sans-3',leading:1.15,auto:false,x:54,w:w-108,...o}),top=hh*.62;
 return [box({type:'rect',name:'Fondo de la portada',x:0,y:0,w,h:top,color:tint,width:0,fill:tint}),text({y:54,text:'[Tu empresa]',size:15,bold:true,color:'#ffffff'}),text({y:top-190,text:'[Título de la propuesta]',font:'source-serif-4',size:40,bold:true,color:'#ffffff'}),
  text({y:top-62,text:'Propuesta para [Nombre del cliente]',size:16,color:'#ffffff'}),text({y:top+34,text:'[Tu nombre y cargo]',size:13,color:'#20222a'}),text({y:top+56,text:day(),size:13,color:'#5a5e6b'})];
}
// Tipo, nombre y descripción que se lee en voz alta.
export const KINDS=[['text','Documento de texto','Texto largo que se reparte solo en páginas'],['blank','En blanco','Páginas vacías para diseñar a tu gusto'],['letter','Carta','Con remitente, destinatario y firma'],['report','Informe','Con secciones, tabla y páginas numeradas'],['quote','Presupuesto','Con cliente, conceptos y condiciones'],['proposal','Propuesta','Con portada, plan de trabajo e inversión']];
// Ediciones de un documento nuevo sobre un archivo de una sola página en blanco.
export function start(kind,{w,h:hh,tint=TINTS[0][0]}){
 const size={w,h:hh},base=newStory(size),{lines,...rest}=STORIES[kind]({tint,frame:frameOf(base)}),front=kind==='proposal',e=newEdits(1);
 const dye=tint===TINTS[0][0]?{}:Object.fromEntries(['title','h1'].map(k=>[k,{...DEFAULT_STYLES[k],color:tint}]));
 return {...e,added:[size],pages:[...(front?e.pages:[]),{src:1,rot:0}],marks:front?cover({...size,tint}):[],styles:dye,story:{...base,...build(lines),...rest,pages:[1]}};
}
// Datos sin rellenar que quedan en un documento.
export function unfilled(edits){
 const out=new Set(),on=new Set(edits.pages.map(p=>p.src)),look=t=>{for(const [m] of (t??'').matchAll(FIELD))out.add(m)},cells=t=>t.rows.forEach(r=>r.forEach(c=>look(c?.text)));if(!edits.story?.fields)return [];
 for(const m of edits.marks)if(on.has(m.page)&&!m.hidden)m.type==='table'?cells(m):m.type==='text'&&look(m.text);
 look(edits.story.text);look(edits.story.header?.text);look(edits.story.footer?.text);for(const p of edits.story.pars??[])if(p?.block?.type==='table')cells(p.block);return [...out];
}
// Dibujo de cada plantilla: t título, l texto, b tabla, c color a sangre.
const DRAW={
 blank:[],text:[['l',14,40],['l',21,44],['l',28,42],['l',35,44],['l',46,44],['l',53,40],['l',60,22]],
 letter:[['t',12,20],['l',19,14],['l',32,16],['l',39,22],['l',50,44],['l',57,42],['l',64,30],['t',78,14]],
 report:[['t',12,34,5],['l',22,20],['t',32,18],['l',39,44],['l',45,40],['b',54,3],['l',80,44]],
 quote:[['t',12,16],['l',18,20],['t',29,30,5],['l',39,16],['b',48,5],['l',82,30]],
 proposal:[['c',0,54],['w',38,34,5],['w',47,20],['l',62,22],['l',69,14]],
};
export function preview(kind){
 const s=svg('svg',{class:'preview',viewBox:'0 0 64 90','aria-hidden':'true'}),add=(x,y,w,hh,c)=>s.append(svg('rect',{x,y,width:w,height:hh,class:c}));add(0,0,64,90,'sheet-bg');
 for(const [k,y,v,hh] of DRAW[kind]){if(k==='c')add(0,y,64,v,'tint');else if(k==='b'){add(10,y,44,5,'tint');for(let i=1;i<v;i++)add(10,y+5*i+4,44,.8,'ink')}else add(10,y,v,hh??(k==='t'?3.5:2),k==='t'?'tint':k==='w'?'paper':'ink')}
 return s;
}
export function gallery(kind,onpick){
 return h('div',{class:'gallery',role:'radiogroup','aria-label':'Plantilla'},KINDS.map(([k,name,what])=>{const i=h('input',{type:'radio',name:'plantilla',value:k,'aria-label':name,'aria-description':what,onchange:()=>onpick(k)});i.checked=k===kind;return h('label',{class:'template',title:what},i,preview(k),h('span',{},name))}));
}
