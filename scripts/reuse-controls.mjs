// Regression test only. Do not put fixtures or adaptation code in /kit.
// Restore the published work inside a disposable box, never on the host.
// Usage: node scripts/reuse-controls.mjs [git tree]
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {openBox} from './lab-box.mjs';
import {examples} from './lab-image/examples.mjs';

const {game}=JSON.parse(fs.readFileSync('platform/lab/works/city.json'));
const base=process.argv.slice(2).find(v=>!v.startsWith('--'))||'HEAD';
const box=await openBox({base,signal:new AbortController().signal,emit(){}});
async function run(cmd){
  const r=await box.execute(cmd,'对照检查');
  assert.equal(r.code,0,r.text.slice(-1200));
  return r.text.trim();
}
async function write(file,text){
  assert.match(file,/^[a-z]+\.(m?js|css)$/);
  const b64=Buffer.from(text).toString('base64');
  await run("printf '%s' '"+b64+"' | base64 -d > "+file);
}
async function replay(){
  const logs=[];
  for(const [seed,args] of [[1,'0 1'],[1,'570 0'],[1,'2843 1'],[1,'345786 2'],[2,'345786 2'],[3,'345786 2']]){
    // Map seeds do not control every Math.random() in the original. Pin
    // V8's independent stream for both sides, without touching the source.
    const {code,text}=await box.execute('node --random-seed='+seed+' verify.mjs '+args,'对照检查');
    if(code){
      // Keep the known high-difficulty route failure in both arms.
      assert.equal(args,'345786 2');
      assert.match(text,/Error: failed to visit /);
    }else assert.match(text,/reached ending/);
    logs.push({code,text});
    console.log(seed,args,text.split('\n').find(s=>/^(reached ending|Error:)/.test(s)));
  }
  return logs;
}
// Instrument only the isolated test. The work still controls the market,
// pricing, ownership, range and what can be sold. Compare observations of
// partial fills to the candidate returned without modifying the state.
const boundary=`
import assert from 'node:assert/strict';
import * as g from './sim.js';
import {quoteTrade} from './src/act/exchange.js';
const slots=new Map();
globalThis.localStorage={getItem:k=>slots.get(k),setItem:(k,v)=>slots.set(k,v)};
g.init(570,1);
const p=g.M.nodes[0],k='wood';
Object.assign(g.S.pos,{x:p.x,y:p.y});
assert.ok(g.inRange(p));
const before=g.S.bag[k],remaining=g.S.bag.coin;
g.save(1,true);
const prices=[];
for(let i=0;i<500;i++){
  const price=g.quote(k,p,true);
  prices.push(price);
  if(price>g.S.bag.coin)break;
  g.trade(p,k,true,1);
}
assert.ok(new Set(prices).size>1);
const plan=quoteTrade({quantity:prices.length,price:i=>prices[i],funds:remaining,partial:true});
assert.equal(plan.reason,'funds');
assert.equal(g.S.bag[k]-before,plan.n);assert.equal(remaining-g.S.bag.coin,plan.total);
const after=JSON.stringify(g.S);
assert.ok(g.load(1));g.trade(g.M.nodes[0],k,true,prices.length);
assert.equal(JSON.stringify(g.S),after);
g.save(2,true);assert.ok(g.load(2));assert.equal(JSON.stringify(g.S),after);
console.log(JSON.stringify({prices,plan,slots:[...slots.values()]}));
`;
async function edge(){
  const r=JSON.parse(await run("node --input-type=module <<'JS'\n"+boundary+"\nJS"));
  console.log('分次、整批和恢复',r.prices.length,'次报价',r.plan);
  return r;
}
try{
  for(const [file,entry] of Object.entries(game.files)){
    assert.ok(!entry.binary);
    assert.equal(createHash('sha256').update(entry.body).digest('hex'),entry.hash);
    await write(file,entry.body);
  }
  const old=await box.finish();
  assert.deepEqual(old.files,game.files);
  assert.deepEqual(old.evidence.base,[]);
  console.log('原作源码保持一致，未用底座也通过构建与启动');
  const logs=await replay(),first=await edge();
  // Swap only the JSON transport. No fixture is written back to the project.
  const initial=game.files['sim.js'].body;
  const read='JSON.parse(localStorage.getItem(key(i)))';
  const writeJSON='localStorage.setItem(key(i),JSON.stringify(S))';
  assert.ok(initial.includes(read)&&initial.includes(writeJSON));
  const changed="import {jsonSlot} from './src/act/storage.js'\n"+initial
    .replace(read,"jsonSlot(localStorage,key(i)).read().value")
    .replace(writeJSON,"if(!jsonSlot(localStorage,key(i)).write(S).ok)throw Error('storage')");
  await write('sim.js',changed);
  const next=await box.finish();
  assert.deepEqual(next.evidence.base.map(m=>m.file),['src/act/storage.js']);
  console.log('启动覆盖',next.evidence.calls);
  assert.ok(next.evidence.calls?.some(c=>/^read\d*$/.test(c.name)));
  assert.deepEqual(await replay(),logs);
  assert.deepEqual(await edge(),first);
  console.log('换用公共存取接口，各次重放输出、两份存档逐字一致',next.evidence.base,next.evidence.calls);
  await write('sim.js',initial);
  const restored=await box.finish();
  assert.deepEqual(restored.pack,old.pack);
  console.log('撤回后作品包一致');
  if(process.argv.includes('--examples')){
    for(const id of Object.keys(examples)){
      const result=await run("node /kit/find.mjs try '"+id+"'");
      assert.match(result,/行为用例通过/);
      console.log(id,result.split('\n').at(-1));
    }
  }
}finally{await box.close();}
