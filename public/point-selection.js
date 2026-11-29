import {bound,drag} from './gestures.js';
import {changeHandle,handleTypes,valueAt} from './animation.js';

const code=JSON.stringify;
const same=(a,b)=>code(a)===code(b);
const keySelector='.keyMarker,.curve-key,.poseKey,.flag';
const modified=e=>e.shiftKey||e.ctrlKey||e.metaKey;

export function pointSelection(el,state,{commit,render,redraw,guard,pause,inspectKey,inspectClip,openNote}){
  let selected=[],project,menu,active=false;
  function current(){
    if(project!==state.id){selected=[];active=false;project=state.id}
    return selected;
  }
  function refs(node){
    if(node.dataset.note||node.dataset.noteId||node.dataset.pin)return [['fb',node.dataset.note??node.dataset.noteId??node.dataset.pin]];
    const row=node.closest('.tlrow'),track=row?.dataset.owner??row?.querySelector('[data-track]')?.dataset.track;
    const t=state.p.tracks.find(t=>t.id===track);
    if(!t)return [];
    if(node.matches('.curve-key')){const k=t.keys?.[+node.dataset.key];return k?[[track,'','',k.frame]]:[]}
    if(node.matches('.keyMarker'))return [[track,node.closest('[data-segment]').dataset.segment,node.dataset.channel,+node.dataset.frame]];
    const c=t.clips?.find(c=>c.id===node.closest('[data-clip]')?.dataset.clip),f=+node.dataset.animFrame;
    return Object.entries(c?.channels??{}).filter(([,arr])=>arr.some(k=>k.frame===f)).map(([k])=>[track,c.id,k,f]);
  }
  function resolve(p,[tr,id,name,f]){
    if(tr==='fb'){const key=p.notes.find(n=>n.id===id);return key&&{key,end:p.duration,arr:null}}
    const t=p.tracks.find(t=>t.id===tr),c=id&&t?.clips?.find(v=>v.id===id),arr=id?c?.channels?.[name]:t?.keys;
    const i=arr?.findIndex(k=>k.frame===f);if(!(i>=0))return;
    return {key:arr[i],i,arr,end:c?c.end-c.start:p.duration,kind:t.kind,name};
  }
  function paint(){
    current();if(!selected.length){for(const n of document.querySelectorAll('.picked'))n.classList.remove('picked');return}
    const set=new Set(selected.map(code));
    for(const n of document.querySelectorAll('#timeline .keyMarker,#timeline .curve-key,#timeline .poseKey,#timeline .flag,.fbCard,[data-pin]')){
      n.classList.toggle('picked',refs(n).some(r=>set.has(code(r))));
    }
  }
  function choose(list,add=false,toggle=false){
    current();active=true;const map=new Map((add?selected:[]).map(r=>[code(r),r]));
    const remove=toggle&&list.every(r=>map.has(code(r)));
    for(const r of list){if(remove)map.delete(code(r));else map.set(code(r),r)}
    selected=[...map.values()];paint();
  }
  function clear(){active=false;if(current().length){selected=[];paint()}}
  async function remove(){
    const refs=current().slice();if(!refs.length)return false;
    await commit(p=>{for(const ref of refs){const v=resolve(p,ref);if(!v)continue;if(v.arr)v.arr.splice(v.i,1);else p.notes=p.notes.filter(n=>n!==v.key)}});
    selected=[];state.keyFrame=null;render();return true;
  }
  function selectNote(id,e,range=false){
    const r=['fb',id],last=current().at(-1);
    if(range&&e.shiftKey&&last?.[0]==='fb'){
      const cards=[...document.querySelectorAll('.fbCard')].map(n=>n.dataset.noteId),a=cards.indexOf(last[1]),b=cards.indexOf(id);
      if(a>=0&&b>=0){choose(cards.slice(Math.min(a,b),Math.max(a,b)+1).map(id=>['fb',id]),true);return}
    }
    choose([r],modified(e),modified(e));
  }
  document.addEventListener('pointerdown',e=>{
    if(e.button!==0||!state.p)return;
    const card=e.target.closest('.fbCard'),pin=e.target.closest('[data-pin]');
    if(card&&!e.target.closest('.attachBox,[data-remove],textarea')){selectNote(card.dataset.noteId,e,true);return}
    if(pin&&!e.target.closest('[data-remove-pin]')){if(modified(e)||!current().some(r=>r[0]==='fb'&&r[1]===pin.dataset.pin))selectNote(pin.dataset.pin,e);return}
    if(!e.target.closest(keySelector+',.channelGraph,.valueMenu,[data-lane="feedback"],.curveRow .lane,.inspector,.feedback,.noteEditor,dialog,[data-channel-toggle]'))clear();
  },true);
  function liveCurves(list){
    const groups=new Map();
    for(const r of list){
      const source=resolve(state.p,r);if(!source?.arr)continue;
      if(!groups.has(source.arr)){
        const selector=CSS.escape;
        const canvas=r[1]?null:el.querySelector('canvas[data-curve="'+selector(r[0])+'"]');
        const plot=r[1]?el.querySelector('[data-segment="'+selector(r[1])+'"] [data-plot="'+selector(r[2])+'"]'):null;
        if(!canvas&&!plot)continue;
        groups.set(source.arr,{source:source.arr,keys:structuredClone(source.arr),ids:[],canvas,plot,end:source.end});
      }
      groups.get(source.arr).ids.push(source.i);
    }
    return (df,dv,tangent)=>{
      for(const {source,keys,ids,canvas,plot,end} of groups.values()){
        for(const i of ids){keys[i].frame=source[i].frame+df;keys[i].value=source[i].value+dv;if(tangent)Object.assign(keys[i],tangent)}
        if(canvas){canvas.drawKeys(keys);continue}
        const row=plot.closest('.channelRow'),lo=+row.dataset.low,range=+row.dataset.range;
        const frames=new Set(keys.flatMap(k=>[Math.max(0,k.frame-.001),k.frame]));for(let j=0;j<=96;j++)frames.add(end*j/96);
        plot.setAttribute('points',[...frames].sort((a,b)=>a-b).map(f=>100*f/end+','+(90-80*(valueAt(keys,f)-lo)/range)).join(' '));
      }
    };
  }
  function marquee(e,node){
    const initial=modified(e)?current().slice():[],x=e.clientX,y=e.clientY,items=[...el.querySelectorAll(keySelector)].map(n=>[n,(n.querySelector('.channelKey')??n).getBoundingClientRect()]);
    const box=document.createElement('div');box.className='selectionBox';document.body.append(box);let moved=false;
    drag(e,el,ev=>{
      const left=Math.min(x,ev.clientX),right=Math.max(x,ev.clientX),top=Math.min(y,ev.clientY),bottom=Math.max(y,ev.clientY);
      moved ||= right-left+bottom-top>4;if(!moved)return;
      Object.assign(box.style,{left:left+'px',top:top+'px',width:right-left+'px',height:bottom-top+'px'});
      choose([...initial,...items.filter(([n,r])=>node.matches('[data-lane="feedback"]')===n.matches('.flag')&&r.left<=right&&r.right>=left&&r.bottom>=top&&r.top<=bottom).flatMap(([n])=>refs(n))]);
    },()=>{box.remove();if(!moved){choose(initial);if(node.closest('.curveRow')&&!e.shiftKey)el.scalarClick?.(e,node)}},()=>{box.remove();choose(initial)});
  }
  el.addEventListener('pointerdown',e=>{
    if(e.button!==0||e.altKey)return;
    const n=e.target.closest(keySelector),area=e.target.closest('.channelGraph,[data-lane="feedback"],.curveRow .lane');
    if(!n&&!area)return;
    e.stopImmediatePropagation();el.focus({preventScroll:true});pause();
    if(!n){marquee(e,area);return}
    const hit=refs(n),ref=hit[0];if(!ref)return;
    if(e.shiftKey&&ref[0]!=='fb'){
      const anchor=current().at(-1);
      if(anchor&&same(anchor.slice(0,3),ref.slice(0,3))){
        const {arr}=resolve(state.p,ref),a=Math.min(anchor[3],ref[3]),b=Math.max(anchor[3],ref[3]);
        choose(arr.filter(k=>k.frame>=a&&k.frame<=b).map(k=>[...ref.slice(0,3),k.frame]),true);return;
      }
    }
    if(modified(e)){choose(hit,true,true);return}
    if(!hit.every(r=>current().some(s=>same(s,r))))choose(hit);
    const members=selected.slice(),v=resolve(state.p,ref),row=n.closest('.tlrow'),lane=row.querySelector('.channelGraph,.lane'),width=lane.clientWidth,span=state.p.duration;
    const x=e.clientX,y=e.clientY,grip=e.target.closest('[data-tangent]');
    if(grip){
      const box=grip.parentElement.getBoundingClientRect(),r={left:box.left+box.width/2,top:box.top+box.height/2},side=grip.dataset.tangent;
      const range=+row.dataset.range||Math.max(1,...v.arr.map(k=>k.value))-Math.min(0,...v.arr.map(k=>k.value));
      const pixels=row.dataset.range?row.clientHeight*.8:row.clientHeight-12;
      let m=v.key[side+'Slope']??0;const preview=liveCurves([ref]);
      drag(e,el,ev=>{const dx=(side==='in'?-1:1)*Math.max(3,(side==='in'?r.left-ev.clientX:ev.clientX-r.left));
        m=-(ev.clientY-r.top)*range/pixels/(dx*span/width);
        grip.style.left=dx+'px';grip.style.top=ev.clientY-r.top+'px';
        const line=grip.previousElementSibling;line.style.width=Math.hypot(dx,ev.clientY-r.top)+'px';line.style.transform='rotate('+Math.atan2(ev.clientY-r.top,dx)+'rad)';
        if(v.key.handle==='free')for(const other of grip.parentElement.querySelectorAll('[data-tangent]'))if(other!==grip){
          const ox=parseFloat(other.style.left),oy=(ev.clientY-r.top)*ox/dx;other.style.top=oy+'px';const line=other.previousElementSibling;line.style.width=Math.hypot(ox,oy)+'px';line.style.transform='rotate('+Math.atan2(oy,ox)+'rad)';
        }
        preview(0,0,v.key.handle==='free'?{inSlope:m,outSlope:m}:{[side+'Slope']:m});
      },guard(()=>commit(p=>{const key=resolve(p,ref)?.key;if(!key)return;key[side+'Slope']=m;if(key.handle==='free')key.inSlope=key.outSlope=m})),redraw);return;
    }
    const set=new Set(members.map(code));let min=-Infinity,max=Infinity,low=-Infinity,high=Infinity;
    for(const r of members){
      const item=resolve(state.p,r);if(!item)continue;
      const f=item.key.frame;min=Math.max(min,-f);max=Math.min(max,item.end-1-f);
      for(const k of item.arr??[]){if(set.has(code([...r.slice(0,3),k.frame])))continue;
        if(k.frame<f)min=Math.max(min,k.frame+1-f);else max=Math.min(max,k.frame-1-f)}
      if(item.kind==='point'||item.kind==='color'||item.name==='fov'){
        low=Math.max(low,(item.name==='fov'?1:0)-item.key.value);
        high=Math.min(high,(item.name==='fov'?175:item.kind==='color'?255:1)-item.key.value);
      }
    }
    const range=n.matches('.keyMarker')?+row.dataset.range:n.matches('.curve-key')?Math.max(1,...v.arr.map(k=>k.value))-Math.min(0,...v.arr.map(k=>k.value)):0;
    const height=n.matches('.curve-key')?lane.clientHeight-12:lane.clientHeight*.8;
    const nodes=[...el.querySelectorAll('.picked')].map(node=>{
      const graph=node.closest('.channelRow'),cv=node.closest('.curveRow');
      const arr=cv?state.p.tracks.find(t=>t.id===cv.querySelector('[data-track]').dataset.track).keys:[];
      const pixels=graph?graph.clientHeight*.8/(+graph.dataset.range):cv?(cv.clientHeight-12)/(Math.max(1,...arr.map(k=>k.value))-Math.min(0,...arr.map(k=>k.value))):0;
      return {node,pixels};
    }),preview=liveCurves(members);let df=0,dv=0;
    drag(e,el,ev=>{
      df=bound(Math.round((ev.clientX-x)*span/width),min,max);
      dv=range?bound(+((y-ev.clientY)*range/height).toFixed(4),low,high):0;
      preview(df,dv);for(const {node,pixels} of nodes)node.style.translate=(df*width/span)+'px '+(-dv*pixels)+'px';
    },guard(async()=>{
      if(df||dv){
        const moved=members.map(r=>r[0]==='fb'?r:[...r.slice(0,3),r[3]+df]);
        await commit(p=>{const resolved=members.map(r=>resolve(p,r)).filter(Boolean);
          for(const m of resolved){m.key.frame+=df;if(m.arr)m.key.value+=dv}
        });selected=moved;
      }
      if(ref[0]!=='fb'&&!ref[1])inspectKey(ref[0],ref[3]+df);
      else if(ref[0]!=='fb'&&state.clip!==ref[1])inspectClip(ref[0],ref[1]);
      else if(ref[0]==='fb'&&members.length===1)openNote(ref[1]);
      redraw();paint();
    }),redraw);
  },true);
  el.addEventListener('contextmenu',e=>{
    const node=e.target.closest('.keyMarker,.poseKey,.curve-key');if(!node)return;
    e.preventDefault();menu?.remove();const hit=refs(node);if(!hit.some(r=>current().some(s=>same(s,r))))choose(hit);
    const targets=selected.filter(r=>r[0]!=='fb');menu=document.createElement('div');menu.className='valueMenu';document.body.append(menu);
    for(const [type,title] of Object.entries(handleTypes)){
      const b=document.createElement('button');b.textContent=title;b.onclick=guard(async()=>{menu.remove();await commit(p=>{for(const r of targets){const v=resolve(p,r);if(v)changeHandle(v.arr,v.i,type)}})});menu.append(b);
    }
    const del=document.createElement('button');del.textContent='Delete selected keys';del.onclick=guard(async()=>{menu.remove();await remove()});menu.append(del);
    menu.style.left=Math.min(e.clientX,innerWidth-menu.offsetWidth)+'px';menu.style.top=Math.min(e.clientY,innerHeight-menu.offsetHeight)+'px';
  });
  document.addEventListener('pointerdown',e=>{if(!menu?.contains(e.target))menu?.remove()},true);
  document.addEventListener('keydown',e=>{if(e.key==='Escape')menu?.remove()});
  return {paint,clear,remove,ownsDeletion:()=>active&&project===state.id,noteIds:id=>current().some(r=>r[0]==='fb'&&r[1]===id)?selected.filter(r=>r[0]==='fb').map(r=>r[1]):[id]};
}
