import path from 'node:path';
import {mkdir,access,open as openFile,readFile,writeFile,copyFile,readdir,rm,rename} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {validate} from './public/model.js';
const run=promisify(execFile);

// The picker supplies the path directly to the local service.
export async function pickProject(mode,initial){
  const save=mode==='save';
  const script=`
    Add-Type -AssemblyName System.Windows.Forms
    [System.Windows.Forms.Application]::EnableVisualStyles()
    $dialog=New-Object System.Windows.Forms.${save?'SaveFileDialog':'OpenFileDialog'}
    $dialog.Filter='${save?'Cutline (*.cutline)|*.cutline':'Cutline (*.cutline;project.json)|*.cutline;project.json'}'
    $dialog.InitialDirectory=$env:CUTLINE_PICKER_FOLDER
    $dialog.DefaultExt='cutline'
    $dialog.RestoreDirectory=$true
    $owner=New-Object System.Windows.Forms.Form
    $owner.TopMost=$true
    if($dialog.ShowDialog($owner) -eq 'OK'){
      [Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)
      [Console]::Write($dialog.FileName)
    }
    $owner.Dispose();$dialog.Dispose()
  `;
  const result=await run('powershell.exe',['-NoProfile','-STA','-EncodedCommand',Buffer.from(script,'utf16le').toString('base64')],{windowsHide:true,env:{...process.env,CUTLINE_PICKER_FOLDER:initial}});
  return result.stdout;
}

export async function projectFiles(store){
  const locations=new Map();
  for(const entry of await readdir(store))if(/^[a-f0-9-]{36}\.location$/.test(entry)){
    locations.set(entry.slice(0,36),await readFile(path.join(store,entry),'utf8'));
  }
  const file=id=>locations.get(id)??path.join(store,id,'project.json');
  const dir=id=>file(id).toLowerCase().endsWith('.cutline')?file(id)+'.assets':path.dirname(file(id));
  async function register(id,filename,relocated=false){
    const location=path.join(store,id+'.location');
    if(relocated){
      const tmp=location+'.'+randomUUID()+'.tmp';await writeFile(tmp,filename);
      try{await rename(tmp,location)}finally{await rm(tmp,{force:true})}
    }else await writeFile(location,filename,{flag:'wx'});
    locations.set(id,filename);
  }
  async function open(filename){
    if(path.basename(filename)!=='project.json'&&!filename.toLowerCase().endsWith('.cutline'))throw Error('Choose a Cutline project.');
    const doc=JSON.parse(await readFile(filename,'utf8'));validate(doc.plan);
    if(!/^[a-f0-9-]{36}$/.test(doc.id)||!Number.isSafeInteger(doc.revision)||doc.revision<0)throw Error('Invalid project format.');
    const known=[...locations].find(([,v])=>path.relative(v,filename)==='');
    if(known)return {...doc,id:known[0]};
    if(path.relative(file(doc.id),filename)==='')return doc;
    // A copy can contain the same document ID as the original. Give its location an independent local identifier.
    let id=doc.id;
    try{await access(file(id));id=randomUUID()}catch(err){if(err.code!=='ENOENT')throw err}
    await register(id,filename,locations.has(id));return {...doc,id};
  }
  async function copy(doc,filename){
    if(!filename.toLowerCase().endsWith('.cutline'))throw Error('Use the .cutline extension.');
    const sidecar=filename+'.assets',id=randomUUID(),next={...doc,id,revision:0,updated:new Date().toISOString()};
    await mkdir(sidecar);
    let created=false;
    try{
      const media=path.join(sidecar,'media');await mkdir(media);
      const assets=[...(doc.plan.assets??[]),...doc.plan.notes.flatMap(n=>n.refs??[]),...doc.plan.shots.flatMap(s=>[...s.refs,...s.takes]),...doc.plan.tracks.flatMap(t=>(t.clips??[]).map(c=>c.asset))];
      const paths=new Set(assets.filter(Boolean).flatMap(a=>[a.path,a.preview]).filter(v=>v?.startsWith('media/')));
      for(const rel of paths)await copyFile(path.join(dir(doc.id),rel),path.join(sidecar,rel));
      const handle=await openFile(filename,'wx');
      created=true;try{await handle.writeFile(JSON.stringify(next,null,2))}finally{await handle.close()}
      await register(id,filename);return next;
    }catch(err){if(created)await rm(filename,{force:true});await rm(sidecar,{recursive:true,force:true});throw err}
  }
  return {file,dir,open,copy,locations};
}
