import http from 'node:http';
import {readFile,writeFile,mkdir,readdir,stat,rename,rm} from 'node:fs/promises';
import {createReadStream,createWriteStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID} from 'node:crypto';
import {spawn} from 'node:child_process';
import {blank,demo,validate} from './public/model.js';
import {projectFiles,pickProject} from './project-files.mjs';
import {movPreview} from './media.mjs';
import {handleMcp} from './mcp.mjs';
const root=path.dirname(fileURLToPath(import.meta.url)),pub=path.join(root,'public');
const store=process.env.MVPLANNER_DATA||path.join(root,'projects');
const port=Number(process.env.PORT||47831);
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.gif':'image/gif','.avif':'image/avif','.wav':'audio/wav','.mp3':'audio/mpeg','.ogg':'audio/ogg','.m4a':'audio/mp4','.aac':'audio/aac','.flac':'audio/flac','.mp4':'video/mp4','.m4v':'video/mp4','.mov':'video/quicktime','.webm':'video/webm'};
const projectFile=d=>path.join(d,'project.json');
const busy=new Set();
await mkdir(store,{recursive:true});
const files=await projectFiles(store),projectDir=files.dir;
const readProject=async id=>({...JSON.parse(await readFile(files.file(id))),id});
async function listProjects(){
  const result=[];
  for(const id of new Set([...await readdir(store),...files.locations.keys()])){
    if(!/^[\da-f-]{36}$/.test(id))continue;
    let doc;try{doc=await readProject(id)}catch(e){if(files.locations.has(id)&&e.code==='ENOENT')continue;throw e}
    result.push({id,title:doc.plan.title,updated:doc.updated});
  }
  return result.sort((a,b)=>b.updated.localeCompare(a.updated));
}
async function updateProject(id,revision,edit){
  if(busy.has(id))error(409,'Another edit is being saved. Reload the project.');
  busy.add(id);
  try{
    const doc=await readProject(id);
    if(doc.revision!==revision)error(409,'The project changed. Reload the latest version.');
    doc.plan=validate(edit(doc.plan,doc));doc.revision++;doc.updated=new Date().toISOString();
    const file=files.file(id);
    await writeFile(file+'.tmp',JSON.stringify(doc,null,2));await rename(file+'.tmp',file);
    return doc.revision;
  }finally{busy.delete(id)}
}
async function ingest(dir,name,stream){
  const ext=path.extname(name).toLowerCase(),kind=mime[ext]?.split('/')[0];
  if(!['audio','image','video'].includes(kind))error(400,'Choose a supported image, audio or video file.');
  const key=randomUUID()+ext,target=path.join(dir,'media',key);
  try{
    await mkdir(path.join(dir,'media'),{recursive:true});
    await pipeline(stream,createWriteStream(target+'.part',{flags:'wx'}));await rename(target+'.part',target);
    const preview=ext==='.mov'?await movPreview(root,dir,key):{};
    return {path:'media/'+key,name,kind,...preview};
  }catch(e){await rm(target+'.part',{force:true});await rm(target,{force:true});throw e}
}
async function discard(dir,asset){
  await rm(path.join(dir,asset.path),{force:true});
  if(asset.preview)await rm(path.join(dir,asset.preview),{force:true});
}
const mcpService={list:listProjects,read:readProject,dir:projectDir,update:updateProject,publicDir:pub,mime,ingest,discard};
function error(status,message){throw Object.assign(Error(message),{status})}
async function body(req){
  const parts=[];let size=0;
  for await(const part of req){size+=part.length;if(size>16*1024*1024)error(413,'Project data exceeds the size limit.');parts.push(part)}
  try{return JSON.parse(Buffer.concat(parts))}catch{error(400,'Invalid JSON.')}
}
async function sendFile(file,req,res){
  const info=await stat(file);
  if(!info.isFile())error(404,'File not found');
  const headers={'Content-Type':mime[path.extname(file).toLowerCase()]||'application/octet-stream','Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
  let start=0,end=info.size-1,status=200;
  if(req.headers.range){
    const m=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range);
    if(!m||+m[1]>end)error(416,'Range outside file');
    start=+m[1];end=m[2]?Math.min(end,+m[2]):end;
    if(end<start)error(416,'Invalid range');
    status=206;headers['Content-Range']='bytes '+start+'-'+end+'/'+info.size;
  }
  res.writeHead(status,{...headers,'Content-Length':end-start+1});
  if(!info.size||req.method==='HEAD')return res.end();
  const stream=createReadStream(file,{start,end});res.on('close',()=>stream.destroy());stream.on('error',()=>res.destroy());stream.pipe(res);
}
await mkdir(store,{recursive:true});
export const app=http.createServer(async(req,res)=>{
  const json=(val,code=200)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(val))};
  try{
    const host=req.headers.host;
    if(!['127.0.0.1:'+port,'localhost:'+port].includes(host))error(403,'Local access only');
    const url=new URL(req.url,'http://'+host),route=url.pathname;
    if(route==='/api/desktop'&&req.method==='GET'){res.writeHead(200,{'Content-Type':'text/plain; charset=utf-8'});return res.end(root)}
    if(route==='/mcp'){
      if(req.headers.origin!==undefined&&req.headers.origin!=='http://'+host)error(403,'Local origin required');
      return await handleMcp(req,res,body,mcpService);
    }
    if(!['GET','HEAD'].includes(req.method)&&req.headers.origin!=='http://'+host)error(403,'Local origin required');
    if(route==='/api/open-project'&&req.method==='POST'){
      const name=await pickProject('open',store);return json(name?await files.open(name):null);
    }
    if(route==='/api/projects'){
      if(req.method==='GET'){
        return json(await listProjects());
      }
      if(req.method==='POST'){
        const audio=url.searchParams.get('audio'),input=audio?{title:url.searchParams.get('title'),duration:Number(url.searchParams.get('duration')),fps:Number(url.searchParams.get('fps'))}:await body(req),id=randomUUID(),dir=path.join(store,id);
        const plan=input.demo?demo(JSON.parse(await readFile(path.join(pub,'demo/wave.json')))):blank(input.title,input.fps,input.duration);
        validate(plan);const doc={id,revision:0,updated:new Date().toISOString(),plan};
        const pending=dir+'.creating';
        try{
          await mkdir(path.join(pending,'media'),{recursive:true});
          if(audio){
            const asset=await ingest(pending,path.basename(audio),req);if(asset.kind!=='audio')error(400,'Choose an audio file.');
            plan.tracks.find(t=>t.kind==='audio').clips.push({id:randomUUID(),start:0,end:plan.duration,offset:0,label:asset.name,asset,preset:''});validate(plan);
          }
          await writeFile(projectFile(pending),JSON.stringify(doc,null,2));
          await rename(pending,dir);
        }catch(e){await rm(pending,{recursive:true,force:true});throw e}
        return json(doc,201);
      }
    }
    const match=/^\/api\/projects\/([\da-f-]{36})(?:\/(assets|save-copy|media)(?:\/([\w.-]+))?)?$/.exec(route);
    if(match){
      const [,id,action,filename]=match,dir=projectDir(id),file=files.file(id);
      if(action==='media' && filename && filename!=='.'&&filename!=='..' && ['GET','HEAD'].includes(req.method))return await sendFile(path.join(dir,'media',filename),req,res);
      const doc=await readProject(id);
      if(!action&&req.method==='GET'){
        const etag='"'+doc.revision+'"';res.setHeader('ETag',etag);
        if(req.headers['if-none-match']===etag){res.writeHead(304);return res.end()}
        return json(doc);
      }
      if(!action&&req.method==='PUT'){
        const input=await body(req);
        return json({revision:await updateProject(id,input.revision,(previous,doc)=>{
          const status=new Map(previous.notes.map(n=>[n.id,n.done]));
          const removed=new Set(doc.removedResolvedNotes??[]);
          for(const n of input.plan.notes){
            if((status.get(n.id)??removed.has(n.id))!==n.done)error(400,'Change feedback status through MCP.');
            removed.delete(n.id);status.delete(n.id);
          }
          for(const [id,done] of status)if(done)removed.add(id);
          doc.removedResolvedNotes=[...removed];
          return input.plan;
        })});
      }
      if(action==='assets'&&req.method==='POST'){
        return json(await ingest(dir,path.basename(url.searchParams.get('name')||''),req),201);
      }
      if(action==='save-copy'&&req.method==='POST'){
        const name=await pickProject('save',path.dirname(file));return json(name?await files.copy(await readProject(id),name):null);
      }
      error(405,'Unsupported operation.');
    }
    if(!['GET','HEAD'].includes(req.method))error(405,'Unsupported operation.');
    const rel=route==='/'?'index.html':route.slice(1);
    if(!/^(?:demo\/)?[\w-]+\.[\w]+$/.test(rel))error(404,'Not found');
    return await sendFile(path.join(pub,rel),req,res);
  }catch(e){if(!res.headersSent)json({error:e.code==='ENOENT'?'File not found':e.message},e.status||(e.code==='ENOENT'?404:400));else res.destroy()}
});
const address='http://127.0.0.1:'+port;
function openApp(){if(process.platform==='win32')spawn('explorer.exe',[address],{detached:true,stdio:'ignore'}).unref()}
app.on('error',async e=>{
  if(e.code==='EADDRINUSE'&&process.argv.includes('--open')){
    try{const r=await fetch(address+'/api/projects');if(r.ok&&Array.isArray(await r.json())){openApp();return}}catch{}
  }
  console.error(e.message);process.exitCode=1;
});
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  app.listen(port,'127.0.0.1',()=>{console.log('Cutline MV Planner  '+address);if(process.argv.includes('--open'))openApp()});
}
