export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={color:'M3 4h18v16H3z M5 18L19 6',monitor:'M3 4h18v13H3z M8 21h8 M12 17v4',timeline:'M3 6h14v3H3z M8 13h13v3H8z',cut:'M3 7h18v13H3z M3 7l-1-4 17-2 1 4z M7 2l3 4 M14 2l3 3',lyrics:'M4 5h16 M12 5v15 M8 20h8',image:'M3 4h18v16H3z M4 17l5-6 4 4 3-3 4 5 M16 8h.1',video:'M3 5h13v14H3z M16 10l5-3v10l-5-3',audio:'M4 10v4 M8 6v12 M12 3v18 M16 7v10 M20 9v6',curve:'M2 18c7 0 3-13 10-11s4 8 10-3',pin:'M4 4h16v12h-9l-5 4v-4H4z',down:'M6 9l6 6 6-6',plus:'M12 5v14 M5 12h14',minus:'M5 12h14',export:'M12 15V3 M7 8l5-5 5 5 M4 14v6h16v-6',full:'M3 9V3h6 M15 3h6v6 M21 15v6h-6 M9 21H3v-6',play:'M7 4l14 8-14 8z',pause:'M7 4v16 M16 4v16',prev:'M5 5v14 M18 5L7 12l11 7z',next:'M19 5v14 M6 5l11 7-11 7z',overlay:'M3 5h18v14H3z M6 15h6 M6 12h9',settings:'M3 7h8 M15 7h6 M3 17h3 M10 17h11 M11 4v6 M7 14v6',folder:'M2 6h8l2 2h10l-3 11H2z',edit:'M4 16L16 4l4 4L8 20H4z',check:'M4 12l5 5L20 6',link:'M9 14l6-6 M8 16l-1 1a4 4 0 01-6-6l4-4a4 4 0 015 0 M15 8l1-1a4 4 0 016 6l-4 4a4 4 0 01-5 0'};
export function icon(key){return '<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[key]+'"/></svg>'}
export function field(name,label,value='',type='text',extra=''){
  return '<label class="field"><span>'+esc(label)+'</span><input name="'+name+'" type="'+type+'" value="'+esc(value)+'" '+extra+'></label>';
}
export function area(name,label,value=''){return '<label class="field"><span>'+esc(label)+'</span><textarea name="'+name+'" rows="3">'+esc(value)+'</textarea></label>'}
export function select(name,label,items,current){return '<label class="field"><span>'+esc(label)+'</span><select name="'+name+'">'+items.map(([v,t])=>'<option value="'+esc(v)+'" '+(v===current?'selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>'}
export function toast(msg){$('#toast').textContent=msg;$('#toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('show'),4000)}
export function modal(title,html,submit,caption='Apply',floating=false){
  const dialog=$('#dialog'),form=$('#form');$('#dialogTitle').textContent=title;$('#fields').innerHTML=html;$('#formError').textContent='';
  $('#submit').hidden=!submit;$('#submit').style.display=submit?'':'none';$('#submit').textContent=caption;
  form.onsubmit=async e=>{e.preventDefault();if(!submit)return;$('#submit').disabled=true;$('#formError').textContent='';
    try{const data=Object.fromEntries(new FormData(form));await submit(data,form);dialog.close()}catch(err){$('#formError').textContent=err.message}finally{$('#submit').disabled=false}
  };
  document.body.append(dialog);dialog.classList.add('floating');if(!dialog.open)dialog.showModal();
}
$('#cancel').onclick=$('#closeDialog').onclick=()=>$('#dialog').close();
export const button=(act,text,cls='quiet')=>'<button type="button" class="'+cls+'" data-act="'+esc(act)+'">'+esc(text)+'</button>';
export const section=(label,html)=>'<div class="section"><h4>'+esc(label)+'</h4>'+html+'</div>';