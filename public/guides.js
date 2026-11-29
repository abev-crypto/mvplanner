import {$,esc} from './ui.js';
import {drag,bound} from './gestures.js';
import {uid} from './model.js';
const initial={divisions:3,color:'#d8e8e2',lineWidth:1,items:[]};
export function viewGuides(s,commit,guard){
  const layer=$('#guideLayer'),menu=$('#guides');
  const update=fn=>commit(p=>{p.guides??=structuredClone(initial);fn(p.guides)});
  let previous='';
  function draw(){
    if(!s.p)return;
    const g=s.p.guides??initial,mode=menu.value,key=JSON.stringify([mode,g,s.id]);if(key===previous)return;previous=key;
    layer.className=mode;layer.replaceChildren();layer.style.backgroundImage='';layer.style.backgroundSize='';
    if(mode!=='custom')return;
    const line=g.color+'aa '+g.lineWidth+'px, transparent '+g.lineWidth+'px';
    layer.style.backgroundImage='linear-gradient(to right,'+line+'),linear-gradient(to bottom,'+line+')';layer.style.backgroundSize=100/g.divisions+'% '+100/g.divisions+'%';
    layer.innerHTML=g.items.map(v=>'<i tabindex="0" class="guideLine '+v.axis+'" data-guide="'+esc(v.id)+'" title="Drag to move. Double-click to remove." style="'+(v.axis==='x'?'left':'top')+':'+v.position*100+'%"></i>').join('')+
      ['left','right','top','bottom'].map(edge=>'<i class="guideEdge '+edge+'" data-edge-guide="'+edge+'" title="Drag to add a guide"></i>').join('');
  }
  $('#guideConfig').onclick=()=>{const g=s.p.guides??initial,form=$('#guideOptions');form.hidden=!form.hidden;
    form.elements.divisions.value=g.divisions;form.elements.color.value=g.color;form.elements.lineWidth.value=g.lineWidth};
  $('#guideOptions').onchange=guard(async e=>{const {name,value}=e.target;await update(g=>{g[name]=name==='color'?value:bound(Math.round(Number(value)),name==='divisions'?2:1,name==='divisions'?32:5)})});
  $('#guideOptions').onsubmit=e=>e.preventDefault();
  menu.onchange=()=>{$('#guideConfig').hidden=menu.value!=='custom';$('#guideOptions').hidden=true;draw()};
  document.addEventListener('pointerdown',e=>{if(!e.target.closest('#guideConfig,#guideOptions'))$('#guideOptions').hidden=true});
  layer.onpointerdown=e=>{
    const target=e.target.closest('[data-guide],[data-edge-guide]');if(!target||e.button!==0)return;
    e.stopPropagation();const old=s.p.guides?.items.find(v=>v.id===target.dataset.guide),edge=target.dataset.edgeGuide;
    const axis=old?.axis??(['left','right'].includes(edge)?'x':'y'),prop=axis==='x'?'left':'top',r=layer.getBoundingClientRect();
    const line=old?target:document.createElement('i');if(!old){line.className='guideLine '+axis;layer.append(line)}
    let position=old?.position??0,moved=false;
    drag(e,target,ev=>{moved ||= Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)>2;
      position=bound(axis==='x'?(ev.clientX-r.left)/r.width:(ev.clientY-r.top)/r.height,0,1);line.style[prop]=position*100+'%';
    },guard(async()=>{if(!old)line.remove();if(moved)await update(g=>{if(old)g.items.find(v=>v.id===old.id).position=position;else g.items.push({id:uid(),axis,position})})}),()=>{if(old)line.style[prop]=old.position*100+'%';else line.remove()});
  };
  layer.onclick=e=>e.stopPropagation();
  layer.ondblclick=e=>{e.stopPropagation();const id=e.target.closest('[data-guide]')?.dataset.guide;if(id)guard(()=>update(g=>{g.items=g.items.filter(v=>v.id!==id)}))()};
  return draw;
}
