import {drag,bound,snapDelta} from './gestures.js';

export function timelineSelection(el,state,{commit,render,selectTrack,guard,pause}){
  el.tabIndex=0;
  el.addEventListener('pointerdown',e=>{if(!e.target.closest('input,textarea,select'))el.focus({preventScroll:true})},true);
  const selected=()=>new Set(state.selection??(state.clip?[state.clip]:[]));
  const elements=()=>[...el.querySelectorAll('.clip')];
  function select(ids,primary){
    const set=new Set(ids),id=set.has(primary)?primary:[...set].at(-1);
    const t=state.p.tracks.find(t=>t.clips?.some(c=>c.id===id));
    state.selection=[...set];state.clip=id??'';if(t)state.track=t.id;render();
  }
  function remove(){
    const ids=selected();if(!ids.size)return;
    return commit(p=>{for(const t of p.tracks)if(t.clips)t.clips=t.clips.filter(c=>!ids.has(c.id))}).then(()=>select([]));
  }
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.altKey)return;
    const lane=e.target.closest('[data-lane]'),clip=e.target.closest('[data-clip]');
    if((!lane&&e.target!==el)||e.target.closest('[data-range-id],[data-key],[data-note],[data-edge],[data-cue-index],[data-anim-frame]'))return;
    const t=state.p.tracks.find(t=>t.id===lane?.dataset.lane);
    if((!t&&lane&&lane.dataset.lane!=='feedback')||(t?.kind==='curve'&&!e.shiftKey))return;
    const add=e.ctrlKey||e.metaKey||e.shiftKey,ids=selected(),x=e.clientX,y=e.clientY;
    if(!clip||add){
      e.stopImmediatePropagation();
      const box=document.createElement('div');box.className='selectionBox';document.body.append(box);
      const candidates=elements().map(el=>({el,r:el.getBoundingClientRect()}));let result=new Set(),moved=false;
      drag(e,lane??el,ev=>{
        const left=Math.min(x,ev.clientX),right=Math.max(x,ev.clientX),top=Math.min(y,ev.clientY),bottom=Math.max(y,ev.clientY);
        if(!moved&&right-left+bottom-top>4){moved=true;pause()}
        Object.assign(box.style,{left:left+'px',top:top+'px',width:(right-left)+'px',height:(bottom-top)+'px'});
        result=new Set(add?ids:[]);for(const {el,r} of candidates){if(moved&&r.left<right&&r.right>left&&r.top<bottom&&r.bottom>top)result.add(el.dataset.clip);el.classList.toggle('selected',result.has(el.dataset.clip))}
      },()=>{box.remove();if(t)state.track=t.id;
        if(clip&&!moved){const id=clip.dataset.clip;ids.has(id)?ids.delete(id):ids.add(id);select(ids,id)}else select(result)},()=>{box.remove();render()});return;
    }
    const id=clip.dataset.clip;
    if(ids.size<2||!ids.has(id))return;
    e.stopImmediatePropagation();
    const members=[],others=[],length=state.p.duration;
    let min=-Infinity,max=Infinity;
    for(const tr of state.p.tracks){
      const rest=(tr.clips??[]).filter(c=>!ids.has(c.id));others.push(...rest);
      for(const c of (tr.clips??[]).filter(c=>ids.has(c.id))){
        members.push(c);
        min=Math.max(min,-c.start,...rest.filter(b=>b.end<=c.start).map(b=>b.end-c.start));
        max=Math.min(max,length-c.end,...rest.filter(b=>b.start>=c.end).map(b=>b.start-c.end));
      }
    }
    const magnets=[0,length,state.f,...others.flatMap(c=>[c.start,c.end]),...state.p.notes.map(n=>n.frame)];
    const selectedEls=elements().filter(el=>ids.has(el.dataset.clip));let delta=0;
    drag(e,lane,ev=>{
      if(Math.abs(ev.clientX-x)>4)pause();
      const raw=(ev.clientX-x)*length/lane.clientWidth;
      delta=Math.round(raw);
      if(state.snap!==false&&!ev.shiftKey&&Math.abs(ev.clientX-x)>3)delta=snapDelta(delta,members.flatMap(c=>[c.start,c.end]),magnets,7*length/lane.clientWidth);
      delta=bound(delta,min,max);for(const item of selectedEls)item.style.translate=(delta*lane.clientWidth/length)+'px 0';
    },guard(async()=>{if(!delta){select([id],id);return}
      await commit(p=>{for(const tr of p.tracks)for(const c of tr.clips??[])if(ids.has(c.id)){c.start+=delta;c.end+=delta}});
    }),render);
  },true);
  let moving='';
  el.addEventListener('dragstart',e=>{const label=e.target.closest('[data-track]');if(!label||label.dataset.track==='feedback')return;moving=label.dataset.track;e.dataTransfer.setData('application/x-cutline-track',moving);e.dataTransfer.effectAllowed='move'});
  el.addEventListener('dragover',e=>{const target=e.target.closest('.tlrow')?.querySelector('[data-track]');if(moving&&target&&target.dataset.track!=='feedback'){e.preventDefault();el.querySelector('.trackTarget')?.classList.remove('trackTarget');target.classList.add('trackTarget')}});
  el.addEventListener('dragend',()=>{moving='';el.querySelector('.trackTarget')?.classList.remove('trackTarget')});
  el.addEventListener('drop',e=>{const target=e.target.closest('.tlrow')?.querySelector('[data-track]'),from=moving;moving='';
    if(!from||!target||target.dataset.track==='feedback'||from===target.dataset.track)return;
    e.preventDefault();const id=target.dataset.track,after=e.clientY>target.getBoundingClientRect().top+target.offsetHeight/2;
    guard(()=>commit(p=>{const index=p.tracks.findIndex(t=>t.id===from),[tr]=p.tracks.splice(index,1);p.tracks.splice(p.tracks.findIndex(t=>t.id===id)+Number(after),0,tr);p.layerOrder='tracks'}))();
  });
  return {remove,select};
}