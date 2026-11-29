import {$,esc,toast} from './ui.js';
import {atCut,uid} from './model.js';

export function notesPanel({state,commit,upload,url,playback,clock,guard,openNote,points}){
  const list=$('#feedbackList');
  $('#pins').addEventListener('click',e=>{const close=e.target.closest('[data-remove-pin]');if(close){e.stopImmediatePropagation();guard(()=>commit(p=>{p.notes=p.notes.filter(n=>!points.noteIds(close.dataset.removePin).includes(n.id))}))()}},true);
  function attachmentBox(kind,id,refs=[]){
    return '<div tabindex="0" class="attachBox" data-owner="'+kind+'" data-id="'+esc(id)+'"><div class="attachments">'+refs.map((r,i)=>'<span><a target="_blank" rel="noreferrer" href="'+esc(r.kind==='url'?r.url:url(r))+'">'+(r.kind==='url'?esc(r.url):'<img src="'+esc(url(r))+'" alt="'+esc(r.name)+'">')+'</a><button data-unlink="'+i+'" title="Remove attachment">×</button></span>').join('')+'</div><button data-files title="Choose images">+ Attach</button><small>Drop or paste images and URLs</small></div>';
  }
  function owner(p,box){return (box.dataset.owner==='shot'?p.shots:p.notes).find(v=>v.id===box.dataset.id)}
  async function attach(box,files,text,internal){
    const project=state.id,refs=[];
    if(internal){const a=[...state.p.assets,...state.p.tracks.flatMap(t=>(t.clips??[]).map(c=>c.asset)),...state.p.shots.flatMap(s=>[...s.refs,...s.takes])].find(a=>a?.path===internal&&a.kind==='image');if(a)refs.push(a)}
    for(const f of files){if(!f.type.startsWith('image/'))throw Error('Choose an image.');refs.push(await upload(f,['image']))}
    for(const part of text.trim().split(/\s+/))if(/^https?:\/\//i.test(part)){new URL(part);refs.push({kind:'url',url:part})}
    if(project!==state.id||!refs.length)return;
    await commit(p=>{const value=owner(p,box);if(value)(value.refs??=[]).push(...refs)});
  }
  function boxFor(target){return target.closest('.attachBox')??target.closest('.fbCard')?.querySelector('.attachBox')??target.closest('#detail')?.querySelector('.attachBox')}
  document.addEventListener('dragover',e=>{const box=boxFor(e.target);if(box){e.preventDefault();box.classList.add('dropHover')}});
  document.addEventListener('dragleave',e=>boxFor(e.target)?.classList.remove('dropHover'));
  document.addEventListener('drop',e=>{const box=boxFor(e.target);if(!box)return;
    e.preventDefault();box.classList.remove('dropHover');let item;
    try{item=JSON.parse(e.dataTransfer.getData('application/x-cutline-item'))}catch{}
    guard(attach)(box,[...e.dataTransfer.files],e.dataTransfer.getData('text/uri-list')||e.dataTransfer.getData('text/plain'),item?.asset);
  });
  document.addEventListener('paste',e=>{const box=boxFor(e.target)??(!e.target.closest('input,textarea,select,dialog,.feedback')&&$('#detail .attachBox'));if(!box)return;
    const files=[...e.clipboardData.files],text=e.clipboardData.getData('text/plain');
    if(!files.length&&!/^https?:\/\//i.test(text.trim()))return;e.preventDefault();guard(attach)(box,files,text);
  });
  document.addEventListener('click',e=>{const box=e.target.closest('.attachBox');if(!box)return;
    if(e.target.closest('[data-files]')){const input=document.createElement('input');input.type='file';input.accept='image/*';input.multiple=true;input.onchange=()=>guard(attach)(box,[...input.files],'');input.click()}
    const rm=e.target.closest('[data-unlink]');if(rm)guard(()=>commit(p=>{owner(p,box).refs.splice(+rm.dataset.unlink,1)}))();
  });
  function matches(n){
    const status=$('#fbStatus').value,search=$('#fbSearch').value.trim().toLowerCase();
    return (status==='all'||(status==='done')===n.done)&&(!$('#fbCut').checked||(atCut(state.p,state.f)&&atCut(state.p,n.frame)?.id===atCut(state.p,state.f).id))&&
      [n.text,...(n.refs??[]).map(r=>r.name??r.url)].join(' ').toLowerCase().includes(search);
  }
  let signature='';
  function refresh(){
    const key=JSON.stringify([state.id,state.revision,state.frames,$('#fbStatus').value,$('#fbSearch').value,$('#fbCut').checked?atCut(state.p,state.f)?.id??'-':'*']);
    if(key===signature)return;signature=key;
    const notes=state.p.notes.filter(matches);
    $('#fbCount').textContent=notes.length;

    list.innerHTML=notes.map(n=>'<article tabindex="0" class="fbCard" id="note-'+esc(n.id)+'" data-note-id="'+esc(n.id)+'"><header><button data-jump>'+clock(n.frame)+'</button><small>'+(n.done?'Resolved':'Open')+'</small><button data-remove title="Delete feedback">×</button></header><div class="fbText" title="Double-click to edit">'+esc(n.text)+'</div>'+attachmentBox('note',n.id,n.refs)+'</article>').join('')||'<p class="hint">No matching feedback</p>';
    points.paint();
  }
  function edit(n,anchor,isNew=false){
    playback.pause();document.querySelector('.noteEditor')?.remove();
    const editor=document.createElement('div');editor.className='noteEditor';
    editor.innerHTML='<textarea aria-label="Feedback text" rows="3"></textarea><button data-ok>Save</button><button data-cancel>Close</button>';
    (document.fullscreenElement??document.body).append(editor);
    editor.style.left=Math.max(4,Math.min(innerWidth-editor.offsetWidth-4,anchor.left))+'px';editor.style.top=Math.max(4,Math.min(innerHeight-editor.offsetHeight-4,anchor.top))+'px';
    const input=editor.querySelector('textarea'),project=state.id;input.value=n.text;input.focus();input.select();
    const save=guard(async()=>{const text=input.value.trim();if(!text){toast('Enter feedback.');return}
      if(project===state.id)await commit(p=>{if(isNew)p.notes.push({...n,text});else p.notes.find(v=>v.id===n.id).text=text});editor.remove();
    });
    editor.querySelector('[data-ok]').onclick=save;editor.querySelector('[data-cancel]').onclick=()=>editor.remove();
    input.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape')editor.remove();if(e.key==='Enter'&&!e.shiftKey){e.preventDefault();save()}};
  }
  list.onclick=e=>{const card=e.target.closest('[data-note-id]');if(!card)return;const id=card.dataset.noteId;
    if(e.target.closest('[data-jump]')&&!e.shiftKey&&!e.ctrlKey&&!e.metaKey)openNote(id);
    if(e.target.closest('[data-remove]'))guard(()=>commit(p=>{p.notes=p.notes.filter(n=>!points.noteIds(id).includes(n.id))}))();
  };
  list.ondblclick=e=>{const line=e.target.closest('.fbText');if(line)edit(state.p.notes.find(n=>n.id===line.closest('article').dataset.noteId),line.getBoundingClientRect())};
  $('#pins').ondblclick=e=>{const pin=e.target.closest('[data-pin]');if(pin)edit(state.p.notes.find(n=>n.id===pin.dataset.pin),pin.getBoundingClientRect())};
  for(const selector of ['#fbSearch','#fbStatus','#fbCut'])$(selector).oninput=()=>{points.clear();refresh();playback.update(true)};
  return {attachmentBox,refresh,matches,add:(frame,x,y,anchor)=>edit({id:uid(),frame,x,y,text:'',done:false,replies:[],refs:[]},anchor,true)};
}