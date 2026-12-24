// Archivo ZIP sin compresión: los PDF ya vienen comprimidos.
const TABLE=Uint32Array.from({length:256},(_,n)=>{for(let k=0;k<8;k++)n=n&1?0xedb88320^n>>>1:n>>>1;return n>>>0});
export function crc32(b){let c=~0;for(let i=0;i<b.length;i++)c=TABLE[(c^b[i])&255]^c>>>8;return ~c>>>0}
// Dos archivos con el mismo nombre se distinguen con (2), (3)...
export function unique(names){const seen=new Set();return names.map(n=>{const [,base,ext]=/^(.*?)(\.[^.]*)?$/s.exec(n);let out=n;for(let i=2;seen.has(out.toLowerCase());i++)out=`${base} (${i})${ext??''}`;seen.add(out.toLowerCase());return out})}
export function zip(files,when=new Date()){
 const names=unique(files.map(f=>f.name.replace(/[\\/:*?"<>|\x00-\x1f]/g,'_'))),parts=[],dir=[];let at=0,size=0;
 const time=when.getHours()<<11|when.getMinutes()<<5|when.getSeconds()>>1,date=Math.max(0,when.getFullYear()-1980)<<9|when.getMonth()+1<<5|when.getDate();
 files.forEach(({data},i)=>{
  const name=new TextEncoder().encode(names[i]),head=(sig,extra)=>{const v=new DataView(new ArrayBuffer(sig===0x04034b50?30:46));let p=0;const u2=x=>{v.setUint16(p,x,true);p+=2},u4=x=>{v.setUint32(p,x,true);p+=4};u4(sig);if(extra)u2(20);u2(20);u2(0x800);u2(0);u2(time);u2(date);u4(crc);u4(data.length);u4(data.length);u2(name.length);u2(0);if(extra){u2(0);u2(0);u2(0);u4(0);u4(at)}return new Uint8Array(v.buffer)};
  const crc=crc32(data),local=head(0x04034b50,false),central=head(0x02014b50,true);parts.push(local,name,data);dir.push(central,name);at+=local.length+name.length+data.length;size+=central.length+name.length;
 });
 const end=new DataView(new ArrayBuffer(22));end.setUint32(0,0x06054b50,true);end.setUint16(8,files.length,true);end.setUint16(10,files.length,true);end.setUint32(12,size,true);end.setUint32(16,at,true);
 return new Blob([...parts,...dir,end.buffer],{type:'application/zip'});
}
