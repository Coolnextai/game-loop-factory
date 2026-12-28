// Engine fixtures exercise independent combinations. The generated work below
// uses only the recorded provider answers, never one of these fixtures.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { firstGeneration, makeFirst } from '../src/act/first.js';
import { assemble, creativeBrief } from '../src/act/creation.js';
import { dataFields, capabilityBook, findPages, pieceKinds } from '../src/act/capabilities.js';
import { COMPONENTS } from '../src/act/config.js';
import { PARTS, playSaveSlot } from '../src/act/parts.js';
import { MODS } from '../src/act/mods/index.js';
import { KITS } from '../src/act/kits/catalog.js';
import { PROPS } from '../src/act/props.js';
import { KIT } from '../src/act/kit.js';
import { MECH_SIZES, SPOT_KINDS } from '../src/act/level.js';
import { makeScene, run, DT } from '../src/act/sim.js';
import { apply, checkDraft } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
await R.init();

const idea={title:'试验',play:'带回行李',ending:'拿走',needs:['搬运物件']};
const cargo={how:'按 F 搬动石头',endless:true,camp:{pieces:[],field:{cargo:[{id:'bag',name:'行李',stone:true,at:[0,1.6]}]}}};
const testGame=(out)=>assemble(structuredClone(out),idea);
function start(game,fn){
  const sc=makeScene(R,game.camp,{combat:true});
  try{return fn(sc,sc.mods.find(m=>m.id==='responses'));}
  finally{sc.cb.nav.dispose();sc.phys.world.free();}
}
function generate(replies,inspect=()=>{}){
  return firstGeneration(R,'从空白开始',{inventRules:true,answer:async(messages,{step})=>{
    inspect(step,messages.map(x=>x.content).join('\n'));
    assert.ok(replies.length,'意外的补问');
    return structuredClone(replies.shift());
  }});
}

test('the directory tracks runtime declarations, including native fields with no gameplay card',()=>{
  const pages=capabilityBook();
  for(const [prefix,list] of [['part',PARTS],['mod',MODS],['cfg',COMPONENTS],['kit',KITS]])
    for(const entity of list)assert.ok(pages.has(prefix+'.'+entity.id),prefix+'.'+entity.id);
  for(const kind of [...Object.keys(MECH_SIZES),...SPOT_KINDS,...KIT,...Object.keys(PROPS)])assert.ok(pieceKinds.has(kind),kind);
  const src=fs.readFileSync(new URL('../src/act/level.js',import.meta.url),'utf8');
  for(const [,key] of src.matchAll(/\bspec\.(\w+)/g))assert.ok(['stage','creation'].includes(key)||dataFields.has(key),key);
  for(const [,kind] of src.matchAll(/p\.kind === '([^']+)'/g))assert.ok(pieceKinds.has(kind),kind);
  assert.ok(findPages(pages,['搬运物件'])[0].hits.includes('field'));
  assert.deepEqual(findPages(pages,['xyzxyz'])[0].hits,[]);
});

test('free design can begin without search terms or a win condition',async()=>{
  const calls=[];
  const design={title:'练习',play:'随意试',ending:'一直继续',needs:[]};
  const result=await generate([design,{open:['field']},cargo],(step,text)=>calls.push({step,text}));
  assert.ok(result.game,result.why);
  assert.deepEqual(result.design,design);
  assert.equal(result.trace[1].all,true);
  assert.match(calls[1].text,/part\./);
  assert.doesNotMatch(calls[2].text,/要选出|物体需要自行变化|围绕这个互动|世界事件写 camp\.responses/);
  assert.deepEqual(result.game.camp.pieces.map(p=>p.kind),['terrain']);
});

test('free design sees no menu, can search, inspect a different page and actually lift cargo',async()=>{
  const log=[];
  const result=await generate([idea,{open:['field']},{search:['水域']},{open:['water']},cargo],(step,text)=>log.push({step,text}));
  assert.ok(result.game,result.why);
  assert.equal(log[0].text,creativeBrief+'\n从空白开始');
  assert.doesNotMatch(log[0].text,/物体|动词|连锁|输赢|3D|亲手|角色|动作|挑战|玩法卡|塔防|捉宠|计分|trigger|camp|陷阱|events|诱敌|field|搬运|光圈/);
  assert.match(log[1].text,/搬运/);
  assert.doesNotMatch(log[1].text,/物体需要|用于玩家动手|通用说明有/);
  assert.doesNotMatch(log[1].text,/camp\.field:/);
  assert.match(log[2].text,/camp\.field:/);
  assert.doesNotMatch(log[2].text,/潮海拔/);
  assert.match(log[4].text,/潮海拔/);
  assert.equal(result.calls,5);
  assert.deepEqual(result.trace.at(-1).read,['field','water']);
  assert.equal(result.game.camp.plays,undefined);
  assert.equal(result.game.camp.invention,undefined);
  assert.equal(result.game.camp.pieces.length,1);
  start(result.game,(sc,m)=>{
    m.showGuide();assert.equal(m.choice().about,cargo.how);m.cancel();
    run(sc,.15);run(sc,.08,()=>({talk:true}));
    assert.equal(sc.mods.find(x=>x.id==='field').held?.id,'bag');
    assert.ok(sc.ch.carrySpeed);
    assert.equal(m.end,null);
  });
});

const board={how:'踩下压板后穿过门',camp:{pieces:[
  {kind:'plate',id:'tap',at:[0,0,3]},
  {kind:'switch',id:'lock',at:[5,0,3]},
  {kind:'door',id:'door',by:['lock'],at:[0,0,8]},
  {kind:'goal',id:'port',at:[0,0,12],when:{flag:'ready'}}],
  responses:[{on:'press',match:{id:'tap'},effects:[{open:'door'},{flag:'ready'}],once:true},
    {on:'elapsed',seconds:5,result:'lost'}]}};

test('physical pressure causes a lasting change of passage, native goal and independent timeout give different outcomes',()=>{
  const game=testGame(board);
  assert.deepEqual(checkDraft(R,'original',game),[]);
  start(game,(sc,m)=>{
    run(sc,.2);
    assert.equal(sc.mx.byId.get('door').isOpen,false);
    run(sc,3,()=>({move:[0,1]}));
    assert.equal(sc.world.state.counts.press,1);
    assert.equal(sc.world.state.counts.release,1);
    assert.ok(sc.mx.byId.get('door').isOpen);
    assert.ok(sc.ch.feet[2]>11);
    assert.equal(sc.plays.readout().responses.end,'won');
    assert.deepEqual(m.choose(0),{restartCreation:true});
  });
  start(game,(sc,m)=>{
    run(sc,5.2);
    assert.equal(sc.world.state.flags.ready,undefined);
    assert.equal(m.end,'lost');
    assert.match(m.choice().title,/失败/);
  });
});

test('removing a referenced piece is reported, deliberate simplification and a separate floor work',async()=>{
  const cut=structuredClone(board);
  cut.camp.pieces.shift();
  const repeat=await generate([idea,{open:['events']},cut,board]);
  assert.ok(repeat.game,repeat.why);
  assert.match(repeat.rejected[0].reason,/tap/);
  const s={how:'穿过通道',camp:{pieces:[{kind:'box',at:[0,-1,4],size:[8,1,16]},{kind:'goal',id:'exit',at:[0,0,8]}]},floor:false};
  const simpler=testGame(s);
  assert.deepEqual(simpler.camp.pieces,s.camp.pieces);
  start(simpler,(sc,m)=>{run(sc,2,()=>({move:[0,1]}));assert.equal(m.end,'won');});
  const label=playSaveSlot('work',simpler.camp);
  const copy=parseWork(workFile({name:idea.title,id:'original'},simpler).body);
  assert.equal(label,playSaveSlot('work',copy.game.camp));
  assert.notEqual(label,playSaveSlot('work',repeat.game.camp));
  const edited=apply('original',repeat.game,[{op:'set',of:'field',id:'original',k:'startX',v:2}]);
  assert.ok(edited.game,edited.why);
  assert.deepEqual(edited.game.camp.responses,board.camp.responses);
  assert.equal(edited.game.camp.spawn[0],2);
  assert.equal(repeat.game.camp.spawn[0],0);
});

test('the real studio entry uses the new protocol, preserves gaps and never silently substitutes a card',async()=>{
  const parts=[idea,{open:['field']},{...cargo,cannot:['没有外壳']}];
  const reply=async()=>Response.json({choices:[{message:{content:JSON.stringify(parts.shift())}}]});
  const r=await makeFirst(R,{text:'空白',inventRules:true,key:'test',fetchImpl:reply});
  assert.ok(r.game,r.why);
  assert.equal(r.report.origin,'online-creation');
  assert.equal(r.report.calls,3);
  assert.deepEqual(r.report.design,idea);
  assert.deepEqual(r.game.camp.creation.gaps,['没有外壳']);
  const absent=await generate([idea,{open:['scene']},{cannot:['没有这项操作']}]);
  assert.ok(!absent.game);assert.deepEqual(absent.cannot,['没有这项操作']);
  const refused=await makeFirst(R,{text:'x',inventRules:true,expected:['hold'],key:'test',fetchImpl:reply});
  assert.equal(refused.calls,0);
});

test('unknown logic, infinite grids, executable content and unrecognized world signals fail closed',()=>{
  for(const edit of [{logic:'missing'},{pieces:[{kind:'terrain',size:[1e8,3],at:[0,0,0]}]},
    {pieces:[{kind:'label',text:'<script>',at:[1,2,3]}]}, {pieces:[{kind:'other'}]}])
    assert.throws(()=>testGame({...cargo,camp:{...cargo.camp,...edit}}));
  for(const r of [{on:'other',result:'won'},{on:'press',effects:[{give:'absent'}]},{on:'press',effects:[{open:'absent'}]}]){
    const x=testGame({...cargo,camp:{...cargo.camp,responses:[r]}});
    assert.ok(checkDraft(R,'original',x).length);
  }
});

test('inspect room construction independently, break a real wall then finish, not a disguised floor',()=>{
  const game=testGame({how:'打通墙壁',camp:{
    start:'one',goal:'two',rooms:[{id:'one',at:[0,0]},{id:'two',at:[0,1]}],links:[{a:'one',b:'two',via:'breakable'}]}});
  assert.equal(game.camp.creation.floor,false);
  start(game,(sc,m)=>{
    const forward=()=>({move:[0,1]});
    run(sc,1.6,forward);
    assert.equal(m.end,null);
    assert.ok(sc.ch.feet[2]<12);
    run(sc,4,t=>({attack:t%.45<.08}));
    run(sc,1.85,forward);
    assert.equal(sc.world.state.counts.break,1);
    assert.equal(m.end,'won');
  });
});

test('cargo only emits after actual lifting and placement, with a visible effect and no card',()=>{
  const example=structuredClone(cargo);
  example.camp.responses=[
    {on:'lift',match:{id:'bag'},effects:[{flag:'held'}]},
    {on:'place',when:{flag:'held'},result:'won',text:'放下了'}];
  start(testGame(example),(sc,m)=>{
    const press=()=>run(sc,.08,()=>({talk:true}));
    run(sc,.2);press();
    assert.equal(sc.world.state.flags.held,true);
    assert.equal(m.end,null);
    run(sc,.3);press();
    assert.equal(m.end,'won');
    assert.equal(m.choice().about,'放下了');
    m.cancel();assert.equal(m.choice(),null);
    m.showGuide();assert.deepEqual(m.choose(0),{restartCreation:true});
  });
});

test('native combat events, existing stats, and new objectives share a scene',()=>{
  const game=testGame({how:'翻滚',camp:{pieces:[{kind:'tree',id:'fir',at:[3,0,1]}],
    responses:[{source:'combat',on:'roll',match:{by:'hero'},result:'won'}]}});
  start(game,(sc,m)=>{
    run(sc,.5);assert.equal(m.end,null);
    run(sc,.2,()=>({roll:true}));
    assert.equal(m.end,'won');
  });
});

test('references are repaired by the author, with actual item and object ids, and the complete book can be searched', async()=>{
  const bad=structuredClone(board);
  bad.camp.pieces.at(-1).when={has:'a sentence'};
  const calls=[];
  const r=await generate([idea,{search:['*']},{open:['plate','conditions']},bad,board],(_,p)=>calls.push(p));
  assert.ok(r.game,r.why);
  assert.equal(r.trace[2].all,true);
  assert.match(calls[2],/part\./);
  assert.match(calls[4],/没有可用的 has/);
  assert.match(calls[4],/tap、lock、door、port/);
  assert.deepEqual(r.game.camp.pieces.slice(1),board.camp.pieces);
  assert.equal(r.rejected.length,1);
});

async function replay(round,source='round') {
  const data=JSON.parse(fs.readFileSync(new URL('../docs/data/acceptance/discovery/'+source+round+'.json',import.meta.url),'utf8'));
  let i=0;
  const r=await firstGeneration(R,data.wish,{inventRules:true,answer:async(_,info)=>{
    assert.equal(data.requests[i].step,info.step);
    return JSON.parse(data.raw[i++]);
  }});
  assert.ok(r.game,r.why);
  assert.equal(i,data.calls);
  assert.deepEqual(r.design,data.design);
  // Preserve the model's requests and opened pages. Only the live book's
  // search ranking can evolve when capabilities are added.
  const expected=structuredClone(data.trace);
  const book=capabilityBook();
  for(const step of expected)if(step.results?.length)step.results=findPages(book,step.results.map(x=>x.term));
  assert.deepEqual(r.trace,expected);
  assert.deepEqual(r.rejected,data.rejected);
  const {camp}=JSON.parse(data.raw.at(-1));
  assert.deepEqual(r.game.camp.pieces.slice(r.game.camp.creation.floor?1:0),camp.pieces);
  assert.deepEqual(r.game.camp.responses,camp.responses);
  assert.deepEqual(r.game.camp.physics,camp.physics);
  return r.game;
}

test('blank #15 builds a real mover, but its recorded rule wins at takeoff, even off the platform',async()=>{
  const g=await replay(15);
  start(g,(s,m)=>{
    assert.equal(s.level.movers.length,1);
    run(s,.4);
    assert.equal(m.end,null);
    const z=s.ch.feet[2];
    run(s,.15,()=>({jump:true,jumpPressed:true}));
    assert.equal(m.end,'won');
    assert.equal(s.ch.mode,'air');
    assert.ok(Math.abs(s.ch.feet[2]-z)<.05);
  });
});

test('ground contact reports the support sampled by the controller, not just a button or a horizontal position',()=>{
  const make=id=>testGame({how:'一块地面到另一块',floor:false,camp:{spawn:[0,0,1],
    pieces:[{kind:'box',at:[0,-1,0],id:'first',size:[6,1,4]},{kind:'box',at:[0,-1,4],id:'next',size:[6,1,4]}],
    responses:[{on:'jump',match:{id:'first'},effects:[{flag:'leapt'}]},
      {on:'land',match:{id},when:{flag:'leapt'},result:'won'}]}});
  const g=make('next');
  start(g,(s,m)=>{
    run(s,.25); run(s,.12,()=>({jump:true})); run(s,1);
    assert.equal(s.world.state.flags.leapt,true);
    assert.equal(s.world.state.counts.land,1);
    assert.equal(m.end,null);
    run(s,1,t=>({move:[0,1],jump:t<.25}));
    assert.ok(s.ch.feet[2]>2);
    assert.equal(m.end,'won');
  });
  assert.ok(checkDraft(R,'original',make('missing')).some(s=>s.includes('missing')));
});

test('entire desktop reply: break through, ride the raft, free all three, or time out without reaching the island',async()=>{
  const g=await replay(2,'desktop');
  assert.equal(g.camp.creation.floor,false);
  assert.equal(g.camp.creation.gaps.length,5);
  assert.equal(g.camp.plays,undefined);
  assert.equal(g.camp.invention,undefined);
  start(g,(s,m)=>{
    const walk=(seconds,x,z)=>run(s,seconds,()=>({move:[x,z]}));
    const hit=()=>run(s,2,t=>({attack:t%.5<.12}));
    const flags=s.world.state.flags;
    assert.equal(m.chips()[0].text,'剩余 75 秒');
    const notices=[];
    const step=m.step;
    m.step=(...args)=>{step(...args);notices.push(...m.events.map(e=>e.text));};
    run(s,.25);walk(.41,1,0);walk(.8,0,1);hit();
    assert.ok(flags.cutRight && !flags.cutLeft && !flags.crossing);
    walk(3.04,0,1);run(s,.23);
    assert.ok(flags.crossing && flags.reachedReef && !flags.rodeRaft);
    walk(.4,-1,0);walk(.55,0,1);hit();
    assert.ok(flags.branchCut);
    run(s,4);walk(.6,0,1);
    assert.equal(s.ch.ground.id,'raft');
    const before=s.ch.feet[2];
    run(s,6.15);
    assert.ok(s.ch.feet[2]-before>9 && flags.rodeRaft && !flags.rescueReady);
    run(s,.84,t=>({move:[0,1],jump:t<.32}));run(s,.35);
    assert.ok(flags.rescueReady);
    walk(.48,0,1);hit();
    walk(.73,1,0);walk(.19,0,1);hit();
    assert.ok(flags.freeB && flags.freeC && !flags.freeA);
    assert.equal(m.end,null);
    walk(1.42,-1,0);walk(.23,0,1);hit();
    assert.ok(flags.freeA);
    assert.ok(notices.some(s=>s.includes('浮木')));
    assert.deepEqual(m.chips(),[]);
    assert.equal(m.end,'won');
  });
  start(g,(s,m)=>{
    run(s,74.9);assert.equal(m.end,null);
    run(s,.2);assert.equal(m.end,'lost');
  });
});

test('blank studio desktop recording: all twelve deliveries work with only walking and interaction',async()=>{
  const game=await replay(4,'desktop');
  // These are playthrough inputs for this recording, never sent to the author.
  const letters=['UU','LUUL','RUUU','ULUURU','ULU','UULU','LURUUL','UDRUU','RULU','LRUUL','UUULRU','UDLUUL'];
  start(game,(s,result)=>{
    const objects=s.mods.find(m=>m.id==='objects').byId;
    const state=id=>objects.get(id).state;
    run(s,1);
    for(const [index,inputs] of letters.entries()){
      assert.equal(state('chapter'),'p'+(index+1));
      for(const direction of inputs){
        const button=objects.get('key'+direction);
        for(let i=0;i<240;i++){
          const dist=button.at[0]-s.ch.feet[0];
          if(Math.abs(dist)<.25)break;
          run(s,DT,()=>({move:[Math.sign(dist),0]}));
        }
        run(s,.24);
        run(s,.085,()=>({talk:true}));
        run(s,.07);
        for(let j=0;j<110 && button.state==='busy' && !result.end;j++)run(s,.1);
        run(s,.28);
      }
      assert.equal(state('win'+(index+1)),'on');
      if(index<11)assert.equal(result.end,null);
    }
    assert.equal(result.end,'won');
    assert.equal(s.world.state.wallet.gold,17);
  });
});

test('桌面原稿重放，以正常指针事件对照传播时间、惯性、加速、刹车、转向和碰撞',async()=>{
  const {camp}=await replay(5,'desktop');
  const probe=(fn)=>{
    const sc=makeScene(R,camp);
    try{return fn(sc.dynamics,sc.dynamics.byId.get('paper'));}
    finally{sc.dispose();}
  };
  const click=(s,point)=>{
    for(const on of ['down','up','tap'])s.input({on,point});
  };
  probe((s,b)=>{
    const initial=b.at;
    click(s,[7,17.75]);
    s.advance(.075);assert.deepEqual(b.at,initial);assert.equal(b.speed,0);
    s.advance(.025);assert.ok(b.speed>10);
    const events=s.advance(.9);
    const contact=events.find(e=>e.type==='enter'&&[e.a,e.b].includes('lamp1'));
    const echo=events.find(e=>e.type==='pulse');
    assert.ok(Math.abs(echo.time-contact.time-.5)<1e-7);
    assert.equal(s.vars.lit,1);assert.equal(s.vars.spent,1);
  });
  const motion=point=>probe((s,b)=>{
    click(s,[7,17.75]);s.advance(.15);
    if(point)click(s,point);
    s.advance(.3);return b.velocity;
  });
  const drift=motion();
  assert.ok(drift[1]<-5&&drift[1]>-6);
  assert.ok(motion([7,16.6])[1]<-12);
  assert.ok(Math.abs(motion([7,10])[1])<1);
  assert.ok(motion([8.4,15.63])[0]<-6);
  probe((s,b)=>{
    click(s,[6.15,16.72]);s.advance(.5);
    assert.ok(b.velocity[0]>0&&b.velocity[1]<0);
    const ev=s.advance(.2);
    assert.ok(ev.some(e=>e.type==='enter'&&[e.a,e.b].includes('pad2')));
    assert.ok(b.velocity[0]<0&&b.velocity[1]>0);
  });
  probe(s=>{
    for(let i=0;i<6;i++)click(s,[.5,4]);
    s.advance(.45);
    assert.equal(s.vars.rain,0);assert.equal(s.outcome,null);
    s.advance(.3);assert.equal(s.outcome?.result,'lost');
  });
  probe(s=>{
    for(let i=0;i<5;i++)click(s,[.5,4]);
    click(s,[7,17.75]);s.advance(1);
    assert.equal(s.vars.rain,0);assert.equal(s.outcome,null);
    s.advance(4);assert.equal(s.outcome?.result,'won');
  });
});

test('桌面物理稿十二关，只给出按下时间和坐标，逐关点亮、入港并结算',async()=>{
  const {camp}=await replay(5,'desktop');
  // Player inputs only. No state edits, jumps to the goal or response substitutes.
  // Time in seconds since the level started, then x and y.
  const taps=[
    [[0,7,17.75]],[[0,11.4,19.83]],[[0,2.31,20],[3,8.66,10.58]],
    [[0,11.61,19.8]],[[0,2.03,20.88],[2.55,7.22,11.38]],[[0,4.94,19.9]],
    [[0,10.96,19.97]],[[0,3.32,20.05],[2.25,9.79,9.67]],[[0,11.87,20.01],[3,5.57,10.64]],
    [[0,2.52,19.75],[2.4,13.9,9.4]],[[0,1.54,19.02],[2.4,9.21,15.92]],[[0,12.13,19.85],[2.85,3.53,4.19]],
  ];
  assert.equal(camp.physics.levels.length,taps.length);
  let lights=0,drops=0;
  for(const [stage,inputs] of taps.entries()){
    const sc=makeScene(R,camp,{stage}),s=sc.dynamics;
    try{
      for(const [time,x,y] of inputs){
        s.advance(time-s.time+1e-10);
        for(const on of ['down','up','tap'])s.input({on,point:[x,y]});
      }
      s.advance(9);
      assert.equal(s.outcome?.result,'won',s.spec.title);
      assert.equal(s.vars.lit,s.vars.total);assert.equal(s.vars.spent,inputs.length);
      assert.equal(s.vars.landed,1);assert.ok(s.byId.get('w'+(stage+1)).marked);
      if(stage===11)assert.ok(s.byId.get('moon').marked&&s.byId.get('rainVeil').marked);
      lights+=s.vars.lit;drops+=s.vars.spent;
    }finally{sc.dispose();}
  }
  assert.equal(lights,31);assert.equal(drops,19);
});
