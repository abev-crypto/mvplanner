import {bound,drag} from './gestures.js';

export function numericFields({preview,actions}){
  let menu;
  function close(){menu?.remove();menu=null}
  document.addEventListener('pointerdown',e=>{
    if(!e.target.closest('.valueMenu'))close();
    const input=e.target.closest('input[type=number]');
    if(!input||input.disabled||input.readOnly||e.button!==0)return;
    if(input===document.activeElement&&e.detail>1)return;
    const original=input.value,x=e.clientX,start=Number(original)||0;
    const angular=['anim-rx','anim-ry','anim-rz','anim-fov'].includes(input.name);
    const step=input.step==='any'?(angular?1:.01):Number(input.step)||1;
    let moved=false;
    drag(e,input,ev=>{
      const distance=ev.clientX-x;if(!moved&&Math.abs(distance)<3)return;
      moved=true;
      const ticks=distance/(ev.shiftKey?36:4)*(ev.ctrlKey?10:1);
      const next=start+(input.step==='any'?ticks:Math.round(ticks))*step;
      input.value=String(+bound(next,input.min===''?-Infinity:+input.min,input.max===''?Infinity:+input.max).toFixed(5));
      preview(input,Number(input.value));
    },()=>{
      if(!moved){input.focus();input.select();return}
      preview(input,null);
      if(input.value!==original)input.dispatchEvent(new Event('change',{bubbles:true}));
    },()=>{input.value=original;preview(input,null)});
  });
  document.addEventListener('contextmenu',e=>{
    const field=e.target.closest('input[type=number],input[name=anim-color]');
    if(!field)return;
    const choices=actions(field);if(!choices?.length)return;
    e.preventDefault();close();
    menu=document.createElement('div');menu.className='valueMenu';menu.setAttribute('role','menu');
    for(const [name,fn] of choices){
      const button=document.createElement('button');button.type='button';button.textContent=name;button.disabled=!fn;
      button.onclick=()=>{close();fn?.()};menu.append(button);
    }
    (field.closest('dialog')??document.body).append(menu);
    menu.style.left=bound(e.clientX,0,innerWidth-menu.offsetWidth)+'px';menu.style.top=bound(e.clientY,0,innerHeight-menu.offsetHeight)+'px';
    menu.querySelector('button:not(:disabled)')?.focus();
  });
  window.addEventListener('blur',close);
  document.addEventListener('keydown',e=>{if(menu&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();close()}},true);
  document.addEventListener('close',close,true);
}
