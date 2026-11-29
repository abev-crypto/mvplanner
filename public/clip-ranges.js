export const rangeTypes={dissolve:'Cross dissolve',fadeIn:'Fade in',fadeOut:'Fade out',direction:'Direction'};
export function clipRanges(c){
  const ranges=c.ranges??[];
  return c.dissolve?[{id:'incoming',type:'dissolve',start:0,end:Math.min(c.end-c.start,c.dissolve)},...ranges]:ranges;
}
export function editableRanges(c){
  const ranges=clipRanges(c);delete c.dissolve;return c.ranges=ranges;
}
export function progress(r,frame){
  if(frame<r.start)return r.from??0;if(frame>=r.end)return r.to??1;
  const fraction=r.end-r.start===1?.5:Math.max(0,Math.min(1,(frame-r.start)/(r.end-r.start-1)));
  return (r.from??0)+fraction*((r.to??1)-(r.from??0));
}
export function trimRanges(c,start,end){
  if(!c.ranges&&!c.dissolve)return;
  const delta=start-c.start;
  c.ranges=clipRanges(c).flatMap(r=>{
    const a=Math.max(r.start,delta),b=Math.min(r.end,end-c.start);
    if(a>=b){
      const level=progress(r,delta);
      if(r.type==='dissolve'&&b<=r.start&&level<1)return [{...r,start:0,end:end-start,from:level,to:level}];
      if((r.type==='fadeIn'&&level<1)||(r.type==='fadeOut'&&level>0))return [{...r,start:0,end:end-start,from:level,to:level}];
      return [];
    }
    const copy={...r,start:a-delta,end:b-delta};
    if(r.type!=='direction'&&(a!==r.start||b!==r.end)){copy.from=progress(r,a);copy.to=progress(r,b-1)}
    return [copy];
  });
  delete c.dissolve;
}
export function validRanges(c,kind){
  if(c.ranges===undefined)return true;
  const ids=new Set();
  return Array.isArray(c.ranges)&&c.ranges.every(r=>{
    if(!r||typeof r.id!=='string'||!r.id||ids.has(r.id)||!Object.hasOwn(rangeTypes,r.type))return false;
    ids.add(r.id);
    return (r.type==='direction'?typeof r.text==='string'&&r.text.trim():['image','video'].includes(kind))&&Number.isInteger(r.start)&&r.start>=0&&Number.isInteger(r.end)&&r.end>r.start&&r.end<=c.end-c.start&&['from','to'].every(k=>r[k]===undefined||Number.isFinite(r[k])&&r[k]>=0&&r[k]<=1);
  })&&clipRanges(c).filter(r=>r.type==='dissolve').length<=1;
}
