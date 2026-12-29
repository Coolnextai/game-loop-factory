// Explicit Docker integration test. No local browser install required.
// node --test scripts/lab-playtest-check.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openBox} from './lab-box.mjs';

test('单条命令超时会留下退出码和文件变化，同一工作区可以继续',async t=>{
  const events=[];
  const box=await openBox({base:'HEAD',signal:t.signal,commandTimeoutMs:1000,
    emit:(command,detail,meta)=>events.push({command,detail,...meta})});
  t.after(()=>box.close());
  const stopped=await box.execute('echo started; echo saved > progress; (sleep 1.3; echo late > progress) & wait','测试');
  assert.equal(stopped.code,124);
  assert.match(stopped.text,/started[\s\S]*工作区保留/);
  assert.ok(events.some(e=>e.command==='exit'&&e.number===1&&e.code===124));
  assert.ok(events.some(e=>e.command==='diff'&&e.number===1&&e.changed.some(c=>c.file==='progress')));
  const next=await box.execute('sleep 0.4; cat progress','测试');
  assert.equal(next.code,0);
  assert.equal(next.text.trim(),'saved');
});

test('隔离试玩和交付可以用 WebGL 2 画出像素',async t=>{
  const box=await openBox({base:'HEAD',emit(){},signal:t.signal});
  t.after(()=>box.close());
  const result=await box.execute(`cat > game.js <<'EOF'
const canvas=document.body.appendChild(document.createElement('canvas'));
const gl=canvas.getContext('webgl2');
if(!gl)throw Error('WebGL 2 unavailable');
gl.clearColor(0,1,0,1);
gl.clear(gl.COLOR_BUFFER_BIT);
const pixel=new Uint8Array(4);
gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
if(pixel.join()!=='0,255,0,255')throw Error('WebGL pixel mismatch '+pixel);
EOF
node /kit/check.mjs`,'测试');
  assert.equal(result.code,0,result.text);
  assert.match(result.text,/"canvas":1/);
  const game=await box.finish();
  assert.ok(game.pack.js);
});

test('隔离浏览器用真实点击、触控、外层存档和重开核对当前源码',async t=>{
  const box=await openBox({base:'HEAD',emit(){},signal:t.signal});
  t.after(()=>box.close());
  const run=async command=>{
    const r=await box.execute(command,'测试');
    assert.equal(r.code,0,r.text);
    return r.text;
  };
  const fixture=`
import {jsonSlot} from '#act/jsonSlot';
const slot=jsonSlot(localStorage,'n');
let count=slot.read().value??0;
const button=document.createElement('button');
button.textContent=count;
button.onclick=async()=>{
  if((await slot.commit(++count)).ok)button.textContent=count;
};
document.body.append(button);
`;
  await run("cat > game.js <<'EOF'\n"+fixture+"EOF\nnode /kit/build.mjs");
  assert.match(await run('node /kit/playtest.mjs --help'),/waitSave/);
  assert.match(await run('node /kit/check.mjs'),/preview\.png/);
  const result=await box.finish();
  assert.ok(result.evidence.calls?.some(c=>c.file==='src/act/storage.js'));
  assert.deepEqual(result.evidence.base.map(b=>b.file),['src/act/storage.js']);
  await t.test('同时开始的两场试玩与交付检查能依次完成，点击不重放，进度不串档',async()=>{
    await run(`node --input-type=module <<'EOF'
import assert from 'node:assert/strict';
import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {playtest} from '/kit/playtest.mjs';
let runs=0,active=0,check;
const progress=await Promise.all([3,8].map(n=>playtest(async ({ui,waitSave,page})=>{
  assert.equal(++active,1);
  if(++runs===1){
    check=promisify(execFile)(process.execPath,['/kit/check.mjs','--export']);
    check.catch(()=>{}); // observed below, after both tests release their browsers
    await page.waitForTimeout(400);
  }
  const button=ui.getByRole('button');
  assert.equal(await button.textContent(),String(n));
  await button.click();
  const data=await waitSave(s=>s.n===String(n+1));
  --active;
  return data.n;
},{initial:{n:String(n)}})));
assert.deepEqual(progress,['4','9']);
assert.equal(runs,2);
const {stdout}=await check;
const result=JSON.parse(stdout);
assert.ok(result.calls.some(c=>c.file==='src/act/storage.js'));
EOF`);
  });
  await run(`node --input-type=module <<'EOF'
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {playtest} from '/kit/playtest.mjs';
const initial={n:'2',k:'</script>\\n☔'};
const answer=await playtest(async ({ui,page,frame,save,reload,waitSave,assert})=>{
  const b=ui.getByRole('button');
  const press=()=>b.tap();
  assert.deepEqual(await save(),initial);
  assert.equal(await b.textContent(),'2');
  assert.deepEqual(await frame().evaluate(()=>[innerWidth,innerHeight,origin,localStorage.getItem('k')]),
    [390,750,'null',initial.k]);
  const old=frame();
  await press();
  await waitSave(s=>s.n==='3');
  await reload();
  assert.ok(old.isDetached());
  assert.equal(await b.textContent(),'3');
  await press();
  await waitSave(s=>s.n==='4');
  await page.screenshot({path:'/tmp/after.png'});
  await assert.rejects(waitSave(s=>s.n==='5',100),/超时/);
  return save();
},{initial,touch:true,viewport:{width:390,height:750}});
assert.deepEqual(answer,{...initial,n:'4'});
await playtest(async ({ui,save,waitSave})=>{
  assert.deepEqual(await save(),{});
  await ui.locator('button').click();
  await waitSave(s=>s.n==='1');
});
for(const initial of [[1],{n:1},null,{n:'x'.repeat(524288)}]){
  await assert.rejects(playtest(()=>{},{initial}),/存档/);
}
writeFileSync('game.js',"throw Error('startup failed')");
await assert.rejects(playtest(()=>{},{timeout:800}),/startup failed/);
writeFileSync('game.js','const =');
await assert.rejects(playtest(()=>{}),/Build failed/);
EOF`);
  assert.match(await box.view('/tmp/after.png'),/^data:image\/png;base64,/);
});
