import {clipRanges,progress} from './clip-ranges.js';
import {sceneKinds,sample,channels} from './animation.js';
import {active,atCut,lyricAt,presets,tracksOf,curveValue} from './model.js';
import {$,esc,icon,toast} from './ui.js';
import {formatTime} from './time.js';
export function player(get,onFrame,url){
  let running=false,base=0,start=0,last=-1,raf=0,showOverlay=false,pinsKey='',lastPinsPaint='';
  let speed=1,volume=1,muted=false;
  const range=()=>{const {p,review}=get();return [review?.in??0,review?.out??p.duration]};
  const overlayLabels={cut:'Cut and brief',direction:'Direction presets',take:'Active take',media:'Media and source frame',animation:'Animation values',lyrics:'Lyrics',feedback:'Feedback'};
  let overlayFields={cut:true,direction:true,take:true,media:true,animation:true,lyrics:false,feedback:false};
  try{Object.assign(overlayFields,JSON.parse(localStorage.getItem('cutline-overlay-fields')))}catch{}
  const sounds=new Map();
  const layers=new Map(); let lyricKey='';
  const tc=(f,p)=>get().frames?f+' F':formatTime(f/p.fps,p.fps);
  function sync(el,seconds,play){
    if(el.playbackRate!==speed)el.playbackRate=speed;
    if(el.tagName==='AUDIO'){el.volume=volume;el.muted=muted}
    if(el.readyState<1)return;
    const stop=Number.isFinite(el.duration)&&seconds>=el.duration;
    const target=Math.min(seconds,Number.isFinite(el.duration)?Math.max(0,el.duration-.002):seconds);
    if(!el.seeking&&Math.abs(el.currentTime-target)>(play?.12:.001))el.currentTime=target;
    if(play&&!stop&&el.paused&&!el.dataset.blocked){el.play().catch(e=>{if(e.name!=='AbortError'){el.dataset.blocked='1';toast('Playback failed · '+e.message)}})}
    else if((!play||stop)&&!el.paused)el.pause();
  }
  function update(force=false){
    const {p,f}=get();if(!p)return;
    if(f===last&&!force)return;last=f;
    const cut=atCut(p,f),shot=p.shots.find(s=>s.id===cut?.shot);
    const visualTracks=p.layerOrder==='tracks'?p.tracks.filter(t=>['image','video'].includes(t.kind)):['image','video'].flatMap(k=>tracksOf(p,k));
    const alpha=new Map(),visible=[];
    for(const t of visualTracks)for(const c of t.clips.filter(c=>active(c,f))){
      const ranges=clipRanges(c),local=f-c.start,incoming=ranges.find(r=>r.type==='dissolve');
      let opacity=1;
      if(incoming&&local<incoming.end){
        const prev=(incoming.sourceId&&t.clips.find(v=>v.id===incoming.sourceId&&v.id!==c.id))||t.clips.find(v=>v.end===c.start);if(prev){visible.push(prev);opacity=local<incoming.start?0:progress(incoming,local)}
      }
      for(const r of ranges)if(r.type==='fadeIn'||r.type==='fadeOut'){
        const amount=progress(r,local);
        opacity*=r.type==='fadeIn'?amount:1-amount;
      }
      alpha.set(c.id,opacity);
      visible.push(c);
    }
    const take=shot?.takes[shot.take],stack=take?[...visible,{...cut,asset:take,offset:0}]:visible;
    const visual=$('#visual'),keys=new Set();
    for(const c of stack){
      const key=c.id+'/'+url(c.asset);keys.add(key);
      let media=layers.get(key);
      if(!media){
        media=document.createElement(c.asset.kind==='video'?'video':'img');
        media.className='visual-layer';media.dataset.layer=c.id;
        {
          if(media.tagName==='VIDEO'){media.muted=true;media.playsInline=true;media.onloadedmetadata=()=>update(true)}
          media.onerror=()=>{if(media.isConnected)toast('Media unavailable · '+c.asset.name)};
          media.src=url(c.asset);
        }
        layers.set(key,media);visual.append(media);
      }
      media.style.opacity=alpha.get(c.id)??1;media.style.zIndex=keys.size;positionLayer(media,c);
      if(media.tagName==='VIDEO')sync(media,(f-c.start+c.offset)/p.fps,running);
    }
    for(const [key,media] of layers)if(!keys.has(key)){
      layers.delete(key);media.remove();if(media.tagName==='VIDEO'){media.pause();media.removeAttribute('src');media.load()}
    }
    visual.dataset.empty=String(!stack.length&&!p.tracks.some(t=>sceneKinds.includes(t.kind)&&t.clips.some(c=>active(c,f))));
    const audio=tracksOf(p,'audio').flatMap(t=>t.clips.filter(c=>active(c,f)));
    for(const [key,el] of sounds)if(!audio.some(c=>key===c.id+url(c.asset))){el.pause();el.removeAttribute('src');el.load();sounds.delete(key)}
    for(const c of audio){
      const key=c.id+url(c.asset);
      if(!sounds.has(key)){const el=new Audio(url(c.asset));el.preload='auto';el.onloadedmetadata=()=>update(true);el.onerror=()=>{if(sounds.has(key))toast('Audio unavailable · '+c.asset.name)};sounds.set(key,el)}
      sync(sounds.get(key),(f-c.start+c.offset)/p.fps,running);
    }
    const lyrics=tracksOf(p,'lyrics').flatMap(t=>t.clips.filter(c=>active(c,f)));
    const lines=lyrics.map(c=>({id:c.id,text:lyricAt(c,f),position:c.position})).filter(c=>c.text);
    const signature=JSON.stringify(lines);
    if(signature!==lyricKey){
      lyricKey=signature;$('#lyric').replaceChildren(...lines.map((c,i)=>{
        const line=document.createElement('div');line.className='lyric-line';line.dataset.layer=c.id;
        const span=document.createElement('span');span.textContent=c.text;line.append(span);span.style.marginBottom=(lines.length-1-i)*1.45+'em';positionLayer(line,c);return line;
      }));
    }
    if(showOverlay){
      const lines=[];if(overlayFields.cut&&shot)lines.push(shot.id+' · '+shot.name+' · '+tc(cut.start,p)+' – '+tc(cut.end-1,p)+(shot.brief?' — '+shot.brief:''));
      for(const t of p.tracks)for(const c of t.clips??[]){
        if(!active(c,f))continue;
        if(overlayFields.direction)for(const r of clipRanges(c))if(r.type==='direction'&&f-c.start>=r.start&&f-c.start<r.end)lines.push(t.name+' · '+r.text);
        if(overlayFields.direction&&c.preset)lines.push(t.name+' · '+c.preset+' — '+(p.presets?.[c.preset]??presets[c.preset]));
        if(overlayFields.media&&c.asset)lines.push(t.name+' · '+c.asset.name+' · '+(f-c.start+c.offset)+' F');
        if(overlayFields.animation&&channels[t.kind]){const v=sample(c,t.kind,f-c.start);lines.push(t.name+' · '+channels[t.kind].map(k=>k.toUpperCase()+' '+Number(v[k].toFixed(2))).join('  '))}
      }
      if(overlayFields.animation)for(const t of tracksOf(p,'curve'))if(t.keys.length)lines.push(t.name+' · '+curveValue(t.keys,f));
      if(overlayFields.lyrics)for(const c of lyrics){const text=lyricAt(c,f);if(text)lines.push('Lyrics · '+text)}
      if(overlayFields.feedback)for(const n of p.notes)if((cut?n.frame>=cut.start&&n.frame<cut.end:n.frame===f)&&!n.done)lines.push('FB · '+tc(n.frame,p)+' · '+n.text);
      if(overlayFields.take&&take)lines.push('Take '+(shot.take+1)+' · '+take.name);
      $('#motion').textContent=lines.join('\n');
    }else $('#motion').textContent='';
    const notes=p.notes.filter(n=>(get().noteFilter?.(n)??!n.done)&&f>=n.frame&&f<Math.min(n.frame+p.fps,(atCut(p,n.frame)?.end??p.duration)));
    const pk=JSON.stringify(notes.map(n=>[n.id,n.x,n.y,n.text,p.notes.indexOf(n)]));
    if(pk!==pinsKey){pinsKey=pk;$('#pins').innerHTML=notes.map(n=>'<button data-pin="'+esc(n.id)+'" style="left:'+n.x*100+'%;top:'+n.y*100+'%" title="'+esc(n.text)+'">'+esc(n.text)+'<span data-remove-pin="'+esc(n.id)+'" title="Delete feedback">×</span></button>').join('')}
    if(pk!==lastPinsPaint){lastPinsPaint=pk;get().paintPoints?.()}
    $('#time').textContent=tc(f,p);$('#total').textContent='/ '+tc(p.duration,p);onFrame(f);
  }
  $('#pins').onclick=e=>{const b=e.target.closest('button');if(b){e.stopPropagation();if(e.detail===1)document.getElementById('note-'+b.dataset.pin)?.scrollIntoView({block:'nearest'})}};
  function pause(){running=false;cancelAnimationFrame(raf);for(const el of sounds.values())el.pause();for(const el of layers.values())if(el.tagName==='VIDEO')el.pause();$('#play').innerHTML=icon('play');$('#play').setAttribute('aria-pressed','false')}
  function seek(f){
    const s=get();if(!s.p)return;s.f=Math.min(s.p.duration-1,Math.max(0,Math.round(f)));
    base=s.f;start=performance.now();update(true);
  }
  function tick(){
    if(!running)return;
    const s=get();let f=base+Math.floor((performance.now()-start)*s.p.fps*speed/1000);
    if(s.review?.loop){
      const [a,b]=range();
      if(f>=b||f<a){f=a+Math.max(0,f-b)%(b-a);base=f;start=performance.now()}
    }
    if(f>=s.p.duration){pause();seek(s.p.duration-1);return}
    s.f=f;update();raf=requestAnimationFrame(tick);
  }
  function toggle(){if(running){pause();return}const s=get();
    const [a,b]=range();
    if(s.review?.loop){if(s.f<a||s.f>=b)seek(a)}else if(s.f>=s.p.duration-1)seek(0);
    for(const el of [...sounds.values(),...layers.values()])if(el)delete el.dataset.blocked;
    running=true;base=s.f;start=performance.now();$('#play').innerHTML=icon('pause');$('#play').setAttribute('aria-pressed','true');update(true);tick()}
  $('#overlay').onclick=()=>{showOverlay=!showOverlay;$('#overlay').classList.toggle('on',showOverlay);update(true)};
  let overlayMenu;
  $('#overlay').title='Direction notes · Right-click to choose fields';
  $('#overlay').oncontextmenu=e=>{
    e.preventDefault();overlayMenu?.remove();overlayMenu=document.createElement('div');overlayMenu.className='valueMenu overlayOptions';
    for(const [name,label] of Object.entries(overlayLabels)){
      const option=document.createElement('label'),box=document.createElement('input');box.type='checkbox';box.checked=!!overlayFields[name];
      option.append(box,document.createTextNode(label));overlayMenu.append(option);
      box.onchange=()=>{overlayFields[name]=box.checked;localStorage.setItem('cutline-overlay-fields',JSON.stringify(overlayFields));showOverlay=true;$('#overlay').classList.add('on');update(true)};
    }
    document.body.append(overlayMenu);overlayMenu.style.left=Math.min(innerWidth-overlayMenu.offsetWidth,e.clientX)+'px';overlayMenu.style.top=Math.min(innerHeight-overlayMenu.offsetHeight,e.clientY)+'px';
  };
  document.addEventListener('pointerdown',e=>{if(!overlayMenu?.contains(e.target))overlayMenu?.remove()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')overlayMenu?.remove()});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  function setSpeed(value){speed=value;base=get().f;start=performance.now();update(true)}
  function setAudio(value,silent){volume=value;muted=silent;update(true)}
  return {seek,update,pause,toggle,setSpeed,setAudio,playing:()=>running};
}

export function positionLayer(el,clip){const pos=clip.position??{x:0,y:0};el.style.transform='translate('+pos.x*100+'%, '+pos.y*100+'%)'}
