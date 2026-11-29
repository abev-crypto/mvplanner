import {bound,drag} from './gestures.js';

const modes=[
  ['select','Select','V','M5 3l13 10-7 1-3 7z'],
  ['hand','Hand','H','M7 12V7a1.5 1.5 0 0 1 3 0v4-6a1.5 1.5 0 0 1 3 0v6-5a1.5 1.5 0 0 1 3 0v6-4a1.5 1.5 0 0 1 3 0v7c0 4-2 6-6 6h-1c-2 0-4-1-5-3l-4-6q0-3 3-1l2 2'],
  ['razor','Razor','C','M3 14l11-11 7 7-11 11z M8 15l7-7 M9 11l4 4'],
  ['forward','Select forward','A','M3 5v14 M7 7l5 5-5 5 M14 7l5 5-5 5']
];
export function timelineTools(el,state,{split,select,pause,clear,guard}){
  const bar=document.querySelector('#timelineTools'),pane=el.parentElement;
  let mode='select';
  function activate(id){
    mode=id;el.dataset.tool=id;
    for(const b of bar.children)b.setAttribute('aria-pressed',b.dataset.tool===id);
  }
  for(const [id,label,key,path] of modes){
    const b=document.createElement('button');b.dataset.tool=id;b.setAttribute('aria-label',label);
    b.title=label+' ('+key+')'+(id==='forward'?' · Shift for all tracks':'');
    b.innerHTML='<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+path+'"/></svg>';
    b.onclick=()=>{activate(id);el.focus({preventScroll:true})};bar.append(b);
  }
  activate(mode);
  document.addEventListener('keydown',e=>{
    if(!state.p||document.body.classList.contains('review-mode')||document.querySelector('dialog[open]')||e.target.closest('input,textarea,select,[contenteditable=true]')||e.altKey)return;
    if((e.ctrlKey||e.metaKey)&&e.code==='KeyK'){
      const t=state.p.tracks.find(t=>t.id===state.track),c=t?.clips?.find(c=>c.id===state.clip);
      if(c&&state.f>c.start&&state.f<c.end){e.preventDefault();pause();guard(split)(t,c,state.f)}
    }else if(!e.ctrlKey&&!e.metaKey){
      const chosen=modes.find(m=>m[2]===e.key.toUpperCase());if(chosen){e.preventDefault();activate(chosen[0])}
    }
  });
  el.parentElement.addEventListener('pointerdown',e=>{
    if(mode==='select'||!state.p||e.button!==0||!el.contains(e.target)||e.target.closest('.trackHeader,.rowResize,.channelPicker'))return;
    e.stopImmediatePropagation();e.preventDefault();el.focus({preventScroll:true});
    if(mode==='hand'){
      const left=pane.scrollLeft,top=pane.scrollTop,x=e.clientX,y=e.clientY;
      drag(e,pane,ev=>pane.scrollTo(left+x-ev.clientX,top+y-ev.clientY),()=>{},()=>pane.scrollTo(left,top));return;
    }
    const lane=e.target.closest('[data-lane]'),t=state.p.tracks.find(t=>t.id===lane?.dataset.lane);
    if(!t?.clips)return;
    const box=lane.getBoundingClientRect(),frame=bound(Math.floor((e.clientX-box.left)*state.p.duration/box.width),0,state.p.duration-1);
    const c=t.clips.find(c=>c.start<=frame&&c.end>frame);
    pause();clear();
    if(mode==='razor'){if(c&&frame>c.start)guard(split)(t,c,frame);return}
    const ids=(e.shiftKey?state.p.tracks:[t]).flatMap(tr=>(tr.clips??[]).filter(c=>c.end>frame).map(c=>c.id));
    select(ids,c?.id);activate('select');
  },true);
  el.parentElement.addEventListener('dblclick',e=>{if(mode!=='select'&&el.contains(e.target))e.stopImmediatePropagation()},true);
}
