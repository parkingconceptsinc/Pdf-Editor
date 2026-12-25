// Barra de opciones y panel de propiedades de lo que está elegido.
import {h,btn,icon} from './ui.mjs';
import {range,num,check,pick,seg,toggle,color,section,empty,row} from './controls.mjs';
import {COLORS,NAMES} from './marks.mjs';
import {OBJECTS,FLAT,isLine,norm} from './objects.mjs';
import {toView,toPage} from './geometry.mjs';
import {letters,aligns,lists,stylePick,styleTools,tableTools} from './formatbar.mjs';
import {coloursOf,stylesOf} from './richtext.mjs';
import {setCell,scaleCols} from './table.mjs';
import {UNITS} from './rulers.mjs';
import {storyPages} from './edits.mjs';
const WIDTHS=[[1.5,'Fino'],[3,'Medio'],[6,'Grueso']],SIZES=[10,12,14,18,24];
export const FONTS=[['sans','Helvetica'],['serif','Times'],['mono','Courier']];
// Alinear y repartir: [acción, icono, con varios objetos, con uno solo].
const PLACES=[['left','alignl','Alinear por la izquierda','Al borde izquierdo de la página'],['center','alignc','Alinear por el centro','Al centro de la página, a lo ancho'],['right','alignr','Alinear por la derecha','Al borde derecho de la página'],['top','alignt','Alinear por arriba','Al borde superior de la página'],['middle','alignm','Alinear por la mitad','Al centro de la página, a lo alto'],['bottom','alignb','Alinear por abajo','Al borde inferior de la página'],['spreadx','spreadx','Repartir a lo ancho'],['spready','spready','Repartir a lo alto']];
const places=(app,n)=>h('div',{class:'group',role:'group','aria-label':n>1?'Alinear y repartir':'Colocar en la página'},PLACES.filter(([,,,one])=>n>1||one).map(([how,ic,many,one])=>btn(n>1?many:one,ic,{disabled:how.startsWith('spread')&&n<3,onclick:()=>app.marks.arrange(how)})));
const several=app=>toggle('Elegir varios','multi',{get:()=>app.marks.multi,set:v=>{app.marks.multi=v;app.changed()}});
const WARPS=[['','Plana'],['corners','Perspectiva'],['fold','Doblez'],['curve','Curva'],['mesh','Malla']];
const START={corners:{type:'corners',pts:FLAT.corners},mesh:{type:'mesh',pts:FLAT.mesh},fold:{type:'fold',axis:'v',at:.5,amount:45,shade:60},curve:{type:'curve',axis:'v',amount:40}};

// Formato de párrafo. Los controles leen y cambian lo que esté elegido, también en el modo Redactar.
export function paragraph(app,extra){
 const f=(k,d,by=1)=>({end:()=>app.seal(),get:()=>{const v=app.subject()?.[k];return v===null?null:(v??d)*by},set:v=>app.restyle({[k]:v/by})}),pt={unit:'pt',min:0,max:400};
 return section('Párrafo',range('Interlineado',{min:80,max:300,step:5,unit:' %',...f('leading',1.2,100)}),h('div',{class:'pair'},num('Espacio antes',{...pt,...f('before',0)}),num('Espacio después',{...pt,...f('after',0)}),num('Sangría',{...pt,...f('indent',0)}),num('Primera línea',{...pt,min:-400,...f('first',0)})),range('Espacio entre letras',{min:-50,max:300,step:5,...f('tracking',0)}),extra);
}
// Lo que cambia la forma de la barra, no sus valores.
// ¿La página a la vista la llena el texto de Redactar?
const written=app=>app.mode==='edit'&&!!app.now().story&&storyPages(app.now()).includes(app.now().pages[Math.max(0,app.viewer.current)]?.src);
export function optionsKey(app){const {marks}=app,m=marks.mark(),f=marks.found;return [written(app),m?.id,!!marks.cell,marks.multi,app.fonts.own.length,Object.values(stylesOf(app.now())).map(s=>s.name),marks.also.size,marks.grouped,app.subject()?.type,app.subject()?.own?.name,!!marks.editing,marks.adjust,f&&[f.src,f.el.kind,f.el.n,f.el.x,f.el.y,!!f.para]]}
export function options(app){
 const {marks}=app,m=marks.mark(),s=app.subject(),f=marks.found,get=(k,d)=>({get:()=>app.subject()?.[k]??d,set:v=>app.restyle({[k]:v}),end:()=>app.seal()});
 if(f)return [h('span',{class:'mu grow'},f.el.kind==='image'?'Imagen del PDF':`Texto del PDF: «${f.el.text}»`),btn(f.el.kind==='image'?'Editar imagen':'Editar texto','ink',{text:true,class:'main',onclick:()=>marks.lift()}),f.para&&btn('Editar todo el párrafo','type',{text:true,onclick:()=>marks.lift(true)}),btn('Quitar','trash',{text:true,onclick:()=>marks.drop()})];
 if(!s&&written(app))return [h('span',{class:'mu grow'},'El texto de esta página se cambia en Redactar. Aquí puedes añadir objetos encima.'),btn('Cambiar el texto','write',{text:true,class:'main',onclick:()=>app.setMode('write')}),...(app.can()?[several(app),toggle('Reglas y guías','ruler',{get:()=>app.rulers,set:v=>app.setRulers(v)})]:[])];
 if(!s)return [h('span',{class:'mu grow'},app.mode==='edit'?'Toca un texto o una imagen del PDF para cambiarlos, o elige una herramienta para añadir algo.':app.mode==='evidence'?'Elige qué censurar. La censura se aplica al exportar.':app.can()?'Toca una marca para cambiarla, o arrastra para recorrer el documento.':''),...(app.mode==='edit'&&app.can()?[several(app),toggle('Reglas y guías','ruler',{get:()=>app.rulers,set:v=>app.setRulers(v)})]:[])];
 if(marks.many)return [h('span',{class:'mu grow'},marks.all.length+' objetos elegidos'),marks.multi&&several(app),places(app,marks.all.length),btn(marks.grouped?'Desagrupar':'Agrupar','group',{text:true,onclick:()=>marks.group(!marks.grouped)}),btn('Duplicar','copy',{onclick:()=>marks.duplicate()}),btn('Eliminar','trash',{text:true,onclick:()=>marks.remove()})];
 const t=s.type,end=[m&&!marks.editing&&(t==='note'||t==='text')&&btn('Editar texto','ink',{text:true,onclick:()=>marks.edit()}),m&&t==='table'&&!marks.editing&&btn('Editar celda','ink',{text:true,onclick:()=>marks.edit()}),t==='table'&&marks.editing&&btn('Celda siguiente','after',{text:true,onclick:()=>marks.nextCell()}),marks.multi&&several(app),m&&OBJECTS.has(t)&&!marks.editing&&btn('Duplicar','copy',{onclick:()=>marks.duplicate()}),m&&btn('Eliminar','trash',{text:t!=='text'&&t!=='table',onclick:()=>marks.remove()}),marks.editing&&btn('Listo','check',{text:true,class:'main sticky',onclick:()=>marks.finish()})],gap=m&&h('span',{class:'grow'});
 if(t==='redact')return [h('span',{class:'mu grow'},'Zona censurada. Lo que hay debajo se elimina al exportar.'),end];
 if(t==='image')return [
  toggle('Recortar','crop',{get:()=>marks.adjust==='crop',set:()=>marks.setAdjust('crop')}),btn('Girar a la derecha','right',{onclick:()=>marks.turn(norm(marks.mark().angle+90))}),
  toggle('Voltear en horizontal','flipx',get('flipX')),toggle('Voltear en vertical','flipy',get('flipY')),btn('Doblar y ajustar','fold',{text:true,onclick:()=>app.open('props')}),btn('Reemplazar','image',{text:true,onclick:()=>app.replaceImage()}),gap,end];
 if(t==='text')return [stylePick(app),letters(app),aligns(app),lists(app),gap,end];
 if(t==='table'&&!m)return [h('span',{class:'mu grow'},'Toca la página para poner una tabla. También puedes pegar celdas copiadas de una hoja de cálculo.')];
 if(t==='table')return [letters(app),aligns(app),tableTools(o=>marks.table(o)),gap,end];
 if(OBJECTS.has(t))return [color(isLine(s)?'Color':'Borde',COLORS[t],{...get('color'),tag:isLine(s)?'Color':'Borde'}),num('Grosor',{...get('width'),min:isLine(s)?.25:0,max:60,step:.5,bare:true,tag:'Grosor'}),toggle('Línea discontinua','dash',get('dash')),!isLine(s)&&color('Relleno',COLORS[t],{...get('fill'),prefix:'Relleno',clear:'Sin relleno',tag:'Relleno'}),gap,end];
 return [
  color('Color',COLORS[t],get('color')),
  t==='ink'&&h('div',{class:'group',role:'group','aria-label':'Grosor'},WIDTHS.map(([w,n])=>{const b=toggle(n,null,{get:()=>app.subject()?.width===w,set:()=>app.restyle({width:w})});b.append(h('i',{class:'stroke',css:{height:w+'px'}}));return b})),
  t==='note'&&pick('Tamaño de letra',SIZES.map(n=>[n,n+' pt']),{...get('size'),bare:true,set:v=>app.restyle({size:+v})}),gap,end];
}

export function propsKey(app){const {marks}=app,m=marks.mark(),p=m&&app.viewer.page(m.page);return [marks.all.length,marks.grouped,m?.id,m?.type,m?.warp?.type,m?.auto,m?.fill?1:0,m?.head,m?.lines,m?.cols>1,!!marks.cell,Object.values(stylesOf(app.now())).map(s=>s.name),app.marks.adjust,app.unit,p?.notes?.[m.id]]}
export function propsPanel(app){
 const {marks,viewer}=app,m=marks.mark();
 if(!m||!OBJECTS.has(m.type))return empty('No hay nada elegido','Toca un objeto para ver sus medidas y ajustes.');
 if(marks.many)return [section(marks.all.length+' objetos',places(app,marks.all.length),h('p',{class:'mu'},'Con tres o más objetos puedes repartir el espacio entre ellos.'),h('div',{class:'line'},btn(marks.grouped?'Desagrupar':'Agrupar','group',{text:true,onclick:()=>marks.group(!marks.grouped)}))),section('Orden',h('div',{class:'line'},btn('Traer al frente','front',{text:true,onclick:()=>marks.stack(1)}),btn('Enviar al fondo','rear',{text:true,onclick:()=>marks.stack(-1)})))];
 const id=m.id,p=viewer.page(m.page),now=()=>marks.mark(id)??m,set=patch=>marks.update(id,patch,'panel-'+id+Object.keys(patch)),end=()=>app.seal(),u=UNITS[app.unit],size=()=>marks.dims(now()),fixed=m.type==='image';
 const at=k=>({unit:app.unit,step:app.unit==='in'?.05:1,end,get:()=>toView([now().x,now().y],p.dims,p.rot)[k]/u,set:v=>{const q=toView([now().x,now().y],p.dims,p.rot);q[k]=v*u;const [x,y]=toPage(q,p.dims,p.rot);set({x,y})}});
 const wide=k=>({unit:app.unit,step:app.unit==='in'?.05:1,min:.1,end,get:()=>size()[k]/u,set:v=>{const [w,hh]=size(),n=Math.max(1,v*u);if(m.type==='text')set({w:n,auto:false});else if(m.type==='table')set(scaleCols(now(),Math.max(12*m.cols.length,n)));else if(isLine(m))set({w:n});else if(fixed)set(k?{w:w*n/hh,h:n}:{w:n,h:hh*n/w});else set(k?{h:n}:{w:n})}});
 const note={font:'La fuente original de este PDF no tiene todas las letras que has escrito. Se usa una parecida.',glyphs:'La fuente no tiene alguno de estos caracteres y saldrá en blanco. Prueba otra fuente.',missing:'No se encuentra la imagen guardada. Usa Reemplazar para ponerla otra vez.'}[p?.notes?.[id]];
 const adj=k=>({get:()=>now().adjust?.[k]??(k==='color'?100:0),set:v=>set({adjust:{...now().adjust,[k]:v}}),end}),warp=k=>({get:()=>k==='at'?now().warp.at*100:now().warp[k],set:v=>set({warp:{...now().warp,[k]:k==='at'?v/100:v}}),end}),type=m.warp?.type;
 return [
  note&&h('div',{class:'note bad'},note),
  section(NAMES[m.type],h('div',{class:'pair'},num('Izquierda',at(0)),num('Arriba',at(1)),num(isLine(m)?'Largo':'Ancho',wide(0)),!isLine(m)&&m.type!=='text'&&m.type!=='table'&&num('Alto',wide(1)),num('Ángulo',{unit:'°',min:-360,max:360,end,get:()=>norm(now().angle+p.rot),set:v=>marks.turn(norm(v-p.rot))}),pick('Medidas en',[['mm','mm'],['in','pulgadas'],['pt','puntos']],{get:()=>app.unit,set:v=>app.setUnit(v)})),
   range('Opacidad',{min:5,unit:' %',end,get:()=>(now().opacity??1)*100,set:v=>set({opacity:v/100})}),places(app,1),h('div',{class:'line'},btn('Traer al frente','front',{text:true,onclick:()=>marks.stack(1)}),btn('Enviar al fondo','rear',{text:true,onclick:()=>marks.stack(-1)})),check('Bloquear para no moverlo sin querer',{get:()=>now().locked,set:v=>{set({locked:v||undefined});marks.refresh()}})),
  m.type==='text'&&section('Estilo',styleTools(app)),
  m.type==='text'&&paragraph(app),
  m.type==='text'&&section('Cuadro',!m.auto&&check('Ajustar el ancho al texto',{get:()=>now().auto,set:v=>set({auto:v})}),
   !m.auto&&h('div',{class:'pair'},num('Columnas',{min:1,max:6,end,get:()=>now().cols??1,set:v=>set({cols:Math.round(v)})}),m.cols>1&&num('Separación',{unit:'pt',min:0,max:200,end,get:()=>now().gap??16,set:v=>set({gap:v})})),
   h('span',{class:'mu'},'Fondo'),color('Fondo',COLORS.note,{prefix:'Fondo',clear:'Sin fondo',end,get:()=>now().fill,set:v=>set({fill:v??undefined})}),
   h('div',{class:'pair'},num('Margen interior',{unit:'pt',min:0,max:200,end,get:()=>now().pad??(now().fill?6:0),set:v=>set({pad:v})}),m.fill&&num('Esquinas',{unit:'pt',min:0,max:200,end,get:()=>now().radius??0,set:v=>set({radius:v})}))),
  m.type==='rect'&&section('Esquinas',num('Redondeo',{unit:'pt',min:0,max:400,end,get:()=>now().radius??0,set:v=>set({radius:v})})),
  m.type==='table'&&tableProps(app,{now,set,end,at:marks.cell,op:o=>marks.table(o)}),
  colours(app,m),
  m.type==='image'&&section('Doblar y deformar',seg('Forma',WARPS,{get:()=>now().warp?.type??'',set:v=>{set({warp:v?START[v]:undefined});end();marks.setAdjust(START[v]?.pts?'warp':null,true)}}),
   START[type]?.pts&&h('p',{class:'mu'},'Arrastra los puntos sobre la imagen.'),START[type]?.pts&&marks.adjust!=='warp'&&btn('Mostrar los puntos',null,{text:true,onclick:()=>marks.setAdjust('warp',true)}),
   (type==='fold'||type==='curve')&&seg('Dirección',[['v','Vertical'],['h','Horizontal']],warp('axis')),type==='fold'&&range('Posición del doblez',{min:5,max:95,unit:' %',...warp('at')}),(type==='fold'||type==='curve')&&range(type==='fold'?'Cuánto se dobla':'Cuánto se curva',{min:-100,max:100,...warp('amount')}),type==='fold'&&range('Sombra',{unit:' %',...warp('shade')})),
  m.type==='image'&&section('Ajustes de imagen',range('Luz',{min:-100,max:100,...adj('light')}),range('Contraste',{min:-100,max:100,...adj('contrast')}),range('Color',{max:200,unit:' %',...adj('color')}),range('Quitar fondo claro',{unit:' %',...adj('white')}),btn('Volver a los valores originales',null,{text:true,onclick:()=>{set({adjust:undefined});end()}})),
 ];
}
// Colores que ya se usan en el documento, para repetirlos sin buscarlos.
function colours(app,m){
 const list=coloursOf(app.now());if(m.type==='image'||!list.length)return null;return section('Colores del documento',color('Colores del documento',list.map(c=>[c,c]),{only:true,prefix:'Usar',end:()=>app.seal(),get:()=>app.subject()?.color,set:v=>app.restyle({color:v})}));
}
// Ajustes de una tabla de la página o del modo Redactar. `at` es la celda marcada; op(operación) cambia filas y columnas.
export function tableProps(app,{now,set,end,at,op}){
 const f=(k,d)=>({end,get:()=>now()[k]??d,set:v=>set({[k]:v??undefined})}),t=now(),mu=x=>h('span',{class:'mu'},x),[r,c]=at??[];
 return [
  at&&section('Celda',mu('Fondo de la celda'),color('Fondo de la celda',COLORS.note,{prefix:'Celda',clear:'Sin fondo propio',end,get:()=>now().rows[r]?.[c]?.fill,set:v=>set({rows:setCell(now(),r,c,{fill:v??undefined}).rows})}),h('div',{class:'line'},btn('Fila encima','rowadd',{text:true,onclick:()=>op('rowup')}),btn('Columna a la izquierda','coladd',{text:true,onclick:()=>op('colleft')}))),
  section('Tabla',check('La primera fila es el encabezado',f('head')),t.head&&[mu('Fondo del encabezado'),color('Fondo del encabezado',HEADS,{prefix:'Encabezado',clear:'Encabezado sin fondo',...f('headFill')}),mu('Letra del encabezado'),color('Letra del encabezado',COLORS.table,{prefix:'Letra del encabezado:',...f('headColor','#ffffff')})],
   mu('Filas alternas'),color('Filas alternas',[['#f3f4f7','Gris'],['#f8eef1','Rosa'],['#eef4fb','Azul'],['#fbf5e6','Crema']],{prefix:'Filas alternas:',clear:'Sin alternar',...f('zebra')}),
   pick('Líneas',[['rows','Entre filas'],['all','Todas'],['none','Ninguna']],f('lines','rows')),(t.lines??'rows')!=='none'&&[h('div',{class:'pair'},num('Grosor de línea',{unit:'pt',min:.25,max:6,step:.25,...f('lineWidth',.6)}),num('Margen de celda',{unit:'pt',min:0,max:40,...f('pad',5)})),color('Color de las líneas',[['#c9ccd4','Gris'],['#20222a','Negro'],['#7a1b36','Vino']],{prefix:'Líneas:',...f('border','#c9ccd4')})]),
 ];
}
const HEADS=[['#5b1428','Vino'],['#20222a','Negro'],['#1f3f77','Azul'],['#1d5c3a','Verde'],['#e6e7ec','Gris']];
export const layerName=m=>m.name||(m.type==='text'?m.text.trim():m.type==='table'?m.rows[0].map(c=>c?.text).filter(Boolean).join(', '):'')||NAMES[m.type];
export const layersKey=app=>{const e=app.now();return [e.marks.filter(m=>OBJECTS.has(m.type)).map(m=>[m.id,layerName(m),m.hidden,m.locked]),app.marks.selected,[...app.marks.also],e.pages.map(p=>p.src),app.can()]};
export function layersPanel(app){
 const e=app.now(),{marks}=app,order=new Map(e.pages.map((p,i)=>[p.src,i])),list=e.marks.filter(m=>OBJECTS.has(m.type)&&order.has(m.page));
 if(!list.length)return empty('Todavía no hay objetos','Aquí verás los textos, imágenes, tablas y formas que añadas. El de más arriba tapa a los demás.');
 const flip=(m,k)=>{if(k==='hidden'&&marks.editing)marks.finish(true);marks.update(m.id,{[k]:m[k]?undefined:true});marks.refresh();app.seal()};
 const item=(m,i,l)=>{const n=layerName(m),on=marks.selected===m.id||marks.also.has(m.id);return h('li',{class:m.hidden?'off':''},h('div',{class:'layer-row'},row(n,{on,ic:{text:'type',image:'image'}[m.type]??m.type,onclick:()=>app.reveal(m)}),btn((m.hidden?'Mostrar: ':'Ocultar: ')+n.slice(0,40),m.hidden?'eyeoff':'eye',{disabled:!app.can(),'aria-pressed':String(!!m.hidden),onclick:()=>flip(m,'hidden')}),btn((m.locked?'Desbloquear: ':'Bloquear: ')+n.slice(0,40),m.locked?'lock':'unlock',{disabled:!app.can(),'aria-pressed':String(!!m.locked),onclick:()=>flip(m,'locked')})),
  marks.selected===m.id&&!marks.many&&app.can()&&h('div',{class:'layer-more'},btn('Subir una capa','up',{disabled:i===0,onclick:()=>marks.step(m.id,1)}),btn('Bajar una capa','down',{disabled:i===l.length-1,onclick:()=>marks.step(m.id,-1)}),btn('Cambiar nombre','ink',{text:true,onclick:()=>app.renameLayer(m)})))};
 return [...order].map(([src,i])=>[i,list.filter(m=>m.page===src).reverse()]).filter(x=>x[1].length).map(([i,l])=>section('Página '+(i+1),h('ul',{class:'list'},l.map(item)))).concat(h('p',{class:'mu small'},'Las capas ocultas no salen en la copia.'));
}
