import {clipRanges,rangeTypes} from './clip-ranges.js';
import {isAnimated} from './animation.js';
import {bound} from './gestures.js';

export function timelineMenu(timeline,state,api){
  let menu;
  const close=()=>{menu?.remove();menu=null};
  document.addEventListener('pointerdown',e=>{if(!menu?.contains(e.target))close()},true);
  window.addEventListener('blur',close);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')close()});
  timeline.addEventListener('contextmenu',e=>{
    close();if(e.target.closest('.keyMarker,.curve-key,.poseKey,input'))return;
    const row=e.target.closest('.tlrow'),id=row?.dataset.owner??row?.querySelector('[data-track]')?.dataset.track;
    if(!id)return;
    const t=state.p.tracks.find(t=>t.id===id),header=e.target.closest('.trackHeader,.channelPicker');
    const rect=timeline.querySelector('.ruler .lane').getBoundingClientRect();
    const f=header?state.f:bound(Math.floor((e.clientX-rect.left)/rect.width*state.p.duration),0,state.p.duration-1);
    const clipId=e.target.closest('[data-clip]')?.dataset.clip??e.target.closest('[data-segment]')?.dataset.segment;
    const c=t?.clips?.find(v=>v.id===clipId),rid=e.target.closest('[data-range-id]')?.dataset.rangeId;
    const r=c&&clipRanges(c).find(v=>v.id===rid);
    e.preventDefault();api.pause();const owner=state.id;
    menu=document.createElement('div');menu.className='valueMenu timelineMenu';menu.setAttribute('role','menu');
    const add=(name,action)=>{const b=document.createElement('button');b.type='button';b.textContent=name;b.setAttribute('role','menuitem');
      b.onclick=()=>{close();if(owner===state.id)api.run(action)()};menu.append(b)};
    if(t){
      if(t.kind==='curve')add('Set key here',()=>api.curveKey(t,f));
      else add('Add clip',()=>api.addClip(id,f));
      if(t.kind==='lyrics')add('Import lyrics…',()=>api.lyrics(id,f));
      if(r){
        add('Edit range…',()=>api.editRange(t,c,r));
        add('Remove range',()=>api.removeRange(c,r));
      }
      if(c){
        if(isAnimated(t.kind))add('Set pose key here',()=>api.pose(t,c,f));
        if(c.cues)add('Add lyric cue here',()=>api.cue(c,f));
        if(c.asset&&f>c.start&&f<c.end)add('Split here',()=>api.split(t,c,f));
        if(['video','image'].includes(t.kind)){
          if(!clipRanges(c).some(r=>r.type==='dissolve'))add('Cross dissolve',()=>api.addRange(t,c,'dissolve',f));
          for(const type of ['fadeIn','fadeOut'])add(rangeTypes[type],()=>api.addRange(t,c,type,f));
        }
        if(c.preset)add('Time direction preset…',()=>api.timePreset(t,c));
        add('Duplicate clip',()=>api.duplicate(t,c));
        add('Direction range…',()=>api.addRange(t,c,'direction',f));
        add('Edit clip…',()=>api.editClip(id,c.id));
        add('Delete clip',()=>api.removeClip(t,c));
      }
      add('Track settings…',()=>api.track(t));
    }else if(id==='feedback'){
      add('Add feedback here',()=>api.feedback(f,e.clientX,e.clientY));
      const note=e.target.closest('[data-note]')?.dataset.note;if(note)add('Go to feedback',()=>api.note(note));
    }
    if(!menu.childElementCount){close();return}
    document.body.append(menu);menu.style.left=bound(e.clientX,2,innerWidth-menu.offsetWidth-2)+'px';menu.style.top=bound(e.clientY,2,innerHeight-menu.offsetHeight-2)+'px';
    menu.querySelector('button').focus();
  });
}
