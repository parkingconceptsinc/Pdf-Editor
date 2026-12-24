// Barra de opciones y panel de propiedades de lo que está elegido.
import {h,btn,icon} from './ui.mjs';
import {range,num,check,pick,seg,toggle,color,section,empty,row} from './controls.mjs';
import {COLORS,NAMES} from './marks.mjs';
import {OBJECTS,FLAT,isLine,norm} from './objects.mjs';
import {toView,toPage} from './geometry.mjs';
const WIDTHS=[[1.5,'Fino'],[3,'Medio'],[6,'Grueso']],SIZES=[10,12,14,18,24];
export const FONTS=[['sans','Helvetica'],['serif','Times'],['mono','Courier']];
export const UNITS={mm:72/25.4,in:72,pt:1};
const WARPS=[['','Plana'],['corners','Perspectiva'],['fold','Doblez'],['curve','Curva'],['mesh','Malla']];
const START={corners:{type:'corners',pts:FLAT.corners},mesh:{type:'mesh',pts:FLAT.mesh},fold:{type:'fold',axis:'v',at:.5,amount:45,shade:60},curve:{type:'curve',axis:'v',amount:40}};

// Lo que cambia la forma de la barra, no sus valores.
export function optionsKey(app){const {marks}=app,m=marks.mark(),f=marks.found;return [m?.id,app.subject()?.type,app.subject()?.own?.name,!!marks.editing,marks.adjust,f&&[f.src,f.el.kind,f.el.n,f.el.x,f.el.y,!!f.para]]}
export function options(app){
 const {marks}=app,m=marks.mark(),s=app.subject(),f=marks.found,get=(k,d)=>({get:()=>app.subject()?.[k]??d,set:v=>app.restyle({[k]:v}),end:()=>app.seal()});
 if(f)return [h('span',{class:'mu grow'},f.el.kind==='image'?'Imagen del PDF':`Texto del PDF: «${f.el.text}»`),btn(f.el.kind==='image'?'Editar imagen':'Editar texto','ink',{text:true,class:'main',onclick:()=>marks.lift()}),f.para&&btn('Editar todo el párrafo','type',{text:true,onclick:()=>marks.lift(true)}),btn('Quitar','trash',{text:true,onclick:()=>marks.drop()})];
 if(!s)return [h('span',{class:'mu'},app.mode==='edit'?'Toca un texto o una imagen del PDF para cambiarlos, o elige una herramienta para añadir algo.':app.mode==='evidence'?'Elige qué censurar. La censura se aplica al exportar.':app.can()?'Toca una marca para cambiarla, o arrastra para recorrer el documento.':'')];
 const t=s.type,end=[m&&!marks.editing&&(t==='note'||t==='text')&&btn('Editar texto','ink',{text:true,onclick:()=>marks.edit()}),m&&OBJECTS.has(t)&&!marks.editing&&btn('Duplicar','copy',{onclick:()=>marks.duplicate()}),m&&btn('Eliminar','trash',{text:true,onclick:()=>marks.remove()}),marks.editing&&btn('Listo','check',{text:true,class:'main sticky',onclick:()=>marks.finish()})],gap=m&&h('span',{class:'grow'});
 if(t==='redact')return [h('span',{class:'mu grow'},'Zona censurada. Lo que hay debajo se elimina al exportar.'),end];
 if(t==='image')return [
  toggle('Recortar','crop',{get:()=>marks.adjust==='crop',set:()=>marks.setAdjust('crop')}),btn('Girar a la derecha','right',{onclick:()=>marks.turn(norm(marks.mark().angle+90))}),
  toggle('Voltear en horizontal','flipx',get('flipX')),toggle('Voltear en vertical','flipy',get('flipY')),btn('Doblar y ajustar','fold',{text:true,onclick:()=>app.open('props')}),btn('Reemplazar','image',{text:true,onclick:()=>app.replaceImage()}),gap,end];
 if(t==='text')return [
  pick('Fuente',s.own?[['own','Original: '+s.own.name.replace(/^[A-Z]{6}\+/,'')],...FONTS]:FONTS,{bare:true,get:()=>app.subject()?.own?'own':app.subject()?.font,set:v=>app.restyle({font:v,own:undefined})}),num('Tamaño de letra',{...get('size'),min:4,max:400,bare:true}),
  h('div',{class:'group'},toggle('Negrita','bold',{...get('bold'),set:v=>app.restyle({bold:v,own:undefined})}),toggle('Cursiva','italic',{...get('italic'),set:v=>app.restyle({italic:v,own:undefined})}),toggle('Subrayado','underline',get('underline'))),
  seg('Alineación',[['left','Alinear a la izquierda','aleft'],['center','Centrar','acenter'],['right','Alinear a la derecha','aright']],get('align','left')),color('Color',COLORS.text,get('color')),gap,end];
 if(OBJECTS.has(t))return [color(isLine(s)?'Color':'Borde',COLORS[t],{...get('color'),tag:isLine(s)?'Color':'Borde'}),num('Grosor',{...get('width'),min:isLine(s)?.25:0,max:60,step:.5,bare:true,tag:'Grosor'}),toggle('Línea discontinua','dash',get('dash')),!isLine(s)&&color('Relleno',COLORS[t],{...get('fill'),prefix:'Relleno',clear:'Sin relleno',tag:'Relleno'}),gap,end];
 return [
  color('Color',COLORS[t],get('color')),
  t==='ink'&&h('div',{class:'group',role:'group','aria-label':'Grosor'},WIDTHS.map(([w,n])=>{const b=toggle(n,null,{get:()=>app.subject()?.width===w,set:()=>app.restyle({width:w})});b.append(h('i',{class:'stroke',css:{height:w+'px'}}));return b})),
  t==='note'&&pick('Tamaño de letra',SIZES.map(n=>[n,n+' pt']),{...get('size'),bare:true,set:v=>app.restyle({size:+v})}),gap,end];
}

export function propsKey(app){const m=app.marks.mark(),p=m&&app.viewer.page(m.page);return [m?.id,m?.type,m?.warp?.type,m?.auto,app.marks.adjust,app.unit,p?.notes?.[m.id]]}
export function propsPanel(app){
 const {marks,viewer}=app,m=marks.mark();
 if(!m||!OBJECTS.has(m.type))return empty('No hay nada elegido','Toca un objeto para ver sus medidas y ajustes.');
 const id=m.id,p=viewer.page(m.page),now=()=>marks.mark(id)??m,set=patch=>marks.update(id,patch,'panel-'+id+Object.keys(patch)),end=()=>app.seal(),u=UNITS[app.unit],size=()=>marks.dims(now()),fixed=m.type==='image';
 const at=k=>({unit:app.unit,step:app.unit==='in'?.05:1,end,get:()=>toView([now().x,now().y],p.dims,p.rot)[k]/u,set:v=>{const q=toView([now().x,now().y],p.dims,p.rot);q[k]=v*u;const [x,y]=toPage(q,p.dims,p.rot);set({x,y})}});
 const wide=k=>({unit:app.unit,step:app.unit==='in'?.05:1,min:.1,end,get:()=>size()[k]/u,set:v=>{const [w,hh]=size(),n=Math.max(1,v*u);if(m.type==='text')set({w:n,auto:false});else if(isLine(m))set({w:n});else if(fixed)set(k?{w:w*n/hh,h:n}:{w:n,h:hh*n/w});else set(k?{h:n}:{w:n})}});
 const note={font:'La fuente original de este PDF no tiene todas las letras que has escrito. Se usa una parecida.',glyphs:'La fuente no tiene alguno de estos caracteres y saldrá en blanco. Prueba otra fuente.',missing:'No se encuentra la imagen guardada. Usa Reemplazar para ponerla otra vez.'}[p?.notes?.[id]];
 const adj=k=>({get:()=>now().adjust?.[k]??(k==='color'?100:0),set:v=>set({adjust:{...now().adjust,[k]:v}}),end}),warp=k=>({get:()=>k==='at'?now().warp.at*100:now().warp[k],set:v=>set({warp:{...now().warp,[k]:k==='at'?v/100:v}}),end}),type=m.warp?.type;
 return [
  note&&h('div',{class:'note bad'},note),
  section(NAMES[m.type],h('div',{class:'pair'},num('Izquierda',at(0)),num('Arriba',at(1)),num(isLine(m)?'Largo':'Ancho',wide(0)),!isLine(m)&&m.type!=='text'&&num('Alto',wide(1)),num('Ángulo',{unit:'°',min:-360,max:360,end,get:()=>norm(now().angle+p.rot),set:v=>marks.turn(norm(v-p.rot))}),pick('Medidas en',[['mm','mm'],['in','pulgadas'],['pt','puntos']],{get:()=>app.unit,set:v=>app.setUnit(v)})),
   range('Opacidad',{min:5,unit:' %',end,get:()=>(now().opacity??1)*100,set:v=>set({opacity:v/100})}),h('div',{class:'line'},btn('Traer al frente','front',{text:true,onclick:()=>marks.stack(1)}),btn('Enviar al fondo','rear',{text:true,onclick:()=>marks.stack(-1)}))),
  m.type==='text'&&section('Párrafo',range('Interlineado',{min:80,max:300,step:5,unit:' %',end,get:()=>(now().leading??1.2)*100,set:v=>set({leading:v/100})}),!m.auto&&check('Ajustar el ancho al texto',{get:()=>now().auto,set:v=>set({auto:v})}),h('span',{class:'mu'},'Fondo'),color('Fondo',COLORS.note,{prefix:'Fondo',clear:'Sin fondo',end,get:()=>now().fill,set:v=>set({fill:v??undefined})})),
  m.type==='image'&&section('Doblar y deformar',seg('Forma',WARPS,{get:()=>now().warp?.type??'',set:v=>{set({warp:v?START[v]:undefined});end();marks.setAdjust(START[v]?.pts?'warp':null,true)}}),
   START[type]?.pts&&h('p',{class:'mu'},'Arrastra los puntos sobre la imagen.'),START[type]?.pts&&marks.adjust!=='warp'&&btn('Mostrar los puntos',null,{text:true,onclick:()=>marks.setAdjust('warp',true)}),
   (type==='fold'||type==='curve')&&seg('Dirección',[['v','Vertical'],['h','Horizontal']],warp('axis')),type==='fold'&&range('Posición del doblez',{min:5,max:95,unit:' %',...warp('at')}),(type==='fold'||type==='curve')&&range(type==='fold'?'Cuánto se dobla':'Cuánto se curva',{min:-100,max:100,...warp('amount')}),type==='fold'&&range('Sombra',{unit:' %',...warp('shade')})),
  m.type==='image'&&section('Ajustes de imagen',range('Luz',{min:-100,max:100,...adj('light')}),range('Contraste',{min:-100,max:100,...adj('contrast')}),range('Color',{max:200,unit:' %',...adj('color')}),range('Quitar fondo claro',{unit:' %',...adj('white')}),btn('Volver a los valores originales',null,{text:true,onclick:()=>{set({adjust:undefined});end()}})),
 ];
}
export function layersPanel(app){
 const e=app.now(),order=new Map(e.pages.map((p,i)=>[p.src,i])),list=e.marks.filter(m=>OBJECTS.has(m.type)&&order.has(m.page));
 if(!list.length)return empty('Todavía no hay objetos','Aquí verás los textos, imágenes y formas que añadas. El de más arriba tapa a los demás.');
 return [...order].map(([src,i])=>[i,list.filter(m=>m.page===src).reverse()]).filter(x=>x[1].length).map(([i,l])=>section('Página '+(i+1),h('ul',{class:'list'},l.map(m=>h('li',{},row(m.type==='text'?m.text:NAMES[m.type],{on:app.marks.selected===m.id,ic:{text:'type',image:'image'}[m.type]??m.type,onclick:()=>app.reveal(m)}))))));
}
