import {onWheel,drag,bound,snapDelta,targets} from './gestures.js';
import {$,esc,field,modal,toast} from './ui.js';
import {formatTime} from './time.js';
const storageKey=id=>'cutline-review:'+id;

export function reviewControls(s,playback,render,onNotes){
  let mode='edit',drawer=false,muted=false;
  let viewport=null,viewScope='';
  function range(){return [s.review.in??0,s.review.out??s.p.duration]}
  function restore(){
    let saved;
    try{saved=JSON.parse(localStorage.getItem(storageKey(s.id)))}catch{}
    s.review={in:null,out:null,loop:false,...saved};
    normalize();paintRange();
  }
  function normalize(){
    const r=s.review,limit=s.p.duration;
    if(!Number.isInteger(r.in)||r.in<0||r.in>=limit)r.in=null;
    if(!Number.isInteger(r.out)||r.out>(limit)||r.out<=(r.in??0))r.out=null;
  }
  function view(){
    const [a,b]=range(),scope=s.id+'/'+a+'/'+b;
    if(scope!==viewScope){viewport=null;viewScope=scope}
    return viewport??[a,b];
  }
  function paintRange(){
    const r=s.review,[a,b]=range(),duration=s.p.duration;
    $('#ioBand').style.left=(100*a/duration)+'%';$('#ioBand').style.width=(100*(b-a)/duration)+'%';
    $('#ioBand').classList.toggle('bounded',r.in!==null||r.out!==null);
    const display=f=>s.frames?f+' F':formatTime(f/s.p.fps,s.p.fps);
    $('#rangeLabel').textContent=(r.in===null?'—':display(a))+' / '+(r.out===null?'—':display(b-1));
    $('#loop').setAttribute('aria-pressed',String(r.loop));
    $('#setIn').setAttribute('aria-pressed',String(r.in!==null));$('#setOut').setAttribute('aria-pressed',String(r.out!==null));
    $('#inHandle').hidden=false;$('#outHandle').hidden=false;
    $('#inHandle').style.left=(100*a/duration)+'%';$('#outHandle').style.left=(100*b/duration)+'%';
    const [first,last]=view();$('#scrub').min=first;$('#scrub').max=last-1;
    for(const [element,value,min,max] of [['#ioBand',a,0,duration-1],['#inHandle',a,0,b-1],['#outHandle',b-1,a,duration-1]]){
      const handle=$(element);handle.setAttribute('aria-valuenow',value);handle.setAttribute('aria-valuemin',min);handle.setAttribute('aria-valuemax',max);
    }
    $('#overviewNotes').innerHTML=s.p.notes.filter(n=>n.frame>=first&&n.frame<last).map(n=>'<i style="left:'+100*(n.frame-first)/(last-first)+'%" title="'+esc(n.text)+'"></i>').join('');
  }
  function setting(which){
    if(!s.p)return;
    const r=s.review;
    if(which==='in'){r.in=s.f;if(r.out!==null&&r.out<=s.f)r.out=null}
    if(which==='out'){r.out=s.f+1;if(r.in!==null&&r.in>=r.out)r.in=null}
    if(which==='clear'){r.in=null;r.out=null}
    if(which==='loop')r.loop=!r.loop;
    localStorage.setItem(storageKey(s.id),JSON.stringify(r));paintRange();
  }
  function frame(f){const [start,end]=view();$('#scrub').value=f;$('#overviewHead').style.left=(100*bound((f-start)/Math.max(1,end-start-1),0,1))+'%'}
  const step=n=>{playback.pause();playback.seek(s.f+n)};
  $('#frameBack').onclick=()=>step(-1);$('#frameNext').onclick=()=>step(1);
  for(const [id,action] of Object.entries({setIn:'in',setOut:'out',clearIO:'clear',loop:'loop'}))$('#'+id).onclick=()=>setting(action);
  const rail=$('#ioRail');
  const saveRange=()=>localStorage.setItem(storageKey(s.id),JSON.stringify(s.review));
  function adjust(side,a,b,delta){
    const d=s.p.duration;
    if(side==='whole'){delta=bound(delta,-a,d-b);s.review.in=a+delta;s.review.out=b+delta}
    else if(side==='in')s.review.in=bound(a+delta,0,b-1);
    else s.review.out=bound(b+delta,a+1,d);
    paintRange();frame(s.f);
  }
  for(const [id,side] of [['inHandle','in'],['outHandle','out'],['ioBand','whole']]){
    const handle=$('#'+id);
    handle.onpointerdown=e=>{
      if(!s.p||e.button!==0)return;const before={...s.review},[a,b]=range(),rect=rail.getBoundingClientRect(),x=e.clientX;
      const magnets=targets(s.p,s.f),tip=$('#ioTip');let moved=false;
      drag(e,handle,ev=>{
        if(!moved&&Math.abs(ev.clientX-x)<2)return;moved=true;
        let d=Math.round((ev.clientX-x)*s.p.duration/rect.width);
        if(!ev.shiftKey)d=snapDelta(d,side==='whole'?[a,b]:[side==='in'?a:b],magnets,6*s.p.duration/rect.width);
        adjust(side,a,b,d);const [start,end]=range();tip.textContent=start+' – '+(end-1)+' F　 /　'+(end-start)+' F';tip.style.left=bound(ev.clientX-rect.left,4,rect.width-180)+'px';tip.hidden=false;
      },()=>{if(moved)saveRange();tip.hidden=true},()=>{s.review=before;paintRange();frame(s.f);tip.hidden=true});
    };
    handle.onkeydown=e=>{
      if(!s.p||!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End'].includes(e.key))return;
      e.preventDefault();e.stopPropagation();
      const sign=['ArrowLeft','ArrowDown','Home'].includes(e.key)?-1:1;
      const amount=['Home','End'].includes(e.key)?s.p.duration:e.ctrlKey||e.metaKey?10*s.p.fps:e.shiftKey?s.p.fps:1;
      adjust(side,...range(),sign*amount);saveRange();
    };
  }
  $('#ioTip').hidden=true;
  rail.ondblclick=()=>{setting('clear');frame(s.f)};
  onWheel(rail,(n,e)=>{if(!s.p)return;adjust('whole',...range(),Math.round(n*(e.ctrlKey||e.metaKey?10:e.shiftKey?.1:1)*s.p.fps));saveRange()});
  const strip=$('.overview');
  function setView(start,length){const [a,b]=range();length=bound(Math.round(length),1,b-a);start=bound(Math.round(start),a,b-length);viewport=[start,start+length];paintRange();frame(s.f)}
  onWheel(strip,(n,e)=>{
    if(!s.p)return;
    if(!e.altKey){step(Math.round(n*5*s.p.fps*(e.ctrlKey||e.metaKey?10:e.shiftKey?.1:1)));return}
    const [a,b]=view(),r=strip.getBoundingClientRect(),fraction=bound((e.clientX-r.left)/r.width,0,1);
    const length=bound(Math.round((b-a)/2**n),1,range()[1]-range()[0]);setView(a+fraction*(b-a-length),length);
  });
  strip.addEventListener('pointerdown',e=>{
    if(!s.p||!(e.button===1||e.button===0&&e.altKey))return;
    e.stopImmediatePropagation();const [a,b]=view(),x=e.clientX,r=strip.getBoundingClientRect();
    drag(e,strip,ev=>setView(a-(ev.clientX-x)/r.width*(b-a),b-a),()=>{},()=>setView(a,b-a));
  },true);
  strip.ondblclick=()=>{viewport=null;paintRange();frame(s.f)};
  $('#scrub').oninput=e=>{playback.pause();playback.seek(Number(e.target.value))};
  $('#speed').onchange=e=>playback.setSpeed(parseFloat(e.target.value));
  function sound(){$('#volumeValue').textContent=(muted?0:$('#volume').value)+'%';playback.setAudio(Number($('#volume').value)/100,muted);$('#mute').setAttribute('aria-pressed',String(muted));$('#mute').textContent=muted?'Muted':'Audio'}
  $('#mute').onclick=()=>{muted=!muted;sound()};
  const volume=$('#volume');
  volume.oninput=()=>{muted=false;sound()};
  onWheel(volume,(n,e)=>{volume.value=bound(Number(volume.value)+n*(e.ctrlKey||e.metaKey?50:e.shiftKey?1:5),0,100);muted=false;sound()});
  volume.ondblclick=()=>{volume.value=100;muted=false;sound()};
  function setMode(next){
    mode=next;drawer=false;document.body.classList.toggle('review-mode',mode==='review');document.body.classList.remove('show-notes');
    $('#editMode').setAttribute('aria-pressed',String(mode==='edit'));$('#reviewMode').setAttribute('aria-pressed',String(mode==='review'));render();
  }
  $('#editMode').onclick=()=>setMode('edit');$('#reviewMode').onclick=()=>setMode('review');
  function showNotes(){if(mode==='review'){drawer=true;document.body.classList.add('show-notes')}}
  $('#reviewNotes').onclick=()=>{if(mode==='review'&&drawer){drawer=false;document.body.classList.remove('show-notes');return}showNotes();onNotes()};
  $('#timeJump').onclick=()=>{
    playback.pause();
    modal('Go to frame',field('target','Frame number or HH:MM:SS:FF',String(s.f),'text','required'),d=>{
      const v=d.target.trim(),m=/^(\d+):([0-5]\d):([0-5]\d):(\d{2,3})$/.exec(v);
      let f;if(/^\d+$/.test(v))f=Number(v);else if(m&&+m[4]<s.p.fps)f=((+m[1]*60+ +m[2])*60+ +m[3])*s.p.fps+ +m[4];
      if(!Number.isSafeInteger(f)||f<0||f>=s.p.duration)throw Error('Enter a valid frame (last '+formatTime((s.p.duration-1)/s.p.fps,s.p.fps)+'）');
      playback.seek(f);
    },'Go');
  };
  $('#mcpConnect').onclick=()=>{
    const url=location.origin+'/mcp',cmd='codex mcp add cutline --url '+url;
    modal('Codex MCP connection',field('mcpUrl','Streamable HTTP',url,'text','readonly')+field('mcpCmd','Register with Codex CLI',cmd,'text','readonly')+'<button type="button" id="copyMcp">Copy command</button><p class="hint">Keep Cutline open while working in Codex. Feedback status and takes sync automatically.</p>',null);
    $('#copyMcp').onclick=async()=>{try{await navigator.clipboard.writeText(cmd);toast('Command copied')}catch{$('[name=mcpCmd]').select()}};
  };
  function key(e){
    if(e.ctrlKey||e.altKey||e.metaKey)return;
    const action={i:'in',o:'out',l:'loop'}[e.key.toLowerCase()];
    if(action){setting(action);return}
    if(e.key==='Home'||e.key==='End'){e.preventDefault();playback.pause();const [a,b]=range();playback.seek(e.key==='Home'?a:b-1)}
    if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();$(e.key==='PageUp'?'#prev':'#next').click()}
  }
  return {restore,refresh(){normalize();paintRange()},frame,key,showNotes};
}
