import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { Vector3 } from 'three';
import { loadLibrary } from '../src/act/clips.js';
import { createFigure } from '../src/act/figure.js';
import { makeScene, run, DT } from '../src/act/sim.js';

test('同一输入换动作不改命中，换命中不改动作、镜头与脚步', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source, common, variants} = read('docs/data/acceptance/strike-comparison.json');
  const lib = loadLibrary(read('src/act/anim/ual.json'));
  function trial(id) {
    const sc = makeScene(R, {...read('src/act/levels/' + source + '.json'), ...common, ...variants[id]}, {combat:true});
    const {ch, cb, phys} = sc, cam = sc.follow(), path = [];
    const target = cb.foes.find(f=>f.id==='dummy-2'), start = [...target.ch.feet];
    const figure = createFigure(lib, {weapon:'blade'});
    let hit, anim;
    try {
      for(let i=0; i<60; i++){
        run(sc, DT, ()=>({attack:i>=4 && i<8, move:i>50?[1,0]:[0,0], yaw:Math.PI}));
        figure.update(ch.anim, DT);
        const view = cam.update(DT,{target:ch.feet,look:i>50?[.01,0]:[0,0]});
        path.push([...ch.feet,...view.pos]);
        if (ch.anim.fight?.phase==='active') anim = ch.anim.fight.anim;
        if (hit===undefined && cb.events.some(e=>e.type==='hit' && e.to===target.id)) {
          hit=i;
          // Sample the weapon the player actually sees on the first contact frame.
          figure.root.position.fromArray(ch.feet);
          figure.root.rotation.y=ch.yaw;
          const tip=figure.rig.inHand.localToWorld(new Vector3(...figure.rig.edge[1]));
          const [x,y,z]=target.ch.feet;
          const {radius,height}=target.ch.T;
          assert.ok(Math.hypot(tip.x-x,tip.z-z)<radius && tip.y>y+radius && tip.y<y+height-radius,
            id+' 刀尖尚未碰到面前的目标就已结算命中');
        }
      }
      return {path, hit, anim, hp:target.hp, distance:Math.hypot(...start.map((v,j)=>v-target.ch.feet[j]))};
    } finally { cb.nav?.dispose(); phys.world.free(); }
  }
  const a=trial('strike-base'), b=trial('strike-motion'), c=trial('strike-impact');
  assert.ok(a.hit!==undefined && a.hp<20);
  assert.notEqual(a.anim,b.anim);
  assert.deepEqual({...b,anim:a.anim},a);
  assert.deepEqual(c.path,a.path);
  assert.equal(c.anim,a.anim);
  assert.equal(c.hit,a.hit);
  assert.equal(c.hp,20);
  assert.ok(c.distance>3 && a.distance<.3);
});

test('生成动作按真实剑刃判定，前进遇墙停下，攻击不穿墙', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source, common} = read('docs/data/acceptance/strike-comparison.json');
  const {take, result:{strike}} = read('docs/data/acceptance/strike-generated.json');
  const a1 = {...strike, motion:{...strike.motion,take}};
  const lib = loadLibrary(read('src/act/anim/ual.json'));
  for (const wall of [false,true]) {
    const level = {...read('src/act/levels/'+source+'.json'), ...common, strikes:{blade:{a1}}};
    if (wall) level.pieces.push({kind:'box',id:'barrier',at:[-3,0,-32.08],size:[4,3,.15]});
    const sc=makeScene(R,level,{combat:true}), {cb,ch,phys}=sc;
    const target=cb.foes.find(f=>f.id==='dummy-2'), figure=createFigure(lib,{weapon:'blade'});
    let hits=0, top=0;
    try {
      for (let i=0;i<105;i++) {
        run(sc, DT, ()=>({attack:i>=4&&i<8,move:[0,0],yaw:Math.PI}));
        figure.update(ch.anim,DT);
        top=Math.max(top,target.ch.feet[1]);
        if (!cb.events.some(e=>e.type==='hit' && e.to===target.id)) continue;
        hits++;
        assert.equal(ch.anim.fight.phase,'active');
        figure.root.position.fromArray(ch.feet);
        figure.root.rotation.y=ch.yaw;
        // Check against the rendered blade, independently of baked landmarks.
        const [x,y,z]=target.ch.feet;
        const [a,b]=figure.rig.edge.map(p=>figure.rig.inHand.localToWorld(new Vector3(...p)));
        assert.ok(Array.from({length:41},(_,k)=>a.clone().lerp(b,k/40)).some(p=>
          Math.hypot(p.x-x,p.z-z)<target.ch.T.radius && p.y>y && p.y<y+target.ch.T.height));
      }
      assert.ok(!cb.hero.act);
      if (wall) {
        assert.ok(ch.feet[2]>-31.75 && ch.feet[2]<-31.55);
        assert.equal(hits,0); assert.equal(target.hp,20);
      } else {
        assert.equal(hits,1); assert.equal(target.hp,9.6);
        assert.ok(top>.6 && target.ch.feet[2]<-34);
        assert.ok(Math.abs(ch.feet[2]+32.11)<.01 && Math.abs(ch.feet[0]+2.82)<.01);
      }
    } finally { cb.nav?.dispose(); phys.world.free(); }
  }
});
