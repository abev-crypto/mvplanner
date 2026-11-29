import {clipRanges,trimRanges,validRanges} from './clip-ranges.js';
import {valueAt,validHandle,validAnimation,sceneKinds,trimAnimation} from './animation.js';
export const kinds = {cut:'Cuts',lyrics:'Lyrics',image:'Image',video:'Video',audio:'Audio',curve:'Curve',color:'Color',parameter:'Curve',point:'Position',shape:'2D Shape',object:'3D Object',camera:'Camera'};
export const presets = {
  'Slow push':'Move slowly toward the subject and ease to a stop.',
  'Pull back':'Pull back to reveal the surroundings.',
  'Orbit':'Orbit the camera around the subject.',
  'Light sweep':'Sweep light across the subject to reveal its outline.',
  'Pulse':'Expand on the attack and ease back with the decay.',
  'Dissolve':'Dissolve gradually, starting with fine details.',
  'Hold':'Hold the framing to reveal texture and small movements.'
};
export const uid=()=>crypto.randomUUID();
export const active=(c,f)=>c.start<=f && f<c.end;
export const tracksOf=(p,k)=>p.tracks.filter(t=>t.kind===k);
export const cuts=p=>tracksOf(p,'cut').flatMap(t=>t.clips).sort((a,b)=>a.start-b.start);
export const atCut=(p,f)=>cuts(p).find(c=>active(c,f));
export const curveModes={linear:'Linear',hold:'Hold',smooth:'Ease in/out',easeIn:'Ease in',easeOut:'Ease out'};
export function curveValue(keys,f){return keys.length?+valueAt(keys,f).toFixed(4):null}
export function lyricAt(clip,f){
  if(!active(clip,f))return '';
  return clip.cues.filter(q=>q.frame<=f-clip.start).at(-1)?.text??'';
}
export function trimClip(c,start,end){
  trimRanges(c,start,end);
  if(c.channels)trimAnimation(c,start,end);
  if(c.cues){
    const carried=lyricAt(c,start);
    const cues=c.cues.map(q=>({...q,frame:q.frame+c.start-start})).filter(q=>q.frame>=0&&q.frame<end-start);
    if(carried&&cues[0]?.frame!==0)cues.unshift({frame:0,text:carried});
    c.cues=cues;
  }
  if(c.asset&&c.asset.kind!=='image')c.offset+=start-c.start;
  c.start=start;c.end=end;
}
export function blank(title='Untitled',fps=24,duration=576){
  return {version:1,title,fps,duration,width:1920,height:1080,assets:[],shots:[],notes:[],tracks:Object.entries(kinds).filter(([kind])=>kind!=='color'&&kind!=='parameter'&&!sceneKinds.includes(kind)).map(([kind,name])=>
    kind==='curve'?{id:uid(),kind,name:'Tension',keys:[]}:{id:uid(),kind,name,clips:[]})};
}
export const newShot=(id,name)=>({id,name,brief:'',refs:[],takes:[],take:null});
export function demo(peaks){
  const p=blank('Tidal Signal');
  const names=['日蝕の稜線','青のドリフト','残光の層','夜の境界'];
  const briefs=['砂丘の奥に黒い太陽が浮かぶ。金色の輪郭を保ち、手前の稜線だけをゆっくり横に流す。','冷たい青の光の中を進む。水平線を低く保ち、静かな奥行きを出す。','夕映えの層を重ね、ハイライトを画面右へ移動させる。','薄紫の光を残し、空と地面の境界を暗くしていく。'];
  const asset=(file,kind,name=file)=>({path:'demo/'+file,name,kind});
  p.shots=names.map((name,i)=>({...newShot('C00'+(i+1),name),brief:briefs[i],refs:[asset('scene-'+(i+1)+'.jpg','image')]}));
  const track=k=>tracksOf(p,k)[0];
  const clip=(start,end,label,extra={})=>({id:uid(),start,end,label,preset:'',...extra});
  const ranges=[[0,144],[144,288],[288,432],[432,504],[504,576]];
  ranges.forEach(([a,b],i)=>{
    const n=i%4,shot=p.shots[n];
    track('cut').clips.push(clip(a,b,shot.name,{shot:shot.id,preset:['Slow push','Orbit','Light sweep','Hold','Pull back'][i]}));
    if(n===1)track('video').clips.push(clip(a,b,'Blue drift',{asset:asset('drift.mp4','video'),offset:0}));
    else track('image').clips.push(clip(a,b,shot.name,{asset:shot.refs[0],offset:0}));
  });
  [['水平線の向こう',0,144],['ひかりがほどける',144,288],['まだ残る声',288,432],['夜を越えて',432,576]].forEach(([label,a,b])=>{
    track('lyrics').clips.push(clip(a,b,label,{cues:[{frame:0,text:label.slice(0,3)},{frame:24,text:label}]}));
  });
  track('audio').clips.push(clip(0,576,'Tidal Signal · demo mix',{asset:asset('tidal-signal.wav','audio'),offset:0,peaks,peaksSeconds:24}));
  track('curve').keys=[[0,.15],[90,.25],[168,.65],[240,.46],[310,.78],[400,.95],[472,.55],[575,.24]].map(([frame,value])=>({frame,value}));
  return p;
}
export function validate(p){
  const fail=m=>{throw Error(m)};
  const check=(ok,m)=>{if(!ok)fail(m)};
  const str=v=>typeof v==='string';
  const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
  const seen=new Set();
  function id(v){check(str(v)&&v.length>0&&!seen.has(v),'IDs must be unique and nonempty.');seen.add(v)}
  function asset(a,k){
    if(a?.preview!==undefined)check(typeof a.preview==='string'&&/^media\/[\w-]+\.mov\.preview\.mp4$/.test(a.preview),'Invalid proxy reference.');
    check(a && ['audio','image','video'].includes(a.kind) && (!k||a.kind===k) && str(a.name) && /^(media|demo)\/[\w.-]+$/.test(a.path)&&!a.path.endsWith('/..')&&!a.path.endsWith('/.'),'Invalid media reference.');
  }
  check(p?.version===1&&str(p.title)&&p.title.trim()&&integer(p.fps,1,120)&&integer(p.duration,1,1e8),'Check the project name, FPS and duration.');
  check(Array.isArray(p.tracks)&&Array.isArray(p.shots)&&Array.isArray(p.notes),'Invalid project format.');
  p.width??=1920;p.height??=1080;p.assets??=[];
  check(integer(p.width,1,16384)&&integer(p.height,1,16384),'Set each dimension between 1 and 16384 pixels.');
  check(Array.isArray(p.assets),'Invalid asset list.');p.assets.forEach(a=>asset(a));
  if(p.presets)check(typeof p.presets==='object'&&!Array.isArray(p.presets)&&Object.entries(p.presets).every(([k,v])=>k.trim()&&!(k in presets)&&str(v)&&v.trim()),'Invalid preset.');
  function refs(items){check(Array.isArray(items),'Invalid attachment.');for(const r of items){if(r.kind==='url')check(/^https?:\/\//i.test(r.url),'Invalid URL.');else asset(r,'image')}}
  if(p.guides){
    const g=p.guides;check(integer(g.divisions,2,32)&&integer(g.lineWidth,1,5)&&/^#[a-f0-9]{6}$/i.test(g.color)&&Array.isArray(g.items)&&g.items.every(v=>str(v.id)&&['x','y'].includes(v.axis)&&Number.isFinite(v.position)&&v.position>=0&&v.position<=1),'Invalid guide settings.');
  }
  const shotIds=new Set();
  for(const s of p.shots){
    check(str(s.id)&&/^[\p{L}\p{N}_-]{1,64}$/u.test(s.id)&&!shotIds.has(s.id.toLowerCase()),'Cut IDs must be unique and contain only letters, numbers, hyphens or underscores.');
    shotIds.add(s.id.toLowerCase());
    check(str(s.name)&&str(s.brief)&&Array.isArray(s.refs)&&Array.isArray(s.takes),'Invalid cut information.');
    for(const r of s.refs){if(r.kind==='url')check(/^https?:\/\//i.test(r.url),'Use an HTTP or HTTPS reference URL.');else asset(r,'image')}
    for(const a of s.takes){asset(a);check(a.kind!=='audio','Choose an image or video take.')}
    check(s.take===null||integer(s.take,0,s.takes.length-1),'Invalid take index.');
  }
  check(tracksOf(p,'cut').length===1,'A project requires one cut track.');
  for(const t of p.tracks){
    id(t.id);check(Object.hasOwn(kinds,t.kind)&&str(t.name)&&t.name.trim(),'Enter a track name.');
    if(t.height!==undefined)check(integer(t.height,28,320),'Invalid track height.');
    if(t.kind==='curve'){
      check(Array.isArray(t.keys),'Invalid keys.');
      t.keys.forEach((k,i)=>check(integer(k.frame,0,p.duration-1)&&(!i||t.keys[i-1].frame<k.frame)&&Number.isFinite(k.value)&&validHandle(k)&&(k.mode===undefined||Object.hasOwn(curveModes,k.mode)),'Sort keys by frame and remove duplicates.'));continue;
    }
    check(Array.isArray(t.clips),'Invalid clip.');
    let end=0;
    for(const c of [...t.clips].sort((a,b)=>a.start-b.start)){
      id(c.id);check(integer(c.start,end,p.duration-1)&&integer(c.end,c.start+1,p.duration),'Clips overlap on this track or exceed the project duration.');end=c.end;
      check(validRanges(c,t.kind),'Invalid clip range.');
      if(c.dissolve!==undefined)check(['image','video'].includes(t.kind)&&integer(c.dissolve,1,1e8),'Enter a positive dissolve duration.');
      c.label??='';
      if(c.position)check([c.position.x,c.position.y].every(Number.isFinite),'Invalid media position.');
      check(str(c.label)&&(c.preset===''||(Object.hasOwn(presets,c.preset)||Object.hasOwn(p.presets??{},c.preset))),'Invalid clip name or preset.');
      check(validAnimation(c,t.kind),'Check animation values and keyframes.');
      if(sceneKinds.includes(t.kind)||t.kind==='parameter'){if(c.color)check(/^#[0-9a-f]{6}$/i.test(c.color),'Invalid surface color.')}
      else if(t.kind==='cut')check(p.shots.some(s=>s.id===c.shot),'Cut ID not found.');
      else if(t.kind==='color')check(/^#[0-9a-f]{6}$/i.test(c.color),'Choose a color.');
      else if(t.kind==='lyrics'){
        check(Array.isArray(c.cues),'Invalid lyric cues.');
        c.cues.forEach((q,i)=>check(integer(q.frame,0,c.end-c.start-1)&&(!i||c.cues[i-1].frame<q.frame)&&str(q.text),'Keep cues inside the clip at distinct, increasing frames.'));
      }else{
        asset(c.asset,t.kind);check(integer(c.offset,0,1e8),'Invalid media offset.');
        if(c.peaks!==undefined)check(Array.isArray(c.peaks)&&c.peaks.length<=4096&&c.peaks.every(v=>Number.isFinite(v)&&v>=0),'Invalid waveform.');
      }
    }
  }
  for(const n of p.notes){
    refs(n.refs??[]);id(n.id);check(integer(n.frame,0,p.duration-1)&&[n.x,n.y].every(v=>Number.isFinite(v)&&v>=0&&v<=1)&&str(n.text)&&n.text.trim()&&typeof n.done==='boolean'&&Array.isArray(n.replies)&&n.replies.every(str),'Check the feedback frame, position and text.');
  }
  return p;
}
export function occurrences(p,shot){
  return cuts(p).filter(c=>c.shot===shot).map(c=>{
    const tracks=[];
    for(const t of p.tracks.filter(t=>t.kind!=='cut')){
      if(t.kind==='curve'){
        if(t.keys.length)tracks.push({name:t.name,kind:t.kind,interpolation:t.keys.some(k=>(k.handle??k.mode??'linear')!=='linear')?'per-key':'linear',sourceKeys:t.keys.filter((k,i)=>(i===0||t.keys[i-1].frame<c.end)&&(i===t.keys.length-1||t.keys[i+1].frame>c.start)),keys:[{frame:c.start,value:curveValue(t.keys,c.start)},...t.keys.filter(k=>k.frame>c.start&&k.frame<c.end),{frame:c.end,value:curveValue(t.keys,c.end)}]});
      }else{
        for(const b of t.clips.filter(b=>b.start<c.end&&b.end>c.start)){
          const start=Math.max(c.start,b.start),end=Math.min(c.end,b.end);
          const row={name:t.name,kind:t.kind,start,end,label:b.label,preset:b.preset,position:b.position,clipStart:b.start,ranges:clipRanges(b),dissolve:b.dissolve,channels:b.channels,transform:b.transform,primitive:b.primitive,color:b.color};
          if(t.kind==='lyrics')row.cues=[{frame:start,text:lyricAt(b,start)},...b.cues.map(q=>({...q,frame:b.start+q.frame})).filter(q=>q.frame>start&&q.frame<end)];
          else if(t.kind==='color')row.color=b.color;
          else if(b.asset)Object.assign(row,{asset:b.asset,sourceFrame:b.offset+start-b.start});
          tracks.push(row);
        }
      }
    }
    return {clipId:c.id,start:c.start,end:c.end,preset:c.preset,ranges:clipRanges(c),position:c.position,tracks,feedback:p.notes.filter(n=>active(c,n.frame)).map(n=>({...n,localFrame:n.frame-c.start}))};
  });
}
