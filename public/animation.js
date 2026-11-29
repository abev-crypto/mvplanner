export const sceneKinds=['point','shape','object','camera'];
export const shapes={shape:['長方形','円','三角形'],object:['立方体','球','円柱']};
export const shapeLabel={'長方形':'Rectangle','円':'Circle','三角形':'Triangle','立方体':'Cube','球':'Sphere','円柱':'Cylinder'};
export const transforms=['x','y','z','rx','ry','rz','sx','sy','sz'];
export const channels={parameter:['value'],color:['r','g','b'],point:['x','y'],shape:transforms,object:transforms,camera:[...transforms,'fov']};
export const isAnimated=kind=>Object.hasOwn(channels,kind);
export const defaults=(kind)=>({value:0,x:kind==='point'?.5:0,y:kind==='point'?.5:0,z:kind==='camera'?6:0,rx:0,ry:0,rz:0,sx:1,sy:1,sz:1,hxy:0,hxz:0,hyz:0,fov:45});
export const localFrame=(c,frame)=>Math.max(0,Math.min(c.end-c.start-1,frame-c.start));
export const handleTypes={auto:'Auto',clamped:'Clamped auto',free:'Free smooth',broken:'Broken',flat:'Flat',linear:'Linear',hold:'Constant'};
export function validHandle(k){
  return (k.handle===undefined||Object.hasOwn(handleTypes,k.handle))&&['inSlope','outSlope'].every(n=>k[n]===undefined||Number.isFinite(k[n]));
}
export function slope(keys,i,side){
  const k=keys[i],a=keys[i-1],b=keys[i+1],rate=(p,q)=>(q.value-p.value)/(q.frame-p.frame);
  const left=a?rate(a,k):b?rate(k,b):0,right=b?rate(k,b):left;
  if(!k.handle){
    const mode=side==='in'?a?.mode:k.mode;
    const factors={hold:0,smooth:0,easeIn:side==='in'?2:0,easeOut:side==='in'?0:2};
    return (side==='in'?left:right)*(factors[mode]??1);
  }
  if(k.handle==='linear')return side==='in'?left:right;
  if(k.handle==='hold'&&side==='in')return k.inSlope??0;
  if(k.handle==='flat'||k.handle==='hold')return 0;
  const auto=a&&b?rate(a,b):left;
  if(k.handle==='free'||k.handle==='broken')return k[side+'Slope']??auto;
  if(k.handle==='clamped')return left*right<=0?0:Math.sign(left)*Math.min(Math.abs(auto),1.5*Math.abs(left),1.5*Math.abs(right));
  return auto;
}
export function changeHandle(keys,i,type){
  const k=keys[i],left=slope(keys,i,'in'),right=slope(keys,i,'out');
  k.handle=type;delete k.inSlope;delete k.outSlope;
  if(type==='free'||type==='broken'){
    k.inSlope=type==='free'?(left+right)/2:left;k.outSlope=type==='free'?k.inSlope:right;
  }
  k.mode=type==='hold'?'hold':'linear';
}
export function valueAt(keys,f,fallback){
  if(!keys?.length)return fallback;
  const i=keys.findIndex(k=>k.frame>=f);if(i<0)return keys.at(-1).value;
  if(!i||keys[i].frame===f)return keys[i].value;
  const a=keys[i-1],b=keys[i],dt=b.frame-a.frame,u=(f-a.frame)/dt,d=b.value-a.value;
  if((a.handle??a.mode)==='hold')return a.value;
  if((a.handle??a.mode??'linear')==='linear'&&(!b.handle||b.handle==='linear'))return a.value+u*d;
  // Old outgoing ease modes have exact Hermite endpoint derivatives.
  const legacy={linear:[1,1],smooth:[0,0],easeIn:[0,2],easeOut:[2,0]},[s0,s1]=legacy[a.mode]??legacy.linear;
  const out=a.handle?slope(keys,i-1,'out')*dt:s0*d,inc=b.handle?slope(keys,i,'in')*dt:s1*d;
  return a.value+d*u*u*(3-2*u)+u*(1-u)*((1-u)*out-u*inc);
}
export function sample(c,kind,frame){
  const v={...defaults(kind),...c.transform},rgb=parseInt((c.color??'#9bb8dc').slice(1),16);
  Object.assign(v,{r:rgb>>16,g:rgb>>8&255,b:rgb&255});
  for(const [name,keys] of Object.entries(c.channels??{}))v[name]=valueAt(keys,frame,v[name]);
  return v;
}
export const hex=v=>'#'+['r','g','b'].map(k=>Math.min(255,Math.max(0,Math.round(v[k]))).toString(16).padStart(2,'0')).join('');
export const keyTimes=c=>[...new Set(Object.values(c.channels??{}).flatMap(keys=>keys.map(k=>k.frame)))].sort((a,b)=>a-b);
export function record(c,frame,values,mode){
  for(const [name,value] of Object.entries(values)){
    const keys=((c.channels??={})[name]??=[]),key=keys.find(k=>k.frame===frame);
    if(key){key.value=value;if(mode)key.mode=mode}
    else{keys.push({frame,value,mode:mode??'linear'});keys.sort((a,b)=>a.frame-b.frame)}
  }
}
export function trimAnimation(c,start,end){
  for(const [name,keys] of Object.entries(c.channels??{})){
    if(!keys.length)continue;
    const first=start-c.start,last=end-c.start-1;
    const kept=keys.filter(k=>k.frame>=first&&k.frame<=last).map(k=>({...k,frame:k.frame-first}));
    for(const f of new Set([first,last])){
      if(f<keys[0].frame||f>keys.at(-1).frame||kept.some(k=>k.frame===f-first))continue;
      kept.push({frame:f-first,value:valueAt(keys,f),mode:keys.filter(k=>k.frame<=f).at(-1)?.mode??'linear'});
    }
    // Cutting a cubic changes the neighbors used by auto handles. Bake the
    // surviving segments' endpoint derivatives so the visible motion stays exact.
    if(keys.some(k=>k.handle)&&(first>keys[0].frame||last<keys.at(-1).frame)){
      kept.sort((a,b)=>a.frame-b.frame);
      for(let i=1;i<kept.length;i++){
        const a=kept[i-1],b=kept[i],start=a.frame+first,end=b.frame+first,dt=end-start;
        const src=keys.findLast(k=>k.frame<=start);
        if((src?.handle??src?.mode)==='hold'){a.handle='hold';a.mode='hold';continue}
        const q1=valueAt(keys,start+dt/3),q2=valueAt(keys,start+2*dt/3);
        const d=b.value-a.value;
        const t1=27*(q1-a.value)-7*d,t2=27*(q2-a.value)-20*d;
        // 4m0 - 2m1 = t1; 2m0 - 4m1 = t2 (slopes in segment units).
        a.outSlope=(2*t1-t2)/(6*dt);b.inSlope=(t1-2*t2)/(6*dt);
        a.handle=b.handle='broken';
      }
    }
    if(!kept.length)kept.push({frame:0,value:valueAt(keys,first),mode:'hold'});
    c.channels[name]=kept.sort((a,b)=>a.frame-b.frame);
  }
}
export function validAnimation(c,kind){
  const names=[...(channels[kind]??[]),...(['object','shape','camera'].includes(kind)?['hxy','hxz','hyz']:[])];
  const valid=(name,v)=>(kind!=='point'||v>=0&&v<=1)&&Number.isFinite(v)&&Math.abs(v)<=1e7&&(!['r','g','b'].includes(name)||v>=0&&v<=255)&&(name!=='fov'||v>=1&&v<=175);
  if(c.transform&&!Object.entries(c.transform).every(([k,v])=>names.includes(k)&&valid(k,v)))return false;
  if(c.primitive&&!shapes[kind]?.includes(c.primitive))return false;
  return Object.entries(c.channels??{}).every(([name,keys])=>names.includes(name)&&Array.isArray(keys)&&keys.every((k,i)=>Number.isInteger(k.frame)&&k.frame>=0&&k.frame<c.end-c.start&&(!i||k.frame>keys[i-1].frame)&&valid(name,k.value)&&validHandle(k)&&['linear','hold','smooth','easeIn','easeOut'].includes(k.mode??'linear')));
}
