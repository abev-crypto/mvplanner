import {rangeTypes} from './clip-ranges.js';
import {$,esc,field,select,modal,toast,icon} from './ui.js';
import {presets,uid,kinds} from './model.js';
import {bound,drag} from './gestures.js';

const findClip=(plan,id)=>plan.tracks.flatMap(t=>t.clips??[]).find(c=>c.id===id);
const integerField=(name,label,value,max)=>field(name,label,value,'number','min="1" max="'+max+'" step="1" required');
function retime(plan,fps){
  const frame=f=>Math.round(f*fps/plan.fps);
  function retimeKey(k,offset){
    k.frame=frame(k.frame+offset)-frame(offset);
    for(const name of ['inSlope','outSlope'])if(Number.isFinite(k[name]))k[name]*=plan.fps/fps;
  }
  for(const t of plan.tracks){
    for(const c of t.clips??[]){
      for(const arr of Object.values(c.channels??{}))for(const k of arr)retimeKey(k,c.start);
      for(const cue of c.cues??[])cue.frame=frame(c.start+cue.frame)-frame(c.start);
      for(const r of c.ranges??[]){
        const duration=frame(c.end)-frame(c.start);
        r.start=Math.min(duration-1,frame(c.start+r.start)-frame(c.start));r.end=Math.max(r.start+1,frame(c.start+r.end)-frame(c.start));
      }
      c.start=frame(c.start);c.end=frame(c.end);
      if(c.asset)c.offset=frame(c.offset);if(c.dissolve)c.dissolve=Math.max(1,frame(c.dissolve));
    }
    for(const k of t.keys??[])retimeKey(k,0);
  }
  for(const note of plan.notes)note.frame=frame(note.frame);
}
export function editorTools({S,commit,api,json,endpoint,load,render,drawSequence,playback,selectClip,upload,mediaLength,audioPeaks,guard,newProject,ready,addTransition}){
  const pane=$('.scrolltime'),band=$('#zoomBand'),rail=$('#zoomRail');
  const gutter=()=>parseFloat(getComputedStyle($('#timeline')).getPropertyValue('--gutter'));
  const visibleWidth=()=>Math.max(1,pane.clientWidth-gutter());
  const maxZoom=()=>Math.max(16,Math.min(4000000,S.p.duration*12)/visibleWidth());
  function zoomPaint(){
    const width=1/S.zoom,start=pane.scrollLeft/(visibleWidth()*S.zoom);
    const thumb=Math.min(1,Math.max(width,30/Math.max(1,rail.clientWidth)));
    const position=width<1?bound(start/(1-width),0,1)*(1-thumb):0;
    band.style.left=100*position+'%';band.style.width=100*thumb+'%';
    paintHeight();
  }
  const heightRail=$('#heightRail'),heightBand=$('#heightBand');
  function paintHeight(){
    const h=Math.max(1,pane.scrollHeight);heightBand.style.height=100*Math.min(1,pane.clientHeight/h)+'%';heightBand.style.top=100*pane.scrollTop/h+'%';
  }
  heightBand.onpointerdown=e=>{
    if(e.button!==0)return;
    const h=pane.scrollHeight,viewport=pane.clientHeight,origin=pane.scrollTop,y=e.clientY,side=e.target.dataset.side;
    const scale=S.trackScale??1,ratio=viewport/h,start=origin/h,end=start+ratio;
    drag(e,heightBand,ev=>{
      const d=(ev.clientY-y)/Math.max(1,heightRail.clientHeight);
      if(!side)pane.scrollTop=origin+d*h;
      else{
        const size=side==='top'?end-bound(start+d,0,end-.04):bound(end+d,start+.04,1)-start;
        S.trackScale=bound(scale*ratio/size,.55,8);drawSequence();playback.update(true);
        pane.scrollTop=side==='top'?end*pane.scrollHeight-viewport:start*pane.scrollHeight;
      }paintHeight();
    },()=>{},()=>{S.trackScale=scale;drawSequence();pane.scrollTop=origin;playback.update(true)});
  };
  heightRail.ondblclick=()=>{S.trackScale=1;render()};
  pane.addEventListener('scroll',zoomPaint);
  band.onpointerdown=e=>{
    if(e.button!==0)return;
    const width=1/S.zoom,start=pane.scrollLeft/(visibleWidth()*S.zoom),end=Math.min(1,start+width);
    const x=e.clientX,w=rail.clientWidth,travel=Math.max(1,w-band.offsetWidth),side=e.target.dataset.side;
    function setRange(a,b){
      S.zoom=bound(1/(b-a),1,maxZoom());drawSequence();pane.scrollLeft=a*visibleWidth()*S.zoom;
      zoomPaint();playback.update(true);
    }
    drag(e,band,ev=>{
      const d=(ev.clientX-x)/w;
      if(side==='left')setRange(bound(start+d,0,end-1/maxZoom()),end);
      else if(side==='right')setRange(start,bound(end+d,start+1/maxZoom(),1));
      else{const a=bound(start+(ev.clientX-x)*(1-width)/travel,0,1-width);pane.scrollLeft=a*visibleWidth()*S.zoom}
    },()=>{},()=>setRange(start,end));
  };
  rail.ondblclick=()=>{S.zoom=1;render()};
  $('#timeUnit').onclick=()=>{S.frames=!S.frames;localStorage.setItem('cutline-time-unit',S.frames?'frames':'tc');render()};
  function settings(){
    playback.pause();const p=S.p;
    const ratios=[['','Custom'],['16:9','16:9'],['9:16','9:16'],['1:1','1:1'],['4:3','4:3'],['21:9','21:9']];
    const ratio=ratios.find(([s])=>{const [x,y]=s.split(':').map(Number);return p.width*y===p.height*x})?.[0]??'';
    modal('Project settings',field('title','Project name',p.title)+select('ratio','Aspect ratio',ratios,ratio)+'<div class="duo">'+integerField('width','Width px',p.width,16384)+integerField('height','Height px',p.height,16384)+'</div><div class="duo">'+integerField('fps','FPS',p.fps,120)+integerField('duration','Duration F',p.duration,1e8)+'</div>'+select('timing','FPSRetiming',[['seconds','Keep time in seconds'],['frames','Keep frame numbers']],'seconds'),async d=>{
      const scale=d.timing==='seconds'?Number(d.fps)/p.fps:1,frame=S.f;
      const io={...S.review};
      await commit(next=>{
        if(scale!==1)retime(next,+d.fps);
        Object.assign(next,{title:d.title,width:+d.width,height:+d.height,duration:+d.duration,fps:+d.fps});
      });
      for(const k of ['in','out'])if(io[k]!==null)io[k]=Math.round(io[k]*scale);
      S.review=io;render();localStorage.setItem('cutline-review:'+S.id,JSON.stringify(S.review));playback.seek(frame*scale);
    },'Apply',true);
    const f=$('#form').elements;
    f.ratio.onchange=()=>{if(f.ratio.value){const [x,y]=f.ratio.value.split(':').map(Number);const unit=Math.max(1,Math.round(Math.max(+f.width.value,+f.height.value)/Math.max(x,y)));f.width.value=x*unit;f.height.value=y*unit}};
    f.width.oninput=f.height.oninput=()=>f.ratio.value='';
    f.fps.oninput=f.timing.onchange=()=>{if(+f.fps.value>0)f.duration.value=Math.max(1,Math.round(p.duration*(f.timing.value==='seconds'?+f.fps.value/p.fps:1)))};
  }
  const menu=$('#fileMenu');
  const command=(id,fn)=>$('#'+id).onclick=guard(async()=>{menu.open=false;playback.pause();await ready();await fn()});
  command('openFile',async()=>{const doc=await api('/api/open-project',json('POST',{}));if(doc)load(doc)});
  command('saveCopy',async()=>{const doc=await api(endpoint()+'/save-copy',json('POST',{}));if(doc)load(doc)});
  command('newProject',newProject);command('projectSettings',settings);$('#formatSettings').onclick=settings;
  document.addEventListener('pointerdown',e=>{if(!menu.contains(e.target))menu.open=false});
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu.open=false;
    if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='o'&&!$('#dialog').open){e.preventDefault();$('#openFile').click()}
  });

  $('#newPreset').onclick=()=>modal('Create direction preset',field('name','Name','','text','required')+'<label class="field">Direction<textarea name="description" required></textarea></label>',async d=>{
    const name=d.name.trim(),body=d.description.trim();if(!name||!body)throw Error('Enter a name and direction.');
    await commit(p=>{if(name in presets||Object.hasOwn(p.presets??{},name))throw Error('A preset with this name already exists.');(p.presets??={})[name]=body});
  },'Create');
  let assets=[],dragItem=null;
  function renderAssets(){
    const p=S.p,all=[...p.assets,...p.tracks.flatMap(t=>(t.clips??[]).map(c=>c.asset)),...p.shots.flatMap(s=>[...s.refs,...s.takes])];
    assets=[...new Map(all.filter(a=>a?.path).map(a=>[a.path,a])).values()];
    const make=(kind,key,name,preview)=>'<button draggable="true" data-'+kind+'="'+esc(key)+'" title="'+esc(name)+'">'+preview+'<span>'+esc(name)+'</span></button>';
    $('#assetBin').innerHTML='<h3>Media</h3><div class="assetGrid">'+assets.map(a=>make('asset',a.path,a.name,a.kind==='image'?'<img draggable="false" src="'+esc(a.path.startsWith('demo/')?'/'+a.path:endpoint()+'/'+a.path)+'" alt="">':icon(a.kind))).join('')+'</div><h3>Transitions</h3><div class="presetGrid">'+Object.entries(rangeTypes).filter(([type])=>type!=='direction').map(([type,label])=>make('transition',type,label,'')).join('')+'</div><h3>Direction presets</h3><div class="presetGrid">'+Object.keys({...presets,...p.presets}).map(k=>make('preset',k,k,'')).join('')+'</div>';
  }
  $('#importAssets').onclick=()=>$('#assetFiles').click();
  async function importFiles(files,target,at,existing){
    const owner=S.id,items=existing?[existing]:[];
    for(const file of files){
      if(owner!==S.id)return;
      const asset=await upload(file,['image','video','audio']);
      if(asset.kind!=='image'&&!asset.seconds){try{asset.seconds=await mediaLength(file,asset.kind)}catch{}}
      if(asset.kind==='audio'&&file.size<32e6)Object.assign(asset,await audioPeaks(file));
      items.push(asset);
    }
    if(owner!==S.id||!items.length)return;
    let selected;
    await commit(p=>{
      let frame=at;
      for(const a of items){
        if(!p.assets.some(v=>v.path===a.path))p.assets.push(a);
        if(at===null)continue;
        const length=Math.max(1,Math.round((a.seconds||3)*p.fps)),end=frame+length;
        const free=t=>t?.kind===a.kind&&!t.clips.some(c=>c.start<end&&frame<c.end);
        let t=p.tracks.find(t=>t.id===target&&free(t))??p.tracks.findLast(free);
        if(!t){t={id:uid(),kind:a.kind,name:kinds[a.kind],clips:[]};p.tracks.push(t)}
        const c={id:uid(),label:'',preset:'',start:frame,end,offset:0,asset:a};
        if(a.peaks)Object.assign(c,{peaks:a.peaks,peaksSeconds:a.peaksSeconds});
        t.clips.push(c);t.clips.sort((a,b)=>a.start-b.start);p.duration=Math.max(p.duration,end);p.layerOrder='tracks';selected={t,c};frame=end;
      }
    });
    if(selected)selectClip(selected.t.id,selected.c,null);
  }
  $('#assetFiles').onchange=e=>{const files=[...e.target.files];e.target.value='';guard(importFiles)(files,null,null)};
  for(const zone of [$('.assets'),$('.timelineViewport'),$('.viewports')]){
    const external=e=>e.dataTransfer.types.includes('Files');
    const accepts=e=>external(e)||(zone===$('.viewports')&&dragItem?.asset);
    zone.addEventListener('dragover',e=>{if(accepts(e)){e.preventDefault();e.dataTransfer.dropEffect='copy';zone.classList.add('fileTarget')}});
    zone.addEventListener('dragleave',e=>{if(!zone.contains(e.relatedTarget))zone.classList.remove('fileTarget')});
    zone.addEventListener('drop',e=>{
      zone.classList.remove('fileTarget');if(!accepts(e))return;
      e.preventDefault();e.stopPropagation();
      const lane=e.target.closest('[data-lane]'),r=$('.ruler .lane').getBoundingClientRect();
      const at=zone===$('.assets')?null:zone===$('.viewports')?S.f:bound(Math.round((e.clientX-r.left)*S.p.duration/r.width),0,S.p.duration);
      guard(importFiles)([...e.dataTransfer.files],lane?.dataset.lane??S.track,at,external(e)?null:assets.find(a=>a.path===dragItem.asset));
    });
  }
  document.addEventListener('dragstart',e=>{
    const el=e.target.closest('[data-shot],[data-asset],[data-preset],[data-transition]');if(!el)return;
    dragItem={...el.dataset};e.dataTransfer.setData('application/x-cutline-item',JSON.stringify(dragItem));e.dataTransfer.effectAllowed='copy';
  });
  const tl=$('#timeline'),marker=document.createElement('i');marker.className='placementMarker';
  document.addEventListener('dragend',()=>{dragItem=null;marker.remove();tl.querySelector('.dropClip')?.classList.remove('dropClip')});
  function destination(e){
    const lane=e.target.closest('[data-lane]');if(!lane||!dragItem)return;
    const t=S.p.tracks.find(t=>t.id===lane.dataset.lane);if(!t)return;
    const c=e.target.closest('[data-clip]');if(dragItem.transition){
      if(!c||!['image','video'].includes(t.kind))return;
      const rect=lane.getBoundingClientRect(),frame=Math.floor((e.clientX-rect.left)*S.p.duration/rect.width);
      return {lane,t,c,frame};
    }
    if(dragItem.preset)return c?{lane,t,c}:null;
    const a=assets.find(v=>v.path===dragItem.asset),kind=dragItem.shot?'cut':a?.kind;
    if(t.kind!==kind)return;
    const r=lane.getBoundingClientRect(),f=bound(Math.round((e.clientX-r.left)/r.width*S.p.duration),0,S.p.duration);
    let start=f,length=a?.seconds?Math.max(1,Math.round(a.seconds*S.p.fps)):3*S.p.fps;
    if(dragItem.shot){const source=t.clips.find(c=>c.shot===dragItem.shot);if(source)length=source.end-source.start}
    for(const c of [...t.clips].sort((a,b)=>a.start-b.start)){
      if(c.end<=start)continue;
      if(start<c.start){length=Math.min(length,c.start-start);break}
      start=c.end;
    }
    return {lane,t,a,start,length};
  }
  tl.addEventListener('dragover',e=>{
    const dest=destination(e);marker.remove();tl.querySelector('.dropClip')?.classList.remove('dropClip');if(!dest)return;
    e.preventDefault();e.dataTransfer.dropEffect='copy';
    if(dest.c)dest.c.classList.add('dropClip');
    else{marker.style.left='min(calc(100% - 2px),'+100*dest.start/S.p.duration+'%)';dest.lane.append(marker)}
  });
  tl.addEventListener('dragleave',e=>{if(!tl.contains(e.relatedTarget))marker.remove()});
  tl.addEventListener('drop',guard(async e=>{
    const dest=destination(e),item=dragItem;if(!dest)return;
    e.preventDefault();marker.remove();dragItem=null;
    if(item.transition){await addTransition(dest.c.dataset.clip,item.transition,dest.frame);return}
    if(item.preset){const id=dest.c.dataset.clip;await commit(p=>{findClip(p,id).preset=item.preset});return}
    const {t,a,start,length}=dest,c={id:uid(),label:'',preset:'',start,end:start+length};
    if(item.shot)c.shot=item.shot;else{c.asset=a;c.offset=0;if(a.peaks)Object.assign(c,{peaks:a.peaks,peaksSeconds:a.peaksSeconds})}
    await commit(p=>{p.duration=Math.max(p.duration,c.end);const tr=p.tracks.find(v=>v.id===t.id);tr.clips.push(c);tr.clips.sort((a,b)=>a.start-b.start)});selectClip(t.id,c);
  }));
  function cueEditor(id,index,anchor,frame){
    document.querySelector('.cueEditor')?.remove();playback.pause();
    const c=findClip(S.p,id),q=c.cues[index],box=document.createElement('div');box.className='cueEditor';
    box.innerHTML='<textarea rows="2" aria-label="Lyric text"></textarea><div><button data-confirm>Apply</button><button data-cancel>Close</button>'+(q?'<button data-delete>Delete cue</button>':'')+'</div>';
    const r=anchor.getBoundingClientRect();(document.fullscreenElement??document.body).append(box);
    box.style.left=bound(r.left,4,innerWidth-box.offsetWidth-4)+'px';box.style.top=bound(r.bottom,4,innerHeight-box.offsetHeight-4)+'px';
    const input=box.querySelector('textarea');input.value=q?.text??'';input.focus();input.select();
    const owner=S.id;
    async function apply(remove=false){
      if(S.id!==owner){box.remove();return}
      await commit(p=>{
        const clip=findClip(p,id);
        if(q&&clip.cues[index]?.frame!==q.frame)throw Error('The lyric cue changed.');
        if(remove)clip.cues.splice(index,1);
        else if(q)clip.cues[index].text=input.value;
        else{clip.cues.push({frame,text:input.value});clip.cues.sort((a,b)=>a.frame-b.frame)}
      });box.remove();
    }
    box.querySelector('[data-confirm]').onclick=guard(()=>apply());
    box.querySelector('[data-cancel]').onclick=()=>box.remove();
    const del=box.querySelector('[data-delete]');if(del)del.onclick=guard(()=>apply(true));
    input.onkeydown=e=>{e.stopPropagation();if(e.isComposing)return;if(e.key==='Escape')box.remove();else if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();box.querySelector('[data-confirm]').click()}};
  }
  const cueAnchor=(id,i)=>[...tl.querySelectorAll('[data-clip]')].find(el=>el.dataset.clip===id)?.querySelector('[data-cue-index="'+i+'"]')??tl;
  return {settings,renderAssets,zoomPaint,maxZoom,
    position:guard((id,position)=>commit(p=>{findClip(p,id).position=position})),
    previewLyric:id=>{const c=findClip(S.p,id),i=c.cues.findLastIndex(q=>q.frame<=S.f-c.start);cueEditor(id,i,$('#lyric .lyric-line[data-layer="'+CSS.escape(id)+'"] span'),S.f-c.start)},
    sequenceActions:{
      resize:guard((id,height)=>commit(p=>{p.tracks.find(t=>t.id===id).height=height})),
      editCue:(id,i)=>cueEditor(id,i,cueAnchor(id,i)),
      insertCue:(id,f)=>{const c=findClip(S.p,id),frame=f-c.start,i=c.cues.findIndex(q=>q.frame===frame);cueEditor(id,i,cueAnchor(id,i),frame)},
      moveCue:guard((id,i,frame)=>commit(p=>{findClip(p,id).cues[i].frame=frame}))
    }
  };
}
