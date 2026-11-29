import {timelineTools} from './timeline-tools.js';
import {timelineMenu} from './timeline-menu.js';
import {clipRanges,editableRanges,rangeTypes} from './clip-ranges.js';
import {viewGuides} from './guides.js';
import {numericFields} from './numeric.js';
import {sceneView} from './scene-view.js';
import {animationInspector,hsvEdit,keyValues} from './clip-animation.js';
import {handleTypes,changeHandle,isAnimated,channels,sample,localFrame,shapes,shapeLabel,record} from './animation.js';
import {pointSelection} from './point-selection.js';
import {timelineSelection} from './selection.js';
import {notesPanel} from './feedback.js';
import {editorTools} from './editor-tools.js';
import {workspace} from './workspace.js';
import {surface} from './surface.js';
import {bound} from './gestures.js';
import {kinds,presets,uid,newShot,validate,cuts,tracksOf,curveValue,trimClip} from './model.js';
import {$,esc,icon,field,area,select,toast,modal,button,section} from './ui.js';
import {sequence,cursor} from './sequence.js';
import {player} from './player.js';
import {reviewControls} from './review.js';
import {formatTime} from './time.js';
const S={p:null,id:'',revision:0,f:0,track:'',clip:'',tab:'detail',zoom:1,pinning:false};
const track=()=>S.p.tracks.find(t=>t.id===S.track);
const clip=()=>track()?.clips?.find(c=>c.id===S.clip);
const shotOf=c=>S.p.shots.find(s=>s.id===c?.shot);
const clock=f=>S.frames?f+' F':formatTime(f/S.p.fps,S.p.fps);
const url=a=>a.path.startsWith('demo/')?'/'+a.path:'/api/projects/'+S.id+'/'+(a.preview??a.path);
const api=async(path,options={})=>{
  const res=await fetch(path,options);const data=await res.json();if(!res.ok)throw Error(data.error||res.statusText);return data;
};
const json=(method,v)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
const endpoint=()=>'/api/projects/'+S.id;
function report(e){console.error(e);toast(e.message)}
const guard=fn=>(...args)=>Promise.resolve().then(()=>fn(...args)).catch(report);
const playback=player(()=>S,f=>{
  cursor($('#timeline'),S.p,f);
  review.frame(f);notes.refresh();scene.draw();drawGuides();
  const panel=$('.animPanel'),c=clip(),t=track();
  if(panel&&c&&t&&Number(panel.dataset.local)!==localFrame(c,f)&&!panel.contains(document.activeElement))panel.outerHTML=animationInspector(c,t.kind,S);
  const value=$('#currentCurve');
  if(value&&track()?.kind==='curve')value.textContent=curveValue(track().keys,f)??'—';
},url);
const review=reviewControls(S,playback,render,()=>notes.refresh());
const buttons={newCut:'plus',full:'full',prev:'prev',next:'next',play:'play',overlay:'overlay'};
for(const [id,key] of Object.entries(buttons))$('#'+id).innerHTML=icon(key);
for(const el of document.querySelectorAll('[data-icon]'))el.innerHTML=icon(el.dataset.icon);
$('#pin').innerHTML=icon('pin')+'FB';
let queued=Promise.resolve(),history=[],redo=[],pendingEdits=0;
function commit(edit,mode='edit'){
  const owner=S.id;
  pendingEdits++;
  const job=queued.then(async()=>{
    if(owner!==S.id)throw Error('The project changed.');
    const before=S.p,next=structuredClone(before);
    const plan=validate(edit(next)??next);
    $('#saved').textContent='Saving…';
    try{
      const r=await api(endpoint(),json('PUT',{revision:S.revision,plan}));
      if(mode==='edit'){history.push(before);if(history.length>40)history.shift();redo=[]}
      else if(mode==='undo'){history.pop();redo.push(before)}else{redo.pop();history.push(before)}
      S.p=plan;S.revision=r.revision;S.f=Math.min(S.f,plan.duration-1);$('#saved').textContent='● Saved';render();
    }catch(e){$('#saved').textContent='Save failed';throw e}
  });
  const finished=job.finally(()=>pendingEdits--);
  queued=finished.catch(()=>{});return finished;
}
function load(doc){
  document.querySelector('.cueEditor')?.remove();validate(doc.plan);playback.pause();Object.assign(S,{p:doc.plan,id:doc.id,revision:doc.revision,f:0,track:tracksOf(doc.plan,'cut')[0].id,clip:cuts(doc.plan)[0]?.id||'',tab:'detail',zoom:1,pinning:false});
  S.compactTracks=new Set();S.curveTracks=new Map();S.selection=[S.clip].filter(Boolean);S.trackScale=1;history=[];redo=[];review.restore();localStorage.setItem('cutline-current',doc.id);$('#saved').textContent='● Saved';render();
}
function render(){
  const p=S.p;$('#projects').textContent=p.title;
  $('#picture').style.setProperty('--ratio',p.width/p.height);
  $('#formatSettings').textContent=p.width+' × '+p.height+' · '+p.fps+' FPS';
  $('#timeUnit').textContent=S.frames?'F':'TC';tools.renderAssets();
  $('#count').textContent=p.shots.length;
  const selected=shotOf(clip()),rows=cuts(p);
  $('#shotlist').innerHTML=p.shots.map(s=>{
    const c=rows.find(c=>c.shot===s.id),ref=s.refs.find(r=>r.kind==='image'),thumb=s.takes[s.take]?.kind==='image'?s.takes[s.take]:ref;
    return '<button draggable="true" class="shot '+(selected?.id===s.id?'active':'')+'" data-shot="'+esc(s.id)+'">'+(thumb?'<img class="thumb" draggable="false" src="'+esc(url(thumb))+'" alt="">':'<span class="thumb">'+icon('cut')+'</span>')+'<span><span class="shotId">'+esc(s.id)+'</span><span class="shotName">'+esc(s.name)+'</span><span class="shotTime">'+(c?clock(c.start)+'　×'+rows.filter(b=>b.shot===s.id).length:'Unplaced')+'</span></span></button>';
  }).join('')||'<p class="hint">Add a cut to get started</p>';

  $('#pin').classList.toggle('on',S.pinning);$('#picture').classList.toggle('target',S.pinning);
  renderDetail();
  review.refresh();
  drawSequence();playback.update(true);
}
function drawSequence(){
  const p=S.p;sequence($('#timeline'),p,S,{
    ...tools.sequenceActions,editRange,range:guard((id,rid,start,end)=>mutateRanges(id,ranges=>{Object.assign(ranges.find(r=>r.id===rid),{start,end})})),redraw:()=>{drawSequence();cursor($("#timeline"),S.p,S.f)},
    insertPose:guard(async(id,c,f)=>{await commit(p=>{const tr=p.tracks.find(t=>t.id===id),item=tr.clips.find(v=>v.id===c.id),local=localFrame(item,f),v=sample(item,tr.kind,local);record(item,local,Object.fromEntries(channels[tr.kind].map(k=>[k,v[k]])))});selectClip(id,c,null)}),
    url,pause:playback.pause,seek:playback.seek,note:openNote,edit:id=>{const t=p.tracks.find(t=>t.clips?.some(c=>c.id===id));if(t)selectClip(t.id,t.clips.find(c=>c.id===id),null)},
    fit:()=>zoom(1/S.zoom),selectKey,setKey:guard(setKey),rename:guard((id,name)=>commit(p=>{p.tracks.find(t=>t.id===id).name=name})),
    selectTrack,focusLane:id=>{if(id==='feedback'){S.tab='fb';renderDetail()}else if(id!==S.track)selectTrack(id)},
    pick:(id,c)=>selectClip(id,c,null),
    trim:guard(async(id,c,a,b)=>{await commit(p=>{trimClip(p.tracks.find(t=>t.id===id).clips.find(v=>v.id===c.id),a,b)});selectClip(id,c,null)}),
    move:guard(async(id,c,n)=>{await commit(p=>{const b=p.tracks.find(t=>t.id===id).clips.find(b=>b.id===c.id);b.start+=n;b.end+=n}).catch(e=>{render();throw e});selectClip(id,c,null)})
  });
  tools.zoomPaint();points.paint();
}
function selectKey(id,frame){S.keyFrame=frame;selectTrack(id)}
async function setKey(id,old,frame,value,mode){
  const t=S.p.tracks.find(t=>t.id===id),prior=t.keys.find(k=>k.frame===old);
  if(old===frame&&prior?.value===value&&(!mode||mode===prior.handle)){selectKey(id,frame);return}
  await commit(p=>{
    const tr=p.tracks.find(t=>t.id===id);
    if(tr.keys.some(k=>k.frame===frame&&k.frame!==old))throw Error('A key already exists at this frame.');
    tr.keys=tr.keys.filter(k=>k.frame!==old);tr.keys.push({...prior,frame,value,mode:prior?.mode??'linear'});tr.keys.sort((a,b)=>a.frame-b.frame);if(mode)changeHandle(tr.keys,tr.keys.findIndex(k=>k.frame===frame),mode);
  });selectKey(id,frame);
}
function keyInspector(t){
  const k=t.keys.find(k=>k.frame===S.keyFrame);
  return section('Curve',field('trackName','Parameter name',t.name)+
    (k?'<div class="duo">'+number('keyFrame','Frame',k.frame)+field('keyValue','Value',k.value,'number','step="any"')+'</div>'+select('keyMode','Handle type',Object.entries(handleTypes),k.handle??(k.mode==='hold'?'hold':'linear')):field('curveValue','Value',curveValue(t.keys,S.f)??0,'number','step="any"')));

}

function selectTrack(id){if($('#dialog').open)$('#dialog').close();playback.pause();if(id==='feedback'){S.tab='fb'}else{S.track=id;S.clip='';S.selection=[];S.tab='detail'}render()}
function selectClip(id,c,f=c.start){if($('#dialog').open)$('#dialog').close();if(f!==null)playback.pause();S.track=id;S.clip=c.id;S.tab='detail';S.selection=[c.id];if(f!==null)playback.seek(f);render()}
function openNote(id){const n=S.p.notes.find(n=>n.id===id);if(!n)return;playback.pause();playback.seek(n.frame);review.showNotes();notes.refresh();document.getElementById('note-'+id)?.scrollIntoView({block:'nearest'})}
function renderDetail(){
  if(S.selection?.length>1){$('#detail').innerHTML='<p>'+S.selection.length+' clips selected</p>';return}
  const t=track(),c=clip(),s=shotOf(c);
  if(!t){$('#detail').textContent='Select a track';return}
  if(!c){
    $('#detail').innerHTML='<div class="eyebrow">TRACK</div><div class="cuttitle"><h3>'+esc(t.name)+'</h3></div>'+button('trackedit','Track settings')+' '+(t.kind==='curve'?keyInspector(t)+section('Current value','<span id="currentCurve" class="mono">'+(curveValue(t.keys,S.f)??'—')+'</span>'):'');return;
  }
  const title=s?s.name:(c.label||c.asset?.name||t.name);
  let html='';
  html+=(s?field('clipTitle','Cut name',title):'')+'<div class="duo">'+number('clipStart','Start F',c.start)+number('clipEnd','End F',c.end,1)+'</div>';
  if(s){
    html+=section('Cut brief',area('shotBrief','',s.brief)+notes.attachmentBox('shot',s.id,s.refs));
  }else if(t.kind==='lyrics')html+=section('Lyric cues',c.cues.map((q,i)=>'<div class="cuePair" data-cue="'+i+'">'+number('cueAt','Relative F',q.frame)+area('cueWords','Text',q.text)+'</div>').join('')+button('morecue','+ Cue'));
  else if(isAnimated(t.kind))html+=animationInspector(c,t.kind,S);
  else html+=section('Media',esc(c.asset.name)+number('sourceOffset','Source offset F',c.offset));
  html+=section('Direction',select('direction','Preset',[['','None'],...Object.keys({...presets,...S.p.presets}).map(v=>[v,v])],c.preset)+(c.preset?'<p class="hint">'+esc((S.p.presets?.[c.preset]??presets[c.preset]))+'</p>':''));
  if(s){
    html+=section('Takes','<select aria-label="Active take" id="takeSelect"><option value="-1">Use timeline media</option>'+s.takes.map((a,i)=>'<option value="'+i+'" '+(s.take===i?'selected':'')+'>v'+(i+1)+' · '+esc(a.name)+'</option>').join('')+'</select>'+button('take','+ Add image or video'));
  }
  if(!s)html+='<details><summary>Clip name (optional)</summary>'+field('clipTitle','Display name',c.label)+'</details>';
  if(t.kind==='lyrics')html+=' '+button('editclip','Edit cues');
  if(c.asset)html+=' '+button('replaceMedia','Replace media');
  $('#detail').innerHTML=html;
  if(s)$('#takeSelect').onchange=guard(async e=>{const i=+e.target.value;await commit(p=>{p.shots.find(b=>b.id===s.id).take=i<0?null:i})});
}
$('#shotlist').onclick=e=>{const b=e.target.closest('[data-shot]');if(!b)return;const c=cuts(S.p).find(c=>c.shot===b.dataset.shot);if(c)selectClip(tracksOf(S.p,'cut')[0].id,c);else editClip(tracksOf(S.p,'cut')[0].id,null,b.dataset.shot)};
$('#detail').onclick=guard(async e=>{
  const action=e.target.closest('[data-act]')?.dataset.act;if(!action)return;
  const [act,id]=action.split(':'),s=shotOf(clip());playback.pause();
  if(act==='placePoint'){scene.placePoint();return}
  if(act==='editclip')return editClip(track().id,clip().id);
  if(act==='trackedit')return trackDialog(track());
  if(act==='morecue'){const t=track(),c=clip();return commit(p=>{const v=p.tracks.find(v=>v.id===t.id).clips.find(v=>v.id===c.id);let f=Math.max(0,S.f-c.start);while(v.cues.some(q=>q.frame===f))f++;if(f>=v.end-v.start)throw Error('No free frames in this lyric clip.');v.cues.push({frame:f,text:''});v.cues.sort((a,b)=>a.frame-b.frame)})}
  if(act==='take')chooseFile('image/*,video/*',guard(async file=>{
    const id=s.id,asset=await upload(file,['image','video']);await commit(p=>{const shot=p.shots.find(v=>v.id===id);shot.takes.push(asset);shot.take=shot.takes.length-1});
  }));
  if(act==='replaceMedia'){
    const tr=track(),id=clip().id;
    chooseFile(tr.kind+'/*',guard(async file=>{const asset=await upload(file,[tr.kind]),wave=tr.kind==='audio'?await audioPeaks(file):null;
      await commit(p=>{const c=p.tracks.find(t=>t.id===tr.id).clips.find(v=>v.id===id);c.asset=asset;c.offset=0;delete c.peaks;delete c.peaksSeconds;Object.assign(c,wave)})}));
  }
});
$('#detail').addEventListener('change',guard(async e=>{
  const el=e.target,t=track(),c=clip(),prop=el.closest('.hsvFields')?.dataset.colorField??el.name;
  if(!prop||prop==='takeSelect')return;
  const v=el.name.startsWith('hsv-')?hsvEdit(el,c):el.value,shot=shotOf(c),key=t?.keys?.find(k=>k.frame===S.keyFrame);
  if(prop==='curveValue')return setKey(t.id,t.keys.find(k=>k.frame===S.f)?.frame??null,S.f,+v);
  if(prop==='trackName')return commit(p=>{p.tracks.find(tr=>tr.id===t.id).name=v.trim()});
  if(key&&['keyFrame','keyValue','keyMode'].includes(prop)){
    await setKey(t.id,key.frame,prop==='keyFrame'?Number(v):key.frame,prop==='keyValue'?Number(v):key.value,prop==='keyMode'?v:undefined);return;
  }
  if(prop==='noteText'){const id=el.closest('article').id.slice(5);return commit(p=>{p.notes.find(n=>n.id===id).text=v})}
  if(!c)return;
  if(prop.startsWith('anim-')||prop==='primitive'||prop==='surfaceColor'){
    const frame=S.f;
    if(prop.startsWith('anim-')&&(frame<c.start||frame>=c.end)){renderDetail();throw Error('Move the playhead inside the clip.')}
    await commit(p=>{const item=p.tracks.find(tr=>tr.id===t.id).clips.find(v=>v.id===c.id);
      if(prop==='primitive'){item.primitive=v;return}
      if(prop==='surfaceColor'){item.color=v;return}
      const name=prop.slice(5),rgb=parseInt(v.slice(1),16);
      keyValues(item,t.kind,frame,name==='color'?{r:rgb>>16,g:rgb>>8&255,b:rgb&255}:{[name]:Number(v)});
    });return;
  }
  const idx=Number(el.closest('[data-cue]')?.dataset.cue);
  try{await commit(p=>{
    const item=p.tracks.find(tr=>tr.id===t.id).clips.find(i=>i.id===c.id);
    const def=shot&&p.shots.find(s=>s.id===shot.id);
    switch(prop){
      case 'clipColor':item.color=v;break;
      case 'clipTitle':if(def)def.name=v;else item.label=v;break;
      case 'shotBrief':def.brief=v;break;
      case 'direction':item.preset=v;break;
      case 'clipStart':trimClip(item,Number(v),item.end);break;
      case 'clipEnd':trimClip(item,item.start,Number(v));p.duration=Math.max(p.duration,item.end);break;
      case 'sourceOffset':item.offset=Number(v);break;
      case 'cueAt':item.cues[idx].frame=Number(v);item.cues.sort((a,b)=>a.frame-b.frame);break;
      case 'cueWords':item.cues[idx].text=v;break;
    }
  })}catch(error){renderDetail();throw error}
}));
function pinMode(){playback.pause();S.pinning=!S.pinning;render();if(S.pinning)toast('Click the preview to place feedback.')}
$('#pin').onclick=pinMode;
$('#picture').addEventListener('click',e=>{
  if(!S.pinning)return;e.stopImmediatePropagation();delete e.currentTarget.dataset.sceneClick;
  const r=$('#picture').getBoundingClientRect(),frame=S.f,x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
  S.pinning=false;render();
  notes.add(frame,x,y,{left:e.clientX,top:e.clientY});
},true);
$('#play').onclick=()=>playback.toggle();
$('#prev').onclick=()=>{playback.pause();playback.seek(cuts(S.p).filter(c=>c.start<S.f).at(-1)?.start??0)};
$('#next').onclick=()=>{playback.pause();playback.seek(cuts(S.p).find(c=>c.start>S.f)?.start??S.p.duration-1)};
$('#full').onclick=guard(()=>document.fullscreenElement?document.exitFullscreen():$('.viewports').requestFullscreen());
function zoom(factor){S.zoom=Math.max(1,Math.min(tools.maxZoom(),S.zoom*factor));render();const pane=$('.scrolltime');pane.scrollLeft=Math.max(0,S.f/S.p.duration*$('#timeline').clientWidth-pane.clientWidth*.5)}
window.addEventListener('resize',()=>{if(S.p)render()});
window.addEventListener('keydown',guard(async e=>{
  if(!S.p||$('#dialog').open||e.target.matches('input,textarea,select'))return;
  if(e.key==='Delete'||e.key==='Backspace'){if(points.ownsDeletion()&&(e.target===document.body||e.target.closest('.timeline,.inspector,.feedback,#pins'))){e.preventDefault();await points.remove()}else if(e.target===document.body||e.target.closest('.timeline,.inspector')){e.preventDefault();await selection.remove()}return}
  review.key(e);
  if(e.code==='Space'){e.preventDefault();playback.toggle()}
  if(e.key.startsWith('Arrow')&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();playback.pause();playback.seek(S.f+(e.key==='ArrowLeft'?-1:1))}
  if(e.key==='Escape'&&S.pinning)pinMode();
  if(e.ctrlKey&&['z','y'].includes(e.key.toLowerCase())){e.preventDefault();const back=e.key.toLowerCase()==='z'&&!e.shiftKey,stack=back?history:redo;if(stack.length)await commit(()=>stack.at(-1),back?'undo':'redo')}
}));
const number=(name,label,v,min=0)=>field(name,label,v,'number','required step="1" min="'+min+'"');
const pickFile=(name,label,accept,multiple='')=>'<label class="field"><span>'+esc(label)+'</span><input type="file" name="'+name+'" accept="'+accept+'" '+multiple+'></label>';
function fileOf(form,name){return form.elements[name]?.files?.[0]}
async function upload(file,allowed){
  if(!file)throw Error('Choose a media file.');
  const a=await api(endpoint()+'/assets?name='+encodeURIComponent(file.name),{method:'POST',body:file});
  if(!allowed.includes(a.kind))throw Error('Choose a matching media type.');return a;
}
function nextPosition(t,start=S.f){
  for(const c of [...(t.clips||[])].sort((a,b)=>a.start-b.start))if(c.start<=start&&c.end>start)start=c.end;
  const next=t.clips?.filter(c=>c.start>start).sort((a,b)=>a.start-b.start)[0];
  return [start,Math.min(start+S.p.fps*3,next?.start??(start<S.p.duration?S.p.duration:Infinity))];
}
function defaultId(){let i=1;while(S.p.shots.some(s=>s.id==='C'+String(i).padStart(3,'0')))i++;return 'C'+String(i).padStart(3,'0')}
function cueRow(q){
  const item=document.createElement('div');item.className='cueEdit';item.innerHTML=number('cueFrame','Relative F',q.frame)+area('cueText','Text',q.text)+button('remove','×');
  item.querySelector('button').onclick=()=>item.remove();$('#cueRows').append(item);
}
function editClip(trackId,clipId=null,reuse=null,at=S.f){
  playback.pause();const t=S.p.tracks.find(t=>t.id===trackId);if(!t)return;
  if(t.kind==='curve')return guard(setKey)(t.id,null,S.f,curveValue(t.keys,S.f)??.5);
  const c=t.clips.find(c=>c.id===clipId),[a,b]=c?[c.start,c.end]:nextPosition(t,at);
  const k=t.kind;
  let html='<p class="info">'+esc(t.name)+'　/　'+S.p.fps+' FPS</p><div class="duo">'+number('start','Start F',a)+number('end','End F (exclusive)',b,1)+'</div>';
  if(k==='cut'){
    html+=select('shot','Cut ID',[['','New cut'],...S.p.shots.map(s=>[s.id,s.id+' · '+s.name])],c?.shot??reuse??'');
    html+='<div id="shotFields">'+field('newId','New ID',defaultId())+field('name','Cut name','New cut')+area('brief','Cut brief')+'</div>';
  }else{
    if(shapes[k])html+=select('primitive','Shape',shapes[k].map(s=>[s,shapeLabel[s]]),c?.primitive??shapes[k][0]);
    if(k==='color')html+=field('color','Color',c?.color??'#728ba6','color');
    if(k==='lyrics'){
      html+='<div id="cueRows"></div>'+button('cueadd','+ Lyric cues')+button('cueNow','+ Playhead')+'<details><summary>Generate cues by character count</summary>'+area('fullText','Full lyrics',c?.cues.at(-1)?.text||'')+'<div class="duo">'+number('letters','Characters per cue',2,1)+number('interval','Interval F',6,1)+'</div>'+button('generate','Generate cues')+'</details>';
    }else if(!isAnimated(k)){
      html+=pickFile('media',c?'Replace media (optional)':'Import media',k+'/*')+(c?'<p class="info">'+esc(c.asset.name)+'</p>':'')+number('offset','Source offset F',c?.offset??0);
      if(!c&&k!=='image')html+='<label class="check"><input type="checkbox" name="useDuration" checked> Use media duration</label>';
    }
  }
  html+=select('preset','Direction preset',[['','None'],...Object.entries({...presets,...S.p.presets}).map(([v])=>[v,v])],c?.preset??'')+'<p id="presetHint" class="hint"></p>';
  modal(c?'Edit clip':kinds[k]+' clip',html,async(d,form)=>{
    const start=Number(d.start);let end=Number(d.end);
    const prior=c?structuredClone(c):{};if(c&&(c.start!==start||c.end!==end))trimClip(prior,start,end);
    const result={...prior,id:c?.id??uid(),start,end,label:c?.label??'',preset:d.preset};
    let shot;
    if(k==='cut'){
      shot=d.shot?S.p.shots.find(s=>s.id===d.shot):{...newShot(d.newId.trim(),d.name.trim()||d.newId),brief:d.brief};
      result.shot=shot.id;result.label=shot.name;
    }else if(k==='lyrics'){
      result.cues=[...form.querySelectorAll('.cueEdit')].map(row=>({frame:Number(row.querySelector('[name=cueFrame]').value),text:row.querySelector('[name=cueText]').value})).sort((a,b)=>a.frame-b.frame);
      if(!result.cues.length)throw Error('Add at least one lyric cue.');
    }else if(isAnimated(k)){if(k==='color')result.color=d.color;if(shapes[k]){result.primitive=d.primitive;result.color??='#9bb8dc'}
    }else{
      const file=fileOf(form,'media');result.asset=file?await upload(file,[k]):c?.asset;
      if(!result.asset)throw Error('Choose a media file.');
      result.offset=Number(d.offset);
      if(d.useDuration&&file){
        const seconds=result.asset.seconds??await mediaLength(file,k);end=start+Math.max(1,Math.ceil(seconds*S.p.fps)-result.offset);result.end=end;
      }
      if(c?.peaks&&!file){result.peaks=c.peaks;result.peaksSeconds=c.peaksSeconds}
      if(file&&k==='audio'&&file.size<32e6){const waveform=await audioPeaks(file);if(waveform)Object.assign(result,waveform)}
    }
    await commit(p=>{p.duration=Math.max(p.duration,end);if(k==='cut'&&!d.shot)p.shots.push(shot);
      const tr=p.tracks.find(t=>t.id===trackId);tr.clips=tr.clips.filter(b=>b.id!==clipId);tr.clips.push(result);tr.clips.sort((a,b)=>a.start-b.start)});
    selectClip(trackId,result);
  });
  if(k==='cut'){const field=$('[name=shot]');const toggle=()=>$('#shotFields').hidden=!!field.value;field.onchange=toggle;toggle()}
  if(k==='lyrics'){
    (c?.cues??[{frame:0,text:''}]).forEach(cueRow);
    $('[data-act=cueadd]').onclick=()=>cueRow({frame:(Number([...$('#cueRows').querySelectorAll('[name=cueFrame]')].at(-1)?.value)||0)+1,text:''});
    $('[data-act=cueNow]').onclick=()=>cueRow({frame:Math.max(0,S.f-Number($('[name=start]').value)),text:''});
    $('[data-act=generate]').onclick=()=>{
      const chars=[...new Intl.Segmenter('ja',{granularity:'grapheme'}).segment($('[name=fullText]').value)].map(v=>v.segment);
      const step=Number($('[name=letters]').value),dt=Number($('[name=interval]').value);if(!chars.length||step<1||dt<1)return;
      $('#cueRows').replaceChildren();let i=0;
      for(let n=0;n<chars.length;n+=step)cueRow({frame:i++*dt,text:chars.slice(0,n+step).join('')});
    };
  }
  const pr=$('[name=preset]');pr.onchange=()=>$('#presetHint').textContent=(S.p.presets?.[pr.value]??presets[pr.value])||'';pr.onchange();
}
function mediaLength(file,kind){
  return new Promise((resolve,reject)=>{
    const el=document.createElement(kind),src=URL.createObjectURL(file);
    const finish=(ok)=>{clearTimeout(timer);el.onloadedmetadata=el.onerror=null;const duration=el.duration;el.removeAttribute('src');el.load();URL.revokeObjectURL(src);if(ok&&Number.isFinite(duration))resolve(duration);else reject(Error('Media duration unavailable. Disable Use media duration and enter an end frame.'))};
    const timer=setTimeout(()=>finish(false),10000);el.onloadedmetadata=()=>finish(true);el.onerror=()=>finish(false);el.preload='metadata';el.src=src;
  });
}
async function audioPeaks(file){
  const ctx=new AudioContext();
  try{const buffer=await ctx.decodeAudioData(await file.arrayBuffer()),data=buffer.getChannelData(0),bins=Math.min(480,data.length);
    const peaks=Array.from({length:bins},(_,i)=>{let peak=0;const end=Math.floor((i+1)*data.length/bins);for(let j=Math.floor(i*data.length/bins);j<end;j+=4)peak=Math.max(peak,Math.abs(data[j]));return +peak.toFixed(4)});
    return {peaks,peaksSeconds:buffer.duration};
  }catch{return null}finally{await ctx.close()}
}
function trackDialog(t=null){
  playback.pause();const options=Object.entries(kinds).filter(([k])=>k!=='cut');
  modal(t?'Track settings':'Add track',(t?'':select('kind','Type',options,'curve'))+field('name','Track name',t?.name??'')+(t&&t.kind!=='cut'?button('deltrack','Delete track','quiet danger'):''),async d=>{
    const id=t?.id??uid();await commit(p=>{if(t)p.tracks.find(tr=>tr.id===id).name=d.name;else p.tracks.push({id,kind:d.kind,name:d.name.trim()||kinds[d.kind],...(d.kind==='curve'?{keys:[]}:{clips:[]})})});selectTrack(id);
  });
  const del=$('[data-act=deltrack]');if(del)del.onclick=guard(async()=>{if(!confirm('Delete this track and its contents?'))return;await commit(p=>{p.tracks=p.tracks.filter(tr=>tr.id!==t.id)});selectTrack(tracksOf(S.p,'cut')[0].id);$('#dialog').close()});
}
function chooseFile(accept,done){const input=document.createElement('input');input.type='file';input.accept=accept;input.onchange=()=>{if(input.files[0])done(input.files[0])};input.click()}
function newProject(){
  chooseFile('audio/*,.wav,.mp3,.m4a,.flac,.ogg,.aac',guard(async file=>{
    const seconds=await mediaLength(file,'audio');
    modal('Create project from audio',field('title','Project name',file.name.replace(/\.[^.]+$/,''))+select('fps','FPS',[24,25,30,48,50,60].map(v=>[String(v),v+' fps']),'24')+'<p>'+esc(file.name)+' · '+seconds.toFixed(2)+' s</p>',async d=>{
      await queued;const fps=Number(d.fps),params=new URLSearchParams({audio:file.name,title:d.title,fps,duration:Math.max(1,Math.ceil(seconds*fps))});
      const doc=await api('/api/projects?'+params,{method:'POST',body:file});load(doc);
      if(file.size<32e6){const wave=await audioPeaks(file);if(wave&&S.id===doc.id)await commit(p=>{Object.assign(tracksOf(p,'audio')[0].clips[0],wave)})}
    },'Create');
  }));
}
function importLyrics(trackId,at){
  playback.pause();const t=S.p.tracks.find(t=>t.id===trackId),[start]=nextPosition(t,at);
  const end=Math.min(t.clips.filter(c=>c.start>start).sort((a,b)=>a.start-b.start)[0]?.start??S.p.duration,S.review.out>start?S.review.out:S.p.duration);
  modal('Import lyrics',pickFile('txt','Text file','.txt,text/plain')+area('lines','Lyrics (one clip per line)')+'<div class="duo">'+number('start','Start F',start)+number('end','End F',end,1)+'</div>',async d=>{
    const lines=d.lines.split(/\r?\n/).map(s=>s.trim()).filter(Boolean),a=Number(d.start),b=Number(d.end);
    if(!lines.length||a<0||b>S.p.duration||b-a<lines.length)throw Error('Allow at least one frame per line.');
    const segmenter=new Intl.Segmenter('ja',{granularity:'grapheme'}),weights=lines.map(s=>[...segmenter.segment(s)].length);
    const total=weights.reduce((x,y)=>x+y,0);let sum=0,from=a;
    const clips=lines.map((text,i)=>{sum+=weights[i];const end=a+i+1+Math.round((b-a-lines.length)*sum/total);
      const c={id:uid(),start:from,end,label:'',preset:'',cues:[{frame:0,text}]};from=end;return c});
    let id;await commit(p=>{const available=t=>t.kind==='lyrics'&&!t.clips.some(c=>c.start<b&&c.end>a);
      const t=p.tracks.find(t=>t.id===trackId);if(!t||!available(t))throw Error('Choose an empty range on this lyrics track.');id=t.id;t.clips.push(...clips);t.clips.sort((x,y)=>x.start-y.start)});
    selectClip(id,clips[0],null);
  },'Place');$('#form [name=txt]').onchange=guard(async e=>{if(e.target.files[0])$('#form [name=lines]').value=await e.target.files[0].text()});
};
$('#newCut').onclick=()=>editClip(tracksOf(S.p,'cut')[0].id);
$('#addTrack').onchange=guard(async e=>{const kind=e.target.value;if(!kind)return;e.target.value='';const id=uid();await commit(p=>{p.tracks.push({id,kind,name:kinds[kind],...(kind==='curve'?{keys:[]}:{clips:[]})})});S.keyFrame=null;selectTrack(id)});
$('#snap').onclick=()=>{S.snap=S.snap===false;$('#snap').setAttribute('aria-pressed',String(S.snap))};
function addClip(trackId,at=S.f){
  const tr=S.p.tracks.find(t=>t.id===trackId);
  if(!tr)return;
  if(!['image','video','audio'].includes(tr.kind)&&!isAnimated(tr.kind))return editClip(trackId,null,null,at);
  const owner=S.id,[start,end]=nextPosition(tr,at);
  async function place(file){
    let c={id:uid(),label:'',preset:'',start,end};
    if(file){
      const asset=await upload(file,[tr.kind]);Object.assign(c,{asset,offset:0});
      if(tr.kind!=='image')c.end=start+Math.max(1,Math.ceil((asset.seconds??await mediaLength(file,tr.kind))*S.p.fps));
      if(tr.kind==='audio'&&file.size<32e6)Object.assign(c,await audioPeaks(file));
    }else{
      if(shapes[tr.kind])c.primitive=shapes[tr.kind][0];
      if(tr.kind==='color'||shapes[tr.kind])c.color='#9bb8dc';
    }
    if(S.id!==owner)return;
    await commit(p=>{const t=p.tracks.find(t=>t.id===tr.id),next=t.clips.filter(v=>v.start>start).sort((a,b)=>a.start-b.start)[0];if(next)c.end=Math.min(c.end,next.start);
      t.clips.push(c);p.duration=Math.max(c.end,p.duration)});selectClip(tr.id,c);
  }
  if(isAnimated(tr.kind))return guard(place)();
  chooseFile(tr.kind+'/*'+(tr.kind==='video'?',.mov':''),guard(place));
}
function splitClip(t,c,f){
  return commit(p=>{const tr=p.tracks.find(v=>v.id===t.id),left=tr.clips.find(v=>v.id===c.id);
    if(f<=left.start||f>=left.end)throw Error('Place the playhead inside the clip.');
    const right=structuredClone(left);right.id=uid();
    const incoming=clipRanges(right).find(r=>r.type==='dissolve'&&f<left.start+r.end);
    if(incoming){const previous=incoming.sourceId??tr.clips.find(v=>v.end===left.start)?.id;
      if(previous)editableRanges(right).find(r=>r.id===incoming.id).sourceId=previous;
    }
    trimClip(right,f,right.end);trimClip(left,left.start,f);tr.clips.push(right);tr.clips.sort((a,b)=>a.start-b.start);
  });
}
function mutateRanges(id,fn){return commit(p=>{const c=p.tracks.flatMap(t=>t.clips??[]).find(c=>c.id===id);if(c)fn(editableRanges(c),c)})}
function addTransition(id,type,frame){
  const target=S.p.tracks.flatMap(t=>t.clips??[]).find(c=>c.id===id);
  if(!target||type==='dissolve'&&clipRanges(target).some(r=>r.type===type))return;
  return mutateRanges(id,(ranges,c)=>{
    if(type==='dissolve'&&ranges.some(r=>r.type===type))return;
    const length=c.end-c.start,start=type==='dissolve'?0:bound(frame-c.start,0,length-1);
    ranges.push({id:uid(),type,start,end:Math.min(length,start+S.p.fps)});
  });
}
function editRange(t,c,r,isNew=false,convertPreset=false){
  modal(rangeTypes[r.type],(r.type==='direction'?area('text','Direction',r.text??''):'')+'<div class="duo">'+number('start','Start F',c.start+r.start)+number('end','End F (exclusive)',c.start+r.end,1)+'</div>',d=>mutateRanges(c.id,(ranges,item)=>{
    const v={...r,start:+d.start-item.start,end:+d.end-item.start};if(r.type==='direction')v.text=d.text.trim();
    if(convertPreset)item.preset='';
    if(isNew)ranges.push(v);else Object.assign(ranges.find(q=>q.id===r.id),v);
  }));
}
async function start(){
  const list=await api('/api/projects'),last=localStorage.getItem('cutline-current');
  const selected=list.find(x=>x.id===last)??list[0];
  load(selected?await api('/api/projects/'+selected.id):await api('/api/projects',json('POST',{demo:true})));
}

S.frames=localStorage.getItem('cutline-time-unit')==='frames';
const tools=editorTools({S,commit,api,json,endpoint,load,render,drawSequence,playback,selectClip,upload,mediaLength,audioPeaks,guard,newProject,addTransition,ready:()=>queued});
const scene=sceneView({state:S,playback,selectClip,guard,save:(id,frame,values)=>commit(p=>{
  const t=p.tracks.find(t=>t.clips?.some(c=>c.id===id));keyValues(t.clips.find(c=>c.id===id),t.kind,frame,values);
})});
numericFields({
  preview(el,v){if(el.name.startsWith('anim-')&&clip()){playback.pause();scene.preview(S.clip,v===null?null:{[el.name.slice(5)]:v})}},
  actions(el){
    playback.pause();const t=track(),c=clip(),frame=S.f,prop=el.closest('.hsvFields')?.dataset.colorField??el.name;
    const change=value=>{el.value=value;el.dispatchEvent(new Event('change',{bubbles:true}))};
    if(t?.kind==='curve'&&['keyValue','curveValue'].includes(prop)){
      const f=prop==='keyValue'?S.keyFrame:frame,existing=t.keys.find(k=>k.frame===f);
      return [['Reset value',()=>change(0)],['Set key',guard(()=>setKey(t.id,existing?.frame??null,f,+el.value))],['Delete key',existing&&guard(()=>commit(p=>{const tr=p.tracks.find(v=>v.id===t.id);tr.keys=tr.keys.filter(k=>k.frame!==f)}))]];
    }
    if(!prop.startsWith('anim-')||!c){
      const value=el.defaultValue||el.min||0;
      return [['Restore field value',()=>change(value)]];
    }
    const names=prop==='anim-color'?['r','g','b']:[prop.slice(5)],local=localFrame(c,frame),inside=frame>=c.start&&frame<c.end;
    const keyed=names.some(k=>c.channels?.[k]?.some(key=>key.frame===local));
    const edit=fn=>inside&&guard(()=>commit(p=>{const item=p.tracks.find(v=>v.id===t.id).clips.find(v=>v.id===c.id);fn(item)}));
    const reset=sample({color:c.color},t.kind,0);
    return [['Reset value',edit(item=>keyValues(item,t.kind,frame,Object.fromEntries(names.map(k=>[k,reset[k]]))))],
      ['Set key',edit(item=>{const v=sample(item,t.kind,local);keyValues(item,t.kind,frame,Object.fromEntries(names.map(k=>[k,v[k]])))} )],
      ['Delete key',keyed&&edit(item=>{for(const k of names)if(item.channels[k])item.channels[k]=item.channels[k].filter(key=>key.frame!==local)})],
      ...(keyed?Object.entries(handleTypes).map(([mode,label])=>['Handle · '+label,edit(item=>{for(const k of names){const arr=item.channels[k],i=arr?.findIndex(key=>key.frame===local);if(i>=0)changeHandle(arr,i,mode)}})]):[])];
  }
});
const drawGuides=viewGuides(S,commit,guard);
const points=pointSelection($('#timeline'),S,{commit,render,guard,pause:playback.pause,openNote,inspectKey:selectKey,inspectClip:(tr,id)=>selectClip(tr,S.p.tracks.find(t=>t.id===tr).clips.find(c=>c.id===id),null),
  redraw:()=>{drawSequence();cursor($('#timeline'),S.p,S.f)}});
const notes=notesPanel({state:S,commit,upload,url,playback,clock,guard,openNote,points});
S.noteFilter=notes.matches;S.paintPoints=points.paint;S.noteIds=points.noteIds;
const selection=timelineSelection($('#timeline'),S,{commit,render,selectTrack,guard,pause:playback.pause});
timelineTools($('#timeline'),S,{split:splitClip,select:selection.select,pause:playback.pause,clear:points.clear,guard});
timelineMenu($('#timeline'),S,{run:guard,pause:playback.pause,addClip,editClip,lyrics:importLyrics,track:trackDialog,split:splitClip,editRange,
  feedback:(f,x,y)=>{playback.seek(f);notes.add(f,.5,.5,{left:x,top:y})},note:openNote,
  curveKey:(t,f)=>setKey(t.id,t.keys.find(k=>k.frame===f)?.frame??null,f,curveValue(t.keys,f)??0),
  cue:(c,f)=>tools.sequenceActions.insertCue(c.id,bound(f,c.start,c.end-1)),
  pose:(t,c,f)=>commit(p=>{const item=p.tracks.find(v=>v.id===t.id).clips.find(v=>v.id===c.id),at=localFrame(item,f),v=sample(item,t.kind,at);record(item,at,Object.fromEntries(channels[t.kind].map(k=>[k,v[k]])))}),
  timePreset:(t,c)=>editRange(t,c,{id:uid(),type:'direction',start:0,end:c.end-c.start,text:c.preset+' · '+(S.p.presets?.[c.preset]??presets[c.preset])},true,true),
  duplicate:(t,c)=>commit(p=>{
    const tr=p.tracks.find(v=>v.id===t.id),copy=structuredClone(tr.clips.find(v=>v.id===c.id)),length=copy.end-copy.start;let start=copy.end;
    for(const other of [...tr.clips].sort((a,b)=>a.start-b.start)){if(other.end<=start)continue;if(other.start>=start+length)break;start=other.end}
    Object.assign(copy,{id:uid(),start,end:start+length});p.duration=Math.max(p.duration,copy.end);tr.clips.push(copy);tr.clips.sort((a,b)=>a.start-b.start);
  }),
  removeClip:(t,c)=>commit(p=>{const tr=p.tracks.find(v=>v.id===t.id);tr.clips=tr.clips.filter(v=>v.id!==c.id)}),
  removeRange:(c,r)=>mutateRanges(c.id,ranges=>{const i=ranges.findIndex(q=>q.id===r.id);if(i>=0)ranges.splice(i,1)}),
  addRange:(t,c,type,f)=>{
    if(type!=='direction')return addTransition(c.id,type,f);
    const start=bound(f-c.start,0,c.end-c.start-1);
    return editRange(t,c,{id:uid(),type,start,end:Math.min(c.end-c.start,start+S.p.fps)},true);
  }
});
workspace();
surface(S,playback,guard(async(id,x,y)=>{const ids=points.noteIds(id);await commit(p=>{const anchor=p.notes.find(n=>n.id===id),group=p.notes.filter(n=>ids.includes(n.id));
    const dx=bound(x-anchor.x,-Math.min(...group.map(n=>n.x)),1-Math.max(...group.map(n=>n.x))),dy=bound(y-anchor.y,-Math.min(...group.map(n=>n.y)),1-Math.max(...group.map(n=>n.y)));
    for(const n of group){n.x+=dx;n.y+=dy}
  });if(ids.length===1)openNote(id)}),pinMode,tools.position,tools.previewLyric);
$('.timelineViewport').addEventListener('wheel',e=>{
  if(!S.p)return;
  e.preventDefault();
  const pane=$('.scrolltime'),factor=e.deltaMode===1?16:e.deltaMode===2?pane.clientHeight:1;
  if(e.target.closest('.trackHeader,.rowlabel,.rowResize,#heightRail,.curveDisclosure,.channelPicker')){
    pane.scrollTop+=(e.deltaY||e.deltaX)*factor;
  }else if(e.altKey){
    const lane=$('.ruler .lane'),before=lane.getBoundingClientRect(),fraction=(e.clientX-before.left)/before.width;
    S.zoom=bound(S.zoom*Math.exp(-e.deltaY*factor*.006),1,tools.maxZoom());render();
    const after=$('.ruler .lane').getBoundingClientRect();pane.scrollLeft+=after.left+fraction*after.width-e.clientX;
  }else pane.scrollLeft+=(Math.abs(e.deltaX)>Math.abs(e.deltaY)?e.deltaX:e.deltaY)*factor;
},{passive:false});
start().catch(report);
let refreshing=false,dragging=false;
window.addEventListener('pointerdown',()=>{dragging=true},true);
for(const event of ['pointerup','pointercancel','blur'])window.addEventListener(event,()=>{dragging=false},true);
const editing=()=>pendingEdits||dragging||!!$('.valueMenu')||$('#dialog').open||document.activeElement?.matches('#detail input,#detail textarea,.rowlabel input,.cueEditor textarea,.noteEditor textarea,#feedbackList textarea');
async function refreshExternal(){
  if(!S.id||document.hidden||refreshing||editing())return;
  refreshing=true;
  const {id,revision}=S;
  try{
    const r=await fetch(endpoint(),{headers:{'If-None-Match':'"'+revision+'"'}});
    if(r.status===304||!r.ok)return;
    const doc=await r.json();
    if(doc.id!==id||id!==S.id||revision!==S.revision||doc.revision<=revision||editing())return;
    S.p=validate(doc.plan);S.revision=doc.revision;S.f=Math.min(S.f,S.p.duration-1);
    history=[];redo=[];$('#saved').textContent='● Synced';render();
  }catch(e){console.debug('Project refresh:',e.message)}finally{refreshing=false}
}
setInterval(refreshExternal,1500);
window.addEventListener('focus',refreshExternal);

if(window.chrome?.webview){
  const send=cmd=>window.chrome.webview.postMessage(cmd);
  $('#windowControls').hidden=false;$('#windowControls').onclick=e=>{const cmd=e.target.closest('[data-window]')?.dataset.window;if(cmd)send(cmd)};
  let origin;
  const bar=$('.bar'),blank=e=>!e.target.closest('button,details,input,select');
  bar.onpointerdown=e=>{if(e.button===0&&blank(e))origin=[e.clientX,e.clientY]};
  window.addEventListener('pointermove',e=>{if(origin&&e.buttons===1&&Math.hypot(e.clientX-origin[0],e.clientY-origin[1])>3){origin=null;send('drag')}});
  window.addEventListener('pointerup',()=>{origin=null});bar.ondblclick=e=>{if(blank(e))send('max')};
  for(const edge of ['left','right','top','bottom','topLeft','topRight','bottomLeft','bottomRight']){
    const grip=document.createElement('i');grip.className='windowEdge '+edge+(edge.length>6?' corner':'');document.body.append(grip);grip.onpointerdown=e=>{if(e.button===0)send(edge)};
  }
}
