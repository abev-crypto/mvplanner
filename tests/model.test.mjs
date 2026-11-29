import test from 'node:test';
import assert from 'node:assert/strict';
import {blank,demo,validate,occurrences,curveValue,lyricAt,cuts,trimClip} from '../public/model.js';
import {otio,brief} from '../handoff.mjs';

test('repeated shot shares its brief and has independent timed direction and feedback',()=>{
  const p=demo([.5]);p.notes.push({id:'fb1',frame:504,x:.25,y:.8,text:'光を弱める',done:false,replies:['調整しました']});
  validate(p);const [first,last]=occurrences(p,'C001');
  assert.equal(first.end,144);assert.equal(last.start,504);assert.equal(last.feedback[0].localFrame,0);assert.deepEqual(first.feedback,[]);
  assert.equal(last.tracks.find(t=>t.kind==='lyrics').cues[0].text,'夜を越えて');
  assert.equal(last.tracks.find(t=>t.kind==='curve').keys[0].value,curveValue(p.tracks.at(-1).keys,504));
  assert.match(brief(p,p.shots[0]),/Pull back/);assert.match(brief(p,p.shots[0]),/調整しました/);
});
test('arbitrary Unicode cue strings appear on exact frames and stop at end',()=>{
  const c={start:8,end:15,cues:[{frame:1,text:'遠'},{frame:3,text:'遠く🌙'},{frame:5,text:'雨'}]};
  assert.deepEqual([8,9,10,11,13,15].map(f=>lyricAt(c,f)),['','遠','遠','遠く🌙','雨','']);
});
test('invalid trim, collisions and ambiguous curve keys are rejected',()=>{
  const p=demo([]);const c=cuts(p)[0];c.end=200;assert.throws(()=>validate(p),/overlap/);c.end=144;
  p.tracks.at(-1).keys.push({frame:575,value:1});assert.throws(()=>validate(p),/keys/);
  assert.doesNotThrow(()=>validate(blank()));
});
test('FilmCraft interchange preserves timeline gaps, rate, asset paths and repeat placements',()=>{
  const p=demo([]);p.shots[0].takes.push(p.shots[0].refs[0]);p.shots[0].take=0;
  const tracks=otio(p).tracks.children,video=tracks.find(t=>t.name===p.tracks.find(t=>t.kind==='video').name),takes=tracks.at(-1);
  assert.equal(video.children[0].OTIO_SCHEMA,'Gap.1');assert.equal(video.children[0].source_range.duration.value,144);
  assert.equal(video.children[1].media_references.DEFAULT_MEDIA.target_url,'demo/drift.mp4');
  assert.equal(takes.children.filter(c=>c.OTIO_SCHEMA==='Clip.2').length,2);
  for(const t of tracks)assert.equal(t.children.reduce((n,c)=>n+c.source_range.duration.value,0),576);
  assert.equal(otio(p).tracks.markers.filter(m=>m.name.startsWith('C001')).length,2);
});
test('trimming preserves source offsets and carries the lyric visible at the new in point',()=>{
  const lyric={start:4,end:22,cues:[{frame:0,text:'日'},{frame:5,text:'日蝕'},{frame:15,text:'空'}]};
  trimClip(lyric,10,18);assert.deepEqual(lyric.cues,[{frame:0,text:'日蝕'}]);
  const media={start:4,end:25,asset:{},offset:20};
  trimClip(media,10,21);assert.equal(media.offset,26);
});

test('outgoing curve modes retain exact key values and the source segment across cuts',()=>{
  const values={linear:.25,hold:0,smooth:.1563,easeIn:.0625,easeOut:.4375};
  for(const [mode,expected] of Object.entries(values)){
    const keys=[{frame:100,value:0,mode},{frame:300,value:1}];
    assert.equal(curveValue(keys,150),expected);assert.equal(curveValue(keys,300),1);
    const p=demo([]);p.tracks.at(-1).keys=keys;validate(p);
    const tr=occurrences(p,'C002')[0].tracks.find(t=>t.kind==='curve');
    assert.equal(tr.keys[0].value,curveValue(keys,144));
    assert.deepEqual(tr.sourceKeys,keys);
  }
});

test('clip-local color interpolation and a trimmed transform preserve linear samples',async()=>{
  const {sample,record,hex}=await import('../public/animation.js');
  const color={start:100,end:121,color:'#000000'};
  record(color,0,{r:255,b:0});record(color,20,{r:0,b:255});
  assert.equal(hex(sample(color,'color',10)),'#800080');
  const cube={start:50,end:71};record(cube,0,{x:0});record(cube,20,{x:10});
  trimClip(cube,55,64);
  assert.deepEqual(cube.channels.x.map(k=>[k.frame,k.value]),[[0,2.5],[8,6.5]]);
  assert.equal(sample(cube,'object',4).x,4.5);
});

test('a clip dissolve follows adjacent media into OTIO without shifting either source',()=>{
  const p=demo([]),tr=p.tracks.find(t=>t.kind==='video'),c=tr.clips[0];
  tr.clips.push({...c,id:'second-video',start:c.end,end:c.end+20,offset:17,dissolve:8});
  validate(p);
  const children=otio(p).tracks.children.find(t=>t.name===tr.name).children,index=children.findIndex(c=>c.OTIO_SCHEMA==='Transition.1');
  assert.ok(index>0);assert.equal(children[index].out_offset.value,8);assert.equal(children[index].in_offset.value,0);
  assert.equal(children[index+1].source_range.start_time.value,17);
  tr.clips[1].start++;assert.ok(!otio(p).tracks.children.find(t=>t.name===tr.name).children.some(c=>c.OTIO_SCHEMA==='Transition.1'));
});
test('free and broken tangents control their adjoining segments',async()=>{
  const {valueAt,changeHandle,slope}=await import('../public/animation.js');
  const keys=[{frame:0,value:0},{frame:4,value:2},{frame:8,value:0}];
  changeHandle(keys,1,'clamped');assert.equal(slope(keys,1,'out'),0);
  changeHandle(keys,1,'broken');keys[1].outSlope=-2;
  assert.ok(valueAt(keys,5)<1);const left=valueAt(keys,3);
  keys[1].outSlope=0;assert.equal(valueAt(keys,3),left);
  changeHandle(keys,1,'hold');assert.equal(valueAt(keys,7),2);
});

test('trimming a broken tangent curve preserves its shape between new boundaries',async()=>{
  const {valueAt,trimAnimation}=await import('../public/animation.js');
  const keys=[{frame:0,value:2,handle:'broken',outSlope:1},{frame:10,value:7,handle:'auto'},{frame:20,value:5,handle:'broken',inSlope:-.9}];
  const clip={start:0,end:21,channels:{x:structuredClone(keys)}};
  trimAnimation(clip,3,18);
  for(let f=3;f<17;f+=.25)assert.ok(Math.abs(valueAt(keys,f)-valueAt(clip.channels.x,f-3))<1e-8);
});

test('a still can extend left past its original in point and keeps its direction on the same frames',()=>{
  const c={start:20,end:50,offset:0,asset:{kind:'image'},ranges:[{id:'a',type:'direction',start:0,end:10,text:'Pan'}]};
  trimClip(c,5,50);assert.equal(c.offset,0);assert.equal(c.start,5);
  assert.deepEqual([c.ranges[0].start,c.ranges[0].end],[15,25]);
});
test('a delayed dissolve retains the edit duration and source offset in OTIO',()=>{
  const p=demo([]),t=p.tracks.find(t=>t.kind==='video'),c=t.clips[0];
  t.clips.push({...c,id:'b',start:c.end,end:c.end+20,offset:12,ranges:[{id:'transition',type:'dissolve',start:4,end:11}]});validate(p);
  const seq=otio(p).tracks.children.find(tr=>tr.name===t.name).children,i=seq.findIndex(x=>x.OTIO_SCHEMA==='Transition.1');
  assert.equal(seq[i].out_offset.value,7);assert.equal(seq[i-1].source_range.duration.value,c.end-c.start+4);
  assert.equal(seq[i+1].source_range.start_time.value,16);assert.equal(seq[i+1].source_range.duration.value,16);
});
