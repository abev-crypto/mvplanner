import {positionLayer} from './player.js';
import {$} from './ui.js';
import {onWheel,bound,drag} from './gestures.js';
export function surface(s,playback,onMoveNote,pin,savePosition,editLyric){
  const stage=$('#stage'),picture=$('#picture');let zoom=1,x=0,y=0,initialPlay=false,suppress=false;
  function transform(){
    const dx=Math.max(0,(picture.offsetWidth*zoom-stage.clientWidth)/2),dy=Math.max(0,(picture.offsetHeight*zoom-stage.clientHeight)/2);
    x=bound(x,-dx,dx);y=bound(y,-dy,dy);picture.style.transform='translate('+x+'px,'+y+'px) scale('+zoom+')';stage.style.cursor=zoom>1?'grab':'default';
  }
  function fit(){zoom=1;x=y=0;transform()}
  onWheel(stage,(steps,e)=>{
    const next=bound(zoom+steps*.25*(e.ctrlKey?10:e.shiftKey?.1:1),1,16),r=stage.getBoundingClientRect(),px=e.clientX-r.left-r.width/2,py=e.clientY-r.top-r.height/2;
    x=px-(px-x)*next/zoom;y=py-(py-y)*next/zoom;zoom=next;transform();
  });
  stage.addEventListener('pointerdown',e=>{
    if(s.pinning||e.target.closest('textarea,[data-remove-pin]')||![0,1].includes(e.button))return;
    const target=e.target.closest('[data-pin]'),ox=e.clientX,oy=e.clientY;
    if(target){
      playback.pause();const id=target.dataset.pin,r=picture.getBoundingClientRect(),note=s.p.notes.find(n=>n.id===id);
      const ids=s.noteIds(id),group=s.p.notes.filter(n=>ids.includes(n.id));
      const visible=[...picture.querySelectorAll('[data-pin]')].map(el=>({el,n:group.find(n=>n.id===el.dataset.pin)})).filter(v=>v.n);
      let dx=0,dy=0,moved=false;
      function paint(dx,dy){for(const {el,n} of visible){el.style.left=(n.x+dx)*100+'%';el.style.top=(n.y+dy)*100+'%'}}
      drag(e,target,ev=>{moved ||= Math.hypot(ev.clientX-ox,ev.clientY-oy)>=3;if(!moved)return;
        dx=bound((ev.clientX-ox)/r.width,-Math.min(...group.map(n=>n.x)),1-Math.max(...group.map(n=>n.x)));
        dy=bound((ev.clientY-oy)/r.height,-Math.min(...group.map(n=>n.y)),1-Math.max(...group.map(n=>n.y)));paint(dx,dy);
      },()=>{if(moved){suppress=true;onMoveNote(id,note.x+dx,note.y+dy)}},()=>paint(0,0));return;
    }
    if(!picture.contains(e.target))return;
    const pan=e.altKey||e.button===1||document.body.classList.contains('review-mode');
    const line=e.target.closest('.lyric-line'),element=line??[...picture.querySelectorAll('.visual-layer')].sort((a,b)=>b.style.zIndex-a.style.zIndex).find(el=>{
      const r=el.getBoundingClientRect();
      const w=el.naturalWidth||el.videoWidth,h=el.naturalHeight||el.videoHeight;
      const scale=w&&h?Math.min(r.width/w,r.height/h):1,halfW=w?w*scale/2:r.width/2,halfH=h?h*scale/2:r.height/2;
      return Math.abs(ox-r.left-r.width/2)<=halfW&&Math.abs(oy-r.top-r.height/2)<=halfH;
    });
    const c=element&&s.p.tracks.flatMap(t=>t.clips??[]).find(c=>c.id===element.dataset.layer);
    const r=picture.getBoundingClientRect(),startX=x,startY=y,old=c?.position??{x:0,y:0};
    let moved=false,pos=old;
    drag(e,line??picture,ev=>{
      if(!moved&&Math.hypot(ev.clientX-ox,ev.clientY-oy)<4)return;
      if(!moved)playback.pause();moved=true;
      if(pan){x=startX+ev.clientX-ox;y=startY+ev.clientY-oy;transform()}
      else if(c){pos={x:old.x+(ev.clientX-ox)/r.width,y:old.y+(ev.clientY-oy)/r.height};positionLayer(element,{position:pos})}
    },()=>{suppress=moved;if(moved&&!pan&&c)savePosition(c.id,pos)},()=>{x=startX;y=startY;transform();if(c)positionLayer(element,c);suppress=true});
  });
  let lyricClick;
  stage.addEventListener('click',e=>{
    if(suppress){suppress=false;e.stopImmediatePropagation();return}
    if(e.target.closest('#guideLayer,#guideOptions')||picture.dataset.sceneClick||s.pinning||e.target.closest('button,textarea')||!picture.contains(e.target)||e.ctrlKey||e.altKey||e.shiftKey||e.metaKey)return;
    const lyric=e.target.closest('.lyric-line');
    if(lyric&&!document.body.classList.contains('review-mode')){
      clearTimeout(lyricClick);
      if(e.detail===2){playback.pause();editLyric(lyric.dataset.layer)}
      else lyricClick=setTimeout(()=>playback.toggle(),300);
      return;
    }
    if(e.detail===2){if(playback.playing()!==initialPlay)playback.toggle();fit()}
    else{initialPlay=playback.playing();playback.toggle()}
  },true);
  const menu=document.createElement('div');menu.className='surface-menu';menu.hidden=true;
  for(const [label,action] of [['Play / Pause',()=>playback.toggle()],['Fit view',fit],['Place feedback',pin]]){
    const b=document.createElement('button');b.textContent=label;b.onclick=()=>{menu.hidden=true;action()};menu.append(b);
  }
  document.body.append(menu);stage.oncontextmenu=e=>{e.preventDefault();menu.hidden=false;menu.style.left=bound(e.clientX,0,innerWidth-menu.offsetWidth)+'px';menu.style.top=bound(e.clientY,0,innerHeight-menu.offsetHeight)+'px'};
  window.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.hidden=true});
  window.addEventListener('keydown',e=>{if(e.key==='Escape')menu.hidden=true});
  window.addEventListener('resize',transform);
}
