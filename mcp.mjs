import path from 'node:path';
import {readFile, mkdir, realpath, stat} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {cuts, occurrences, presets} from './public/model.js';

const versions=['2025-11-25','2025-06-18','2025-03-26'];
const projectId={type:'string',pattern:'^[a-f0-9-]{36}$'};
const text={type:'string',minLength:1};
const revision={type:'integer',minimum:0,description:'Revision returned by get_project or get_cut. Re-read on conflict.'};
const coordinate={type:'number',minimum:0,maximum:1};
function tool(name,description,properties,readOnlyHint=true){
  return {name,description,inputSchema:{type:'object',properties,required:Object.keys(properties),additionalProperties:false},
    annotations:{readOnlyHint,destructiveHint:false,openWorldHint:false}};
}
const catalog=[
  tool('list_projects','List local Cutline projects, their IDs and last edit times.',{}),
  tool('get_project','Get sequence settings, track names, shot IDs, placements and all feedback, including notes in gaps.',{projectId}),
  tool('get_cut','Read shared shot direction, assets, timed lyrics, curves, motion presets and feedback for each occurrence. Includes the delivery directory.',{projectId,shotId:text}),
  tool('read_reference_image','View an attached reference image by its zero-based index in shot.refs.',{projectId,shotId:text,index:{type:'integer',minimum:0}}),
  tool('update_cut_brief','Update the shared production direction for all occurrences of a shot.',{projectId,shotId:text,revision,brief:{type:'string'}},false),
  tool('add_feedback','Pin a note at an absolute sequence frame and normalized project canvas coordinates, measured from top left.',{projectId,revision,frame:{type:'integer',minimum:0},x:coordinate,y:coordinate,text},false),
  tool('set_feedback_status','Mark a feedback item resolved or reopen it.',{projectId,revision,noteId:text,done:{type:'boolean'}},false),
  tool('deliver_take','Import a local image or video from the deliveryDirectory returned by get_cut. Supply the filename only. Adds a version and selects it for every use of this shot.',{projectId,shotId:text,revision,filename:text},false)
];
function validateArgs(schema,args){
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Expected an arguments object');
  for(const key of Object.keys(args))if(!Object.hasOwn(schema.properties,key))throw Error('Unknown argument: '+key);
  for(const [key,s] of Object.entries(schema.properties)){
    const v=args[key];
    if(s.type==='integer'?!Number.isSafeInteger(v):typeof v!==s.type)throw Error('Invalid '+key);
    if(s.type==='string'&&((s.minLength&&!v.trim())||(s.pattern&&!new RegExp(s.pattern).test(v))))throw Error('Invalid '+key);
    if(s.minimum!==undefined&&v<s.minimum||s.maximum!==undefined&&v>s.maximum)throw Error('Out of range: '+key);
  }
}
function shotFor(plan,id){
  const shot=plan.shots.find(s=>s.id===id);
  if(!shot)throw Error('Unknown cut ID: '+id);
  return shot;
}
function noteFor(plan,id){
  const note=plan.notes.find(n=>n.id===id);
  if(!note)throw Error('Unknown feedback ID: '+id);
  return note;
}
const content=data=>({content:[{type:'text',text:JSON.stringify(data)}]});
async function invoke(name,a,service){
  if(name==='list_projects')return content(await service.list());
  const doc=await service.read(a.projectId),p=doc.plan;
  const base={projectId:doc.id,revision:doc.revision,title:p.title,fps:p.fps,duration:p.duration,width:p.width??1920,height:p.height??1080,guides:p.guides};
  if(name==='get_project')return content({...base,presets:{...presets,...p.presets},assets:p.assets??[],tracks:p.tracks,shots:p.shots.map(({id,name})=>({id,name})),placements:cuts(p),feedback:p.notes});
  const shot=a.shotId?shotFor(p,a.shotId):null,dir=service.dir(a.projectId);
  const deliveryDirectory=path.join(dir,'deliveries');
  const assetPath=asset=>path.join(asset.path.startsWith('demo/')?service.publicDir:dir,asset.path);
  if(name==='get_cut'){
    await mkdir(deliveryDirectory,{recursive:true});
    const intervals=occurrences(p,shot.id),assets=new Map();
    for(const asset of [...shot.refs.filter(r=>r.kind==='image'),...shot.takes,...intervals.flatMap(c=>c.feedback.flatMap(n=>(n.refs??[]).filter(r=>r.kind==='image'))),...intervals.flatMap(c=>c.tracks.map(t=>t.asset).filter(Boolean))])assets.set(asset.path,assetPath(asset));
    return content({...base,shot,occurrences:intervals,presets:{...presets,...p.presets},deliveryDirectory,assetFiles:Object.fromEntries(assets)});
  }
  if(name==='read_reference_image'){
    const ref=shot.refs[a.index];
    if(ref?.kind!=='image')throw Error('No reference image at that index');
    const file=assetPath(ref);
    if((await stat(file)).size>16*1024*1024)throw Error('Use the local assetFiles path for this image (over 16 MiB).');
    return {content:[{type:'image',data:(await readFile(file)).toString('base64'),mimeType:service.mime[path.extname(file).toLowerCase()]}]};
  }
  if(doc.revision!==a.revision)throw Error('Revision conflict. Read the cut again before updating.');
  let noteId;
  if(name==='deliver_take'){
    if(path.basename(a.filename)!==a.filename||/[<>:"/\\|?*\x00-\x1f]/.test(a.filename)||/[ .]$/.test(a.filename))throw Error('Use a filename from deliveryDirectory');
    const realDir=await realpath(deliveryDirectory),file=await realpath(path.join(realDir,a.filename));
    if(path.dirname(realDir)!==await realpath(dir)||path.dirname(file)!==realDir||!(await stat(file)).isFile())throw Error('Invalid delivery file');
    const kind=service.mime[path.extname(file).toLowerCase()]?.split('/')[0];
    if(!['video','image'].includes(kind))throw Error('Select an image or video');
    const asset=await service.ingest(dir,a.filename,createReadStream(file));
    try{
      const next=await service.update(doc.id,a.revision,plan=>{const s=shotFor(plan,shot.id);s.takes.push(asset);s.take=s.takes.length-1;return plan});
      return content({revision:next,shotId:shot.id,version:shot.takes.length+1,asset});
    }catch(e){await service.discard(dir,asset);throw e}
  }
  const next=await service.update(doc.id,a.revision,plan=>{
    if(name==='update_cut_brief')shotFor(plan,shot.id).brief=a.brief;
    if(name==='set_feedback_status')noteFor(plan,a.noteId).done=a.done;
    if(name==='add_feedback'){
      noteId=randomUUID();
      plan.notes.push({id:noteId,frame:a.frame,x:a.x,y:a.y,text:a.text.trim(),done:false,replies:[]});
    }
    return plan;
  });
  return content({revision:next,noteId:noteId??a.noteId,shotId:a.shotId});
}
export async function handleMcp(req,res,body,service){
  function send(status,value){
    res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store','Allow':'POST'});
    res.end(value===undefined?'':JSON.stringify(value));
  }
  const rpcError=(id,code,message,status=200)=>send(status,{jsonrpc:'2.0',id,error:{code,message}});
  if(req.method!=='POST')return send(405);
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers['content-type']??''))return send(415);
  const version=req.headers['mcp-protocol-version'];
  if(version&&!versions.includes(version))return rpcError(null,-32600,'Unsupported protocol version',400);
  let m;
  try{m=await body(req)}catch(e){return rpcError(null,-32700,e.message,400)}
  if(m?.jsonrpc!=='2.0'||Array.isArray(m)||m.id!==undefined&&typeof m.id!=='string'&&!Number.isSafeInteger(m.id))return rpcError(null,-32600,'Invalid Request',400);
  if(typeof m.method!=='string'){
    if(m.id!==undefined&&('result' in m||'error' in m))return send(202);
    return rpcError(m.id??null,-32600,'Invalid Request',400);
  }
  if(m.id===undefined)return send(202);
  let result;
  if(m.method==='initialize'){
    const requested=m.params?.protocolVersion;
    if(typeof requested!=='string')return rpcError(m.id,-32602,'Expected protocolVersion');
    result={protocolVersion:versions.includes(requested)?requested:versions[0],capabilities:{tools:{}},serverInfo:{name:'cutline',version:'1.0.0'},instructions:'List projects, get the project and cut, then use the current revision for each write. Frame ranges are half-open. Re-read after conflicts.'};
  }else if(m.method==='ping')result={};
  else if(m.method==='tools/list')result={tools:catalog};
  else if(m.method==='tools/call'){
    const t=catalog.find(t=>t.name===m.params?.name);
    if(!t)return rpcError(m.id,-32602,'Unknown tool');
    try{const args=m.params.arguments??{};validateArgs(t.inputSchema,args);result=await invoke(t.name,args,service)}
    catch(e){result={isError:true,content:[{type:'text',text:e.message}]}}
  }else return rpcError(m.id,-32601,'Method not found');
  send(200,{jsonrpc:'2.0',id:m.id,result});
}
