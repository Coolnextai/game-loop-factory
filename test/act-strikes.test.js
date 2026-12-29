import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import R from '@dimforge/rapier3d-compat';
import { makeScene, run, DT } from '../src/act/sim.js';

test('同一输入换动作不改命中，换命中不改动作、镜头与脚步', async () => {
  await R.init();
  const read = path => JSON.parse(fs.readFileSync(new URL('../' + path, import.meta.url)));
  const {source, common, variants} = read('docs/data/acceptance/strike-comparison.json');
  function trial(id) {
    const sc = makeScene(R, {...read('src/act/levels/' + source + '.json'), ...common, ...variants[id]}, {combat:true});
    const {ch, cb, phys} = sc, cam = sc.follow(), path = [];
    const target = cb.foes.find(f=>f.id==='dummy-2'), start = [...target.ch.feet];
    let hit, anim;
    try {
      for(let i=0; i<60; i++){
        run(sc, DT, ()=>({attack:i>=4 && i<8, move:i>50?[1,0]:[0,0], yaw:Math.PI}));
        const view = cam.update(DT,{target:ch.feet,look:i>50?[.01,0]:[0,0]});
        path.push([...ch.feet,...view.pos]);
        if (ch.anim.fight?.phase==='active') anim = ch.anim.fight.anim;
        if (cb.events.some(e=>e.type==='hit' && e.to===target.id)) hit ??= i;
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
