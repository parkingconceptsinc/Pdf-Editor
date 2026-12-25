// Aplica los cambios a las páginas de un documento abierto y sabe devolverlas a su estado original.
// La vista previa y la copia final pasan por aquí.
import * as mupdf from '../vendor/mupdf/mupdf.js';
import {tokenize} from './text-replace.mjs';
import {process,plain} from './warp.mjs';
import {qr} from './qr.mjs';
import {fractal} from './fractal.mjs';
import {readable,standard,family,pageFonts,faithful,hex,BASE,LEADING} from './fonts.mjs';
import {layout,grid,paginate} from './layout.mjs';
import {segments,runsOf} from '../js/richtext.mjs';
import {size,toPage,pageRect,rectOf,quadRect} from '../js/geometry.mjs';
export const OBJECTS=new Set(['image','text','table','rect','ellipse','line','arrow']);
const PAD=6,NOTE_LEADING=1.2,PREVIEW_PIXELS=1.4e6,FINAL_PIXELS=9e6,QR_QUIET=4,PREVIEW_SIDE=640,FINAL_SIDE=1200;
// Clave privada de la imagen donde viaja el mensaje cifrado de un fractal.
export const SEAL='RugalSello';
export const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16)/255);
export const latin1=u8=>{let s='';for(let i=0;i<u8.length;i+=32768)s+=String.fromCharCode.apply(null,u8.subarray(i,i+32768));return s};
const bytesOf=s=>Uint8Array.from(s,c=>c.charCodeAt(0)),clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),n=v=>(Math.round(v*1e4)/1e4).toString().replace(/e.*/,''),nums=(...v)=>v.map(n).join(' ');
const mult=(a,b)=>[a[0]*b[0]+a[1]*b[2],a[0]*b[1]+a[1]*b[3],a[2]*b[0]+a[3]*b[2],a[2]*b[1]+a[3]*b[3],a[4]*b[0]+a[5]*b[2]+b[4],a[4]*b[1]+a[5]*b[3]+b[5]],apply=(m,[x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]];
const refs=a=>a.isArray()?Array.from({length:a.length},(_,i)=>a.get(i)):[];
export function contentOf(obj){const c=obj.get('Contents');return c.isStream()?latin1(c.readStream().asUint8Array()):refs(c).filter(s=>s.isStream()).map(s=>latin1(s.readStream().asUint8Array())).join('\n')}

// Imágenes que la página dibuja directamente, con su posición. `n` es su orden de aparición.
function placed(source,resources){
 let m=[1,0,0,1,0,0],args=[],from=0;const stack=[],out=[];
 for(const t of tokenize(source)){
  if(t.type!=='word'||['[',']','<<','>>'].includes(t.raw)){if(!args.length)from=t.start;args.push(t);continue}
  if(t.raw==='q')stack.push(m);else if(t.raw==='Q')m=stack.pop()??m;
  else if(t.raw==='cm'&&args.length===6)m=mult(args.map(a=>+a.raw),m);
  else if(t.raw==='Do'&&args.length===1){const ref=resources.get('XObject',args[0].raw.slice(1)),sub=ref.isStream()&&ref.get('Subtype');if(sub&&sub.isName()&&sub.asName()==='Image')out.push({n:out.length,m,ref,start:from,end:t.end})}
  args=[];
 }
 return out;
}
function balance(source){let depth=0,low=0;for(const t of tokenize(source))if(t.type==='word'){if(t.raw==='q')depth++;else if(t.raw==='Q')low=Math.min(low,--depth)}return [low,depth]}

export class Composer{
 #doc;#assets;#final;#pages=new Map();#fonts=new Map();#images=new Map();#decoded=new Map();#own=new Map();#glyphs=new Map();#story=null;
 // assets(id) -> {bytes, type}
 constructor(doc,assets,{final=false}={}){this.#doc=doc;this.#assets=assets;this.#final=final}

 // spec: {marks, erased, water, story}. Devuelve {boxes, notes, grids}: posición de cada marca, avisos y filas de cada tabla.
 apply(src,dims,spec){
  const key=JSON.stringify(spec);let st=this.#pages.get(src);
  if(st?.key===key)return st.out;if(!st&&!spec.marks.length&&!spec.erased.length&&!spec.water.length&&!spec.story)return {boxes:{},notes:{},grids:{}};
  if(st)this.#restore(st);else{const page=this.#doc.loadPage(src),obj=page.getObject();st={obj,contents:obj.get('Contents'),resources:obj.get('Resources'),annots:obj.get('Annots'),made:[],images:new Set()};this.#pages.set(src,st);page.destroy()}
  const old=st.made;st.made=[];st.used=new Set();const out=st.out={boxes:{},notes:{},grids:{}};
  if(spec.erased.length)this.#erase(src,st,spec.erased);
  const page=this.#doc.loadPage(src),inv=mupdf.Matrix.invert(page.getTransform()),pen=new Pen(this,src);
  try{
   const own=spec.marks.filter(m=>OBJECTS.has(m.type)||m.type==='redact'),notes=spec.marks.filter(m=>!OBJECTS.has(m.type)&&m.type!=='redact');
   const back=new Pen(this,src),front=new Pen(this,src);if(spec.story)pen.story(spec.story,out.notes);for(const w of spec.water)(w.behind?back:front).water(w,dims);
   for(const m of own)out.boxes[m.id]=m.type==='redact'?front.veil(m):(m.under?back:pen).object(m,out.notes,out.grids);
   for(const im of [...pen.images,...back.images,...front.images])st.used.add(im);
   this.#place(st,inv,dims,back,[pen,front]);
   if(notes.length){const list=this.#doc.newArray();for(const a of refs(st.obj.get('Annots')))list.push(a);st.obj.put('Annots',list);const live=this.#doc.loadPage(src);try{for(const m of notes)out.boxes[m.id]=this.#annotate(live,dims,m)}finally{live.destroy()}}
  }finally{page.destroy();for(const o of old)this.#doc.deleteObject(o);for(const k of st.images)if(!st.used.has(k)&&![...this.#pages.values()].some(p=>p!==st&&p.images.has(k)))this.#drop(k);st.images=st.used}
  st.key=key;return out;
 }
 // Las imágenes sin tratar no se borran: el motor las reconoce y las reutiliza.
 #drop(k){const im=this.#images.get(k);if(!im?.loose)return;const mask=im.ref.get('SMask');if(mask.isIndirect())this.#doc.deleteObject(mask);this.#doc.deleteObject(im.ref);this.#images.delete(k)}
 #restore(st){for(const [k,v] of [['Contents',st.contents],['Resources',st.resources],['Annots',st.annots]])v.isNull()?st.obj.delete(k):st.obj.put(k,v)}
 #stream(st,text){const s=this.#doc.addStream(bytesOf(text),{});st.made.push(s);return s}
 // Copia superficial de los recursos: otras páginas pueden compartir los originales.
 #resources(st,kinds){
  const from=st.obj.getInheritable('Resources'),res=this.#doc.newDictionary();if(from.isDictionary())from.forEach((v,k)=>res.put(k,v));
  for(const k of kinds){const sub=this.#doc.newDictionary(),had=res.get(k);if(had.isDictionary())had.forEach((v,x)=>sub.put(x,v));res.put(k,sub)}
  st.obj.put('Resources',res);return res;
 }
 #place(st,inv,dims,back,fronts){
  fronts=fronts.filter(p=>p.ops.length);if(!back.ops.length&&!fronts.length)return;
  const res=this.#resources(st,['XObject']),names=[];
  const form=pen=>{const name='Rugal'+names.length,ref=this.#doc.addStream(bytesOf(pen.ops.join('\n')),{Type:'XObject',Subtype:'Form',BBox:[0,0,dims.w,dims.h],Matrix:inv,Resources:pen.resources()});st.made.push(ref);names.push(name);res.get('XObject').put(name,ref);return `q /${name} Do Q\n`};
  const under=back.ops.length?form(back):'',over=fronts.map(form).join(''),orig=st.obj.get('Contents'),list=orig.isArray()?refs(orig):orig.isStream()?[orig]:[],[low,depth]=st.balance??=balance(contentOf(st.obj));
  const all=this.#doc.newArray();all.push(this.#stream(st,under+'q\n'.repeat(1-low)));for(const c of list)all.push(c);all.push(this.#stream(st,'\n'+'Q\n'.repeat(Math.max(0,1-low+depth))+over));st.obj.put('Contents',all);
 }
 // Quita del contenido lo que la persona ha sacado para editarlo. Nada de esto toca otras páginas.
 #erase(src,st,erased){
  let source=contentOf(st.obj);const gone=new Set(erased.filter(e=>e.kind==='image').map(e=>e.n)),quads=erased.filter(e=>e.kind==='text').flatMap(e=>e.quads);
  if(gone.size)for(const p of placed(source,st.obj.getInheritable('Resources')).reverse())if(gone.has(p.n))source=source.slice(0,p.start)+' '+source.slice(p.end);
  const c=this.#stream(st,source);st.obj.put('Contents',c);this.#resources(st,[]);if(!quads.length)return;
  // Sin las anotaciones: así no se aplican censuras ajenas ni se pierden los enlaces.
  st.obj.put('Annots',this.#doc.newArray());const page=this.#doc.loadPage(src);
  try{const a=page.createAnnotation('Redact');a.setQuadPoints(quads.map(middle));page.applyRedactions(false,0,0,0)}finally{page.destroy()}
  st.annots.isNull()?st.obj.delete('Annots'):st.obj.put('Annots',st.annots);
 }

 // Mira la página original, sin ninguno de los cambios.
 #pristine(src,fn){
  const st=this.#pages.get(src),now=st&&['Contents','Resources','Annots'].map(k=>[k,st.obj.get(k)]);if(st)this.#restore(st);const page=this.#doc.loadPage(src);
  try{return fn(page)}finally{page.destroy();if(st)for(const [k,v] of now)v.isNull()?st.obj.delete(k):st.obj.put(k,v)}
 }

 // --- Lo que la página ya contiene y se puede editar ---
 elements(src,dims,spec){
  this.apply(src,dims,{marks:[],erased:spec.erased,water:[]});const out=[],gone=new Set(spec.erased.filter(e=>e.kind==='image').map(e=>e.n));
  this.#pristine(src,page=>{const T=page.getTransform(),obj=page.getObject();for(const p of placed(contentOf(obj),obj.getInheritable('Resources')))if(!gone.has(p.n)&&!(p.ref.get('ImageMask').isBoolean()&&p.ref.get('ImageMask').asBoolean())){const m=mult(p.m,T);out.push({kind:'image',n:p.n,m,quad:[[0,1],[1,1],[0,0],[1,0]].flatMap(a=>apply(m,a))})}});
  const page=this.#doc.loadPage(src);try{
   out.push(...lines(page));return out;
  }finally{page.destroy()}
 }
 // Extrae una imagen de la página: los bytes originales si es una foto normal, o un PNG equivalente.
 extract(src,index){
  return this.#pristine(src,page=>{
   const obj=page.getObject(),p=placed(contentOf(obj),obj.getInheritable('Resources'))[index];
   if(!p)return null;const im=this.#doc.loadImage(p.ref),f=p.ref.get('Filter'),only=f.isArray()&&f.length===1?f.get(0):f,comps=im.getNumberOfComponents(),w=im.getWidth(),h=im.getHeight();
   if(only.isName()&&only.asName()==='DCTDecode'&&(comps===1||comps===3)&&p.ref.get('SMask').isNull()&&p.ref.get('Mask').isNull()&&p.ref.get('Decode').isNull())return {type:'image/jpeg',w,h,bytes:p.ref.readRawStream().asUint8Array().slice()};
   return {type:'image/png',w,h,bytes:encode(pixels(im),true)};
  });
 }

 // --- Fuentes e imágenes compartidas por todo el documento ---
 // En la copia final se reserva el sitio de cada fuente y, al terminar, se rellena solo con las letras usadas.
 fontRef(f){let ref=this.#fonts.get(f.key);if(!ref){ref=this.#final&&!f.exact?this.#doc.addObject({}):this.#doc.addFont(f.font);this.#fonts.set(f.key,ref);if(this.#final&&!f.exact)this.#glyphs.set(f.key,{ref,font:f.font,own:f.own,used:new Set([0])});else if(f.own)readable(this.#doc,ref,f.font)}return ref}
 used(f,gids){const u=this.#glyphs.get(f.key)?.used;if(u)for(const g of gids)u.add(g)}
 finish(){
  for(const {ref,font,own,used} of this.#glyphs.values()){
   const t=new mupdf.PDFDocument();try{const r=t.addFont(font);t.insertPage(-1,t.addPage([0,0,9,9],0,{Font:{F:r}},`BT /F 1 Tf <${[...used].map(hex).join('')}> Tj ET`));t.subsetFonts();this.#doc.graftObject(r).forEach((v,k)=>ref.put(k,v))}finally{t.destroy()}
   if(own)readable(this.#doc,ref,font,used);
  }
  this.#glyphs.clear();
 }
 family(id,bold,italic){return family(this.#assets,id,bold,italic)}
 // Elige la fuente de cada tramo: la original del PDF si tiene todas sus letras; si no, una parecida.
 faces(m,src,warn=()=>{}){
  const memo=new Map(),need=new Map(),idOf=o=>o.page+'/'+o.name;
  if(m.own||m.runs?.some(r=>r.own))for(const {from,to,...r} of segments(runsOf(m),0,m.text.length)){const own='own' in r?r.own:'font' in r||'bold' in r||'italic' in r?null:m.own;if(own)need.set(idOf(own),(need.get(idOf(own))??'')+m.text.slice(from,to))}
  return s=>{
   if(s.own){const f=this.#original({...s},need.get(idOf(s.own))??'');if(f)return f;warn('font')}
   const k=[s.font,!!s.bold,!!s.italic].join();let f=memo.get(k);if(!f){f=this.family(s.font,s.bold,s.italic);memo.set(k,f);if(f.lost)warn('face')}return f;
  };
 }
 // Reparte un documento largo una sola vez, aunque se dibujen muchas de sus páginas.
 paginate({part,head,foot,...m}){const key=JSON.stringify(m);if(this.#story?.key!==key)this.#story={key,out:paginate(m,m.frame,this.faces(m,0))};return this.#story.out}
 #original(m,text){
  const id=m.own.page+'/'+m.own.name,chars=[...new Set(text)].filter(c=>c!=='\n');let f=this.#own.get(id);
  if(!f){f=this.#pristine(m.own.page,p=>pageFonts(p).get(m.own.name))??{map:new Map()};f.asked=new Map();this.#own.set(id,f)}
  if(f.font&&!f.clash&&chars.every(c=>f.map.has(c)||c===' ')){
   const k=chars.sort().join('');if(!f.asked.has(k))f.asked.set(k,faithful(f.font,chars.filter(c=>f.map.has(c)).map(c=>f.map.get(c))));
   if(f.asked.get(k))return {key:'own:'+id,font:f.font,gid:c=>f.map.get(c)??-1,exact:true,shift:BASE[m.font]??BASE.sans};
  }
  return null;
 }
 image(asset,options){
  const key=JSON.stringify([asset,options]);let im=this.#images.get(key);
  if(!im){
   const a=asset&&this.#assets(asset);if(!a&&!options.code&&!options.fractal)return null;
   if(options.code){const m=qr(options.code),s=m.length+2*QR_QUIET,d=new Uint8ClampedArray(s*s*4).fill(255);m.forEach((r,y)=>r.forEach((on,x)=>{const o=((y+QR_QUIET)*s+x+QR_QUIET)*4;if(on)d[o]=d[o+1]=d[o+2]=0}));im={ref:this.#doc.addImage(new mupdf.Image(encode({w:s,h:s,data:d},true))),w:s,h:s}}
   else if(options.fractal){
    const {data,...f}=options.fractal,p=fractal({...f,n:this.#final?FINAL_SIDE:PREVIEW_SIDE});
    if(!this.#final){im={ref:this.#loose(p),w:p.w,h:p.h,loose:true,key};this.#images.set(key,im);return im}
    im={ref:this.#doc.addImage(new mupdf.Image(encode(p,true))),w:p.w,h:p.h};
    if(data){const old=im.ref.get(SEAL);im.ref.put(SEAL,this.#doc.newString(old.isString()?old.asString()+' '+data:data))}
   }
   else if(!options.crop&&!options.adjust&&!options.warp){const i=new mupdf.Image(a.bytes);im={ref:this.#doc.addImage(i),w:i.getWidth(),h:i.getHeight()}}
   else{
    const p=process(this.#pixels(asset,a),options,this.#final?FINAL_PIXELS:PREVIEW_PIXELS),opaque=a.type==='image/jpeg'&&!options.warp&&!options.adjust?.white;
    if(!this.#final){im={ref:this.#loose(p),w:p.w,h:p.h,loose:true,key};this.#images.set(key,im);return im}
    im={ref:this.#doc.addImage(new mupdf.Image(encode(p,!opaque))),w:p.w,h:p.h};
    // Una foto deformada se guarda como JPEG con su transparencia aparte: el PDF pesa mucho menos.
    if(a.type==='image/jpeg'&&!opaque&&im.ref.get('SMask').isStream()){const ref=this.#doc.addRawStream(encode(p,false),{Type:'XObject',Subtype:'Image',Width:p.w,Height:p.h,ColorSpace:'DeviceRGB',BitsPerComponent:8,Filter:'DCTDecode',SMask:im.ref.get('SMask')});this.#doc.deleteObject(im.ref);im.ref=ref}
   }
   im.key=key;this.#images.set(key,im);
  }
  return im;
 }
 #loose({w,h,data}){
  const color=new Uint8Array(w*h*3),alpha=new Uint8Array(w*h);for(let i=0,o=0;i<data.length;i+=4){color[o++]=data[i];color[o++]=data[i+1];color[o++]=data[i+2];alpha[i>>2]=data[i+3]}
  const base={Type:'XObject',Subtype:'Image',Width:w,Height:h,BitsPerComponent:8},mask=this.#doc.addStream(alpha,{...base,ColorSpace:'DeviceGray'});return this.#doc.addStream(color,{...base,ColorSpace:'DeviceRGB',SMask:mask});
 }
 #pixels(id,a){let p=this.#decoded.get(id);if(!p){p=pixels(new mupdf.Image(a.bytes));if(this.#decoded.size>1)this.#decoded.delete(this.#decoded.keys().next().value);this.#decoded.set(id,p)}return p}

 // --- Anotaciones estándar: nota, resaltado y lápiz ---
 #annotate(page,dims,m){
  const doc=this.#doc,own=page.getObject().getInheritable('Rotate'),turn=own.isNull()?0:own.asNumber(),a=page.createAnnotation({note:'FreeText',highlight:'Highlight',ink:'Ink'}[m.type]);
  // Los datos van antes que el dibujo: cambiarlos después haría que el motor lo rehiciera a su manera.
  a.getObject().put('NM',doc.newString(m.id));if(m.at){a.setCreationDate(new Date(m.at));a.setModificationDate(new Date(m.at))}
  if(m.type==='note')this.#note(a,m,dims,turn);
  else if(m.type==='highlight'){a.setQuadPoints(m.quads);a.setColor(rgb(m.color));a.update()}
  else{a.setInkList(m.strokes.map(s=>s.length>1?s:[s[0],[s[0][0]+.1,s[0][1]]]));a.setColor(rgb(m.color));a.setBorderWidth(m.width);a.update()}
  return a.getBounds();
 }
 // La nota se escribe en un recuadro interior y su aspecto final añade el fondo y el margen.
 #note(a,m,dims,turn){
  const doc=this.#doc,[vw,vh]=size(dims,m.rot),w=Math.min(m.w,vw),text=wrap(m.text,m.size,w-2*PAD-1,{...standard('sans'),wide:true}).map(l=>l.text),h=Math.min(vh,text.length*m.size*NOTE_LEADING+2*PAD);
  const p=toPageInverse([m.x,m.y],dims,m.rot),vx=clamp(p[0],0,vw-w),vy=clamp(p[1],0,vh-h);
  a.setRect(pageRect([vx+PAD,vy+PAD,vx+w-PAD,vy+h-PAD],dims,m.rot));a.setBorderWidth(0);a.setDefaultAppearance('Helv',m.size,[.11,.12,.16]);
  a.setContents(text.join('\n'));a.getObject().put('Rotate',((turn+m.rot)%360+360)%360);a.update();
  const inner=a.getObject().get('AP','N'),box=inner.get('BBox').asJS(),mt=inner.get('Matrix').isNull()?[1,0,0,1,0,0]:inner.get('Matrix').asJS(),r=rectOf([[box[0],box[1]],[box[2],box[1]],[box[0],box[3]],[box[2],box[3]]].map(q=>apply(mt,q)));
  // Copia independiente: al fijar el aspecto nuevo se sustituye el objeto generado.
  const copy=doc.addStream(inner.readStream(),{Type:'XObject',Subtype:'Form',BBox:inner.get('BBox'),Matrix:mt,Resources:inner.get('Resources')});
  a.setContents(m.text);a.setRect(pageRect([vx,vy,vx+w,vy+h],dims,m.rot));
  // El aspecto se mide en el espacio del PDF, que puede estar girado respecto a la página vista.
  const [x0,y0,x1,y1]=a.getObject().get('Rect').asJS(),W=x1-x0,H=y1-y0;
  a.setAppearance(null,null,mupdf.Matrix.identity,[0,0,W,H],{XObject:{T:copy}},`q ${nums(...rgb(m.color))} rg 0 0 ${W} ${H} re f Q q 1 0 0 1 ${PAD-r[0]} ${PAD-r[1]} cm /T Do Q`);
 }
}
const toPageInverse=([x,y],{w,h},rot)=>rot===90?[h-y,x]:rot===180?[w-x,h-y]:rot===270?[y,w-x]:[x,y];
// Franja central de una línea: borra sus letras sin rozar las líneas vecinas.
const middle=q=>{const mix=(a,b,k)=>a+(b-a)*k;return [mix(q[0],q[4],.35),mix(q[1],q[5],.35),mix(q[2],q[6],.35),mix(q[3],q[7],.35),mix(q[0],q[4],.65),mix(q[1],q[5],.65),mix(q[2],q[6],.65),mix(q[3],q[7],.65)]};

// Escribe operadores de dibujo en coordenadas de página: puntos, origen arriba a la izquierda.
class Pen{
 ops=[];images=[];#host;#src;#fonts={};#xo={};#gs={};
 constructor(host,src){this.#host=host;this.#src=src}
 resources(){return {Font:this.#fonts,XObject:this.#xo,ExtGState:this.#gs}}
 #alpha(v){if(v===undefined||v>=1)return '';const k='G'+Math.round(v*1000);this.#gs[k]={Type:'ExtGState',ca:v,CA:v};return `/${k} gs `}
 #named(table,letter,ref){const id=ref.asIndirect(),k=letter+id;table[k]=ref;return k}
 #turn(x,y,angle){const a=angle*Math.PI/180;return `${nums(Math.cos(a),Math.sin(a),-Math.sin(a),Math.cos(a),x,y)} cm`}
 veil(m){this.ops.push(`q ${this.#alpha(.62)}0 g ${m.quads.map(poly).join(' ')} f Q q .75 .1 .1 RG 1 w ${m.quads.map(poly).join(' ')} S Q`);const r=m.quads.map(quadRect);return [Math.min(...r.map(q=>q[0])),Math.min(...r.map(q=>q[1])),Math.max(...r.map(q=>q[2])),Math.max(...r.map(q=>q[3]))]}
 object(m,notes,grids={}){
  const start=`q ${this.#alpha(m.opacity)}${this.#turn(m.x,m.y,m.angle??0)}`;let {w,h}=m;
  if(m.type==='image'){
   const im=this.#host.image(m.asset,{crop:m.crop?.some(v=>v>0)?m.crop:undefined,adjust:plain(m.adjust)?undefined:m.adjust,warp:m.warp??undefined});
   if(!im){notes[m.id]='missing';this.ops.push(`${start} .8 G 1 w 0 0 ${nums(m.w,h)} re 0 0 m ${nums(m.w,h)} l S Q`)}
   else{this.images.push(im.key);const k=this.#named(this.#xo,'I',im.ref),fx=m.flipX?-1:1,fy=m.flipY?-1:1;this.ops.push(`${start} ${nums(fx*m.w,0,0,-fy*h,fx<0?m.w:0,fy<0?0:h)} cm /${k} Do Q`)}
  }else if(m.type==='table'){const t=this.#table(m,notes);({w,h}=t);grids[m.id]={xs:t.xs,ys:t.ys};this.ops.push(`${start} ${t.ops} Q`)}
  else if(m.type==='text'){const t=this.#text(m,m.auto?Infinity:m.w,notes);({w,h}=t);this.ops.push(`${start} ${m.fill?`${nums(...rgb(m.fill))} rg ${round(0,0,w,h,m.radius)} f `:''}${t.ops} Q`)}
  else this.ops.push(`${start} ${this.#shape(m)} Q`);
  return [m.x,m.y,m.x+w,m.y+h];
 }
 #text(m,width,notes){
  const pad=m.pad??(m.fill?PAD:0),cols=width===Infinity?1:Math.max(1,m.cols??1),gap=cols>1?m.gap??16:0,inner=width-2*pad,cw=(inner-gap*(cols-1))/cols;
  const L=layout(m,cw+(cw===Infinity?0:.01),this.#host.faces(m,this.#src,k=>{notes[m.id]=k}));if(L.missing.length)notes[m.id]='glyphs';
  if(width===Infinity){width=Math.max(m.size*.3,L.width)+2*pad;for(const l of L.lines)if(l.align!=='left')l.x+=(width-2*pad-l.width)*(l.align==='center'?.5:l.align==='right'?1:0)}
  if(cols===1)return {ops:this.#lines(L.lines,pad,pad),w:width,h:L.height+2*pad};
  // Columnas de altura parecida: la primera que cabe con el menor alto posible.
  const split=H=>{const out=[[]];let y0=0;for(const l of L.lines){if(out.at(-1).length&&l.y+l.h-y0>H+.01){out.push([]);y0=l.y}out.at(-1).push({...l,y:l.y-y0})}return out};
  let lo=Math.max(...L.lines.map(l=>l.h)),hi=L.height;for(let i=0;i<24&&hi-lo>.2;i++){const mid=(lo+hi)/2;split(mid).length<=cols?hi=mid:lo=mid}const parts=split(hi);
  return {ops:parts.map((p,i)=>this.#lines(p,pad+i*(cw+gap),pad)).join(' '),w:width,h:Math.max(...parts.flat().map(l=>l.y+l.h))+2*pad};
 }
 // Escribe renglones ya repartidos. Las letras seguidas con el mismo formato van juntas.
 #lines(lines,ox,oy){
  let ops='',bars='',font='',ink='',track=0;
  const draw=(cells,x,y,stretch)=>{
   let run=null,bar=null;const end=()=>{if(!run)return;const {f,s}=run.c,k=this.#named(this.#fonts,'F',this.#host.fontRef(f)),want=`/${k} ${n(s.size)} Tf`,color=nums(...rgb(s.color)),tr=(s.tracking??0)*s.size/1000;if(want!==font)ops+=' '+(font=want);if(color!==ink)ops+=` ${ink=color} rg`;if(tr!==track)ops+=` ${n(track=tr)} Tc`;ops+=` 1 0 0 -1 ${nums(run.x,y)} Tm <${run.g.map(hex).join('')}> Tj`;this.#host.used(f,run.g);run=null};
   const rule=()=>{if(bar)for(const [on,dy] of [[bar.s.underline,.1],[bar.s.strike,-.29]])if(on)bars+=` ${nums(...rgb(bar.s.color))} rg ${nums(bar.x,y+bar.s.size*dy,bar.to-bar.x,bar.s.size*.06)} re f`;bar=null};
   for(const c of cells){
    const lined=c.s.underline||c.s.strike;if(bar&&bar.s!==c.s)rule();if(lined&&!bar)bar={s:c.s,x,to:x};
    // Las letras que la fuente original no incluye, como a veces el espacio, solo avanzan.
    if(c.g<0)end();else{if(run&&(run.c.s!==c.s||run.c.f.key!==c.f.key))end();run??={c,x,g:[]};run.g.push(c.g)}
    x+=c.w;if(stretch&&c.c===' '){x+=stretch;end()}if(bar)bar.to=x;
   }
   end();rule();
  };
  for(const l of lines){const y=oy+l.y+l.base;if(l.mark)draw(l.mark,ox+l.markX,y,0);draw(l.cells,ox+l.x,y,l.stretch)}
  return ops?`BT${ops}${track?' 0 Tc':''} ET${bars}`:'';
 }
 #table(m,notes,rows){
  const faces=new Map(),g=grid(m,s=>{const k=[s.font,!!s.bold,!!s.italic].join();let f=faces.get(k);if(!f){f=this.#host.family(s.font,s.bold,s.italic);faces.set(k,f);if(f.lost)notes[m.id]='face'}return f});
  if(g.missing.length)notes[m.id]='glyphs';return {...g,ops:this.#rows(m,g,rows??g.rows.map((_,r)=>[r,g.ys[r]]))};
 }
 // rows: [[fila, altura a la que va]]. Así una tabla larga se dibuja por partes.
 #rows(m,g,rows,ox=0){
  const pad=m.pad??5,line=m.lines??'rows',lw=m.lineWidth??.6,fill=(c,x,y,w,h)=>`${nums(...rgb(c))} rg ${nums(x,y,w,h)} re f `;let ops='',text='',rules='';
  for(const [r,y] of rows){
   const row=g.rows[r],body=m.head?r-1:r;if(row.head&&m.headFill)ops+=fill(m.headFill,ox,y,g.w,row.h);else if(!row.head&&m.zebra&&body%2)ops+=fill(m.zebra,ox,y,g.w,row.h);
   row.cells.forEach((c,k)=>{const own=m.rows[r][k]?.fill;if(own)ops+=fill(own,ox+g.xs[k],y,g.xs[k+1]-g.xs[k],row.h);const t=this.#lines(c.lines,ox+g.xs[k]+pad,y+(row.h-c.height)/2);if(t)text+=t+' '});
   if(line!=='none')rules+=`${nums(ox,y+row.h)} m ${nums(ox+g.w,y+row.h)} l `;
  }
  const [r0,y0]=rows[0],[r1,y1]=rows.at(-1),end=y1+g.rows[r1].h;if(line==='all'){rules+=`${nums(ox,y0)} m ${nums(ox+g.w,y0)} l `;for(const x of g.xs)rules+=`${nums(ox+x,y0)} m ${nums(ox+x,end)} l `}
  return ops+text+(rules?`${nums(...rgb(m.border??'#c9ccd4'))} RG ${n(lw)} w ${rules}S`:'');
 }
 // Parte de un documento largo que toca en esta página, con su encabezado y su pie.
 story(s,notes){
  const {parts,missing}=this.#host.paginate(s),part=parts[s.part]??[],[t,r,b,l]=s.margin;if(missing.length)notes.story='glyphs';
  const small=(text,align,y)=>{if(!text?.trim())return;const m={text,font:s.small.font,size:s.small.size,color:s.small.color,align},L=layout(m,s.frame.w,this.#host.faces(m,0));this.ops.push(`q ${this.#lines(L.lines,l,y(L.height))} Q`)};
  small(s.head?.text,s.head?.align,h=>Math.max(8,(t-h)/2));
  // Se escribe en el orden de lectura: así se copia y lo lee en voz alta un lector de pantalla.
  let lines=[],table=null;const flush=()=>{if(lines.length)this.ops.push(`q ${this.#lines(lines,l,t)} Q`);if(table)this.ops.push(`q ${this.#rows(table.u.table,table.u.grid,table.rows,l)} Q`);lines=[];table=null};
  for(const {u,y} of part){
   if(u.kind==='line'){if(table)flush();lines.push({...u.l,y});continue}
   if(u.kind==='row'){if(lines.length||(table&&table.u.par!==u.par))flush();table??={u,rows:[]};table.rows.push([u.r,t+y]);continue}
   flush();const im=this.#host.image(u.block.asset,{});if(!im){notes.story='missing';continue}this.images.push(im.key);this.ops.push(`q ${nums(u.w,0,0,-u.h,l+u.x,t+y+u.h)} cm /${this.#named(this.#xo,'I',im.ref)} Do Q`);
  }
  flush();small(s.foot?.text,s.foot?.align,h=>t+s.frame.h+Math.max(6,(b-h)/2));
 }
 #shape({type,w,h,color,width,fill,dash,radius}){
  const s=width/2,paint=fill&&width?'B':fill?'f':'S',head=`${nums(...rgb(color))} RG ${fill?nums(...rgb(fill))+' rg ':''}${n(width)} w ${dash?`[${nums(width*3,width*2)}] 0 d `:''}`;
  if(type==='rect')return `${head}0 j ${round(s,s,Math.max(.1,w-width),Math.max(.1,h-width),radius)} ${paint}`;
  if(type==='ellipse'){const rx=Math.max(.1,w/2-s),ry=Math.max(.1,h/2-s),cx=w/2,cy=h/2,k=.5523,c=(...v)=>nums(...v)+' c ';return `${head}${nums(cx+rx,cy)} m ${c(cx+rx,cy+ry*k,cx+rx*k,cy+ry,cx,cy+ry)}${c(cx-rx*k,cy+ry,cx-rx,cy+ry*k,cx-rx,cy)}${c(cx-rx,cy-ry*k,cx-rx*k,cy-ry,cx,cy-ry)}${c(cx+rx*k,cy-ry,cx+rx,cy-ry*k,cx+rx,cy)}h ${paint}`}
  const tip=type==='arrow'?Math.min(w,width*4+4):0;return `${head}${type==='line'?'1 J ':''}0 0 m ${nums(Math.max(.1,w-tip*.8),0)} l S${tip?` [] 0 d ${nums(...rgb(color))} rg ${nums(w,0)} m ${nums(w-tip,-tip*.45)} l ${nums(w-tip,tip*.45)} l f`:''}`;
 }
 // Marca de agua: se mide en la página tal como se ve y se coloca recta respecto a ella.
 water(w,dims){
  const rot=w.rot??0,[W,H]=size(dims,rot),o=toPage([0,0],dims,rot),ex=toPage([1,0],dims,rot),ey=toPage([0,1],dims,rot),view=[ex[0]-o[0],ex[1]-o[1],ey[0]-o[0],ey[1]-o[1],o[0],o[1]];let bw,bh,draw;
  if(w.kind==='text'){
   const f=this.#host.family(w.font??'sans',w.bold,w.italic),rows=wrap(w.text,100,Infinity,f),wide=Math.max(1,...rows.map(r=>r.width)),fs=w.size??W*w.scale/wide,k=this.#named(this.#fonts,'F',this.#host.fontRef(f)),c=nums(...rgb(w.color));bw=wide*fs/100;if(w.size){bw=wide*w.size/100}else{bw=W*w.scale/100}
   const s=w.size??bw/wide*100;bh=rows.length*s*LEADING;for(const r of rows)this.#host.used(f,r.glyphs.filter(g=>g>=0));
   draw=`${c} rg ${c} RG ${w.outline?`1 Tr ${n(s*.025)} w `:''}BT /${k} ${n(s)} Tf ${rows.map((r,i)=>`1 0 0 -1 ${nums((bw-r.width*s/100)/2,i*s*LEADING+s*f.shift)} Tm <${r.glyphs.filter(g=>g>=0).map(hex).join('')}> Tj`).join(' ')} ET`;
  }else{
   const {style,seed,color,color2,code,data}=w,im=w.kind==='qr'?this.#host.image(null,{code:w.text}):w.kind==='fractal'?this.#host.image(null,{fractal:{style,seed,color,color2,...(data&&{data,...(code&&{code:data})})}}):this.#host.image(w.asset,{adjust:plain(w.adjust)?undefined:w.adjust});if(!im)return;this.images.push(im.key);
   bw=W*w.scale/100;bh=bw*im.h/im.w;draw=`q ${nums(bw,0,0,-bh,0,bh)} cm /${this.#named(this.#xo,'I',im.ref)} Do Q`;
  }
  const a=(w.angle??0)*Math.PI/180,cos=Math.cos(a),sin=Math.sin(a),put=(cx,cy)=>`q ${nums(cos,sin,-sin,cos,cx-cos*bw/2+sin*bh/2,cy-sin*bw/2-cos*bh/2)} cm ${draw} Q`,aw=Math.abs(cos)*bw+Math.abs(sin)*bh,ah=Math.abs(sin)*bw+Math.abs(cos)*bh,out=[];
  if(w.tile){
   // Filas alternas desplazadas, orientadas con la propia marca.
   const gap=1+(w.gap??60)/100,sx=Math.max(8,bw*gap),sy=Math.max(8,Math.max(bh,bw*.12)*gap*1.4),R=Math.hypot(W,H)/2+Math.max(bw,bh),nx=Math.min(60,Math.ceil(R/sx)),ny=Math.min(90,Math.ceil(R/sy));
   for(let j=-ny;j<=ny;j++)for(let i=-nx;i<=nx;i++){const x=(i+(j%2?.5:0))*sx,y=j*sy,cx=W/2+x*cos-y*sin,cy=H/2+x*sin+y*cos;if(cx>-aw/2&&cx<W+aw/2&&cy>-ah/2&&cy<H+ah/2)out.push(put(cx,cy))}
  }else{const g=w.margin??24,[py,px]=[Math.floor((w.pos??4)/3),(w.pos??4)%3];out.push(put(px===0?g+aw/2:px===1?W/2:W-g-aw/2,py===0?g+ah/2:py===1?H/2:H-g-ah/2))}
  this.ops.push(`q ${this.#alpha(w.opacity)}${nums(...view)} cm ${out.join('\n')} Q`);
 }
}
// Rectángulo, con las esquinas redondeadas si se pide.
function round(x,y,w,h,r=0){
 r=Math.min(r,w/2,h/2);if(!(r>0))return nums(x,y,w,h)+' re';const k=r*.4477,X=x+w,Y=y+h;
 return `${nums(x+r,y)} m ${nums(X-r,y)} l ${nums(X-k,y,X,y+k,X,y+r)} c ${nums(X,Y-r)} l ${nums(X,Y-k,X-k,Y,X-r,Y)} c ${nums(x+r,Y)} l ${nums(x+k,Y,x,Y-k,x,Y-r)} c ${nums(x,y+r)} l ${nums(x,y+k,x+k,y,x+r,y)} c h`;
}
const poly=q=>`${nums(q[0],q[1])} m ${nums(q[2],q[3])} l ${nums(q[6],q[7])} l ${nums(q[4],q[5])} l h`;

// Reparte el texto en renglones con las medidas reales de la fuente.
export function wrap(text,size,width,f){
 const rows=[],missing=new Set(),gid=c=>{const g=f.gid(c);if(g===0&&c.trim())missing.add(c);return g},adv=g=>g<0?size*.25:g===0&&f.wide?size:f.font.advanceGlyph(g)*size;
 for(const para of text.replace(/\t/g,'    ').split(/\r?\n/)){
  let row={text:'',glyphs:[],width:0};const flush=()=>{const trail=/\s*$/.exec(row.text)[0];if(trail){const g=row.glyphs.splice(row.glyphs.length-[...trail].length);row.width-=g.reduce((s,x)=>s+adv(x),0);row.text=row.text.slice(0,row.text.length-trail.length)}rows.push(row);row={text:'',glyphs:[],width:0}};
  for(const word of para.match(/\s+|\S+/g)??[]){
   const g=[...word].map(gid),w=g.reduce((s,x)=>s+adv(x),0);
   if(row.width+w<=width){row.text+=word;row.glyphs.push(...g);row.width+=w;continue}
   if(/^\s/.test(word)){flush();continue}
   if(row.text)flush();
   [...word].forEach((c,i)=>{const cw=adv(g[i]);if(row.text&&row.width+cw>width)flush();row.text+=c;row.glyphs.push(g[i]);row.width+=cw});
  }
  flush();
 }
 return Object.assign(rows,{missing:[...missing]});
}
// Líneas de texto de la página con su letra, tamaño y color.
function lines(page){
 const out=[],st=page.toStructuredText('preserve-whitespace');let cur=null,block=-1;
 try{st.walk({
  beginTextBlock(){block++},
  beginLine(bbox,wmode,dir){cur={kind:'text',block,text:'',dir,chars:[]}},
  onChar(c,origin,font,size,quad,color){cur.chars.push({c,origin,font,size,quad,color});cur.text+=c},
  endLine(){if(cur?.text.trim())out.push(finish(cur));cur=null},
 })}finally{st.destroy()}
 return out;
}
function finish({text,dir,chars,block}){
 const ink=chars.filter(c=>c.c.trim()),a=ink[0],z=ink.at(-1),key=c=>c.font.getName()+Math.round(c.size*3)+c.color,same=ink.every(c=>key(c)===key(a)),runs=[];if(!same){let k=null;for(const c of chars.slice(chars.indexOf(a),chars.lastIndexOf(z)+1)){if(c.c.trim()&&key(c)!==k){k=key(c);runs.push({n:0,...faceOf(c)})}runs.at(-1).n+=c.c.length}}
 return {kind:'text',block,text:text.trim(),quad:[a.quad[0],a.quad[1],z.quad[2],z.quad[3],a.quad[4],a.quad[5],z.quad[6],z.quad[7]],x:a.origin[0],y:a.origin[1],angle:Math.round(Math.atan2(dir[1],dir[0])*1800/Math.PI)/10,...faceOf(a),same,...(!same&&{runs})};
}
// Letra, tamaño y color de un carácter del PDF.
function faceOf({font,size,color:k}){
 const name=font.getName(),col=k.length===3?k:k.length===4?[0,1,2].map(i=>(1-k[i])*(1-k[3])):[k[0],k[0],k[0]];
 return {size,color:'#'+col.map(v=>Math.round(clamp(v??0,0,1)*255).toString(16).padStart(2,'0')).join(''),
  own:name,font:font.isMono()?'mono':font.isSerif()||/times|georgia|garamond|roman|serif(?!.*sans)/i.test(name)?'serif':'sans',bold:font.isBold()||/bold|black|semibold/i.test(name),italic:font.isItalic()||/italic|oblique/i.test(name)};
}
// Píxeles RGBA sin premultiplicar, con la transparencia de la imagen si la tiene.
export function pixels(im){
 const w=im.getWidth(),h=im.getHeight(),raw=im.toPixmap(),pix=raw.getColorSpace()&&raw.getNumberOfComponents()-raw.getAlpha()===3&&raw.getColorSpace().getType?.()==='RGB'?raw:raw.convertToColorSpace(mupdf.ColorSpace.DeviceRGB,true);
 const d=pix.getPixels(),c=pix.getNumberOfComponents(),pw=pix.getWidth(),ph=pix.getHeight(),stride=pix.getStride(),out=new Uint8ClampedArray(pw*ph*4),mk=im.getMask(),mp=mk?.toPixmap(),md=mp?.getPixels();
 for(let y=0;y<ph;y++)for(let x=0;x<pw;x++){const i=y*stride+x*c,o=(y*pw+x)*4,a=c===4?d[i+3]:255,k=a?255/a:0;out[o]=d[i]*k;out[o+1]=d[i+1]*k;out[o+2]=d[i+2]*k;out[o+3]=md?md[Math.floor(y*mp.getHeight()/ph)*mp.getStride()+Math.floor(x*mp.getWidth()/pw)*mp.getNumberOfComponents()]:a}
 if(pix!==raw)pix.destroy();raw.destroy();mp?.destroy();return {w:pw,h:ph,data:out};
}
// PNG con transparencia o JPEG sobre blanco.
export function encode({w,h,data},alpha){
 const pix=new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB,[0,0,w,h],alpha),d=pix.getPixels(),stride=pix.getStride(),c=alpha?4:3;
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){const i=(y*w+x)*4,o=y*stride+x*c,a=data[i+3]/255;for(let k=0;k<3;k++)d[o+k]=alpha?data[i+k]*a:data[i+k]*a+(1-a)*255;if(alpha)d[o+3]=data[i+3]}
 try{return alpha?pix.asPNG():pix.asJPEG(92)}finally{pix.destroy()}
}
