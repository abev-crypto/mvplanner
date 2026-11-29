import {$} from './ui.js';
import {active} from './model.js';
import {defaults,sample,sceneKinds} from './animation.js';
import {bound,drag} from './gestures.js';
const rad=Math.PI/180,axes=[[1,0,0],[0,1,0],[0,0,1]],axisColors=['#f08079','#9ad38d','#83afff'];
const add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,s)=>a.map(v=>v*s);
function spin(v,axis,deg){
  const a=(axis+1)%3,b=(axis+2)%3,s=Math.sin(deg*rad),c=Math.cos(deg*rad),r=[...v];
  r[a]=v[a]*c-v[b]*s;r[b]=v[a]*s+v[b]*c;return r;
}
function rotate(p,t){return spin(spin(spin(p,0,t.rx),1,t.ry),2,t.rz)}
function world(p,t){return add(rotate([p[0]*t.sx+p[1]*t.hxy+p[2]*t.hxz,p[1]*t.sy+p[2]*t.hyz,p[2]*t.sz],t),[t.x,t.y,t.z])}
function cameraSpace(p,t){
  const v=spin(spin(spin(sub(p,[t.x,t.y,t.z]),2,-t.rz),1,-t.ry),0,-t.rx);
  const safe=n=>Math.abs(n)>.001?n:.001,z=v[2]/safe(t.sz),y=(v[1]-z*t.hyz)/safe(t.sy);return [(v[0]-y*t.hxy-z*t.hxz)/safe(t.sx),y,z];
}
const dot=(a,b)=>a.reduce((n,v,i)=>n+v*b[i],0);
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function euler([x,y,z]){
  const ry=Math.asin(bound(-x[2],-1,1)),singular=Math.abs(Math.cos(ry))<1e-7;
  return {rx:(singular?Math.atan2(-z[1],y[1]):Math.atan2(y[2],z[2]))/rad,ry:ry/rad,rz:singular?0:Math.atan2(x[1],x[0])/rad};
}
function worldScale(v,i,factor){
  // Factor the world-scaled basis into a rotation and upper triangular stretch.
  const stretch=p=>p.map((n,j)=>j===i?n*factor:n);
  const [a,b,c]=axes.map(p=>stretch(sub(world(p,v),[v.x,v.y,v.z])));
  const first=stretch(rotate(axes[0],v)),x=mul(first,1/Math.hypot(...first));
  const second=stretch(rotate(axes[1],v)),orth=sub(second,mul(x,dot(x,second))),y=mul(orth,1/Math.hypot(...orth)),z=cross(x,y);
  return {...euler([x,y,z]),sx:dot(x,a),hxy:dot(x,b),hxz:dot(x,c),sy:dot(y,b),hyz:dot(y,c),sz:dot(z,c)};
}
const circle=(n,z=0)=>Array.from({length:n},(_,i)=>[Math.cos(i*2*Math.PI/n)*.75,Math.sin(i*2*Math.PI/n)*.75,z]);
const ring=(n,y,r)=>Array.from({length:n},(_,i)=>[r*Math.cos(i*2*Math.PI/n),y,r*Math.sin(i*2*Math.PI/n)]);
function shell(rings){return rings.slice(1).flatMap((row,j)=>row.map((v,i)=>[rings[j][i],rings[j][(i+1)%row.length],row[(i+1)%row.length],v]))}
const cube=[ring(4,-.65,.9),ring(4,.65,.9)].map(row=>row.map(v=>spin(v,1,45)));
const tube=[ring(24,-.7,.63),ring(24,.7,.63)];
const meshes={
  '長方形':[[[-.9,-.55,0],[.9,-.55,0],[.9,.55,0],[-.9,.55,0]]],
  '円':[circle(48)],'三角形':[[[0,.8,0],[.85,-.6,0],[-.85,-.6,0]]],
  '立方体':[...shell(cube),...cube],'円柱':[...shell(tube),...tube],
  '球':shell(Array.from({length:13},(_,j)=>{const a=Math.PI*j/12;return ring(24,.82*Math.cos(a),.82*Math.sin(a))}))
};
function clipped(poly){
  const result=[];for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length],inA=a[2]<=-.05,inB=b[2]<=-.05;
    if(inA)result.push(a);if(inA!==inB)result.push(add(a,mul(sub(b,a),(-.05-a[2])/(b[2]-a[2]))));
  }return result;
}
export function sceneView({state,playback,selectClip,save,guard}){
  let yaw=32,pitch=-24,distance=10,draft=null,mode='move',local=false,split=false;
  const views=[];
  function draw(){for(const view of views)view.paint()}
  function viewport(pic,canvas,handles,perspective){
    const ctx=canvas.getContext('2d'),overview=()=>perspective;
    let eyeForDrag,hits=[],handleData=[],handleSignature='',lastKind='';
    function paint(){
    if(!state.p)return;
    const w=pic.clientWidth,h=pic.clientHeight;if(!w||!h)return;
    const dpr=Math.min(devicePixelRatio,2);if(canvas.width!==Math.round(w*dpr)||canvas.height!==Math.round(h*dpr)){canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr)}
    ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,w,h);hits=[];handleData=[];
    const items=state.p.tracks.filter(t=>sceneKinds.includes(t.kind)).flatMap(t=>t.clips.filter(c=>active(c,state.f)).map(c=>({t,c,v:{...sample(c,t.kind,state.f-c.start),...(draft?.id===c.id?draft.values:{})}})));
    const chosen=items.find(v=>v.c.id===state.clip),camera=items.filter(v=>v.t.kind==='camera').at(-1);
    let eye=camera?.v??defaults('camera');
    if(overview()){eye={...defaults('camera'),rx:pitch,ry:yaw};const radius=distance*Math.max(1,h/w),target=[0,0,2];const pos=add(rotate([0,0,radius],eye),target);[eye.x,eye.y,eye.z]=pos}
    eyeForDrag=eye;const focal=.5*h/Math.tan(eye.fov*rad/2);
    const project=p=>[w/2+focal*p[0]/-p[2],h/2-focal*p[1]/-p[2]];
    const screen=p=>{const v=cameraSpace(p,eye);return v[2]<-.05?project(v):null};
    function line(a,b,color,width=1){
      const path=clipped([cameraSpace(a,eye),cameraSpace(b,eye)]);if(path.length<2)return;
      const [u,v]=path.map(project);ctx.beginPath();ctx.moveTo(...u);ctx.lineTo(...v);ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke();
    }
    if($('#ground').getAttribute('aria-pressed')==='true'){
      for(let i=-12;i<=12;i++){line([i,-1,-12],[i,-1,12],i===0?'#698aac':'#6f8a9848');line([-12,-1,i],[12,-1,i],i===0?'#a67a74':'#6f8a9848')}
    }
    const faces=[];
    for(const item of items){
      const {t,c,v}=item;
      if(t.kind==='camera'){
        if(overview()){
          const aspect=state.p.width/state.p.height,y=Math.tan(v.fov*rad/2),corners=[[-aspect*y,-y,-1],[aspect*y,-y,-1],[aspect*y,y,-1],[-aspect*y,y,-1]].map(p=>world(p,v));
          for(let i=0;i<4;i++){line([v.x,v.y,v.z],corners[i],'#f0c77c');line(corners[i],corners[(i+1)%4],'#f0c77c')}
          const origin=screen([v.x,v.y,v.z]);if(origin){const path=new Path2D();path.arc(...origin,10,0,2*Math.PI);hits.push({path,item})}
        }continue;
      }
      if(t.kind==='point')continue;
      const mesh=meshes[c.primitive??(t.kind==='shape'?'長方形':'立方体')];
      for(const face of mesh){
        const pts=face.map(p=>cameraSpace(world(p,v),eye)),visible=clipped(pts);if(visible.length<3)continue;
        const a=sub(pts[1],pts[0]),b=sub(pts[2],pts[0]),n=[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
        const shade=t.kind==='shape'?1:.48+.52*Math.abs((-.35*n[0]+.55*n[1]+.75*n[2])/(Math.hypot(...n)||1));
        const path=new Path2D();visible.map(project).forEach((p,i)=>i?path.lineTo(...p):path.moveTo(...p));path.closePath();
        faces.push({item,path,z:visible.reduce((s,p)=>s+p[2],0)/visible.length,color:'rgb('+[v.r,v.g,v.b].map(x=>Math.round(x*shade)).join(',')+')'});
      }
    }
    for(const {item,path,color} of faces.sort((a,b)=>a.z-b.z)){ctx.fillStyle=color;ctx.fill(path);ctx.strokeStyle=color;ctx.lineWidth=.5;ctx.stroke(path);hits.push({path,item})}
    for(const item of items.filter(item=>item.t.kind==='point'&&!perspective)){
      const {x,y}=item.v,path=new Path2D();path.arc(x*w,y*h,7,0,2*Math.PI);ctx.strokeStyle='#f6ce7f';ctx.lineWidth=1.5;ctx.stroke(path);
      ctx.beginPath();ctx.moveTo(x*w-12,y*h);ctx.lineTo(x*w+12,y*h);ctx.moveTo(x*w,y*h-12);ctx.lineTo(x*w,y*h+12);ctx.stroke();hits.push({path,item});
    }
    if(chosen&&(chosen.t.kind==='point'?!perspective:!split||perspective)&&(chosen.t.kind!=='camera'||overview())&&!document.body.classList.contains('review-mode')){
      const {v,t}=chosen,point=t.kind==='point',origin=point?[v.x*w,v.y*h]:screen([v.x,v.y,v.z]);
      if(origin)for(let i=0;i<(point?2:3);i++){
        const axis=local&&!point?rotate(axes[i],v):axes[i],center=[v.x,v.y,v.z];
        const tip=point?add(origin,i===0?[w,0]:[0,h]):screen(add(center,axis));if(!tip)continue;
        let dx=tip[0]-origin[0],dy=tip[1]-origin[1],len=Math.hypot(dx,dy);
        const scale=focal/Math.max(.05,-cameraSpace(center,eye)[2]);
        if(!point&&len<scale*.35){dx=-.6;dy=.8;len=1}
        const dir=[dx/len,dy/len],end=add(origin,mul(dir,44)),side=[-dir[1],dir[0]];
        const path=pts=>pts.map((p,j)=>(j?'L':'M')+p.map(n=>n.toFixed(2)).join(' ')).join('');
        const tool=point?'move':mode;
        let shape,fill='none',hit,ringPoints;
        if(tool==='rotate'){
          const radius=48*-cameraSpace(center,eye)[2]/focal;
          const pts=Array.from({length:65},(_,j)=>{
            const p=[0,0,0],angle=j*Math.PI/32;
            p[(i+1)%3]=radius*Math.cos(angle);p[(i+2)%3]=radius*Math.sin(angle);
            return screen(add(center,local?rotate(p,v):p));
          }).filter(Boolean);
          ringPoints=pts;shape=hit=path(pts);
        }else{
          const tail=add(end,mul(dir,-9));
          shape=path([origin,end])+(tool==='move'?path([end,add(tail,mul(side,4)),add(tail,mul(side,-4))]):path([[-4,-4],[4,-4],[4,4],[-4,4]].map(p=>add(end,p))))+'Z';
          fill=axisColors[i];hit=path([add(origin,mul(dir,10)),end]);
        }
        handleData.push({axis:i,vector:axis,dir,end,origin,unit:point?(i===0?w:h):Math.max(12,len),item:chosen,shape,hit,fill,tool,ringPoints});
      }
    }
    const markup=handleData.map(({axis,shape,hit,fill,tool})=>'<g data-axis="'+axis+'" data-tool="'+tool+'"><title>'+tool+' '+'XYZ'[axis]+'</title><path d="'+shape+'" fill="'+fill+'" stroke="'+axisColors[axis]+'" stroke-width="2"/><path d="'+hit+'" class="axisHit"/></g>').join('');
    if(markup!==handleSignature){handleSignature=markup;handles.innerHTML='<svg width="100%" height="100%">'+markup+'</svg>'}
    lastKind=chosen?.t.kind;
  }
  let placeId='';
  const cancelPlace=()=>{placeId='';pic.classList.remove('placingPoint')};
  window.addEventListener('keydown',e=>{if(e.key==='Escape')cancelPlace()});
  pic.addEventListener('pointerdown',e=>{
    if(placeId&&placeId===state.clip&&e.button===0){
      const r=pic.getBoundingClientRect(),id=placeId;cancelPlace();pic.dataset.sceneClick='1';e.stopPropagation();e.preventDefault();
      guard(save)(id,state.f,{x:bound((e.clientX-r.left)/r.width,0,1),y:bound((e.clientY-r.top)/r.height,0,1)});return;
    }
    if(placeId)cancelPlace();
    if(state.pinning||!state.p||e.target.closest('[data-pin],.lyric-line,textarea'))return;
    const axis=e.target.closest('[data-axis]'),r=pic.getBoundingClientRect(),x=e.clientX,y=e.clientY,sx=pic.clientWidth/r.width,sy=pic.clientHeight/r.height;
    if(axis){
      pic.dataset.sceneClick='1';
      const handle=handleData.find(v=>v.axis===+axis.dataset.axis);if(!handle||e.button!==0)return;
      e.stopPropagation();playback.pause();
      const {item,dir,unit,tool,vector}=handle,i=handle.axis,frame=state.f;
      let tangent,turn=0,previousAngle;
      if(tool==='rotate'){
        const px=(x-r.left)*sx,py=(y-r.top)*sy,points=handle.ringPoints;
        const nearest=points.slice(0,-1).map((p,index)=>({index,d:Math.hypot(p[0]-px,p[1]-py)})).sort((a,b)=>a.d-b.d)[0];
        if(!nearest)return;
        const j=nearest.index,segment=sub(points[j+1],points[(j+points.length-2)%(points.length-1)]);
        tangent=mul(segment,1/Math.max(.01,Math.hypot(...segment)));
        previousAngle=Math.atan2(py-handle.origin[1],px-handle.origin[0]);
      }
      drag(e,pic,ev=>{
        const dx=(ev.clientX-x)*sx,dy=(ev.clientY-y)*sy,delta=dx*dir[0]+dy*dir[1];
        const v=item.v;
        let values={};
        if(tool==='move'){
          for(let j=0;j<(lastKind==='point'?2:3);j++)if(Math.abs(vector[j])>1e-8){
            const k='xyz'[j],n=v[k]+delta*vector[j]/unit;values[k]=lastKind==='point'?bound(n,0,1):n;
          }
        }else if(tool==='rotate'){
          const origin=[v.x,v.y,v.z],start=cameraSpace(origin,eyeForDrag);
          const normal=sub(cameraSpace(add(origin,vector),eyeForDrag),start);
          const polar=Math.atan2((ev.clientY-r.top)*sy-handle.origin[1],(ev.clientX-r.left)*sx-handle.origin[0]);
          turn+=Math.atan2(Math.sin(polar-previousAngle),Math.cos(polar-previousAngle));previousAngle=polar;
          const angle=Math.abs(normal[2])>.2?-turn/rad*Math.sign(normal[2]):(dx*tangent[0]+dy*tangent[1])/(48*rad);
          values=euler(axes.map(p=>local?rotate(spin(p,i,angle),v):spin(rotate(p,v),i,angle)));
          for(const k of ['rx','ry','rz'])values[k]+=360*Math.round((v[k]-values[k])/360);
        }else{
          const factor=Math.exp(bound(delta*.014,-5,5));
          if(local){const key='s'+'xyz'[i];values[key]=v[key]*factor;
            if(i===1)values.hxy=v.hxy*factor;if(i===2){values.hxz=v.hxz*factor;values.hyz=v.hyz*factor}
          }else values=worldScale(v,i,factor);
        }
        draft={id:item.c.id,values};draw();
      },guard(async()=>{const values=draft?.values;draft=null;if(values&&Object.keys(values).some(k=>Math.abs(values[k]-item.v[k])>1e-7))await save(item.c.id,frame,values);draw()}),()=>{draft=null;draw()});return;
    }
    if(overview()&&(e.button===1||e.altKey&&e.button===0)){
      e.stopPropagation();const a=yaw,b=pitch;drag(e,pic,ev=>{yaw=a-(ev.clientX-x)*.45;pitch=bound(b-(ev.clientY-y)*.45,-85,85);draw()},()=>{},()=>{yaw=a;pitch=b;draw()});return;
    }
    if(e.button!==0||e.altKey)return;
    ctx.save();ctx.resetTransform();const hit=[...hits].reverse().find(v=>ctx.isPointInPath(v.path,(x-r.left)*sx,(y-r.top)*sy));ctx.restore();
    if(hit){e.stopPropagation();e.preventDefault();selectClip(hit.item.t.id,hit.item.c,null);pic.dataset.sceneClick='1'}
  });
  pic.addEventListener('click',e=>{if(e.target.closest('[data-axis]')||pic.dataset.sceneClick){delete pic.dataset.sceneClick;e.stopPropagation()}},true);
  pic.addEventListener('wheel',e=>{if(overview()){e.preventDefault();e.stopPropagation();distance=bound(distance*Math.exp(e.deltaY*.001),1,80);draw()}},{passive:false});
  new ResizeObserver(draw).observe(pic);
  return {paint,placePoint(){placeId=state.clip;pic.classList.add('placingPoint')}};
  }
  views.push(viewport($('#picture'),$('#sceneCanvas'),$('#sceneHandles'),false),viewport($('#overviewStage'),$('#overviewCanvas'),$('#overviewHandles'),true));
  $('#viewCamera').onclick=e=>{split=!split;e.currentTarget.setAttribute('aria-pressed',split);$('#overviewStage').hidden=!split;$('.viewports').classList.toggle('split',split);draw()};
  $('#gizmoSpace').onclick=e=>{local=!local;e.currentTarget.textContent=local?'LS':'WS';e.currentTarget.setAttribute('aria-pressed',local);draw()};
  for(const button of document.querySelectorAll('[data-gizmo]'))button.onclick=()=>{mode=button.dataset.gizmo;for(const b of document.querySelectorAll('[data-gizmo]'))b.setAttribute('aria-pressed',b===button);draw()};
  $('#ground').onclick=e=>{const b=e.currentTarget;b.setAttribute('aria-pressed',b.getAttribute('aria-pressed')!=='true');draw()};

  return {draw,preview(id,values){draft=values?{id,values}:null;draw()},placePoint(){const t=state.p.tracks.find(t=>t.id===state.track),c=t?.clips?.find(c=>c.id===state.clip);if(c&&t.kind==='point'){if(!active(c,state.f))playback.seek(c.start);views[0].placePoint()}}};
}
