import {consumeWheel,emptyWheelGesture} from './wheel.js';
export const bound=(v,min,max)=>Math.min(max,Math.max(min,v));
export function onWheel(element,step){
  let gesture=emptyWheelGesture();
  element.addEventListener('wheel',e=>{
    if(!e.deltaY)return;e.preventDefault();e.stopPropagation();
    const result=consumeWheel(gesture,e.deltaY,e.deltaMode,performance.now());gesture=result.gesture;
    if(result.steps)step(result.direction*result.steps,e);
  },{passive:false});
}
export function drag(e,element,move,finish,cancel){
  const id=e.pointerId;e.preventDefault();element.setPointerCapture(id);
  const end=(ev,abort=false)=>{
    if(ev.pointerId!==undefined&&ev.pointerId!==id)return;
    element.removeEventListener('pointermove',motion);element.removeEventListener('pointerup',up);
    element.removeEventListener('lostpointercapture',lost);element.removeEventListener('pointercancel',lost);window.removeEventListener('blur',lost);window.removeEventListener('keydown',escape,true);
    if(element.hasPointerCapture(id))element.releasePointerCapture(id);
    if(abort)cancel?.();else{move(ev);finish(ev)}
  };
  const motion=ev=>{if(ev.pointerId===id)move(ev)};
  const up=ev=>end(ev),lost=ev=>end(ev,true),escape=ev=>{if(ev.key==='Escape'){ev.preventDefault();ev.stopImmediatePropagation();lost(ev)}};
  element.addEventListener('pointermove',motion);element.addEventListener('pointerup',up);element.addEventListener('lostpointercapture',lost);element.addEventListener('pointercancel',lost);window.addEventListener('keydown',escape,true);window.addEventListener('blur',lost);
}
export function snapDelta(delta,edges,targets,tolerance){
  let best=Infinity,correction=0;
  for(const edge of edges)for(const target of targets){
    const d=target-edge-delta;
    if(Math.abs(d)<=tolerance&&Math.abs(d)<best){best=Math.abs(d);correction=d}
  }
  return delta+correction;
}
export function targets(p,frame,exclude){
  return [0,p.duration,frame,...p.notes.filter(n=>n.id!==exclude).map(n=>n.frame),...p.tracks.flatMap(t=>(t.clips??[]).filter(c=>c.id!==exclude).flatMap(c=>[c.start,c.end]))];
}
export function curveBounds(keys){
  const values=keys.map(k=>k.value);return [Math.min(0,...values),Math.max(1,...values)];
}
