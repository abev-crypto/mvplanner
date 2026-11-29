import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,copyFile,stat,readFile} from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';

test('MCP discovery, references, review round trip, optimistic writes and delivery',async()=>{
  const dir=await mkdtemp(path.join(tmpdir(),'cutline-mcp-'));
  process.env.MVPLANNER_DATA=dir;process.env.PORT='47831';
  const {app}=await import('../server.mjs');
  const pipe=process.platform==='win32'?'\\\\.\\pipe\\cutline-'+randomUUID():path.join(dir,'tests.sock');
  await new Promise(resolve=>app.listen(pipe,resolve));
  async function request(route,data,custom={},method='POST'){
    return new Promise((resolve,reject)=>{
      const r=http.request({socketPath:pipe,path:route,method,headers:{host:'127.0.0.1:47831','content-type':'application/json',accept:'application/json, text/event-stream',...custom}},res=>{
        const chunks=[];res.on('data',b=>chunks.push(b));res.on('end',()=>{const s=Buffer.concat(chunks).toString();resolve({status:res.statusCode,data:s?JSON.parse(s):null})});
      });r.on('error',reject);r.end(data?JSON.stringify(data):undefined);
    });
  }
  let id=0;
  const rpc=(method,params)=>request('/mcp',{jsonrpc:'2.0',id:++id,method,params});
  const call=async(name,args)=>(await rpc('tools/call',{name,arguments:args})).data.result;
  const value=r=>{assert.ok(!r.isError,r.content[0].text);return JSON.parse(r.content[0].text)};
  try{
    const init=await rpc('initialize',{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'client',version:'1'}});
    assert.equal(init.data.result.protocolVersion,'2025-11-25');
    assert.equal((await request('/mcp',{jsonrpc:'2.0',method:'notifications/initialized'})).status,202);
    assert.equal((await rpc('tools/list',{})).data.result.tools.length,8);
    assert.equal((await request('/mcp',{jsonrpc:'2.0',id:9,method:'ping'},{origin:'https://external.test'})).status,403);
    assert.equal((await request('/mcp',null,{},'GET')).status,405);
    const origin={origin:'http://127.0.0.1:47831'};
    const created=await request('/api/projects',{demo:true},origin),projectId=created.data.id;
    assert.equal(value(await call('list_projects',{}))[0].id,projectId);
    const project=value(await call('get_project',{projectId}));assert.equal(project.placements.length,5);
    const args={projectId,shotId:'C001'};
    const cut=value(await call('get_cut',args));assert.equal(cut.occurrences.length,2);
    const image=(await call('read_reference_image',{...args,index:0})).content[0];
    assert.equal(image.mimeType,'image/jpeg');assert.equal(Buffer.from(image.data,'base64')[0],255);
    const updated=value(await call('update_cut_brief',{...args,revision:0,brief:'Keep the rim light.'}));assert.equal(updated.revision,1);
    const note=value(await call('add_feedback',{projectId,revision:1,frame:12,x:.2,y:.7,text:'Dim this edge'}));
    const reply={projectId,revision:note.revision,noteId:note.noteId,done:true};
    assert.equal(value(await call('set_feedback_status',reply)).revision,3);
    assert.equal((await call('set_feedback_status',reply)).isError,true);
    await copyFile(cut.assetFiles['demo/scene-1.jpg'],path.join(cut.deliveryDirectory,'new-take.jpg'));
    assert.equal((await call('deliver_take',{...args,revision:3,filename:'../project.json'})).isError,true);
    const take=value(await call('deliver_take',{...args,revision:3,filename:'new-take.jpg'}));
    assert.equal(take.version,1);assert.equal(take.revision,4);
    const stored=(await request('/api/projects/'+projectId,null,{},'GET')).data;
    assert.equal(stored.plan.shots[0].take,0);assert.equal(stored.plan.notes[0].done,true);
    assert.equal(stored.plan.shots[0].brief,'Keep the rim light.');
    assert.ok((await stat(path.join(dir,projectId,take.asset.path))).isFile());
    const tampered=structuredClone(stored.plan);tampered.notes[0].done=false;
    assert.equal((await request('/api/projects/'+projectId,{revision:4,plan:tampered},origin,'PUT')).status,400);
    const conflict=await request('/api/projects/'+projectId,{revision:0,plan:created.data.plan},origin,'PUT');
    assert.equal(conflict.status,409);
    assert.equal((await request('/api/projects/'+projectId,null,{'if-none-match':'"4"'},'GET')).status,304);
    assert.equal(JSON.parse(await readFile(path.join(dir,projectId,'project.json'))).revision,4);
  }finally{await new Promise(resolve=>app.close(resolve));await rm(dir,{recursive:true,force:true})}
});
