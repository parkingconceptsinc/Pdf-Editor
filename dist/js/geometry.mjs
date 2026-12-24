// Conversión entre la página (puntos, origen arriba a la izquierda) y la vista girada.
// `rot` es el giro añadido por la persona, en sentido horario.
export const size=({w,h},rot)=>rot%180?[h,w]:[w,h];
export function toView([x,y],{w,h},rot){return rot===90?[h-y,x]:rot===180?[w-x,h-y]:rot===270?[y,w-x]:[x,y]}
export function toPage([x,y],{w,h},rot){return rot===90?[y,h-x]:rot===180?[w-x,h-y]:rot===270?[w-y,x]:[x,y]}
export function rectOf(points){const xs=points.map(p=>p[0]),ys=points.map(p=>p[1]);return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]}
export const viewRect=([a,b,c,d],page,rot)=>rectOf([toView([a,b],page,rot),toView([c,d],page,rot)]);
export const pageRect=([a,b,c,d],page,rot)=>rectOf([toPage([a,b],page,rot),toPage([c,d],page,rot)]);
export const quadRect=q=>rectOf([[q[0],q[1]],[q[2],q[3]],[q[4],q[5]],[q[6],q[7]]]);
