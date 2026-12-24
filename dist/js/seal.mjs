// Mensajes cifrados de los fractales: AES-256-GCM con una clave derivada de la contraseña.
// La contraseña no se guarda. Sin ella no se puede leer el mensaje ni crear otro igual.
import {random} from '../engine/fractal.mjs';
export const MARK='RS1.';
const ROUNDS=600000,SALT=16,IV=12,TAG=16,enc=new TextEncoder(),bound=salt=>new Uint8Array([...enc.encode(MARK),...salt]);
const b64=u8=>btoa(String.fromCharCode(...u8)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,''),raw=s=>Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export const isSeal=s=>typeof s==='string'&&/^RS1\.[\w-]{59,}$/.test(s);
export async function sealKey(password,salt=crypto.getRandomValues(new Uint8Array(SALT))){
 const base=await crypto.subtle.importKey('raw',enc.encode(password.normalize('NFC')),'PBKDF2',false,['deriveKey']);
 return {salt,key:await crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',salt,iterations:ROUNDS},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt'])};
}
export async function lock(text,{key,salt}){
 const iv=crypto.getRandomValues(new Uint8Array(IV)),c=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:bound(salt)},key,enc.encode(text)));
 return MARK+b64(new Uint8Array([...salt,...iv,...c]));
}
export const saltOf=data=>raw(data.slice(MARK.length)).slice(0,SALT);
// Devuelve el mensaje, o null si la clave no es esa o si alguien cambió el contenido.
export async function unlock(data,{key}){
 try{const u=raw(data.slice(MARK.length));return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:u.slice(SALT,SALT+IV),additionalData:bound(u.slice(0,SALT))},key,u.slice(SALT+IV)))}catch{return null}
}
// Relleno para la vista previa: ocupa lo mismo que el mensaje cifrado, pero no contiene nada.
export function sample(text,seed){
 const R=random('muestra'+seed),n=Math.ceil((SALT+IV+TAG+enc.encode(text).length)*4/3),abc='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
 return MARK+Array.from({length:n},()=>abc[Math.floor(R()*64)]).join('');
}
// Clave al azar fácil de copiar a mano: sin letras que se confundan. 120 bits.
export function strongPassword(){const abc='ABCDEFGHJKLMNPQRSTUVWXYZ23456789',r=crypto.getRandomValues(new Uint8Array(24));return Array.from({length:6},(_,i)=>[...r.slice(i*4,i*4+4)].map(b=>abc[b%32]).join('')).join('-')}
