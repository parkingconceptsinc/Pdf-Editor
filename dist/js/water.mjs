// Marcas de agua: texto, logo o código QR, con plantillas y copias numeradas.
import {h,btn,icon,plural} from './ui.mjs';
import {track,range,num,field,check,pick,seg,color,section,empty,row} from './controls.mjs';
import {validRange} from './edits.mjs';
import {fractal,STYLES} from '../engine/fractal.mjs';
import {FONTS} from './properties.mjs';
const INKS=[['#7a1b36','Vino'],['#5a5e6b','Gris'],['#d62839','Rojo'],['#1769e0','Azul'],['#20222a','Negro']];
export const POSITIONS=['Arriba a la izquierda','Arriba en el centro','Arriba a la derecha','A la izquierda','En el centro','A la derecha','Abajo a la izquierda','Abajo en el centro','Abajo a la derecha'];
const DATA=[['{pagina}','Página'],['{total}','Total'],['{fecha}','Fecha'],['{archivo}','Archivo'],['{folio}','Folio'],['{huella}','Huella'],['{nombre}','Nombre'],['{copia}','Copia']];
const seedOf=()=>Math.random().toString(36).slice(2,10),SHOWN=6,THUMB=132;
const BASE={opacity:.2,angle:-45,tile:false,gap:60,pos:4,margin:24,behind:false,range:'all'};
export const fresh={
 text:()=>({...BASE,kind:'text',text:'CONFIDENCIAL',scale:70,color:'#7a1b36',font:'sans',bold:true,italic:false,outline:false}),
 qr:()=>({...BASE,kind:'qr',text:'{archivo} {huella}',scale:14,angle:0,opacity:1,pos:8}),
 fractal:()=>({...BASE,kind:'fractal',style:'julia',seed:seedOf(),color:'#7a1b36',color2:'#c08a2b',text:'{archivo} {fecha} {nombre} {copia}',code:true,scale:55,angle:0,opacity:.3}),
 image:asset=>({...BASE,kind:'image',asset,scale:35,angle:0}),
};
export const waterName=w=>w.kind==='image'?'Logo':w.kind==='qr'?'Código QR':w.kind==='fractal'?(w.text.trim()?'Fractal cifrado':'Fractal'):w.text.split('\n')[0]||'Texto vacío';
const PAGED=/\{(pagina|folio)\}/;
export const personal=e=>e.water.some(w=>/\{(nombre|copia)\}/.test(w.text??''));
export function posGrid(label,{get,set}){const g=seg(label,POSITIONS.map((n,i)=>[i,n,'dot']),{get,set});g.classList.add('pos');return g}

// Muestras de otras semillas del mismo estilo. Se vuelven a dibujar solo si cambia algo que se ve.
function variants(app,now,set,end){
 const box=h('div',{class:'variants',role:'group','aria-label':'Variaciones'});let drawn='';const list=()=>{if(!app.seeds.includes(now().seed))app.seeds=[now().seed,...app.seeds].slice(0,SHOWN);while(app.seeds.length<SHOWN)app.seeds.push(seedOf());return app.seeds};
 const more=()=>{app.seeds=[now().seed,...Array.from({length:SHOWN-1},seedOf)];draw()};
 const draw=()=>{
  const {style,color,color2,seed}=now(),key=JSON.stringify([style,color,color2,list()]);
  if(key!==drawn){drawn=key;box.replaceChildren(...list().map((s,i)=>{const c=h('canvas',{width:THUMB,height:THUMB}),f=fractal({style,seed:s,color,color2,n:THUMB});c.getContext('2d').putImageData(new ImageData(f.data,THUMB,THUMB),0,0);return h('button',{type:'button',class:'variant','aria-label':'Variación '+(i+1),'data-seed':s,onclick:()=>{set({seed:s});end()}},c)}))}
  for(const b of box.children)b.setAttribute('aria-pressed',String(b.dataset.seed===seed));
 };
 return [track(box,draw),btn('Crear otras variaciones','dice',{text:true,onclick:more})];
}
export const waterKey=app=>[app.now().water.map(w=>[w.id,waterName(w)]),app.water,app.templates.map(t=>t.id),/^(all|odd|even)$/.test(app.now().water.find(w=>w.id===app.water)?.range??'all'),app.now().water.find(w=>w.id===app.water)?.tile,!!app.now().water.find(w=>w.id===app.water)?.text?.trim(),app.sealed(),app.can('edit')];
export function waterPanel(app){
 const e=app.now(),w=e.water.find(x=>x.id===app.water),now=()=>app.now().water.find(x=>x.id===app.water)??w,end=()=>app.seal();
 const set=patch=>{const n=app.now();app.commit({...n,water:n.water.map(x=>x.id===app.water?{...x,...patch}:x)},'agua-'+app.water+Object.keys(patch))},of=(k,d)=>({get:()=>now()[k]??d,set:v=>set({[k]:v}),end});
 const plans=app.templates.length>0&&section('Plantillas',h('ul',{class:'list'},app.templates.map(t=>h('li',{class:'line tight'},row(t.name,{ic:'stamp',onclick:()=>app.useTemplate(t)}),btn('Borrar la plantilla '+t.name,'trash',{onclick:()=>app.dropTemplate(t)})))));
 if(!w)return [e.water.length?null:empty('Sin marcas de agua','Añade un fractal cifrado, un texto, un logo o un código QR. Se aplica a las páginas que elijas.'),plans];
 const custom=!/^(all|odd|even)$/.test(now().range),bad=h('small',{class:'bad',role:'alert'}),note=h('small',{class:'bad',role:'alert'}),warn=track(note,()=>{note.textContent=PAGED.test(now()?.text??'')?'El fractal es el mismo en todas las páginas: {pagina} y {folio} quedan vacíos.':''});
 return [
  e.water.length>1&&h('ul',{class:'list'},e.water.map(x=>h('li',{},row(waterName(x),{on:x.id===w.id,ic:{text:'type',image:'image',qr:'qr',fractal:'fractal'}[x.kind],onclick:()=>app.pickWater(x.id)})))),
  w.kind==='fractal'&&[
   section('Dibujo',seg('Estilo',STYLES,of('style')),variants(app,now,set,end),color('Color de los bordes',INKS,{...of('color'),tag:'Color 1'}),color('Color del interior',[['#c08a2b','Oro'],...INKS.slice(1)],{...of('color2'),tag:'Color 2'})),
   section('Mensaje y clave',field('Mensaje cifrado',{lines:2,max:200,placeholder:'Vacío: solo el dibujo',...of('text')}),
    h('div',{class:'chips',role:'group','aria-label':'Insertar un dato'},DATA.filter(([v])=>!PAGED.test(v)).map(([v,n])=>h('button',{type:'button',class:'chip',onclick:()=>{set({text:(now().text+' '+v).trim()});end()}},n))),
    warn,
    now().text.trim()&&[check('Código en el centro, para leerlo en papel',of('code')),
     h('div',{class:'line'},btn(app.sealed()?'Cambiar la clave':'Poner la clave','key',{text:true,onclick:()=>app.setSealKey()}),h('small',{class:'mu'},app.sealed()?'Clave lista en esta sesión.':'Te la pediré al exportar.'))])],
  w.kind!=='image'&&w.kind!=='fractal'&&section(w.kind==='qr'?'Contenido del QR':'Texto',field(w.kind==='qr'?'Contenido del QR':'Texto de la marca',{lines:2,max:300,...of('text')}),h('div',{class:'chips',role:'group','aria-label':'Insertar un dato'},DATA.map(([v,n])=>h('button',{type:'button',class:'chip',onclick:()=>{set({text:(now().text+' '+v).trim()});end()}},n)))),
  w.kind==='text'&&section('Letra',h('div',{class:'line'},pick('Fuente',FONTS,{...of('font'),bare:true}),check('Negrita',of('bold')),check('Solo contorno',of('outline'))),color('Color de la marca',INKS,of('color'))),
  section('Aspecto',range('Tamaño',{min:4,max:140,unit:' %',...of('scale')}),range('Ángulo',{min:-180,max:180,unit:'°',...of('angle')}),range('Opacidad',{min:3,unit:' %',end,get:()=>now().opacity*100,set:v=>set({opacity:v/100})}),
   check('Repetir en toda la página',of('tile')),now().tile&&range('Separación',{min:0,max:300,unit:' %',...of('gap')}),check('Detrás del contenido',of('behind'))),
  !now().tile&&section('Posición',posGrid('Posición',of('pos')),range('Margen',{max:120,unit:' pt',...of('margin')})),
  section('Páginas',pick('Aplicar a',[['all','Todas'],['odd','Impares'],['even','Pares'],['some','Elegidas']],{get:()=>custom?'some':now().range,set:v=>set({range:v==='some'?'1':v})}),custom&&field('Páginas elegidas',{placeholder:'1-3, 8',get:()=>now().range,end,set:v=>{const ok=validRange(v);bad.textContent=ok?'':'Escribe números o rangos, como 1-3, 8.';if(ok)set({range:v})}}),bad),
  h('div',{class:'line'},btn('Guardar como plantilla','stamp',{text:true,onclick:()=>app.saveTemplate(now())}),app.others()>0&&btn('Aplicar a todos los abiertos','copy',{text:true,onclick:()=>app.waterAll()}),btn('Quitar esta marca','trash',{text:true,onclick:()=>{const n=app.now();app.commit({...n,water:n.water.filter(x=>x.id!==w.id)});app.pickWater(app.now().water.at(-1)?.id)}})),plans];
}
