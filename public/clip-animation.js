import {hex,isAnimated,keyTimes,localFrame,record,sample,shapes,shapeLabel} from './animation.js';
import {field,select,button} from './ui.js';

const colorMemory=new Map();
function colorFields(c,prop,label,value){
  const rgb=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255);
  const [r,g,b]=rgb,max=Math.max(...rgb),min=Math.min(...rgb),d=max-min;
  const prior=colorMemory.get(c.id)??{h:0,s:0};
  const h=d?(60*(max===r?(g-b)/d:max===g?2+(b-r)/d:4+(r-g)/d)+360)%360:prior.h;
  const hsv={h,s:max?100*d/max:prior.s,v:100*max};
  colorMemory.set(c.id,hsv);
  return field(prop,label,value,'color')+'<div class="axisFields hsvFields" data-color-field="'+prop+'"><span>HSV</span>'+
    Object.entries(hsv).map(([key,n])=>field('hsv-'+key,{h:'H °',s:'S %',v:'V %'}[key],+n.toFixed(2),'number','step="1" min="0" max="'+(key==='h'?360:100)+'"')).join('')+'</div>';
}
export function hsvEdit(el,c){
  const group=el.closest('.hsvFields');
  const [h,s,v]=[...group.querySelectorAll('input')].map(i=>Math.min(+i.max,Math.max(0,+i.value)));
  colorMemory.set(c.id,{h,s});
  const channel=n=>{
    const k=(n+h/60)%6;
    return 255*v/100*(1-s/100*Math.max(0,Math.min(k,4-k,1)));
  };
  return hex({r:channel(5),g:channel(3),b:channel(1)});
}
export function keyValues(c,kind,f,values){
  const local=localFrame(c,f),base=sample(c,kind,0);
  for(const name of Object.keys(values))if(local>0&&!c.channels?.[name]?.length)record(c,0,{[name]:base[name]});
  record(c,local,values);
}
export function animationInspector(c,kind,state){
  const f=localFrame(c,state.f),v=sample(c,kind,f);
  const animatedField=(k,label,extra='step="any"')=>{
    const keyed=c.channels?.[k]?.some(key=>key.frame===f);
    return field('anim-'+k,label,+v[k].toFixed(4),'number',extra+' data-keyed="'+!!keyed+'" title="Drag to adjust. Right-click for keyframe options."');
  };
  const group=(label,keys)=>'<div class="axisFields"><span>'+label+'</span>'+keys.map(k=>animatedField(k,k.replace(/^[rs]/,'').toUpperCase(),kind==='point'?'step="any" min="0" max="1"':'step="any"')).join('')+'</div>';
  let out=shapes[kind]?select('primitive','Shape',shapes[kind].map(s=>[s,shapeLabel[s]]),c.primitive??shapes[kind][0]):'';
  if(kind==='shape'||kind==='object')out+=colorFields(c,'surfaceColor','Surface color',c.color??'#9bb8dc');
  if(kind==='color')out+=colorFields(c,'anim-color','Color',hex(v));
  else if(kind==='parameter')out+=animatedField('value','Value');
  else if(kind==='point')out+=group('Screen',['x','y'])+button('placePoint','Place in view');
  else{
    out+=group('Position',['x','y','z'])+group('Rotation °',['rx','ry','rz'])+group('Scale',['sx','sy','sz']);
    if(kind==='camera')out+=animatedField('fov','Vertical FOV °','min="1" max="175" step="any"');
  }
  return '<section class="animPanel" data-local="'+f+'">'+out+'</section>';
}
export function clipDrawing(c,kind){
  if(!isAnimated(kind))return '';
  const times=keyTimes(c),span=Math.max(1,c.end-c.start-1);
  let content='';
  if(kind==='color'){
    const stops=Array.from({length:49},(_,i)=>hex(sample(c,kind,i*span/48))+' '+i*100/48+'%');
    content='<i class="gradientStrip" style="background:linear-gradient(90deg,'+stops.join(',')+')"></i>';
  }
  return content+times.map(f=>{
    const left='clamp(6px,'+100*f/span+'%,calc(100% - 6px))';
    return '<i class="poseKey" data-anim-frame="'+f+'" title="'+f+' F" style="left:'+left+'"></i>';
  }).join('');
}
