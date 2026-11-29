import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {existsSync} from 'node:fs';
import {rename,rm} from 'node:fs/promises';
import path from 'node:path';
const run=promisify(execFile);
function tool(name,root){
  const exe=process.platform==='win32'?name+'.exe':name;
  const dirs=['../videoplayer','../../videoplayer'];
  const bundled=dirs.map(dir=>path.resolve(root,dir,'media-tools/runtime',exe)).find(existsSync);
  return process.env['MVPLANNER_'+name.toUpperCase()]||bundled||name;
}
export async function movPreview(root,dir,key){
  const source=path.join(dir,'media',key),proxy=key+'.preview.mp4';
  const target=path.join(dir,'media',proxy),temp=target+'.part';
  try{
    const {stdout}=await run(tool('ffprobe',root),['-v','error','-show_entries','format=duration','-of','csv=p=0',source],{windowsHide:true});
    const seconds=Number(stdout.trim());
    if(!(seconds>0&&Number.isFinite(seconds)))throw Error('Unable to read the MOV duration.');
    await run(tool('ffmpeg',root),['-hide_banner','-nostdin','-loglevel','error','-y','-i',source,'-map','0:v:0','-an','-vf',"scale=w='min(1280,iw)':h='min(720,ih)':force_original_aspect_ratio=decrease:force_divisible_by=2",'-c:v','libx264','-preset','veryfast','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart','-f','mp4',temp],{windowsHide:true});
    await rename(temp,target);
    return {preview:'media/'+proxy,seconds};
  }catch(e){
    await rm(temp,{force:true});
    throw Error('Unable to create the MOV preview. Check FFmpeg, FFprobe and the video stream. '+(e.stderr||e.message).slice(-300));
  }
}
