import {bound,drag} from './gestures.js';

const split=(axis,ratio,a,b)=>({axis,ratio,a,b});
const names=['library','assets','monitor','timeline','inspector','feedback'];
const defaultView=()=>split('y',.59,'monitor','timeline');
const initial=()=>split('x',.16,split('y',.55,'library','assets'),split('x',.77,defaultView(),split('y',.62,'inspector','feedback')));
function valid(t){
  if(typeof t==='string')return names.includes(t);
  if(t?.tabs)return Array.isArray(t.tabs)&&t.tabs.length>=2&&t.tabs.every(n=>names.includes(n))&&t.tabs.includes(t.active);
  return t&&['x','y'].includes(t.axis)&&Number.isFinite(t.ratio)&&t.ratio>=.08&&t.ratio<=.92&&valid(t.a)&&valid(t.b);
}
const leaves=t=>typeof t==='string'?[t]:t.tabs??[...leaves(t.a),...leaves(t.b)];
function remove(t,id){
  if(typeof t==='string')return t===id?null:t;
  if(t.tabs){const tabs=t.tabs.filter(n=>n!==id);return tabs.length===1?tabs[0]:{tabs,active:tabs.includes(t.active)?t.active:tabs[0]}}
  const a=remove(t.a,id),b=remove(t.b,id);return a&&b?{...t,a,b}:a??b;
}
function insert(t,id,target,side){
  if(t.axis)return {...t,a:insert(t.a,id,target,side),b:insert(t.b,id,target,side)};
  if(!(t.tabs??[t]).includes(target))return t;
  if(side==='tab')return {tabs:[...(t.tabs??[t]),id],active:id};
  const first=['left','top'].includes(side);
  return split(['left','right'].includes(side)?'x':'y',.5,first?id:t,first?t:id);
}

export function workspace(){
  const main=document.querySelector('main'),root=document.createElement('div');
  root.className='workspace-grid';main.prepend(root);
  const panels=Object.fromEntries(names.map(n=>[n,document.querySelector('.'+n)]));
  panels.monitor.append(document.querySelector('.reviewdock'));
  const titles=Object.fromEntries(names.map(n=>[n,panels[n].querySelector('h2').textContent]));
  const storage='cutline-dock-layout-v4';let tree=initial(),source;
  const minimized=new Set();
  try{
    const upgrade=t=>t==='view'?split('y',Number(localStorage.getItem('cutline-view-split'))||.59,'monitor','timeline'):typeof t==='string'?t:{...t,a:upgrade(t.a),b:upgrade(t.b)};
    const saved=localStorage.getItem(storage),old=localStorage.getItem('cutline-dock-layout-v3');
    const candidate=saved?JSON.parse(saved):old?upgrade(JSON.parse(old)):tree;
    if(valid(candidate)&&leaves(candidate).slice().sort().join()===names.slice().sort().join())tree=candidate;
    for(const n of JSON.parse(localStorage.getItem('cutline-minimized')||'[]'))if(names.includes(n))minimized.add(n);
  }catch{}
  const save=()=>{localStorage.setItem(storage,JSON.stringify(tree));localStorage.setItem('cutline-minimized',JSON.stringify([...minimized]))};
  const empty=t=>leaves(t).every(n=>minimized.has(n));
  function foldedSize(t,axis){
    if(typeof t==='string'||t.tabs)return 30;
    const a=foldedSize(t.a,axis),b=foldedSize(t.b,axis);
    return t.axis===axis?a+b:Math.max(a,b);
  }
  function activate(t,id){if(t.tabs?.includes(id))t.active=id;else if(t.axis){activate(t.a,id);activate(t.b,id)}}
  function toggle(id){if(minimized.delete(id))activate(tree,id);else minimized.add(id);save();draw()}
  function clear(){for(const p of Object.values(panels))delete p.dataset.drop}
  function start(e,id){source=id;e.dataTransfer.setData('application/x-cutline-panel',id);e.dataTransfer.effectAllowed='move'}
  function zone(e,p){
    const r=p.getBoundingClientRect(),x=(e.clientX-r.left)/r.width,y=(e.clientY-r.top)/r.height;
    if(x>.23&&x<.77&&y>.23&&y<.77)return 'tab';
    return [[x,'left'],[1-x,'right'],[y,'top'],[1-y,'bottom']].sort((a,b)=>a[0]-b[0])[0][1];
  }
  function dock(target,side){if(!source||source===target)return;tree=insert(remove(tree,source),source,target,side);minimized.delete(source);source=null;clear();save();draw()}
  function node(t){
    if(typeof t==='string')return panels[t];
    if(t.tabs){
      const host=document.createElement('div'),tabs=document.createElement('div');host.className='tabDock';tabs.className='dockTabs';tabs.setAttribute('role','tablist');host.append(tabs);
      const active=!minimized.has(t.active)?t.active:t.tabs.find(n=>!minimized.has(n));
      for(const id of t.tabs){
        const page=document.createElement('div');page.className='tabPage';page.hidden=id!==active;page.append(panels[id]);host.append(page);
        const b=document.createElement('button');b.textContent=titles[id];b.draggable=true;b.setAttribute('role','tab');b.setAttribute('aria-selected',id===active);
        b.classList.toggle('foldedTab',minimized.has(id));b.onclick=()=>{minimized.delete(id);t.active=id;save();draw()};b.ondragstart=e=>start(e,id);b.ondragend=()=>{source=null;clear()};
        b.ondragover=e=>{if(source)e.preventDefault()};b.ondrop=e=>{if(source){e.preventDefault();dock(id,'tab')}};tabs.append(b);
      }return host;
    }
    const box=document.createElement('div'),a=document.createElement('div'),b=document.createElement('div'),bar=document.createElement('div');
    box.className='split split-'+t.axis+(t.a==='monitor'&&t.b==='timeline'?' viewstack':'');a.className=b.className='dock-slot';bar.className='split-bar';bar.title='Drag to resize panel';
    a.append(node(t.a));b.append(node(t.b));box.append(a,bar,b);const foldedA=empty(t.a),foldedB=empty(t.b);
    bar.hidden=foldedA||foldedB;
    a.classList.toggle('foldedSlot',foldedA);b.classList.toggle('foldedSlot',foldedB);
    const update=()=>{
      a.style.flex=foldedA?'0 0 '+foldedSize(t.a,t.axis)+'px':(foldedB?1:t.ratio)+' 1 0';
      b.style.flex=foldedB?'0 0 '+foldedSize(t.b,t.axis)+'px':(foldedA?1:1-t.ratio)+' 1 0';
    };
    update();
    bar.onpointerdown=e=>{if(e.button!==0)return;const r=box.getBoundingClientRect(),prior=t.ratio;
      drag(e,bar,ev=>{t.ratio=bound(t.axis==='x'?(ev.clientX-r.left)/r.width:(ev.clientY-r.top)/r.height,.08,.92);update()},()=>{save();window.dispatchEvent(new Event('resize'))},()=>{t.ratio=prior;update()});
    };return box;
  }
  function draw(){
    for(const id of names)panels[id].classList.toggle('minimizedPanel',minimized.has(id));
    root.replaceChildren(node(tree));document.querySelector('main>.upper')?.remove();
    window.dispatchEvent(new Event('resize'));
  }
  for(const [id,p] of Object.entries(panels)){
    p.classList.add('dock-panel');p.dataset.panel=id;const header=p.querySelector('.panelhead'),grip=document.createElement('span');
    header.title='Double-click to minimize or restore';header.ondblclick=e=>{if(!e.target.closest('button,input,select,details'))toggle(id)};
    grip.className='dock-grip';grip.draggable=true;grip.textContent='⠿';grip.title='Drag to center for tabs or to an edge to split';header.prepend(grip);
    grip.ondragstart=e=>start(e,id);grip.ondragend=()=>{source=null;clear()};
    p.ondragover=e=>{if(source&&source!==id){e.preventDefault();clear();p.dataset.drop=zone(e,p)}};
    p.ondragleave=e=>{if(!p.contains(e.relatedTarget))delete p.dataset.drop};
    p.ondrop=e=>{if(source){e.preventDefault();dock(id,zone(e,p))}};
  }
  document.querySelector('#layoutReset').onclick=()=>{tree=initial();minimized.clear();save();draw()};draw();
}
