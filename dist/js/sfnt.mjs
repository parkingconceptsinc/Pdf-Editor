// Lee archivos de fuente TrueType y OpenType: nombre, estilo, medidas y permiso para incluirla en un PDF.
const view=b=>new DataView(b.buffer,b.byteOffset,b.byteLength),tag=(v,o)=>String.fromCharCode(v.getUint8(o),v.getUint8(o+1),v.getUint8(o+2),v.getUint8(o+3));
function tables(b,at=0){const v=view(b),n=v.getUint16(at+4),out=new Map();for(let i=0;i<n;i++){const o=at+12+i*16;out.set(tag(v,o),b.subarray(v.getUint32(o+8),v.getUint32(o+8)+v.getUint32(o+12)))}return out}
const known=b=>{if(b.length<12)return '';const v=view(b),t=v.getUint32(0);return t===0x00010000||t===0x74727565?'ttf':t===0x4f54544f?'otf':t===0x74746366?'ttc':t===0x774f4646?'woff':''};
// Une tablas sueltas en un archivo de fuente completo.
function pack(map,kind){
 const list=[...map].sort((a,b)=>a[0]<b[0]?-1:1),n=list.length,p=Math.floor(Math.log2(n)),out=new Uint8Array(12+16*n+list.reduce((s,[,d])=>s+(d.length+3&~3),0)),v=view(out);let at=12+16*n;
 v.setUint32(0,kind);v.setUint16(4,n);v.setUint16(6,16<<p);v.setUint16(8,p);v.setUint16(10,16*n-(16<<p));
 list.forEach(([t,d],i)=>{const o=12+i*16;for(let k=0;k<4;k++)out[o+k]=t.charCodeAt(k);out.set(d,at);let sum=0;for(let k=at;k<at+d.length;k+=4)sum=sum+v.getUint32(k)>>>0;v.setUint32(o+4,sum);v.setUint32(o+8,at);v.setUint32(o+12,d.length);at+=d.length+3&~3});return out;
}
export function fromWoff(b,inflate){
 const v=view(b),n=v.getUint16(12),map=new Map();for(let i=0;i<n;i++){const o=44+i*20,at=v.getUint32(o+4),len=v.getUint32(o+8),raw=v.getUint32(o+12),d=b.subarray(at,at+len);map.set(tag(v,o),new Uint8Array(len<raw?inflate(d):d))}return pack(map,v.getUint32(4));
}
function names(d){
 const out={};if(!d)return out;const v=view(d),n=v.getUint16(2),base=v.getUint16(4),rank={};
 for(let i=0;i<n;i++){const o=6+i*12,p=v.getUint16(o),lang=v.getUint16(o+4),id=v.getUint16(o+6);if(![1,2,6,16,17].includes(id))continue;const r=p===3?(lang===0x409?3:2):p===1?1:0;if(r<=(rank[id]??0))continue;
  const s=d.subarray(base+v.getUint16(o+10),base+v.getUint16(o+10)+v.getUint16(o+8));rank[id]=r;out[id]=p===3?Array.from({length:s.length>>1},(_,k)=>String.fromCharCode(s[k*2]<<8|s[k*2+1])).join(''):String.fromCharCode(...s)}
 return out;
}
function info(b,kind){
 const t=tables(b),head=t.get('head'),hhea=t.get('hhea'),os2=t.get('OS/2'),cmap=t.get('cmap');if(!head||!hhea||!cmap||!(t.has('glyf')||t.has('CFF ')))return null;
 const upm=view(head).getUint16(18),mac=view(head).getUint16(44),o=os2&&view(os2),sel=o?o.getUint16(62):0,typo=o&&sel&128,asc=(typo?o.getInt16(68):view(hhea).getInt16(4))/upm,desc=-(typo?o.getInt16(70):view(hhea).getInt16(6))/upm,n=names(t.get('name')),type=o?o.getUint16(8):0,style=n[17]??n[2]??'';
 // Permiso de la licencia: 2 prohíbe incluirla; 0x200 solo admite mapas de bits.
 return {family:(n[16]??n[1]??'').trim(),style,ps:n[6]??'',bold:o?(sel&32)>0||o.getUint16(4)>=600:(mac&1)>0,italic:o?(sel&1)>0:(mac&2)>0,weight:o?o.getUint16(4):400,allowed:!(((type&15)===2)||type&0x200),variable:t.has('fvar'),shift:.6+(asc-desc)/2,kind};
}
// Devuelve la fuente lista para usar, o null si no es una fuente que se pueda leer.
// `ps` elige una de las que trae una colección .ttc.
export function readFont(bytes,ps){
 try{
  const kind=known(bytes);if(!kind||kind==='woff')return null;if(kind!=='ttc'){const i=info(bytes,kind);return i&&{...i,bytes}}
  const v=view(bytes),n=v.getUint32(8);let first=null;
  for(let k=0;k<n;k++){const at=v.getUint32(12+k*4),one=pack(tables(bytes,at),v.getUint32(at)),i=info(one,known(one));if(!i)continue;const f={...i,bytes:one};if(!ps||i.ps===ps)return f;first??=f}
  return first;
 }catch{return null}
}
