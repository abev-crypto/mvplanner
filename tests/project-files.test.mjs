import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {tmpdir} from 'node:os';
import {randomUUID} from 'node:crypto';
import {mkdtemp,mkdir,writeFile,readFile,rename,rm} from 'node:fs/promises';
import {projectFiles} from '../project-files.mjs';
import {blank} from '../public/model.js';

test('open legacy project, save media with a named copy, reopen after restart and relocate it',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'cutline-files-'));
  try{
    const store=path.join(root,'projects'),id=randomUUID(),original=path.join(store,id);
    await mkdir(path.join(original,'media'),{recursive:true});
    const plan=blank('保存テスト');
    delete plan.width;delete plan.height;
    plan.assets=[{kind:'image',path:'media/reference.png',name:'unused reference'}];
    const doc={id,plan,revision:2,updated:new Date().toISOString()},json=JSON.stringify(doc);
    await writeFile(path.join(original,'project.json'),json);
    await writeFile(path.join(original,'media','reference.png'),'reference bytes');
    const files=await projectFiles(store),legacy=await files.open(path.join(original,'project.json'));
    assert.equal(legacy.id,id);assert.equal(legacy.plan.width,1920);
    const named=path.join(root,'絵コンテ.cutline'),copy=await files.copy(legacy,named);
    assert.notEqual(copy.id,id);assert.equal(files.file(copy.id),named);
    assert.equal(await readFile(path.join(files.dir(copy.id),'media/reference.png'),'utf8'),'reference bytes');
    assert.equal(await readFile(path.join(original,'project.json'),'utf8'),json);
    const restarted=await projectFiles(store);
    assert.equal((await restarted.open(named)).id,copy.id);
    await assert.rejects(()=>restarted.copy(legacy,named));
    const moved=path.join(root,'移動.cutline');
    await rename(named,moved);await rename(named+'.assets',moved+'.assets');
    assert.equal((await restarted.open(moved)).id,copy.id);assert.equal(restarted.file(copy.id),moved);
  }finally{await rm(root,{recursive:true,force:true})}
});
