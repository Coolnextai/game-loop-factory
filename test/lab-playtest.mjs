// Explicit Docker integration test. No local browser install required.
// node --test test/lab-playtest.mjs
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {openBox} from '../scripts/lab-box.mjs';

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
