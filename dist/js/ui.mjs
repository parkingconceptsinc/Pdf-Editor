// Piezas pequeñas de interfaz.
import {ICONS} from './icons.mjs';
const SVG='http://www.w3.org/2000/svg';
export const $=id=>document.getElementById(id);
export function h(tag,props={},...kids){
 const e=document.createElement(tag);
 for(const [k,v] of Object.entries(props)){
  if(v===undefined||v===null||v===false)continue;
  if(k.startsWith('on'))e.addEventListener(k.slice(2),v);else if(k==='class')e.className=v;else if(k==='value')e.value=v;else if(k==='css')for(const [p,x] of Object.entries(v))e.style.setProperty(p,x);else e.setAttribute(k,v===true?'':v);
 }
 e.append(...kids.flat(Infinity).filter(k=>k!==undefined&&k!==null&&k!==false));return e;
}
export function svg(tag,attrs={}){const e=document.createElementNS(SVG,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);return e}
export function icon(name,size=20){const s=svg('svg',{class:'i',width:size,height:size,viewBox:'0 0 24 24','aria-hidden':'true'});s.append(svg('path',{d:ICONS[name]}));return s}
// Botón con icono. Sin `text`, la etiqueta queda para el lector de pantalla y la ayuda.
export const btn=(label,name,{text=false,class:c='',keys,...rest}={})=>h('button',{type:'button',class:(text?'btn ':'btn ico ')+c,title:text&&!keys?null:label+(keys?` (${keys})`:''),'aria-label':text?null:label,...rest},name&&icon(name),text&&h('span',{},label));
export const size=n=>n<1e6?`${Math.max(1,Math.round(n/1e3))} KB`:`${(n/1e6).toLocaleString('es',{maximumFractionDigits:1})} MB`;
export const plural=(n,one,many)=>`${n.toLocaleString('es')} ${n===1?one:many}`;
export function download(blob,name){const a=h('a',{href:URL.createObjectURL(blob),download:name});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),60000)}
let timer;
export function toast(message,{action,run}={}){
 const t=$('toast');clearTimeout(timer);t.replaceChildren(h('span',{},message),action&&h('button',{type:'button',class:'btn',onclick(){t.hidden=true;run()}},action)||'');t.hidden=false;timer=setTimeout(()=>{t.hidden=true},action?10000:6000);
}
// Devuelve el valor de la acción elegida, o null al cancelar.
export function dialog({title,body=[],actions,onopen}){
 return new Promise(resolve=>{
  const d=h('dialog',{'aria-labelledby':'dialog-title'},h('form',{method:'dialog'},h('h2',{id:'dialog-title'},title),h('div',{class:'body'},body),h('div',{class:'actions'},actions.map(a=>h('button',{value:a.value??'',class:'btn '+(a.class??''),autofocus:a.focus},a.label)))));
  d.addEventListener('close',()=>{d.remove();resolve(d.returnValue||null)});document.body.append(d);d.showModal();onopen?.();
 });
}
