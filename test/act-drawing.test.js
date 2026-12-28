import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as T from 'three';
import R from '@dimforge/rapier3d-compat';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { firstGeneration, firstInstructions } from '../src/act/first.js';
import { FIRST_STARTERS, FIRST_LEVEL } from '../src/act/first-example.js';
import { apply, checkDraft, firstPrompt } from '../src/act/remake.js';
import { workFile, parseWork } from '../platform/src/works.js';
import { directionOf, drawingOf, DRAWINGS, HERO } from '../src/act/direction.js';
import { drawingPass, pictureSize } from '../src/act/drawing.js';
import { steppedPart, pixelActors, pixelWeapon, indexedPalette, swatches } from '../src/act/pixel-art.js';
import { LOOKS } from '../src/act/looks.js';
import { partsOf, costume } from '../src/act/artkit.js';
import { buildDrawing } from '../scripts/drawing-pack.mjs';
import { drawingGaps, pixelGaps, whiteboxGaps } from '../scripts/scene-review.mjs';
import { digest } from '../scripts/review-receipt.mjs';
import { rehearsals } from '../scripts/scene-study.mjs';

const read = file => readFile(new URL('../'+file,import.meta.url));
test('scaled scenes made of cells resolve them before drawing native labels and bars',()=>{
  const scene=new T.Scene(), text=new T.Group(), bar=new T.Group();
  const camera=new T.PerspectiveCamera(), hero={root:new T.Group()};
  let frames=[], target;
  const renderer={
    domElement:{width:960,height:540}, autoClear:true,
    info:{autoReset:true,reset(){frames=[];},render:{}},
    getPixelRatio:()=>1,
    setRenderTarget(t){target=t;},
    render(s){frames.push({target,scene:s,material:s.children[0]?.material,clear:this.autoClear});},
  };
  const pass=drawingPass(renderer,scene,false,[{bar:{mesh:bar}}],text);
  const draw=id=>{pass.draw(id,camera,hero);return frames;};
  const [world,cells,screen,labels]=draw('retro');
  assert.deepEqual([cells.target.width,cells.target.height],[640,360]);
  assert.equal(cells.target.depthBuffer,false);
  assert.equal(cells.material.uniforms.paint.value,world.target.texture);
  assert.equal(screen.material.uniforms.depths.value,world.target.depthTexture);
  assert.equal(screen.material.uniforms.colours.value,cells.target.texture);
  assert.deepEqual(screen.material.uniforms.outputSize.value.toArray(),[960,540]);
  assert.equal(screen.target,null);
  assert.equal(labels.target,null);
  assert.equal(labels.clear,false);
  assert.deepEqual(labels.scene.children,[text,bar]);
  // Every drawing in cells works a cell out once, however many pixels of the screen it covers.
  { const [,own,end]=draw('pixel'); assert.deepEqual([own.target.width,own.target.height],[800,450]); assert.equal(end.target,null); assert.equal(end.material.uniforms.colours.value,own.target.texture); }
  // A smooth drawing is finished on a page of its own size first: only the last step knows the screen.
  for(const id of ['cel','ink','badlands']) { const [w,own,end,over]=draw(id); assert.ok(own.target && !end.target && !over.target,id); assert.equal(end.material.uniforms.sheet.value,own.target.texture); assert.equal(w.target.width,own.target.width); }
  assert.equal(draw('retro')[1].target,cells.target);
  renderer.domElement={width:320,height:180};
  assert.equal(draw('retro').length,3);
  let disposed=0;
  for(const item of [cells.target,screen.material]) item.addEventListener('dispose',()=>disposed++);
  pass.release();
  assert.equal(disposed,2);
  assert.equal(text.parent,scene);
  assert.equal(bar.parent,scene);
  assert.ok(renderer.autoClear&&renderer.info.autoReset);
});

test('a drawing is independent of theme, authored controls, simplification and locked equipment after export',async()=>{
  await R.init();
  assert.equal(drawingOf('valley').id,'original');
  assert.ok(firstInstructions().includes('artStyle'));
  const {text,data}=FIRST_STARTERS[0];
  const parts={artStyle:'cel',worldStyle:'valley',feedback:'off',petLook:'coast',flowers:'mixed',journal:'list'};
  const original=await firstGeneration(R,text,{answer:()=>structuredClone({...data,parts})});
  assert.ifError(original.why);
  let {game}=original;
  assert.equal(game.camp.parts.artStyle,'cel');
  assert.ok(firstPrompt(FIRST_LEVEL,game,'只改画风').includes('artStyle'));
  for(const [id,v] of [['artStyle','ink'],['worldStyle','lunar'],['artStyle','pixel'],['artStyle','retro'],['worldStyle','plain'],['worldStyle','valley']]) {
    const next=apply(FIRST_LEVEL,game,[{op:'part',id,v}]);
    assert.ifError(next.why);
    const want=structuredClone(game.camp);want.parts[id]=v;
    assert.deepEqual(checkDraft(R,FIRST_LEVEL,next.game),[]);
    const file=workFile({base:FIRST_LEVEL,name:data.title},next.game,'画风');
    assert.ifError(file.why);
    game=parseWork(file.body).game;
    assert.deepEqual(game.camp,want);
    assert.equal(directionOf(game.camp).companion,'coast');
  }
  assert.ok(apply(FIRST_LEVEL,game,[{op:'part',id:'artStyle',v:'lunar'}]).why);
  assert.equal(original.game.camp.parts.artStyle,'cel');
});

test('the alternate kit has real geometry, is reproducible and attaches to the shared skeleton',async()=>{
  const sets=new Map();
  for(const {id} of DRAWINGS.slice(1)) {
    const bytes=await read('src/act/assets/drawing-'+id+'.glb');
    assert.ok(bytes.length<260000);
    assert.ok((await buildDrawing(id)).equals(bytes));
    const kit=partsOf((await new GLTFLoader().parseAsync(Uint8Array.from(bytes).buffer,'')).scene);
    assert.ok(kit.broadleaf&&kit.maple);
    for(const name of ['Head','spine_03','neck_01','upperarm_l','lowerarm_r','thigh_r','calf_l'])assert.ok(kit[name],name);
    sets.set(id,kit);
  }
  // Equal triangle counts can describe unrelated trees. Compare the actual
  // vertices, including the two 1,152-vertex canopies.
  for (const part of ['Head','broadleaf','maple']) {
    const models=[...sets.values()].map(k=>digest(Array.from(k[part].geometry.attributes.position.array)));
    assert.equal(new Set(models).size,DRAWINGS.length-1,part);
  }
  for(const kit of [sets.get('pixel'),sets.get('retro')]) {
    assert.ok(kit.pixelBlade&&kit.ball_l&&kit.hand_r);
    const blade = new T.Box3().setFromObject(kit.pixelBlade);
    assert.ok(Math.abs(blade.max.y - 1.02)<.002);
  }
  for (const k of ['post','lantern','panel','eaves','lid','trunk','snowPine','bastion','pad','brazier']) assert.ok(sets.get('retro')[k],k);
});
test('ordinary theme swaps, a reused picture, missing gameplay or a different build cannot prove drawing changes',async()=>{
  const report=JSON.parse(await read('docs/data/drawings/report.json'));
  assert.deepEqual(drawingGaps(report),[]);
  assert.ok(drawingGaps(JSON.parse(await read('docs/data/editions/samples.json'))).length);
  for (const change of [
    r=>r.samples.pop(), r=>r.samples[1].at[0]+=1, r=>r.checks[0].runtime='x', r=>r.checks.pop(),
    r=>r.samples.find(s=>s.id==='pixel'&&s.level==='motion').sprite=false,
    r=>r.switches[0].id='original', r=>r.switches[0].feet[0]+=1,
  ]) {
    const copy=structuredClone(report);change(copy);assert.ok(drawingGaps(copy).length);
  }
  for(const [level,work] of Object.entries(await rehearsals())) {
    const shots=report.samples.filter(r=>r.level===level);
    assert.equal(shots.length,8);
    assert.ok(shots.every(r=>r.work===digest(work)));
    const pictures=new Set();
    for(const id of ['original','cel','ink','pixel']) {
      const file=await read('docs/data/drawings/'+level+'-'+id+'.jpg');
      assert.ok(file.length>10000);pictures.add(digest(file.toString('base64')));
    }
    assert.equal(pictures.size,4);
  }
});

test('step geometry can change and revert without moving joints or tinting an authored garment',()=>{
  const lift=new T.Group(), wing=new T.Group(), sphere=new T.SphereGeometry(.44);
  const bird=new T.Mesh(sphere),tip=new T.Mesh(new T.BoxGeometry(.5,.1,.2));
  lift.add(wing);wing.add(bird,tip);wing.rotation.z=.41;
  const art=pixelActors([{m:{made:true,rig:{lift}}}]);
  const material=bird.material;
  art.apply();
  const stepped=bird.geometry;
  assert.notEqual(stepped,sphere);assert.equal(art.count,1);
  assert.equal(bird.parent,wing);assert.equal(wing.rotation.z,.41);
  assert.equal(bird.material,material);assert.equal(tip.geometry.type,'BoxGeometry');
  stepped.computeBoundingBox();
  assert.ok(Math.abs(stepped.boundingBox.max.y-.44)<.001);
  art.restore();assert.equal(bird.geometry,sphere);assert.equal(art.count,0);
  art.apply();assert.equal(bird.geometry,stepped);
  assert.ok(steppedPart(new T.ConeGeometry(.3,.6)).index.count>0);
  const texture=indexedPalette();
  assert.equal(swatches.length,64);
  assert.ok(texture.image.data.every((v,i)=>i%4!==3||v===255));
  texture.dispose();
});

test('a standard blade can be switched in either socket without overriding a recolour or pistol',()=>{
  const rig={inHand:new T.Group(),onBack:new T.Group(),edge:[]};
  const part=new T.Mesh(new T.BoxGeometry());
  const equip=pixelWeapon(rig);
  for(const g of [rig.inHand,rig.onBack]) g.add(new T.Group());
  rig.onBack.children[0].position.z = .217;
  const weapon={id:'blade',...LOOKS.blade};
  equip(part,weapon);
  for(const g of [rig.inHand,rig.onBack]){
    assert.equal(g.children.length,2);
    assert.ok(!g.children[0].visible&&g.children[1].visible);
  }
  assert.equal(rig.onBack.children[1].matrix.elements[14], .217);
  assert.equal(rig.inHand.children[1].matrix.elements[14], 0);
  equip(null,weapon);
  assert.ok(rig.inHand.children[0].visible&&!rig.inHand.children[1].visible);
  const custom=structuredClone(weapon);custom.parts[0].color='#0000ff';
  rig.edge=[];equip(part,custom);
  assert.ok(rig.inHand.children[0].visible);
  rig.edge=[];equip(part,{id:'pistol',...LOOKS.pistol});
  assert.ok(!rig.inHand.children[1].visible);
});

test('camera and hand regressions or a missing playthrough fail even with good screenshots',async()=>{
  const report=JSON.parse(await read('docs/data/pixels/report.json'));
  assert.deepEqual(pixelGaps(report),[]);
  const legacy=JSON.parse(await read('docs/data/pixels/legacy-controls.json'));
  const previous=JSON.parse(await read('docs/data/drawings/report.json'));
  assert.equal(legacy.runtime,previous.runtime);
  const old=legacy.runs.find(r=>r.id==='pixel');
  assert.ok(old.tilt.renderPitch===old.base.renderPitch && old.tilt.enemy[1]===old.zoom.enemy[1]);
  assert.ok(pixelGaps(previous).length);
  for(const change of [
    r=>r.controls.runs[1].tilt.renderPitch=.70,
    r=>r.controls.runs[2].zoom.from=r.controls.runs[2].tilt.from,
    r=>r.controls.runs[1].poses.forEach(p=>{p.glove=false;}),
    r=>r.controls.runs[2].poses.forEach(p=>{p.sword=false;}),
    r=>r.controls.runs[1].arc.bladeSamples=1,
    r=>r.checks.splice(1,1),
    r=>r.samples.find(s=>s.id==='retro'&&s.level==='companion').steppedParts=0,
    r=>r.switches.pop(),
    r=>r.controls.runtime='b'.repeat(64),
  ]){
    const copy=structuredClone(report);change(copy);assert.ok(pixelGaps(copy).length);
  }
  for (const [level,work] of Object.entries(await rehearsals())){
    const set=new Set();
    const archived=['original','cel','ink','pixel','retro'];
    for(const id of archived){
      const rows=report.samples.filter(s=>s.level===level&&s.id===id);
      assert.equal(rows.length,2);assert.ok(rows.every(s=>s.work===digest(work)));
      const shot=await read('docs/data/pixels/'+level+'-'+id+'.jpg');
      assert.ok(shot.length>10000);set.add(digest(shot.toString('base64')));
    }
    assert.equal(set.size,archived.length);
  }
});

test('a shared camera shift across all dressed versions still fails the whitebox comparison', () => {
  const sample = (id, x) => {
    const shot = { art: id === 'plain' ? 'plain' : 'valley', from: [x, 2, -4], controller: [0, 2, -4],
      dir: [0, 0, 1], feet: [0, 0, 0], enemy: [480, 243] };
    return { id, base: shot, tilt: shot, outward: shot, zoom: shot };
  };
  const check = runs => whiteboxGaps({ runs }, ['pixel']);
  const plain = sample('plain', 0);
  const good = [sample('original', 0), sample('pixel', 0)];
  assert.deepEqual(check([plain, ...good]), []);
  assert.ok(check(good).length);
  assert.ok(check([plain, sample('original', .78), sample('pixel', .78)]).length);
  good[1].zoom = { ...good[1].zoom, enemy: [507, 255] };
  assert.ok(check([plain, ...good]).some(gap => gap.includes('zoom')));
});

test('大图布防用同一组灯，增加、熄灭和拆除火焰不会改变灯的数量',async()=>{
  const {addModMeshes}=await import('../src/act/modview.js');
  const scene=new T.Scene(), shapes=[];
  const update=addModMeshes(scene,[{id:'line',shapes:()=>shapes}],null,{trails:{frontier:true}});
  const lights=()=>scene.children.filter(c=>c.isPointLight);
  const original=lights();
  assert.equal(original.length,2);
  for(const x of [12,6,2]) {
    shapes.push({id:'lamp-'+x,type:'parts',rank:0,at:[x,0,0],lit:true,
      parts:[{shape:'box',at:[0,0,0],size:[1,1,1],color:'#f95'}]});
    update([0,0,0]);
    assert.deepEqual(lights(),original);
  }
  assert.deepEqual(lights().map(l=>l.position.x),[2,6]);
  shapes.length=0;
  update([0,0,0]);
  assert.deepEqual(lights(),original);
  assert.ok(lights().every(l=>l.visible && l.intensity===0));
});

for (const parallel of [false,true]) test('场景、俯视、画风和血条在第一次绘制前准备，重复帧不再提交编译 '+parallel,async()=>{
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(),hero={root:new T.Group()};
  const work=[];
  let complete,target;
  const gate=new Promise(r=>{complete=r;});
  const renderer={
    domElement:{width:960,height:540},
    info:{autoReset:true,reset(){},render:{},programs:[{getUniforms(){work.push('inspect');}}]},
    extensions:{has:key=>parallel && key==='KHR_parallel_shader_compile'},
    getPixelRatio:()=>1,
    setRenderTarget(t){target=t;},
    compile(){work.push(target?'world':'output');},
    compileAsync(){this.compile();return gate;},
    render(){work.push('draw');},
  };
  const pass=drawingPass(renderer,scene,false,[],new T.Group(),true);
  pass.draw('cel',camera,hero);
  // The world twice (what is there, what may come), the drawing on its page, then the last step and the labels on the screen.
  assert.deepEqual(work.slice(0,5),['world','world','world','output','output']);
  if(parallel) {
    assert.equal(work.length,5);
    assert.equal(target,null);
    complete();
    await new Promise(r=>setImmediate(r));
  }
  pass.draw('cel',camera,hero);
  assert.equal(work[5],'inspect');
  assert.equal(work[6],'draw');
  assert.ok(work.slice(6).every(w=>w==='draw'));
  pass.release();
});

test('the hero is one person in every theme and drawing, and only the paint changes',async()=>{
  const load=async file=>partsOf((await new GLTFLoader().parseAsync(Uint8Array.from(await read('src/act/'+file)).buffer,'')).scene);
  const person=await load(HERO), names=Object.keys(await load('assets/expedition.glb')).filter(n=>/^(Head|neck|spine|pelvis|upperarm|lowerarm|hand|thigh|calf|foot|ball)/.test(n));
  assert.equal(names.length,19);
  for(const name of names)assert.ok(person[name],name);
  const bones=names.map(name=>Object.assign(new T.Bone(),{name}));
  const bodyMeshes=bones.map(b=>{const m=new T.Mesh();b.add(m);return m;});
  const rig={root:new T.Group(),bodyMeshes,rest:Object.fromEntries(names.map(n=>[n,new T.Vector3()])),mats:[new T.MeshLambertMaterial()]};
  const change=costume(rig), worn=()=>bones.map(b=>b.children.filter(c=>c.visible));
  const paints=new Set();
  for(const theme of ['expedition','coast','lunar']) {
    const base=await load('assets/'+theme+'.glb');
    for(const {id} of DRAWINGS) {
      const kit=id==='original' ? base : {...base,...await load('assets/drawing-'+id+'.glb'),drawing:id};
      assert.ok(change(kit,person));
      const shown=worn();
      assert.ok(shown.every((list,i)=>list.length===1&&list[0].geometry===person[names[i]].geometry),theme+' '+id);
      paints.add(shown[0][0].material);
    }
  }
  assert.equal(paints.size,DRAWINGS.length,'one coat of paint per drawing, shared by the themes');
  // A missing hero file keeps a whole person from the kit instead of a half-dressed one.
  const kit=await load('assets/coast.glb');
  for(const body of [null,{Head:person.Head}]) {
    assert.ok(change(kit,body));
    assert.ok(worn().every((list,i)=>list[0].geometry===kit[names[i]].geometry));
  }
  assert.equal(change(null,person),false);
  assert.ok(bodyMeshes.every(m=>m.visible));
});

test('a smooth drawing gets every pixel of the screen, a slow device keeps readable lines, and cells are whole pixels',()=>{
  const screens=[[1366,650],[1920,970],[2560,1330],[2880,1580],[1688,780]];
  for(const [W,H] of screens) {
    for(const id of ['original','cel','ink','badlands']) {
      const {w,h}=pictureSize(id,W,H); assert.deepEqual([w,h],[W,H],`${id} ${W}×${H}`);
      const worst=pictureSize(id,W,H,false,.3); assert.ok(Math.max(worst.h,worst.w*.55)>=Math.min(689,H),`${id} ${W}×${H} 降到底只剩 ${worst.h} 行`);
    }
    const {k}=pictureSize('pixel',W,H); if(1/k>=2) assert.equal(1/k,Math.round(1/k),`像素格 ${1/k}`);
  }
  // Beyond that the picture is painted smaller, and still finer than a laptop's.
  assert.ok(pictureSize('cel',3840,1940).w>=2880);
  // A slow device gives up detail in the smooth drawings only: cells never change size under the player.
  assert.deepEqual(pictureSize('pixel',1920,970,false,1),pictureSize('pixel',1920,970));
});

test('a dense screen gets two pixels of picture to a point and is stretched with care, a card to spare draws more than is shown',()=>{
  const phone=pictureSize('cel',2532,1170,false,1,2/3); assert.deepEqual([phone.w,phone.h],[1688,780]);
  const fine=pictureSize('cel',1920,970,false,1,1.5); assert.ok(fine.k>1.4 && fine.k<=1.5);
  assert.ok(pictureSize('cel',3840,1940,false,1,1.5).h<=2160,'再有余力也有上限');
  for(const id of ['pixel','retro']) assert.deepEqual(pictureSize(id,1920,970,false,1,1.5),pictureSize(id,1920,970),'格子不能变大小');
  const scene=new T.Scene(), sizes=[], freed=[]; let target;
  const renderer={domElement:{width:2532,height:1170},autoClear:true,info:{autoReset:true,reset(){},render:{}},getPixelRatio:()=>3,setRenderTarget(t){target=t;},render(s){const m=s.children[0]?.material;sizes.push([target?.width||0,m?.uniforms?.spare?.value]);if(target&&!freed.includes(target)){freed.push(target);}}};
  const pass=drawingPass(renderer,scene,false,[],new T.Group()); pass.draw('cel',new T.PerspectiveCamera(),{root:new T.Group()});
  // painted, drawn, then smoothed and stretched in one go over the screen
  assert.deepEqual(sizes.slice(0,3),[[1688,undefined],[1688,undefined],[0,1688/2532]]); assert.equal(pass.sample.fine,1,'这不算降画质');
  let gone=0; for(const t of freed) t.addEventListener('dispose',()=>gone++); pass.release(); assert.equal(gone,freed.length); assert.equal(gone,2);
});
