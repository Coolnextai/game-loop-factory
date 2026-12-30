import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {randomUUID} from 'node:crypto';
import {develop,labJobs,revisionSource} from '../scripts/lab-task.mjs';
import {demoOf,liveRoom,packId,readStage} from '../scripts/lab-live.mjs';

function temp(t){
  const dir=mkdtempSync(path.join(tmpdir(),'studio-live-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  return dir;
}

test('公开回放逐版对应原始可玩包、操作脚本和实拍，可单独取回追改',()=>{
  const root=new URL('../platform/lab/live/examples/',import.meta.url);
  const load=file=>JSON.parse(readFileSync(new URL(file,root),'utf8'));
  for(const {key,cover} of load('index.json')){
    const {events,startImage}=load(key+'/record.json');
    const stages=events.filter(e=>e.command==='stage');
    const images=new Set(events.filter(e=>e.command==='view').map(e=>e.screen));
    if(startImage)images.add(startImage);
    assert.ok(stages.length);
    if(cover)assert.equal(cover,stages.at(-1).cover);
    const seen=new Set();
    for(const [i,e] of stages.entries()){
      const ref='sample:'+key+':'+(i+1);
      assert.equal(e.step,i+1,ref);
      const {game}=revisionSource(ref);
      const pack={...game.pack};
      if(game.originHash){
        assert.equal(game.originHash,e.hash,ref);
        assert.equal(pack.compression,'gzip',ref);
        pack.js=gunzipSync(Buffer.from(pack.js,'base64')).toString('base64');
      }
      assert.equal(packId(pack),e.hash,ref);
      assert.ok(!seen.has(e.hash),ref);
      seen.add(e.hash);
      assert.deepEqual(demoOf(game.demo),e.demo,ref);
      if(e.cover){
        images.add(e.cover);
        assert.ok(e.note?.trim(),ref);
        for(const p of e.photos||[]){
          assert.ok(p.caption?.trim(),ref);
          images.add(p.image);
        }
      }
    }
    for(const name of images){
      assert.match(name,/^[\w-]{1,64}\.(?:jpg|png|webp)$/);
      const photo=readFileSync(new URL(key+'/'+name,root));
      assert.ok(photo.length>0,name);
      if(name.endsWith('.jpg')){
        assert.equal(photo.readUInt16BE(),0xffd8,name);
        assert.equal(photo.readUInt16BE(photo.length-2),0xffd9,name);
      }
    }
  }
});

test('可玩阶段独立保存，重复提交、取消和无效编号都不能改变旧版',t=>{
  const dir=temp(t),id=randomUUID(),controller=new AbortController(),log=[];
  mkdirSync(path.join(dir,id));
  const room=liveRoom(path.join(dir,id),(...args)=>log.push(args),controller.signal);
  const stage={pack:{js:'test'},title:'尝试',number:1};
  room.publish(stage);
  assert.throws(()=>room.publish(stage),/相同/);
  controller.abort();
  assert.throws(()=>room.publish({pack:{js:'more'}}));
  assert.deepEqual(readStage(dir,id,1),stage);
  assert.equal(readStage(dir,id,'../1'),null);
  assert.equal(readStage(dir,id,2),null);
  assert.equal(log.length,1);
  assert.equal(demoOf([{keys:['ControlLeft'],ms:50}]),undefined);
  assert.equal(demoOf([{keys:['KeyA'],ms:500},{keys:[],ms:15000}]),undefined);
  assert.throws(()=>revisionSource('sample:../bad:1'),/没有找到/);
});

test('同一次开发接受反馈、还原之前的阶段，收尾失败也能从前一步接着改',async t=>{
  const site=temp(t),directory=temp(t);
  mkdirSync(path.join(site,'act/levels'),{recursive:true});
  writeFileSync(path.join(site,'act/levels/plain.json'),'{"name":"plain"}');
  writeFileSync(path.join(site,'act/build.json'),'{"commit":"old"}');
  const command=randomUUID(),events=[];
  let id,second,turn=0;
  const lab=labJobs({site,directory,run:opts=>{
    if(second){
      assert.equal(opts.source.game.files['game.js'].body,'1');
      return Promise.reject(Error('停止'));
    }
    return develop({...opts,
      sessionFactory:({lab:tools})=>({close(){},async ask(){
        if(!turn++)return '{"title":"试改","design":"自己决定","steps":["一","二"]}';
        const preview=()=>tools.call('workbox_preview',{title:'阶段',check:'ok',how:'试一下'});
        assert.equal((await preview()).success,true);
        assert.ok(lab.stage(id,1));
        for(let i=0;i<2;i++)lab.feedback(id,command,'保留刚才的改变','阶段');
        const res=await tools.call('workbox_exec',{command:'ls'});
        assert.match(res.contentItems.at(-1).text,/保留刚才的改变/);
        assert.equal((await preview()).success,true);
        return '交付';
      }}),
      boxFactory:async()=>({
        execute:async()=>({code:0,text:'ok'}),close(){},
        async preview(check,keep){
          assert.ok(keep);
          const body=String(events.push(check));
          return {pack:{js:body},files:{'game.js':{body}},delta:[],number:events.length};
        },finish(){throw Error('收尾失败');}
      })
    });
  }});
  id=lab.create('逐步改','project:plain',false,false,false,true);
  await new Promise(r=>setImmediate(r));
  const result=lab.get(id);
  assert.equal(result.state,'failed');
  assert.equal(result.events.filter(e=>e.command==='feedback').length,1);
  assert.equal(result.events.filter(e=>e.command==='feedback/sent').length,1);
  assert.equal(lab.stage(id,2).pack.js,'2');
  assert.equal(lab.liveList()[0].running,false);
  assert.throws(()=>lab.feedback(id,randomUUID(),'再来','测试'),/结束/);
  second=lab.create('接着做','step:'+id+':1',false,false,false,true);
  await new Promise(r=>setImmediate(r));
  assert.equal(lab.get(second).events.at(-1).detail,'停止');
  assert.equal(lab.stage(id,1).pack.js,'1');
});
