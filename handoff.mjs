import {clipRanges} from './public/clip-ranges.js';
import {mkdir,writeFile,copyFile,rename,rm} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {cuts,occurrences,presets} from './public/model.js';
const json=x=>JSON.stringify(x,null,2)+'\n';

export function otio(p){
  const rt=value=>({OTIO_SCHEMA:'RationalTime.1',value,rate:p.fps});
  const range=(start,len)=>({OTIO_SCHEMA:'TimeRange.1',start_time:rt(start),duration:rt(len)});
  const base=(schema,name)=>({OTIO_SCHEMA:schema,name,metadata:{},effects:[],markers:[],source_range:null});
  const tracks=[];
  function lane(name,kind,clips){
    if(!clips.length)return;
    let last=0;
    const children=[];
    function gap(n){if(n>0)children.push({...base('Gap.1',''),source_range:range(0,n)})}
    let previous;
    for(const c of [...clips].sort((a,b)=>a.start-b.start)){
      gap(c.start-last);
      const ranges=clipRanges(c),incoming=previous?.end===c.start&&ranges.find(r=>r.type==='dissolve');
      const delay=incoming?incoming.start:0;
      if(incoming){
        children.at(-1).source_range.duration.value+=delay;
        children.push({OTIO_SCHEMA:'Transition.1',name:'Cross dissolve',metadata:{cutline:incoming},transition_type:'SMPTE_Dissolve',in_offset:rt(0),out_offset:rt(incoming.end-incoming.start)});
      }
      previous=c;
      children.push({...base('Clip.2',c.label),metadata:ranges.length?{cutline:{ranges}}:{},source_range:range((c.offset||0)+delay,c.end-c.start-delay),
        active_media_reference_key:'DEFAULT_MEDIA',media_references:{DEFAULT_MEDIA:{
          OTIO_SCHEMA:'ExternalReference.1',name:c.asset.name,metadata:{},available_range:null,available_image_bounds:null,target_url:c.asset.path}}});
      last=c.end;
    }
    gap(p.duration-last);
    tracks.push({...base('Track.1',name),kind,children});
  }
  for(const kind of ['audio','image','video'])for(const t of p.tracks.filter(t=>t.kind===kind))
    lane(t.name,kind==='audio'?'Audio':'Video',t.clips);
  lane('Cut takes','Video',cuts(p).flatMap(c=>{
    const s=p.shots.find(s=>s.id===c.shot),asset=s.takes[s.take];
    return asset?[{...c,asset}]:[];
  }));
  if(!tracks.length)tracks.push({...base('Track.1','映像'),kind:'Video',children:[{...base('Gap.1',''),source_range:range(0,p.duration)}]});
  const marker=(name,comment,color,f,len)=>({OTIO_SCHEMA:'Marker.2',name,comment,color,marked_range:range(f,len),metadata:{}});
  const markers=cuts(p).map(c=>{
    const s=p.shots.find(s=>s.id===c.shot);
    return marker(s.id+' · '+s.name,[s.brief,c.preset&&presets[c.preset]].filter(Boolean).join('\n'),'ORANGE',c.start,c.end-c.start);
  });
  for(const n of p.notes)markers.push(marker('FB · '+n.text,[n.done?'対応済':'未対応','X '+n.x+' / Y '+n.y,...n.replies].join('\n'),'CYAN',n.frame,1));
  return {OTIO_SCHEMA:'Timeline.1',name:p.title,metadata:{},global_start_time:rt(0),tracks:{...base('Stack.1','tracks'),markers,children:tracks}};
}
export function brief(p,s){
  const rows=occurrences(p,s.id);
  const lines=['# '+s.id+' · '+s.name,'',s.brief||'（説明未入力）','',p.title+' / '+p.fps+' fps / 16:9。フレームは0始まり、終了は区間外。素材パスはこの書き出しフォルダーを基準にする。','','## 参考資料',...s.refs.map(r=>'- '+(r.kind==='url'?r.url:r.path+' ('+r.name+')')),'','## 納品履歴',...s.takes.map((a,i)=>'- v'+(i+1)+(i===s.take?' [採用] ':' ')+a.path),''];
  for(const [i,r] of rows.entries()){
    lines.push('## 登場 '+(i+1)+'　'+r.start+'–'+r.end+' F（'+(r.end-r.start)+' F）','');
    if(r.preset)lines.push('- 演出 '+r.preset+' — '+presets[r.preset]);
    for(const t of r.tracks){
      if(t.kind==='curve')lines.push('- '+t.name+(t.interpolation==='linear'?'（線形） ':'（区間別補間） ')+t.keys.map(k=>k.frame+'F='+k.value).join(' → ')+(t.interpolation==='per-key'?' / 元キー '+t.sourceKeys.map(k=>k.frame+'F='+k.value+' '+(k.mode??'linear')).join(' → '):''));
      else if(t.kind==='lyrics')lines.push('- 歌詞 '+t.start+'–'+t.end+' F　'+t.cues.map(q=>q.frame+'F「'+q.text+'」').join(' → '));
      else if(!t.asset)lines.push('- '+t.name+' '+t.start+'–'+t.end+' F　'+[t.primitive,t.color,t.channels&&JSON.stringify(t.channels)].filter(Boolean).join(' '));
      else lines.push('- '+t.name+' '+t.start+'–'+t.end+' F　'+t.asset.path+' / 素材開始 '+t.sourceFrame+' F');
      if(t.preset)lines.push('  - '+t.preset+' — '+presets[t.preset]);
    }
    for(const n of r.feedback)lines.push('- ['+(n.done?'x':' ')+'] FB '+n.id+' / '+n.frame+' F（カット内 '+n.localFrame+' F）/ 画面左上基準 ('+n.x.toFixed(3)+', '+n.y.toFixed(3)+') '+n.text,...n.replies.map(x=>'  - 返信 '+x));
    lines.push('');
  }
  return lines.join('\n');
}
export async function exportPlan(root,dir,p,projectId){
  const exports=join(dir,'exports');await mkdir(exports,{recursive:true});
  const name='handoff-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'+randomUUID().slice(0,6);
  const dest=join(exports,name),tmp=dest+'.writing';
  await mkdir(tmp);
  try{
    const assets=new Set();
    function include(a){if(a?.path)assets.add(a.path);if(a?.preview)assets.add(a.preview)}
    for(const t of p.tracks)for(const c of t.clips??[])include(c.asset);
    for(const s of p.shots)for(const a of [...s.takes,...s.refs])if(a.kind!=='url')include(a);
    for(const a of assets){
      const folder=a.split('/')[0];
      await mkdir(join(tmp,folder),{recursive:true});
      const src=join(folder==='demo'?join(root,'public'):dir,a),out=join(tmp,a);
      // Independent snapshot: later edits to a handoff cannot alter project media.
      await copyFile(src,out);
    }
    await mkdir(join(tmp,'cuts'));
    await writeFile(join(tmp,'plan.json'),json(p));
    await writeFile(join(tmp,'timeline.otio'),json(otio(p)));
    await writeFile(join(tmp,'FilmCraft.cmd'),['@echo off','cd /d "%~dp0"','if exist timeline.fcproj goto open','filmcraft-cli --save-as timeline.fcproj import timeline.otio','if errorlevel 1 goto fail',':open','filmcraft timeline.fcproj','if not errorlevel 1 exit /b 0',':fail','echo FilmCraft and filmcraft-cli must be installed and on PATH.','pause'].join('\r\n'));
    for(const [i,s] of p.shots.entries()){
      const stem=String(i+1).padStart(3,'0')+'-'+s.id;
      await writeFile(join(tmp,'cuts',stem+'.md'),brief(p,s));
      await writeFile(join(tmp,'cuts',stem+'.json'),json({projectId,project:p.title,fps:p.fps,shot:s,occurrences:occurrences(p,s.id),presets}));
    }
    await writeFile(join(tmp,'README.md'),['# '+p.title,'','cuts/ の対象カットの Markdown と JSON を読んで制作する。同一IDの登場区間は1つの設計書にまとまる。フレームは0始まりで終了は区間外。','', '納品時は画像または動画と return.json を同じ場所に置く。プランナーの「制作結果を取込」で両方選択する。shotId は設計書の shot.id、file は納品ファイル名に合わせる。返信のみの場合は deliveries を空配列にする。','', 'FBへの返信は replies 配列に {"noteId":"設計書にあるFBのID","text":"変更内容"} を追加する。対応済みへの変更は確認後に編集画面で行う。','', 'timeline.otio には素材と採用テイクの配置を収録する。歌詞・演出・カーブ・FBは plan.json に含まれる。'].join('\n'));
    await writeFile(join(tmp,'return.example.json'),json({projectId,deliveries:p.shots.length?[{shotId:p.shots[0].id,file:'render.mp4'}]:[],replies:[]}));
    await rename(tmp,dest);
    return dest;
  }catch(e){await rm(tmp,{recursive:true,force:true});throw e}
}
