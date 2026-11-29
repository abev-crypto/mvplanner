import {clipRanges,rangeTypes} from './clip-ranges.js';
import {clipDrawing} from './clip-animation.js';
import {keyTimes,isAnimated,channels,sample,valueAt,slope} from './animation.js';
import {formatTime} from './time.js';
import {bound,drag,snapDelta,targets,curveBounds} from './gestures.js';
import {frameTicks} from './timeline.js';
import {esc,icon} from './ui.js';
import {curveValue} from './model.js';
const palette={parameter:'#dfbd72',camera:'#e5c38a',point:'#e4a7b7',shape:'#8ac8b9',object:'#8ca7cf',color:'#d9a9b7',cut:'#d9a46e',lyrics:'#b79adb',image:'#76b6c5',video:'#83a4df',audio:'#78c1a6',curve:'#dfbd72',feedback:'#d39b87'};
export function sequence(el,p,state,api){
  const span=p.duration,gutter=parseFloat(getComputedStyle(el).getPropertyValue('--gutter')),w=Math.max(1,(el.parentElement.clientWidth-gutter)*state.zoom);
  el.style.width=(gutter+w)+'px';
  const pct=f=>(100*f/span)+'%';
  const prefs=state.curveTracks??=new Map();
  function options(t){
    if(!prefs.has(t.id))prefs.set(t.id,{open:false,names:new Set([channels[t.kind][0]])});
    return prefs.get(t.id);
  }
  const compact=state.compactTracks??=new Set();
  function tangentHandles(keys,i){
    if(!['free','broken'].includes(keys[i].handle))return '';
    return '<span class="tangentRoot">'+['in','out'].filter(side=>side==='in'?i>0:i+1<keys.length).map(side=>{
      const neighbor=keys[i+(side==='in'?-1:1)];
      return '<i class="tangentLine"></i><i class="tangentGrip" data-tangent="'+side+'" data-distance="'+Math.abs(keys[i].frame-neighbor.frame)+'" data-slope="'+slope(keys,i,side)+'"></i>';
    }).join('')+'</span>';
  }
  function bands(c){
    return clipRanges(c).map((r,i)=>'<span class="rangeBand" data-range-id="'+esc(r.id)+'" data-kind="'+r.type+'" style="left:'+100*r.start/(c.end-c.start)+'%;width:'+100*(r.end-r.start)/(c.end-c.start)+'%;bottom:'+(1+i*12)+'px" title="'+esc((r.text||rangeTypes[r.type])+' · '+(c.start+r.start)+'–'+(c.start+r.end-1)+' F')+'"><i data-range-edge="start"></i>'+esc(r.text||rangeTypes[r.type])+'<i data-range-edge="end"></i></span>').join('');
  }
  function expanded(t){
    if(compact.has(t.id)||!isAnimated(t.kind)||!options(t).open)return '';
    const {names}=options(t),all=channels[t.kind];
    const colors=['#e98582','#9acb80','#80aaff','#eda95f','#ba9cdb','#5ec8c5','#ed9bba','#d4c46d','#a7b4df','#c9ddaa'];
    const label=k=>({value:'Value',fov:'FOV',r:'Red',g:'Green',b:'Blue'})[k]??((k[0]==='r'?'R':k[0]==='s'?'S':'P')+'.'+k.at(-1).toUpperCase());
    const picker=all.map((k,i)=>'<button data-channel-toggle="'+k+'" aria-pressed="'+names.has(k)+'" style="--channel:'+colors[i]+'">'+label(k)+'</button>').join('');
    const vals=t.clips.flatMap(c=>[...names].flatMap(k=>[sample(c,t.kind,0)[k],...(c.channels?.[k]??[]).map(q=>q.value)]));
    const lo=Math.min(0,...vals),range=Math.max(1,...vals)-lo,y=v=>90-80*(v-lo)/range;
    const graphs=t.clips.map(c=>{
      const duration=c.end-c.start,marks=new Map();
      let plots='',keysHtml='';
      for(const k of names){
        const keys=c.channels?.[k]??[],base=sample(c,t.kind,0)[k],color=colors[all.indexOf(k)];
        const frames=new Set([0,duration,...keys.flatMap(key=>[Math.max(0,key.frame-.001),key.frame])]);
        for(let i=1;i<96;i++)frames.add(duration*i/96);
        const pts=[...frames].sort((a,b)=>a-b).map(f=>100*f/duration+','+y(valueAt(keys,f,base))).join(' ');
        plots+='<polyline data-plot="'+k+'" style="stroke:'+color+'" points="'+pts+'"/>';
        keys.forEach((key,i)=>{
          const loc=key.frame+':'+key.value,slot=marks.get(loc)??0;marks.set(loc,slot+1);
          const tangents=tangentHandles(keys,i,range,80);
          keysHtml+='<div class="keyMarker" data-frame="'+key.frame+'" data-channel="'+k+'" style="--channel:'+color+';left:'+key.frame*100/duration+'%;top:'+y(key.value)+'%"><button class="channelKey" style="margin-left:'+slot*5+'px" title="'+label(k)+' · '+key.frame+' F · '+key.value+'"></button>'+tangents+'</div>';
        });
      }
      return '<div class="channelSegment" data-segment="'+esc(c.id)+'" style="left:'+pct(c.start)+';width:'+pct(duration)+'"><svg viewBox="0 0 100 100" preserveAspectRatio="none">'+plots+'</svg>'+keysHtml+'</div>';
    }).join('');
    return '<div class="tlrow channelRow" style="height:'+Math.max(114,all.length*17+6)+'px" data-owner="'+esc(t.id)+'" data-range="'+range+'" data-low="'+lo+'"><div class="channelPicker">'+picker+'</div><div class="channelGraph">'+graphs+'</div></div>';
  }
  function row(t,lane,cls=''){
    const glyph=t.kind==='feedback'?'pin':t.kind;
    return '<div class="tlrow '+cls+(compact.has(t.id)?' compactTrack':'')+'" style="--t:'+palette[t.kind]+';height:'+Math.max(28,(state.trackScale??1)*(t.height??(t.kind==='curve'?78:['lyrics','cut'].includes(t.kind)?50:36)))+'px;'+(!compact.has(t.id)&&t.clips?.some(c=>clipRanges(c).length)?'min-height:'+(24+12*Math.max(...t.clips.map(c=>clipRanges(c).length)))+'px':'')+'"><div class="trackHeader"><button class="compactToggle" data-compact="'+esc(t.id)+'" aria-pressed="'+compact.has(t.id)+'" title="Compact track">↕</button>'+(isAnimated(t.kind)?'<button class="curveDisclosure" data-expand="'+esc(t.id)+'" aria-expanded="'+options(t).open+'" title="Track curves">'+(options(t).open?'▾':'▸')+'</button>':'')+'<button draggable="true" class="rowlabel '+(state.track===t.id?'selected':'')+'" data-track="'+esc(t.id)+'">'+icon(({parameter:'curve',point:'pin',object:'video',camera:'monitor',shape:'image'})[glyph]??glyph)+'<span>'+esc(t.name)+'</span></button>'+((isAnimated(t.kind)||t.kind==='curve')?'<span class="keyNav" data-key-track="'+esc(t.id)+'"><button data-key-step="-1" title="Previous key">‹</button><button data-key-step="1" title="Next key">›</button></span>':'')+'</div><div class="lane" data-lane="'+esc(t.id)+'">'+lane+'</div>'+(t.kind==='feedback'?'':'<i class="rowResize" data-resize="'+esc(t.id)+'" title="Resize track"></i>')+'</div>';
  }
  const pane=el.parentElement;
  function paintRuler(){
    const lane=el.querySelector('.ruler .lane');
    lane.innerHTML=frameTicks(span,p.fps,w,pane.scrollLeft,pane.clientWidth-gutter).map(({frame,major})=>{
      const label=major&&frame<span?(state.frames?frame+' F':formatTime(frame/p.fps,p.fps)):'';
      return '<i class="tick '+(major?'major':'')+'" data-frame="'+frame+'" style="left:'+pct(frame)+'">'+label+'</i>';
    }).join('');
  }
  let html='<div class="tlrow ruler"><div class="rowlabel">TRACKS</div><div class="lane"></div></div>';
  for(const t of p.tracks){
    if(t.kind==='curve'){
      const [lo,hi]=curveBounds(t.keys);
      const handles=t.keys.map((k,i)=>'<button class="curve-key '+(k.frame===0?'edge-start ':k.frame===span-1?'edge-end ':'')+(state.keyFrame===k.frame&&state.track===t.id?'chosen':'')+'" data-key="'+i+'" title="'+k.frame+' F · '+k.value+'" style="left:'+pct(k.frame)+';top:calc(6px + (100% - 12px) * '+(1-(k.value-lo)/(hi-lo))+')">'+tangentHandles(t.keys,i,hi-lo,Math.max(28,(state.trackScale??1)*(t.height??78))-12)+'</button>').join('');
      html+=row(t,'<canvas class="curveCanvas" data-curve="'+esc(t.id)+'"></canvas>'+handles,'curveRow');continue;
    }
    html+=row(t,t.clips.map(c=>{
      const img=t.kind==='image'?c.asset:null;
      const title=t.kind==='cut'?c.shot+'　'+(p.shots.find(s=>s.id===c.shot)?.name||''):c.label;
      const cues=(c.cues??[]).map((v,i)=>'<i class="cueMark" data-cue-index="'+i+'" style="left:'+100*v.frame/(c.end-c.start)+'%;width:'+100*((c.cues[i+1]?.frame??c.end-c.start)-v.frame)/(c.end-c.start)+'%" title="'+esc(v.text)+'">'+esc(v.text||'…')+'</i>').join('');
      return '<button class="clip '+t.kind+' '+((state.selection??[state.clip]).includes(c.id)?'selected':'')+'" data-clip="'+esc(c.id)+'" style="left:'+pct(c.start)+';width:'+pct(c.end-c.start)+(c.color?';--t:'+c.color+';background:'+c.color:'')+'" title="'+esc(title)+'"><i class="trim left" data-edge="in"></i>'+(img?'<img src="'+esc(api.url(img))+'" alt="">':'')+(c.peaks?.length?'<canvas class="wave"></canvas>':'')+bands(c)+'<span class="caption">'+esc(title)+'</span>'+cues+clipDrawing(c,t.kind)+(c.preset?'<small class="motionTag">'+esc(c.preset)+'</small>':'')+'<i class="trim right" data-edge="out"></i></button>';
    }).join(''))+expanded(t);
  }
  html+=row({id:'feedback',kind:'feedback',name:'Feedback'},p.notes.map((n,i)=>'<button class="flag" style="left:'+pct(n.frame)+'" data-note="'+esc(n.id)+'">● '+(i+1)+'</button>').join(''));
  el.innerHTML=html+'<div class="cursor"></div>';
  paintRuler();
  for(const grip of el.querySelectorAll('[data-tangent]')){
    const row=grip.closest('.tlrow'),lane=row.querySelector('.channelGraph,.lane'),isGraph=!!row.dataset.range;
    const range=isGraph?+row.dataset.range:(()=>{const [lo,hi]=curveBounds(p.tracks.find(t=>t.id===row.querySelector('[data-track]').dataset.track).keys);return hi-lo})();
    const yScale=(isGraph?lane.clientHeight*.8:lane.clientHeight-12)/range;
    const sx=lane.clientWidth/span,dyPerPx=-(+grip.dataset.slope)*yScale/sx;
    const dx=(grip.dataset.tangent==='in'?-1:1)*Math.min(32/Math.hypot(1,dyPerPx),grip.dataset.distance*sx*.29),dy=dx*dyPerPx;
    grip.style.left=dx+'px';grip.style.top=dy+'px';const line=grip.previousElementSibling;
    line.style.width=Math.hypot(dx,dy)+'px';line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
  }
  // Rasterize only the visible part of long lanes at frame-level zoom.
  const canvases=[...el.querySelectorAll('canvas')];
  for(const cv of canvases){
    const c=cv.classList.contains('wave')&&p.tracks.flatMap(t=>t.clips??[]).find(c=>c.id===cv.parentNode.dataset.clip);
    const t=!c&&p.tracks.find(t=>t.id===cv.dataset.curve);
    const peak=c?Math.max(.001,...c.peaks):0;
    cv.drawKeys=(keys=t?.keys)=>{
      const host=cv.parentElement,rect=host.getBoundingClientRect(),view=pane.getBoundingClientRect();
      const total=host.clientWidth,h=host.clientHeight;
      const from=Math.max(0,Math.floor(view.left+gutter-rect.left)),to=Math.min(total,Math.ceil(view.left+pane.clientWidth-rect.left)),width=Math.max(0,to-from);
      cv.style.left=from+'px';cv.style.width=width+'px';cv.width=Math.ceil(width*devicePixelRatio);cv.height=Math.ceil(h*devicePixelRatio);
      if(!width||!h)return;
      const ctx=cv.getContext('2d');ctx.scale(devicePixelRatio,devicePixelRatio);ctx.beginPath();
      if(c){
        const source=c.peaksSeconds?p.fps*c.peaksSeconds:c.offset+c.end-c.start;
        for(let x=0;x<width;x+=2){
          const frame=c.offset+(from+x)/total*(c.end-c.start);
          const a=(c.peaks[Math.floor(frame/source*c.peaks.length)]??0)/peak*h*.48;
          ctx.moveTo(x,h/2-a);ctx.lineTo(x,h/2+a);
        }
        ctx.strokeStyle=palette.audio;ctx.stroke();
      }else if(keys?.length){
        const [lo,hi]=curveBounds(t.keys);
        for(let x=0;x<=width;x++){
          const y=h-6-(h-12)*(curveValue(keys,(from+x)/total*span)-lo)/(hi-lo);
          if(x)ctx.lineTo(x,y);else ctx.moveTo(x,y);
        }
        ctx.strokeStyle=palette.curve;ctx.lineWidth=1.5;ctx.stroke();
        ctx.lineTo(width,h);ctx.lineTo(0,h);ctx.fillStyle='#c9a56616';ctx.fill();
      }
    };
    cv.drawKeys();
  }
  let lastLeft=pane.scrollLeft;
  pane.onscroll=()=>{if(pane.scrollLeft!==lastLeft){lastLeft=pane.scrollLeft;paintRuler();for(const cv of canvases)cv.drawKeys()}};
  const toFrame=(e,lane)=>Math.max(0,Math.min(span-1,Math.floor((e.clientX-lane.getBoundingClientRect().left)/lane.clientWidth*span)));
  function control(node){
    const el=node?.closest('[data-compact],[data-channel-toggle],[data-expand]');if(!el)return;
    if(el.dataset.compact)return {kind:'compact',id:el.dataset.compact,on:compact.has(el.dataset.compact)};
    const t=p.tracks.find(t=>t.id===(el.dataset.expand??el.closest('[data-owner]')?.dataset.owner));if(!t)return;
    const opt=options(t),k=el.dataset.channelToggle;
    return k?{kind:'channel',id:t.id+'/'+k,on:opt.names.has(k),apply:v=>v?opt.names.add(k):opt.names.delete(k)}:{kind:'expand',id:t.id,on:opt.open,apply:v=>opt.open=v};
  }
  function applyControl(c,v){if(c.kind==='compact'){if(v)compact.add(c.id);else compact.delete(c.id)}else c.apply(v)}
  el.onclick=e=>{
    const step=e.target.closest('[data-key-step]');if(step){
      const t=p.tracks.find(t=>t.id===step.parentElement.dataset.keyTrack),dir=+step.dataset.keyStep;
      const frames=t.keys?.map(k=>k.frame)??t.clips.flatMap(c=>Object.entries(c.channels??{}).filter(([k])=>!options(t).open||options(t).names.has(k)).flatMap(([,arr])=>arr.map(k=>k.frame+c.start)));
      const ordered=frames.sort((a,b)=>dir*(a-b)),next=ordered.find(f=>dir*(f-state.f)>0);
      if(next!==undefined){api.pause();api.seek(next);const pane=el.parentElement,x=next*w/span;if(x<pane.scrollLeft||x>pane.scrollLeft+pane.clientWidth-gutter)pane.scrollLeft=Math.max(0,x-(pane.clientWidth-gutter)/2)}
      return;
    }
    if(control(e.target)&&e.detail!==0)return;

    const mini=e.target.closest('[data-compact]');if(mini){const id=mini.dataset.compact;compact.has(id)?compact.delete(id):compact.add(id);api.redraw();return}
    const toggle=e.target.closest('[data-channel-toggle]');if(toggle){const t=p.tracks.find(t=>t.id===toggle.closest('[data-owner]').dataset.owner),set=options(t).names,k=toggle.dataset.channelToggle;set.has(k)?set.delete(k):set.add(k);api.redraw();return}
    const exp=e.target.closest('[data-expand]');if(exp){const opt=options(p.tracks.find(t=>t.id===exp.dataset.expand));opt.open=!opt.open;api.redraw();return}

    if(e.target.closest('[data-note]'))return;
    const tag=e.target.closest('[data-track]');if(tag&&!tag.querySelector('input')){
      const id=tag.dataset.track,now=e.timeStamp;
      if(el.lastRow?.id===id&&now-el.lastRow.time<450){el.lastRow=null;return rename(tag,id)}
      el.lastRow={id,time:now};return api.selectTrack(id);
    }
  };
  function rename(tag,id){
    const t=p.tracks.find(v=>v.id===id);if(!t)return;
    const input=document.createElement('input');input.value=t.name;input.setAttribute('aria-label','Track name');tag.replaceChildren(input);input.focus();input.select();
    let done=false;function end(save){if(done)return;done=true;if(save&&input.value.trim())api.rename(id,input.value.trim());else api.selectTrack(id)}
    input.onkeydown=e=>{e.stopPropagation();if(e.key==='Enter')end(true);if(e.key==='Escape')end(false)};input.onblur=()=>end(true);input.onclick=e=>e.stopPropagation();
  }
  el.ondblclick=e=>{
    const clip=e.target.closest('[data-clip]'),lane=e.target.closest('[data-lane]');
    const band=e.target.closest('[data-range-id]');if(band){const t=p.tracks.find(t=>t.id===lane.dataset.lane),c=t.clips.find(c=>c.id===clip.dataset.clip);api.editRange(t,c,clipRanges(c).find(r=>r.id===band.dataset.rangeId));return}
    if(e.target.closest('[data-cue-index]')||clip?.classList.contains('lyrics'))return;
    if(clip)api.edit(clip.dataset.clip);
    else if(!lane?.dataset.lane&&e.target.closest('.ruler'))api.fit();
  };
  el.scalarClick=(e,lane)=>{
    const t=p.tracks.find(t=>t.id===lane.dataset.lane),rect=lane.getBoundingClientRect(),f=toFrame(e,lane),[lo,hi]=curveBounds(t.keys);
    const v=lo+bound(1-(e.clientY-rect.top-6)/(rect.height-12),0,1)*(hi-lo);
    if(e.detail>=2||e.ctrlKey||el.lastCurve?.id===t.id&&Math.abs(el.lastCurve.x-e.clientX)<4&&e.timeStamp-el.lastCurve.time<420){el.lastCurve=null;api.setKey(t.id,null,f,+v.toFixed(3));return}
    el.lastCurve={id:t.id,x:e.clientX,time:e.timeStamp};api.focusLane(t.id);api.seek(f);return;
  };
  el.onpointerdown=e=>{
    const first=control(e.target);
    if(first&&e.button===0){
      const value=!first.on,seen=new Map();
      const apply=c=>{if(!c||c.kind!==first.kind||seen.has(c.id))return false;seen.set(c.id,c);applyControl(c,value);return true};
      let x=e.clientX,y=e.clientY;
      drag(e,el,ev=>{
        const dx=ev.clientX-x,dy=ev.clientY-y,steps=Math.ceil(Math.hypot(dx,dy)/6);let changed=false;
        for(let i=1;i<=steps;i++)if(apply(control(document.elementFromPoint(x+dx*i/steps,y+dy*i/steps))))changed=true;
        x=ev.clientX;y=ev.clientY;if(changed)api.redraw();
      },()=>{},()=>{for(const c of seen.values())applyControl(c,c.on);api.redraw()});
      apply(first);api.redraw();return;
    }
    const band=e.target.closest('[data-range-id]');
    if(band&&e.button===0){
      const clip=band.closest('[data-clip]'),t=p.tracks.find(t=>t.id===clip.closest('[data-lane]').dataset.lane),c=t.clips.find(c=>c.id===clip.dataset.clip),r=clipRanges(c).find(r=>r.id===band.dataset.rangeId);
      const side=e.target.dataset.rangeEdge,x=e.clientX,len=c.end-c.start;let a=r.start,b=r.end;
      drag(e,el,ev=>{const d=Math.round((ev.clientX-x)*len/clip.clientWidth);
        if(side==='start')a=bound(r.start+d,0,b-1);else if(side==='end')b=bound(r.end+d,a+1,len);else{a=bound(r.start+d,0,len-(r.end-r.start));b=a+r.end-r.start}
        band.style.left=100*a/len+'%';band.style.width=100*(b-a)/len+'%';band.title=(c.start+a)+'–'+(c.start+b-1)+' F';
      },()=>{if(a!==r.start||b!==r.end)api.range(c.id,r.id,a,b)},api.redraw);return;
    }
    const grip=e.target.closest('[data-resize]');
    if(grip&&e.button===0){
      const row=grip.parentElement,initial=row.offsetHeight,y=e.clientY;let height=initial;
      drag(e,grip,ev=>{height=bound(Math.round(initial+ev.clientY-y),Math.max(28,28*(state.trackScale??1)),320*(state.trackScale??1));row.style.height=height+'px'},()=>{if(height!==initial)api.resize(grip.dataset.resize,bound(Math.round(height/(state.trackScale??1)),28,320))},()=>row.style.height=initial+'px');return;
    }
    const scroll=el.parentElement;
    if((e.button===1||(e.button===0&&e.altKey))&&!e.target.closest('.rowlabel')){
      const x=e.clientX,initial=scroll.scrollLeft;drag(e,scroll,ev=>scroll.scrollLeft=initial-(ev.clientX-x),()=>{},()=>scroll.scrollLeft=initial);return;
    }
    if(e.button!==0)return;
    const lane=e.target.closest('.lane');if(!lane)return;
    const t=p.tracks.find(t=>t.id===lane.dataset.lane),rect=lane.getBoundingClientRect();
    if(t?.kind==='curve')return;
    const clip=e.target.closest('[data-clip]'),startX=e.clientX,f=toFrame(e,lane),stateFrame=state.f;
    if(!clip)api.pause();
    const c=clip&&p.tracks.flatMap(t=>t.clips||[]).find(c=>c.id===clip.dataset.clip);
    if(c&&isAnimated(t.kind)&&!e.target.closest('[data-edge]')){
      if(el.animPress?.id===c.id&&Math.abs(startX-el.animPress.x)<4&&e.timeStamp-el.animPress.time<420){el.animPress=null;api.insertPose(t.id,c,f);return}
      el.animPress={id:c.id,x:startX,time:e.timeStamp};
    }
    const mark=e.target.closest('[data-cue-index]');
    if(mark){
      const i=Number(mark.dataset.cueIndex),q=c.cues[i],start=e.clientX;let relative=q.frame;
      if(el.lastCue?.id===c.id&&el.lastCue.index===i&&e.timeStamp-el.lastCue.time<420){
        el.lastCue=null;api.editCue(c.id,i);return;
      }
      drag(e,mark,ev=>{
        relative=bound(q.frame+Math.round((ev.clientX-start)*span/rect.width),i?c.cues[i-1].frame+1:0,(c.cues[i+1]?.frame??c.end-c.start)-1);
        mark.style.left=100*relative/(c.end-c.start)+'%';
      },ev=>{if(relative!==q.frame)api.moveCue(c.id,i,relative);else{api.pick(t.id,c);el.lastCue={id:c.id,index:i,time:ev.timeStamp}}},()=>mark.style.left=100*q.frame/(c.end-c.start)+'%');return;
    }
    if(c?.cues && !e.target.closest('[data-edge]')){
      if(el.lyricPress?.id===c.id&&Math.abs(el.lyricPress.x-startX)<5&&e.timeStamp-el.lyricPress.time<420){
        el.lyricPress=null;api.insertCue(c.id,f);return;
      }
      el.lyricPress={id:c.id,x:startX,time:e.timeStamp};
    }
    const edge=e.target.closest('[data-edge]')?.dataset.edge;
    const neighbors=p.tracks.find(t=>t.id===lane.dataset.lane)?.clips||[];
    const lower=c?Math.max(0,...neighbors.filter(b=>b.end<=c.start).map(b=>b.end)):0;
    const upper=c?Math.min(span,...neighbors.filter(b=>b.start>=c.end).map(b=>b.start)):span;
    let shift=0,newStart=c?.start,newEnd=c?.end;
    if(!clip)api.seek(f);
    const magnets=c?[...targets(p,state.f,c.id),state.review.in,state.review.out].filter(Number.isInteger):[];
    const move=ev=>{
      if(!clip){api.seek(toFrame(ev,lane));return}
      if(Math.abs(ev.clientX-startX)>4)api.pause();
      shift=Math.round((ev.clientX-startX)/lane.clientWidth*span);
      if(state.snap!==false&&!ev.shiftKey&&Math.abs(ev.clientX-startX)>=3)shift=snapDelta(shift,edge?[edge==='in'?c.start:c.end]:[c.start,c.end],magnets,7*span/lane.clientWidth);
      if(edge){
        if(edge==='in')newStart=Math.max(lower,c.asset&&t.kind!=='image'?c.start-c.offset:0,Math.min(c.end-1,c.start+shift));
        else newEnd=Math.min(upper,Math.max(c.start+1,c.end+shift));
        clip.style.left=pct(newStart);clip.style.width=pct(newEnd-newStart);return;
      }
      shift=Math.max(lower-c.start,Math.min(upper-c.end,shift));
      clip.style.left=pct(c.start+shift);
    };
    drag(e,lane,move,ev=>{
      if(clip){
        if(edge&&(newStart!==c.start||newEnd!==c.end))api.trim(lane.dataset.lane,c,newStart,newEnd);
        else if(!edge&&Math.abs(ev.clientX-startX)>4&&shift)api.move(lane.dataset.lane,c,shift);
        else api.pick(lane.dataset.lane,c,f,ev.timeStamp);
      }else if(lane.dataset.lane)api.focusLane(lane.dataset.lane);
    },()=>{if(clip){clip.style.left=pct(c.start);clip.style.width=pct(c.end-c.start)}else api.seek(stateFrame)});
  };
}
export function cursor(el,p,f){const line=el.querySelector('.cursor');if(line)line.style.left='calc(var(--gutter) + (100% - var(--gutter)) * '+(f/p.duration)+')'}
