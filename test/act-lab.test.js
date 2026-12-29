import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,rmSync,writeFileSync,mkdirSync,copyFileSync} from 'node:fs';
import {build} from 'esbuild';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import path from 'node:path';
import http from 'node:http';
import {once} from 'node:events';
import {desktopServer} from '../scripts/desktop.mjs';
import {changes,limits,dependencyReport} from '../scripts/lab-box.mjs';
import {develop,labJobs,emptyBrief,revisionSource} from '../scripts/lab-task.mjs';
import {requestFields} from '../scripts/motion-service.mjs';
import {playDocument} from '../scripts/lab-image/player.mjs';
import {directory,listing,search} from '../scripts/lab-image/find.mjs';
import {project} from '../scripts/lab-image/project.mjs';
import {examples} from '../scripts/lab-image/examples.mjs';
import {inputs,fingerprint} from '../scripts/lab-usage.mjs';
import {labAssets} from '../scripts/lab-assets.mjs';

test('对照页连续发布时，脚本、静态依赖或样式变化都会更新对应入口',()=>{
  const read=name=>readFileSync(new URL('../platform/lab/'+name,import.meta.url),'utf8');
  const source={html:read('index.html'),app:read('app.js'),trace:read('trace.js'),style:read('style.css'),
    player:readFileSync(new URL('../scripts/lab-image/player.mjs',import.meta.url),'utf8')};
  const first=labAssets(source);
  assert.deepEqual(labAssets(source),first);
  for(const name of ['app','trace','player','style']){
    const result=labAssets({...source,[name]:source[name]+'\n'});
    const entry=name==='style'?'style.css':'app.js';
    const version=page=>page.split('./'+entry+'?v=')[1]?.split('"')[0];
    assert.ok(version(first.page));
    assert.notEqual(version(result.page),version(first.page));
  }
});

test('操作对照只接受普通输入，对照包变化时可检出',()=>{
  const steps=[['button','开始'],['move',[300,150]],['click',[300,150]],['down','w'],['wait',250],['up','w'],['press','Space']];
  assert.equal(inputs(steps),steps);
  for(const bad of [[],[['wait',0]],[['wait',90000]],[['evaluate','x']],[[17,'x']],[['click',[0]]],[['down',{}]]]){
    assert.throws(()=>inputs(bad));
  }
  assert.notEqual(fingerprint({js:'a',css:'b'}),fingerprint({js:'a',css:'c'}));
});

test('动作生成只收描述、时长和种子，独立构思后可选，结果留在隔离副本',async()=>{
  const args={prompt:'Turn to look behind you.',duration:2,seed:0};
  assert.deepEqual(requestFields(args),args);
  for(const bad of [{ssh:'guest'},{keyFile:'/tmp/file'},{endpoint:'file:'},{duration:60},{seed:-1},{prompt:''}])
    assert.throws(()=>requestFields({...args,...bad}));
  let n=0;
  await develop({emit(){},signal:new AbortController().signal,
    boxFactory:async()=>({async motion(input){n++;assert.deepEqual(input,args);return {file:'motion.json'};},async finish(){return {};},close(){}}),
    sessionFactory:({lab})=>({close(){},async ask(){
      assert.ok(lab.tools.some(t=>t.name==='workbox_motion'));
      const r=await lab.call('workbox_motion',args);
      if(!n){assert.equal(r.success,false);return '{"title":"test","design":"test"}';}
      assert.equal(JSON.parse(r.contentItems[0].text).file,'motion.json');
      return 'done';
    }})
  });
  assert.equal(n,1);
});
import {outputWarning,eventTab,authorOutput,projectMatches,runOrigin,briefLabel,revisionGroup} from '../platform/lab/trace.js';
import {roundEffort,revisionAt} from '../scripts/lab-effort.mjs';
import {riding} from '../scripts/probes/edits/direction.mjs';
import {createHash} from 'node:crypto';
import {DESKTOP} from '../src/act/desktop.js';

test('同一作品的单次对照与连续修改分开，原生编辑保留在命令记录',()=>{
  const original={key:'a',groups:[{key:'chain'}]};
  const old={key:'b',variantOf:'a'},copy={key:'c',variantOf:'a',series:'chain'};
  const list=[original,old,copy,{key:'d',variantOf:'z',series:'chain'}];
  assert.deepEqual(revisionGroup(list,original).copies,[old]);
  assert.deepEqual(revisionGroup(list,original,'chain').copies,[copy]);
  assert.throws(()=>revisionGroup(list,original,'missing'));
  assert.match(runOrigin([{command:'original'},{command:'native'}]),/直接开发/);
  for(const kind of ['fileChange','patch'])assert.equal(eventTab(kind),'cmd');
});

test('连续修改同轮同愿望，每次都能由本路上一稿及逐次差异还原交付源码',()=>{
  const read=key=>JSON.parse(readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url)));
  const list=read('index');
  for(const source of list)for(const group of source.groups||[]){
    const {copies}=revisionGroup(list,source,group.key);
    const lanes=new Set(copies.map(c=>c.lane)),parents=new Map();
    assert.ok(lanes.size>=2);
    for(const round of [...new Set(copies.map(c=>c.round))].sort((a,b)=>a-b)){
      const versions=copies.filter(c=>c.round===round);
      assert.equal(versions.length,lanes.size);
      assert.deepEqual(new Set(versions.map(c=>c.lane)),lanes);
      assert.equal(new Set(versions.map(c=>c.run.brief)).size,1);
      for(const item of versions){
        assert.equal(item.parent,parents.get(item.lane)??source.key);
        const parent=read(item.parent).game,trace=read(item.key),{game,events}=trace;
        assert.equal(game.parent.base,parent.base);
        assert.deepEqual(roundEffort(trace,parent),item.run);
        assert.ok(events.some(e=>e.command==='prompt'&&e.detail.includes(game.brief)));
        if(item.replay){
          const edit=events.find(e=>e.command==='diff'&&e.number===item.replay.number);
          assert.equal(edit.ms,item.replay.ms);
          assert.ok(edit.ms>=item.run.firstMs&&edit.ms<=item.run.lastMs);
        }
        const last=events.findLast(e=>e.command==='diff');
        const hashes=g=>Object.fromEntries(Object.entries(g.files).map(([file,data])=>[file,data.hash]));
        assert.deepEqual(hashes(revisionAt(parent,events,last.number,game.base)),hashes(game));
        parents.set(item.lane,item.key);
      }
    }
  }
});

test('实测轨迹对应发布包，重开后采样点落在各自的线上，方向按点序核算',()=>{
  const read=file=>JSON.parse(readFileSync(new URL('../platform/lab/'+file+'.json',import.meta.url)));
  const list=read('works/index');
  for(const source of list)for(const group of source.groups||[]){
    if(!group.trails)continue;
    const {rounds,trials}=read(group.trails);
    const {copies}=revisionGroup(list,source,group.key);
    assert.ok(rounds.length>0);
    assert.equal(rounds.length,new Set(copies.map(c=>c.round)).size);
    assert.equal(rounds.length,group.results.length);
    for(const [i,round] of rounds.entries()){
      const keys=copies.filter(c=>c.round===i+1).map(c=>c.key);
      assert.ok(keys.length>=2);
      assert.deepEqual(round.keys,[source.key,...keys]);
      for(const result of group.results[i])assert.deepEqual(Object.keys(result.values),keys);
    }
    assert.deepEqual(new Set(rounds.flatMap(r=>r.keys)),new Set(Object.keys(trials)));
    const frames=trials[source.key].paths[0].samples.length;
    for(const [key,trial] of Object.entries(trials)){
      const {game}=read('works/'+key);
      assert.equal(createHash('sha256').update(JSON.stringify(game.pack)).digest('hex'),trial.hash);
      assert.equal(trial.paths.length,2);
      for(const {line,samples,signedDistance} of trial.paths){
        assert.equal(samples.length,frames);
        const check=riding(line,samples);
        assert.equal(check.delta,signedDistance);
        assert.equal(check.maxError,0);
      }
    }
  }
});

test('同名作品的来源按实际继承内容显示，未核对的分支不推断',()=>{
  const note=(...keys)=>runOrigin(keys.map(command=>({command,title:'同名'})));
  const fork=['snapshot','comparison','design/request','thread/fork'];
  assert.equal(note('start','design'),'');
  assert.equal(note(...fork),'');
  assert.match(note('snapshot','thread/start'),/独立构思/);
  assert.match(note(...fork,'fork/verified'),/沿用构思，未继承作品代码/);
  assert.match(note(...fork,'location','fork/verified'),/路径说明有变动/);
  assert.match(note('original','snapshot','thread/start'),/^追改/);
  assert.match(note('original','extension','thread/fork','fork/verified'),/^续做.*源码.*会话/);
});

test('同一标题下原构思、沿用构思和修改方案各自标明来源，开发输入与构思分开',()=>{
  const labels=(...keys)=>{
    const events=keys.map(command=>({command,title:'同名'}));
    return events.map((e,i)=>briefLabel(e.command,events.slice(0,i+1))).filter(Boolean);
  };
  const dev='本次发给 Codex · 开发要求与工程说明';
  assert.deepEqual(labels('start','prompt','thread/start','design','prompt'),
    ['本次发给 Codex · 创作要求','作者交回的构思',dev]);
  assert.deepEqual(labels('comparison','design/request','design','prompt','thread/fork','fork/verified'),
    ['沿用的首轮输入','沿用的原构思',dev]);
  assert.deepEqual(labels('original','prompt','design','prompt','reject','prompt'),
    ['本次发给 Codex · 修改要求','作者的修改方案',dev,'本次发给 Codex · 修复要求']);
});

test('创作记录区分继承的输入、实际命令与输出中途报错',()=>{
  assert.equal(eventTab('design/request'),'prompt');
  assert.equal(eventTab('prompt'),'prompt');
  assert.equal(eventTab('design'),'all');
  assert.equal(eventTab('exec'),'cmd');
  assert.equal(eventTab('diff'),'code');
  assert.equal(eventTab('view'),'view');
  assert.match(outputWarning('errors 0\npage.evaluate: ReferenceError: uninitialized\nerrors 0'),/ReferenceError/);
  assert.match(outputWarning('AssertionError [ERR_ASSERTION]'),/AssertionError/);
  assert.match(outputWarning('Timeout 5000ms exceeded.'),/Timeout/);
  assert.match(outputWarning('{"canvas":1}\n✘ [ERROR] Expected "}" but found "×"'),/ERROR/);
  assert.match(outputWarning("ERR IndexSizeError: Failed to execute 'ellipse'"),/IndexSizeError/);
  assert.equal(outputWarning('const x = "ERR IndexSizeError: text"'),undefined);
  assert.equal(outputWarning('console.warn("[ERROR] sample")'),undefined);
  assert.equal(outputWarning("throw new TypeError('bad')\nerrors 0"),undefined);
});

test('创作记录只匹配实际回传的工程清单行，作者、工具、长输出和代码差异互不混算',()=>{
  const imports={'#act/a':'./a.js','#act/b':'./b.js','#act/*.js':'./src/act/*.js'};
  const api={a:'a(x) → x',b:'b() → []'},detail=JSON.stringify({imports,api},null,2);
  const partial=detail.split('\n').slice(0,3).join('\n');
  const clipped='1'.repeat(12000)+detail+'2'.repeat(6000);
  const run=(number,detail)=>({command:'exit',by:'Codex',number,detail});
  assert.equal(projectMatches([]),null);
  assert.equal(projectMatches([{command:'project',detail:'bad'}]),null);
  const rows=[{command:'project',detail},{command:'exec',by:'Codex',number:1,detail},
    {command:'diff',detail},{...run(2,detail),by:'工坊'},run(3,partial),run(4,clipped),
    run(5,'import {a} from "#act/a"'),run(6,detail)];
  assert.equal(authorOutput('z'.repeat(18000)).length,18000);
  assert.equal(authorOutput(clipped),'1'.repeat(12000)+'\n…输出较长，可分段查看…\n'+'2'.repeat(6000));
  assert.deepEqual(projectMatches(rows),{names:2,docs:2,matches:[
    {number:3,paths:['#act/a'],docs:[]},{number:6,paths:['#act/a','#act/b'],docs:['a','b']},
  ]});
});

test('预览只由当次入口构建，失败后不残留旧页面，修复后从新源码重建',t=>{
  const cwd=mkdtempSync(path.join(tmpdir(),'glf-preview-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const entry=path.join(cwd,'game.js'),page=path.join(cwd,'play.html');
  const run=()=>spawnSync(process.execPath,[path.resolve('scripts/lab-image/build.mjs')],{cwd,encoding:'utf8'});
  writeFileSync(entry,'document.body.textContent="first"');
  assert.equal(run().status,0);
  const first=readFileSync(page,'utf8');
  writeFileSync(entry,'const broken={a:×}');
  const failed=run();
  assert.notEqual(failed.status,0);
  assert.match(outputWarning(failed.stderr),/ERROR/);
  assert.throws(()=>readFileSync(page,'utf8'),{code:'ENOENT'});
  writeFileSync(entry,'document.body.textContent="second"');
  assert.equal(run().status,0);
  assert.notEqual(readFileSync(page,'utf8'),first);
});

test('作者短看目录就能辨认有用例的接口，原有全表和按路径筛选仍可用',async()=>{
  const rows=await directory(),lines=listing(rows),first=lines.slice(0,70);
  const pkg=project(rows);
  assert.match(pkg.playtest,/\/kit\/playtest\.mjs --help/);
  assert.ok(Object.keys(examples).length);
  for(const [id,guide] of Object.entries(examples)){
    const hit=first.find(l=>l.startsWith(id+'  '));
    assert.ok(hit?.includes(guide.title)&&hit.includes(guide.limits.split('。',1)[0]),id);
    const [file,name]=id.split('#');
    assert.equal(pkg.imports['#act/'+name],'./src/act/'+file,id);
    assert.ok(guide.signature.startsWith(name+'(')&&guide.signature.includes(' → '),id);
    assert.equal(pkg.api[name],guide.signature+' · '+guide.title,id);
  }
  const raw=rows.map(r=>[r.file.slice('src/act/'.length),r.node?'[Node]':'',r.error||r.names.join(' ')].join(' '));
  assert.deepEqual(lines.slice(-rows.length),raw);
  const path='storage.js';
  assert.deepEqual(listing(rows,path).slice(1),raw.filter(s=>s.split(' ')[0].includes(path)));
});

test('工程清单短读时先拿到真实调用方式，命令记录不把说明当成导入路径',async()=>{
  const pkg=project(await directory()),detail=JSON.stringify(pkg,null,2);
  const preview=detail.split('\n').slice(0,10).join('\n');
  assert.ok(preview.includes("from '#act/X'")&&preview.includes('/kit/find.mjs show X'));
  assert.ok(preview.includes('/kit/playtest.mjs'));
  const seen=projectMatches([{command:'project',detail},
    {command:'exit',by:'Codex',number:1,detail:preview},
    {command:'exit',by:'Codex',number:2,detail}]);
  const [short,all]=seen.matches;
  assert.ok(short.docs.length>0);
  assert.deepEqual(short.paths,[]);
  assert.deepEqual(all.docs,Object.keys(pkg.api));
  assert.deepEqual(all.paths,all.docs.map(name=>'#act/'+name));
});

test('目录随当前副本更新，未配用例、同名、损坏和仅服务器模块不会冒充有用例的入口',()=>{
  const row=(file,names,flags={})=>({file:'src/act/'+file,names,...flags});
  const rows=[row('fresh.js',['custom','jsonSlot']),row('storage.js',['renamed']),
    row('bag.js',['createBag'],{error:'syntax'}),row('actions.js',['createPress'],{node:true})];
  const text=listing(rows).join('\n');
  assert.doesNotMatch(text,/#|独立行为用例/);
  assert.match(text,/fresh\.js  custom jsonSlot/);
  assert.match(text,/storage\.js  renamed/);
  assert.match(text,/bag\.js  syntax/);
  assert.match(text,/actions\.js \[Node\] createPress/);
  assert.deepEqual(project(rows).imports,{'#act/*.js':'./src/act/*.js'});
  assert.deepEqual(project(rows).api,{});
  const dup=row('storage.js',['jsonSlot']);
  assert.deepEqual(project([dup,dup]).api,{});
});

test('二维轮廓可以接收映射后的坐标、凹形和自交线，相邻区域的公共边只命中一侧',async()=>{
  const {pointInPolygon:hit}=await import('../src/act/polygon.js');
  const {mapPointer}=await import('../src/act/physics-view.js');
  const shape=[[0,0],[6,0],[6,2],[2,2],[2,6],[0,6]];
  const click=(x,y)=>mapPointer({left:10,top:20,width:60,height:60},[6,6],x,y);
  assert.ok(hit(shape,click(20,60)));
  assert.ok(!hit(shape,click(50,60))); // inside its box but outside the outline
  assert.ok(!hit(shape,click(1,0)));
  const points=shape.map(([x,y])=>({x,y})).reverse();
  assert.ok(hit([...points,points[0]],{x:5,y:1}));
  assert.ok(!hit(points,4,4));
  const right=[[2,2],[6,2],[6,6],[2,6]];
  assert.deepEqual([hit(shape,2,4),hit(right,2,4)],[false,true]);
  assert.ok(!hit([...shape,...shape],1,1)); // even-odd, twice around
  assert.ok(hit([[0,0],[4,4],[0,4],[4,0]],2,1));
  for(const bad of [[],[[0,0],[1,1]],[[0,0],null,[3,3]],[[0,0],[1,NaN],[3,3]]])assert.equal(hit(bad,1,1),false);
  const pkg=project(await directory());
  assert.equal(pkg.imports['#act/pointInPolygon'],'./src/act/polygon.js');
});

test('可独立使用固定种子做区间采样，混合调用保持原有布景序列',async()=>{
  const {seededRange}=await import('../src/act/random.js');
  const next=seededRange(7),again=seededRange(7);
  // Freeze the existing scenery sequence, including an equal interval consuming a draw.
  for(const [i,[lo,hi]] of [[30,302],[-32,16],[0,1],[.5,1.6],[5,5],[-13,-3]].entries()){
    const u=[1025555898,3923423697,2630631676,3981355051,211918734,3675562389][i]/4294967296;
    assert.equal(again(),u);
    assert.equal(i===2?next():next(lo,hi),lo+(hi-lo)*u);
  }
  assert.equal(seededRange(19)(-1,-67),-1-66*seededRange(19)());
  const pkg=project(await directory());
  assert.equal(pkg.imports['#act/seededRange'],'./src/act/random.js');
  assert.match(pkg.api.seededRange,/区间/);
  const result=await build({entryPoints:['src/act/random.js'],bundle:true,format:'esm',platform:'browser',metafile:true,write:false});
  assert.deepEqual(Object.keys(result.metafile.inputs),['src/act/random.js']);
});

test('空工程只暴露可选导入，不自动加载。按名称和原路径构建结果相同',async t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'glf-project-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  // Use the real package resolution rules, not a mock for aliases.
  mkdirSync(path.join(dir,'src/act'),{recursive:true});
  copyFileSync('src/act/storage.js',path.join(dir,'src/act/storage.js'));
  const rows=[{file:'src/act/storage.js',names:['jsonSlot']}];
  writeFileSync(path.join(dir,'package.json'),JSON.stringify(project(rows)));
  const compile=async contents=>{
    const result=await build({absWorkingDir:dir,stdin:{contents,resolveDir:dir},bundle:true,format:'esm',
      write:false,platform:'browser',metafile:true});
    return {js:result.outputFiles[0].text,files:Object.keys(result.metafile.inputs)};
  };
  assert.deepEqual((await compile('export const x=1')).files,['<stdin>']);
  const from=p=>compile("import {jsonSlot} from '"+p+"';console.log(jsonSlot)");
  const direct=await from('./src/act/storage.js');
  assert.ok(direct.files.some(f=>f.endsWith('src/act/storage.js')));
  assert.deepEqual(await from('#act/jsonSlot'),direct);
  assert.deepEqual(await from('#act/storage.js'),direct);
});

test('隔离开发只收本机愿望，不接收命令、工具路径或配对网页的开发请求',async t=>{
  const seen=[];
  const server=desktopServer('/unused',{lab:{create:(w,ref,review,screen,ranked)=>{seen.push(ref?[w,ref]:review?[w,review,screen,ranked].filter(x=>x!==undefined):w);return 'ok';},close(){},list(){return []}}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const send=(body,origin=DESKTOP,token='local')=>new Promise((resolve,reject)=>{
    const req=http.request({host:'127.0.0.1',port:server.address().port,path:'/lab/api/start',method:'POST',
      headers:{origin,host:new URL(DESKTOP).host,'x-glf-desktop':token,'content-type':'application/json'}},r=>{
      r.resume();resolve(r.statusCode);
    });req.on('error',reject);req.end(JSON.stringify(body));
  });
  for(const origin of ['null','https://coolnextai.github.io','https://other.example'])assert.equal(await send({wish:''},origin),403);
  assert.equal(await send({wish:''},DESKTOP,''),403);
  for(const body of [{cmd:'id'},{wish:'',command:'id'},{wish:'',image:'untrusted'},{wish:[]}])assert.equal(await send(body),400);
  assert.equal(await send({wish:''}),202);
  for(const from of ['../x','run:invalid','work:../bad',{},false]){
    assert.equal(await send({wish:'修改',from}),400);
  }
  assert.equal(await send({wish:'',from:'work:example'}),400);
  assert.equal(await send({wish:'修改',from:'work:example',base:'arbitrary'}),400);
  assert.equal(await send({wish:'修改',from:'work:example'}),202);
  assert.equal(await send({wish:'',review:true}),202);
  assert.equal(await send({wish:'',review:true,screen:true}),202);
  assert.equal(await send({wish:'',review:true,screen:true,ranked:true}),202);
  assert.equal(await send({wish:'',review:true,ranked:true}),202);
  assert.equal(await send({wish:'',ranked:true}),400);
  assert.equal(await send({wish:'',review:true,screen:true,ranked:'true'}),400);
  assert.equal(await send({wish:'',screen:true}),400);
  assert.equal(await send({wish:'',review:true,screen:'true'}),400);
  assert.equal(await send({wish:'',review:'true'}),400);
  assert.equal(await send({wish:'修改',from:'work:example',review:true}),400);
  assert.equal(await send({wish:'',review:true},'https://other.example'),403);
  assert.deepEqual(seen,['',['修改','work:example'],['',true],['',true,true],['',true,true,true],['',true,true]]);
});

test('不指定玩法，构思前无法运行工具，执行失败、修复和检查保留同一份副本',async()=>{
  const prompts=[],calls=[],events=[];
  let built=0,closed=0;
  const result=await develop({emit:(...a)=>events.push(a),signal:new AbortController().signal,
    boxFactory:async()=>({
      close(){closed++},
      async execute(command){calls.push(command);return {code:calls.length===1?7:0,text:'result'};},
      async finish(){if(!built++)throw Error('startup error');return {pack:{js:'YQ==',css:''}}}
    }),
    sessionFactory:({lab})=>({close(){closed++;},async ask(messages){
      prompts.push(messages[0].content);
      const r=await lab.call('workbox_exec',{command:'test '+prompts.length});
      if(prompts.length===1){assert.equal(r.success,false);return JSON.stringify({title:'测试',design:'自行决定'});}
      assert.match(r.contentItems[0].text,/^exit /);
      return r.success?'complete':'retry';
    }})
  });
  assert.equal(emptyBrief,'从零创作一款全新的原创游戏。请做一部内容充实、值得长时间投入的完整作品，不做小游戏。所有创意由你决定。');
  assert.equal(prompts[0],emptyBrief+'\n先独立完成构思。这一轮不用工具，只返回一个 JSON 对象，title 写游戏名，design 写你的完整构思。');
  assert.doesNotMatch(prompts.join(' '),/纸船|物体|连锁|塔防|回合|关卡|战斗|碰撞|经营|物理/);
  assert.doesNotMatch(prompts[0],/find\.mjs|底座|检索|复用/);
  assert.match(prompts[1],/node \/kit\/find\.mjs search/);
  assert.doesNotMatch(prompts[0],/package\.json/);
  assert.match(prompts[1],/可选模块.*\/work\/package\.json.*已装依赖.*\/kit\/package\.json/);
  for(const id of Object.keys(examples))assert.equal(prompts[1].includes(id.split('#')[1]+'('),false,id);
  assert.match(prompts[1],/完全跳过/);
  assert.match(prompts[2],/startup error/);
  assert.deepEqual(calls,['test 2','test 3']);
  assert.equal(events.filter(([name])=>name==='reject').length,1);
  assert.equal(result.report,'complete');assert.equal(closed,2);
});

test('记录只读快照的新增、修改和删除，路径和文件内容不进入宿主命令',()=>{
  const entry=body=>({body,hash:body,size:body.length});
  const k='a (b)/file = 1.js';
  const delta=changes({[k]:entry('before\n'),gone:entry('now')},{[k]:entry('after\n'),added:entry('new')});
  assert.deepEqual(delta.map(x=>x.op),['修改','删除','新增']);
  assert.match(delta[0].patch,/-before\n\+after/);
  assert.match(delta[2].patch,/^\+new/);
  for(const flag of ['--network=none','--cap-drop=ALL','--read-only','--user=1000:1000'])assert.ok(limits.includes(flag));
  assert.ok(!limits.some(x=>x.startsWith('--mount')||x.startsWith('-v')));
  const html=playDocument({js:'YWJj',css:''},{state:'</script><script>ignored'});
  assert.equal(html.match(/<script>/g).length,1);assert.match(html,/default-src 'none'/);
  const view=readFileSync(new URL('../platform/lab/app.js',import.meta.url),'utf8');
  assert.match(view,/setAttribute\('sandbox','allow-scripts'\)/);
  assert.ok(!view.includes('allow-same-origin'));
});

test('取消后停止工作并保留已完成的命令，下次启动能查看历史',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'glf-runs-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const jobs=labJobs({directory,run:async({emit,signal})=>{
    emit('exec','test');await once(signal,'abort');throw Error('stopped');
  }});
  const id=jobs.create('');await new Promise(r=>setImmediate(r));
  assert.throws(()=>jobs.create(''),/正在进行/);
  assert.equal(jobs.get('../bad'),null);
  assert.equal(jobs.get(id,1).events[0].command,'exec');
  jobs.cancel(id);await new Promise(r=>setImmediate(r));
  const reload=labJobs({directory});
  assert.equal(reload.get(id).state,'failed');
  assert.equal(reload.get(id).events.at(-1).command,'failed');
  assert.equal(reload.get(id,0,true),null);
});

test('截图按实际返回内容留在本机，改写同一路径不覆盖旧图，不允许跨站或任意文件读取',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'glf-views-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  const data='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
  const jobs=labJobs({directory,run:async({emit})=>{
    for(const imageUrl of ['data:image/png;base64,'+data,'data:image/jpeg;base64,/9j/2Q==','data:text/html;base64,QQ=='])
      emit('view','/tmp/preview.png',{imageUrl});
    return {title:'完成'};
  }});
  const id=jobs.create('');await new Promise(r=>setImmediate(r));
  const lab=labJobs({directory});
  const [a,b,c]=lab.get(id).events.filter(e=>e.command==='view');
  assert.notEqual(a.screen,b.screen);
  assert.equal(lab.screen(id,a.screen).toString('base64'),data);
  assert.equal(lab.screen(id,b.screen).toString('base64'),'/9j/2Q==');
  assert.ok(!c.screen&&c.screenError);
  assert.doesNotMatch(JSON.stringify(lab.get(id)),/imageUrl|data:image|data:text/);
  assert.equal(lab.screen(id,'events.jsonl'),null);
  assert.equal(lab.screen('../'+id,a.screen),null);
  const server=desktopServer('/unused',{lab});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>server.close());
  const get=(name,origin=DESKTOP)=>new Promise((resolve,reject)=>{
    const req=http.get({host:'127.0.0.1',port:server.address().port,path:'/lab/api/'+id+'/screen/'+name,
      headers:{origin,host:new URL(DESKTOP).host}},r=>{
      const chunks=[];r.on('data',d=>chunks.push(d));
      r.on('end',()=>resolve({status:r.statusCode,type:r.headers['content-type'],data:Buffer.concat(chunks).toString('base64')}));
    });
    req.on('error',reject);
  });
  assert.deepEqual(await get(a.screen),{status:200,type:'image/png',data});
  assert.equal((await get(a.screen,'https://other.example')).status,403);
  assert.equal((await get('game.json')).status,404);
});

test('开发中的操作失败可重试，首个通过的草稿独立可读，不覆盖正式交付',async t=>{
  const directory=mkdtempSync(path.join(tmpdir(),'glf-draft-'));
  t.after(()=>rmSync(directory,{recursive:true,force:true}));
  let resume,turn=0,checks=0;
  const pending=new Promise(resolve=>{resume=resolve;});
  const lab=labJobs({directory,run:options=>develop({...options,
    boxFactory:async()=>({
      async preview(check){
        checks++;
        if(check==='broken')throw Error('操作失败');
        return {number:checks,pack:{js:check}};
      },
      async finish(){return {pack:{js:'final'}};},close(){}
    }),
    sessionFactory:({lab:author})=>({close(){},async ask(){
      const offer=check=>author.call('workbox_preview',{how:'试一次修改',check});
      if(!turn++){
        assert.ok(author.tools.some(tool=>tool.name==='workbox_preview'));
        assert.equal((await offer('early')).success,false);
        return '{"title":"对照","design":"原稿"}';
      }
      assert.equal((await offer('broken')).success,false);
      assert.equal(lab.draft(id),null);
      assert.equal((await offer('first')).success,true);
      await offer('later');
      await pending;
      return 'done';
    }})
  })});
  const id=lab.create('改一次');
  const server=desktopServer('/unused',{lab});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  t.after(()=>{resume();server.close();});
  await new Promise(resolve=>setImmediate(resolve));
  const read=(origin=DESKTOP)=>new Promise((resolve,reject)=>{
    http.get({host:'127.0.0.1',port:server.address().port,path:'/lab/api/'+id+'/draft',
      headers:{origin,host:new URL(DESKTOP).host}},r=>{
      let body='';r.on('data',d=>body+=d);r.on('end',()=>resolve([r.statusCode,JSON.parse(body)]));
    }).on('error',reject);
  });
  assert.equal(lab.get(id).state,'running');
  assert.equal(lab.get(id,0,true),null);
  assert.equal(lab.draft('../'+id),null);
  assert.equal((await read('https://other.example'))[0],403);
  assert.deepEqual(await read(),[200,{title:'对照',how:'试一次修改',pack:{js:'first'},number:2}]);
  assert.equal(checks,2);
  resume();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(lab.get(id).state,'completed');
  assert.equal(lab.get(id).events.filter(e=>e.command==='draft').length,1);
  assert.equal(lab.get(id,0,true).pack.js,'final');
  assert.equal(labJobs({directory}).draft(id).pack.js,'first');
});

test('完整工程只接收登记项，把发布关卡和导航读入副本，不接受任意路径',t=>{
  const dir=mkdtempSync(path.join(tmpdir(),'glf-project-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const [{key,level}]=JSON.parse(readFileSync('platform/lab/projects.json','utf8'));
  mkdirSync(path.join(dir,'act/levels'),{recursive:true});
  const raw=JSON.stringify({name:level,title:'保留原始数据',any:[1,2,3]});
  const write=(name,data)=>writeFileSync(path.join(dir,'act',name),data);
  write('levels/'+level+'.json',raw);
  write('routes-0.bin',Buffer.from([1,0,2]));
  const atlas=file=>write('build.json',JSON.stringify({commit:'abc1234',routes:{[level]:{packs:[{file}]}}}));
  atlas('routes-0.bin');
  const {game}=revisionSource('project:'+key,null,dir);
  assert.deepEqual(JSON.parse(game.files[game.original.levelFile].body),JSON.parse(raw));
  assert.equal(game.files['routes-0.bin'].body,'AQAC');
  assert.match(game.files['game.js'].body,/src\/act\/main.js/);
  assert.throws(()=>revisionSource('project:../base',null,dir));
  assert.throws(()=>revisionSource('project:no-such-project',null,dir));
  atlas('../x.bin');
  assert.throws(()=>revisionSource('project:'+key,null,dir),/导航/);
});

test('显式交付草稿必须对应同一次操作成功，不带本地会话或源码',async()=>{
  const {portableDraft}=await import('../scripts/package-lab.mjs');
  const draft={title:'开发中',number:5,how:'打开背包',pack:{js:'YQ=='},threadId:'private',files:{}};
  const trace={state:'running',events:[{command:'exit',number:5,code:0},
    {command:'draft',number:5,detail:draft.how,ms:7800}]};
  assert.deepEqual(JSON.parse(JSON.stringify(portableDraft(trace,draft))),{
    title:draft.title,number:5,how:draft.how,pack:draft.pack,ms:7800});
  assert.throws(()=>portableDraft(trace,{...draft,number:6}),/草稿/);
  trace.events[0].code=1;
  assert.throws(()=>portableDraft(trace,draft),/草稿/);
});

test('公开记录保留原始命令与源码，剔除会话标识并校验文件',async()=>{
  const {portableLab}=await import('../scripts/package-lab.mjs');
  const {createHash}=await import('node:crypto');
  const body='sample text',hash=createHash('sha256').update(body).digest('hex');
  const game={files:{'game.js':{body,hash}},delta:[{file:'game.js',hash}],pack:{js:'YQ=='}};
  const trace={state:'completed',events:[{command:'exec',number:1,by:'Codex',detail:'ls',model:'selected',threadId:'private-id'},
    {command:'view',detail:'/tmp/preview.png',screen:'private.png'}]};
  const data=portableLab(trace,game);
  assert.equal(data.events[0].detail,'ls');
  assert.equal(data.events[1].screen,undefined);
  assert.ok(!JSON.stringify(data).includes('private-id'));
  assert.equal(data.game.files['game.js'].body,body);
  assert.throws(()=>portableLab({...trace,state:'running'},game),/已完成/);
  assert.throws(()=>portableLab({...trace,events:[{detail:'/Users/example/'}]},game),/私有/);
  game.files['game.js'].body+=' extra';
  assert.throws(()=>portableLab(trace,game),/不一致/);
});

test('目录来自当前源码，保留无用例和仅 Node 的导出，查询可以没有匹配',async()=>{
  const {directory,search,snippet}=await import('../scripts/lab-image/find.mjs');
  const {examples}=await import('../scripts/lab-image/examples.mjs');
  const rows=await directory();
  const find=id=>rows.find(r=>r.file==='src/act/'+id);
  assert.ok(rows.length>250);
  assert.deepEqual(rows.filter(r=>r.error),[]);
  assert.ok(find('serve.js').node&&find('check.js').node);
  assert.ok(!find('nav.js').node);
  assert.ok(find('items.js').names.includes('createBag'));
  const hits=q=>search(rows,q).map(h=>h.id);
  assert.ok(hits('满包时别扣钱').slice(0,3).includes('exchange.js#quoteTrade'));
  assert.equal(hits('点击拖动坐标')[0],'physics-view.js#mapPointer');
  assert.equal(hits('createBag')[0],'bag.js#createBag');
  assert.deepEqual(hits('NoImplementation_009999'),[]);
  for(const id of Object.keys(examples)){
    const [file,name]=id.split('#');
    assert.ok(find(file).names.includes(name),id);
    assert.match(snippet(find(file),name),/function check/);
  }
  assert.match(snippet(find('input.js'),'createInput'),/typeof createInput/);
});

test('底座原件、修改、新增、第三方、启动调用分开，未采集和未见调用分开',()=>{
  const a='src/act/a.js',b='src/act/b.js',c='src/act/new.js',d='../kit/node_modules/x.js';
  const modules=[a,b,c,d].map(file=>({file,bytes:2}));
  const initial={[a]:{hash:'a'},[b]:{hash:'b'}},current={...initial,[b]:{hash:'c'}};
  const report=calls=>dependencyReport(modules,calls,initial,current);
  const e=report([{file:b,name:'read'},{file:c,name:'own'}]);
  assert.deepEqual(e.base.map(m=>m.changed),[false,true]);
  assert.deepEqual(e.calls,[{file:b,name:'read'}]);
  assert.equal(e.own[0].file,c);assert.equal(e.packages[0].file,d);
  assert.equal(report(null).calls,null);assert.deepEqual(report([]).calls,[]);
  assert.match(playDocument({js:'YQ==',css:''}),/\["YQ==","",\{\},false\]/);
  assert.match(playDocument({js:'YQ==',css:'',format:'esm'}),/\["YQ==","",\{\},true\]/);
});

test('追改从已交付作品开始，同一原稿可开独立副本，未交付或未知来源被拒绝',()=>{
  const published=JSON.parse(readFileSync(new URL('../platform/lab/works/index.json',import.meta.url)));
  const source=revisionSource('work:'+published[0].key);
  const id='a'.repeat(36),get=(key,offset,full)=>key===id&&(full?source.game:{state:'completed'});
  const copy=revisionSource('run:'+id,get);
  assert.equal(copy.digest,source.digest);
  assert.ok(copy.game.files['game.js'].hash);
  assert.throws(()=>revisionSource('run:'+id,()=>({state:'running'})),/没有找到/);
  for(const k of ['work:missing-file','work:../city','run:../bad','source:path',null])
    assert.throws(()=>revisionSource(k,get));
});

test('追改也先构思，开发时可不检索，保留原稿指纹和相对原稿的实际差异',async()=>{
  const prompts=[],commands=[];
  const output='X'.repeat(12000)+'omitted'+'Y'.repeat(6000);
  const source={game:{title:'旧作',base:'previous'},digest:'checked'};
  const result=await develop({wish:'只改体验',source,signal:new AbortController().signal,emit(){},
    boxFactory:async options=>{
      assert.equal(options.source,source);
      return {execute:async command=>{commands.push(command);return {code:0,text:output};},
        async finish(){return {revision:[{file:'game.js',op:'修改'}]}},close(){}};
    },
    sessionFactory:({lab})=>({close(){},async ask(messages){
      prompts.push(messages[0].content);
      const r=await lab.call('workbox_exec',{command:'check'});
      assert.equal(r.success,prompts.length===2);
      if(r.success)assert.equal(r.contentItems[0].text,'exit 0\n'+authorOutput(output));
      return prompts.length===1?'{"title":"旧作修改","design":"独立构思"}':'完成';
    }})
  });
  assert.equal(prompts.length,2);
  assert.match(prompts[0],/只追改现有作品《旧作》/);
  assert.doesNotMatch(prompts[0],/底座|检索|find\.mjs|从零/);
  assert.match(prompts[1],/副本/);assert.match(prompts[1],/可以完全跳过/);
  assert.doesNotMatch(prompts[1],/composition|createEvents|jsonSlot|quoteTrade/);
  assert.deepEqual(commands,['check']);
  assert.equal(result.parent.digest,'checked');
  assert.equal(result.revision[0].op,'修改');
});

test('还原只处理登记且校验一致的普通源码，不执行入口或接受越界文件',async t=>{
  const {spawnSync}=await import('node:child_process');
  const {createHash}=await import('node:crypto');
  const {fileURLToPath}=await import('node:url');
  const reader=fileURLToPath(new URL('../scripts/lab-image/restore.cjs',import.meta.url));
  const cwd=mkdtempSync(path.join(tmpdir(),'glf-copy-'));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const entry=body=>({body,hash:createHash('sha256').update(body).digest('hex')});
  const restore=(files,delta=Object.entries(files).map(([file,f])=>({file,hash:f.hash,op:'新增'})))=>
    spawnSync(process.execPath,[reader],{input:JSON.stringify({files,delta}),cwd,encoding:'utf8'});
  const game=entry('throw Error("不要运行")'),files={'game.js':game,'src/a.js':entry('export const a=1')};
  assert.equal(restore(files).status,0);
  assert.equal(readFileSync(path.join(cwd,'src/a.js'),'utf8'),files['src/a.js'].body);
  assert.match(restore({'game.js':{...game,body:'changed'}}).stderr,/原稿校验不符/);
  assert.match(restore(files,[{file:'game.js',hash:game.hash,op:'修改'}]).stderr,/文件未登记/);
  for(const file of ['src/../a.js','src/.git/a','node_modules/a','play.html']){
    assert.match(restore({...files,[file]:game}).stderr,/原作文件名无效/);
  }
  assert.equal(readFileSync(path.join(cwd,'game.js'),'utf8'),game.body);
});

test('按需说明从实际导出和用例生成，只排前几项；未匹配、保留项、缺失与损坏导出不推荐',async()=>{
  const rows=await directory(),baseline=project(rows);
  const guide=wish=>project(rows,{wish});
  for(const wish of ['没有指明实现细节的愿望','保留原来的背包和镜头跟随。','保持交易预检不变。']){
    assert.deepEqual(guide(wish),baseline);
  }
  for(const [wish,name] of [['保存进度失败时提醒，支持读档','jsonSlot'],['跨过正负 π 时要保持角度平滑','dampAngle'],
    ['camera smoothing','damp'],['点在任意多边形内部','pointInPolygon'],['满包时不能扣钱','createBag'],
    ['按住要和短按分开','createPress'],['quoteTrade','quoteTrade']]){
    const {optional,...rest}=guide(wish);
    assert.deepEqual(rest,baseline);
    const line=optional.find(x=>x.includes("from '#act/"+name+"'"));
    const key=baseline.imports['#act/'+name].slice('./src/act/'.length)+'#'+name;
    assert.ok(line.includes(examples[key].limits)&&line.includes(examples[key].saves)&&line.includes('try '+key),name);
    assert.ok(search(rows,wish).some(hit=>hit.id===key));
  }
  const many=project(rows,{design:'从长按判定、平滑转向到动态定价、地形高度和射线检测'});
  assert.equal(many.optional.length,3);
  const wish='读档时提示，不能带出 PRIVATE_TOKEN_7123';
  const offered=guide(wish);
  assert.equal(offered.optional.length,1);
  assert.doesNotMatch(JSON.stringify(offered),/PRIVATE_TOKEN/);
  for(const edit of [{node:true},{error:'broken'},{names:[]}]){
    const changed=rows.map(r=>r.file==='src/act/storage.js'?{...r,...edit}:r);
    assert.equal(project(changed,{wish}).optional,undefined);
  }
  const detail=JSON.stringify(offered,null,2);
  const match=projectMatches([{command:'project',detail},
    {command:'exit',by:'Codex',number:1,detail:'a'.repeat(12000)+detail+'b'.repeat(6000)},
    {command:'exit',by:'工坊',number:2,detail},
    {command:'exit',by:'Codex',number:3,detail:detail.split('\n').slice(0,7).join('\n')}]);
  assert.deepEqual(match.offers,[{line:offered.optional[0],returned:[3]}]);
});

test('追改对照中共用方案，无论是否自动提供说明，开发要求逐字相同且作者可完全跳过',async()=>{
  const {revisionBrief}=await import('../scripts/lab-task.mjs');
  const source={game:{title:'一份既有作品'},digest:'same'};
  const wish='保留操作',design='处理长按',request=revisionBrief(source.game.title,wish);
  const sharedPlan={parent:source.digest,request,reply:JSON.stringify({title:'调整操作',design})};
  const messages=[],boxes=[];
  const run=(guidance,plan=sharedPlan)=>develop({wish,source,guidance,sharedPlan:plan,emit(){},
    signal:new AbortController().signal,
    boxFactory:async options=>{boxes.push(options.needs);return {close(){},finish:async()=>({})};},
    sessionFactory:()=>({close(){},ask:async request=>{messages.push(request[0].content);return '完成';}})});
  await run(false);await run(true);
  assert.deepEqual(boxes,[undefined,{wish,design}]);
  assert.equal(messages.length,2);
  assert.equal(messages[0],messages[1]);
  assert.match(messages[0],/可以完全跳过/);
  assert.ok(messages[0].includes(sharedPlan.reply));
  assert.doesNotMatch(messages[0],/createPress|#act|可选 · /);
  await assert.rejects(run(true,{...sharedPlan,parent:'另一份'}),/不一致/);
  await assert.rejects(run(true,{...sharedPlan,request:'另一份'}),/不一致/);
  assert.equal(messages.length,2);
});

test('旧作存档对照从相同输入独立实现，清单、调用、第一次通过与交付证据分开核验',async()=>{
  const {measureCopies,revisionAt}=await import('../scripts/lab-effort.mjs');
  const {passesProgress}=await import('../scripts/progress-controls.mjs');
  const record=JSON.parse(readFileSync(new URL('../docs/data/acceptance/progress.json',import.meta.url)));
  const read=key=>JSON.parse(readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url)));
  const source=read(record.original.key).game;
  assert.equal(record.original.hash,fingerprint(source.pack));
  assert.equal(passesProgress(record.original),false);
  assert.equal(record.original.protectedData,false);
  const {bridge}=record;
  assert.deepEqual(bridge.failure,{ok:false,error:'storage'});
  assert.deepEqual(bridge.persisted,bridge.before.value);
  assert.notDeepEqual(bridge.after.value,bridge.persisted);
  assert.equal(bridge.recovery.ok,true);
  assert.equal(bridge.final.revision,3);
  const copies=measureCopies(read('index')).filter(w=>w.variantOf===record.original.key);
  assert.equal(copies.length,2);
  assert.equal(new Set(copies.map(w=>w.effort.input)).size,1);
  assert.deepEqual(copies.map(w=>w.effort.offers),[0,1]);
  for(const {key,effort:e,checkedAt} of copies){
    const {events,game}=read(key),{first,prior,final}=record.copies[key];
    const seen=JSON.parse(events.find(r=>r.command==='project').detail);
    if(e.offers)assert.match(seen.optional[0],/#act\/jsonSlot/);
    const output=n=>authorOutput(events.find(r=>r.command==='exit'&&r.number===n).detail);
    assert.ok(output(1).includes(JSON.stringify(seen,null,2)));
    assert.deepEqual(e.returned,e.offers?[1]:[]);
    assert.ok(e.reads.some(r=>r.name==='jsonSlot'&&output(r.number).includes('return { read, write, commit }')));
    assert.deepEqual(e.base,[]);
    assert.deepEqual(e.startup,[]);
    assert.deepEqual(final.onFailure,[]);
    assert.deepEqual(final.onRetry,[]);
    assert.equal(checkedAt,first.num);
    assert.deepEqual(events.filter(r=>r.command==='diff'&&r.number<=checkedAt).map(r=>r.number),[prior.num,first.num]);
    assert.ok(e.firstMs<e.checkedMs&&e.checkedMs<=e.lastMs&&e.lastMs<=e.readyMs);
    assert.equal(passesProgress(prior),false);
    assert.equal(prior.canRetry,false);
    assert.equal(passesProgress(first),true);
    assert.equal(passesProgress(final),true);
    assert.equal(final.hash,fingerprint(game.pack));
    assert.notEqual(first.hash,prior.hash);
    assert.ok(e.perFile.some(f=>!f.included&&f.file.startsWith('tests/')));
    const applied=revisionAt(source,events,events.findLast(r=>r.command==='diff').number,game.base);
    const hashes=files=>Object.fromEntries(Object.entries(files).map(([k,v])=>[k,v.hash]));
    assert.deepEqual(hashes(applied.files),hashes(game.files));
    const bad=structuredClone(events.filter(r=>r.command==='diff'&&r.number<=checkedAt));
    bad.at(-1).changed[0].hash='wrong';
    assert.throws(()=>revisionAt(source,bad,checkedAt,game.base),/还原校验失败/);
  }
});

test('跨作品计量区分继承依赖、作者改过的底座和这次新增的文件',async()=>{
  const {effort}=await import('../scripts/lab-effort.mjs');
  const read=key=>JSON.parse(readFileSync(new URL('../platform/lab/works/'+key+'.json',import.meta.url)));
  const old=read('sea-stitch').game;
  const a=effort(read('follow-a'),old),b=effort(read('follow-b'),old),c=effort(read('follow-c'),old);
  assert.ok(a.introduced.some(m=>m.changed));
  assert.deepEqual(a.missingOriginal,['src/act/avatar.js']);
  assert.ok(b.base.length>0);
  assert.deepEqual(b.introduced,[]);
  assert.deepEqual(c.introduced.map(m=>m.file),['src/act/camera-math.js']);
  assert.notEqual(b.input,c.input);
});
