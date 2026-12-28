// What the gameplay modules draw (their shapes(), mods/index.js), in whitebox:
//   ring  a ring on a thin pole standing at `at`, or hanging in the air at `ring` (air: no pole);
//         `hot`: the one the crosshair is on, drawn in green. The pole is only
//         drawn: nothing stands in the way there.
//   mark  where the crosshair holds (a small ball at `at`): green when a shot would hold there,
//         grey when not (too far, a surface the hook does not hold, no ropes left in the air).
//   rope  a thin line from the hero's chest (chest m above the feet drawn this frame) to `to`.
//   person  a figure (lavender, unarmed) standing at `at`, facing `yaw`, breathing (the idle clip)
//   sign  a stone slab of `size` standing at `at`, facing `yaw`
//   altar  a gold block of `size` (an altar's cards: mods/cards.js), its top cube turning while it is open;
//          grey while its room's foes stand, grey with no top cube once spent
//   stuck   a weapon thrown, standing in the ground where it fell (look: whose), a light over it to find it by
//   pickup  a small thing bobbing and turning over the floor: a gold coin, or a cube coloured by what
//           it is (a potion red, gear steel, a material tan, a quest item violet) (mods/things.js)
//   chest   a brown box of `size`, its lid up once opened
//   board   a wooden board on two posts with notes pinned on it
//   boat    a rowing boat at a landing (mods/raid.js): where a night's raid starts, or where it gets away
//   plot    a stake with a plank (mods/town.js): a building to pay for; green once it is built
//   gate    a stone frame round a wall of the opening's size: blue while it can be walked into, dark while not
//   post    a place to put a thing on (mods/line.js): a ring on the ground, breathing
//   parts   a thing made of plain parts (made.js createThing: what is put on a line, the kept thing): its 'aim' parts
//           turn to `aim`, its 'flame' parts flicker; `lit`: a light in it; `hit`: it flashes red; a bar over it
//           while hp < hpMax; `flash`: release recoil, the projectile belongs to combat
// Meshes are made the first time a shape's id is seen and hidden when it is not there; a ring the
// camera is right by (just pulled past it) is hidden too, so it does not fill the view.
import { rangeStamp, groundPatch } from './range-art.js';
import { crewSignal } from './hearth.js';
import { createWaysView } from './ways-view.js';
import * as THREE from 'three';
import { cargoMesh, surfaceMesh } from './field-view.js';
import { landmark } from './landmark.js';
import { fieldSign } from './outing-art.js';
import { createFigure } from './figure.js';
import { fitLabel, residentLabel } from './view.js';
import { winch } from './watch-fight.js';
import { tailorFor } from './resident-art.js';
import { FOLK, scaleOf, embody, bearing, nameAt } from './folk.js';
import { hearthFire, fireGlow, signalLamp } from './hearth.js';
import { harvest, watchTower, spoils } from './camp-art.js';
import { createThing } from './made.js';
import { LOOKS } from './looks.js';
import { dressPart } from './finery.js';
import { costume } from './artkit.js';

const COLORS = { ring: '#5d6670', hot: '#4caf50', pole: '#8b939b', rope: '#3b3f44', no: '#9aa1a8', person: '#c4a8e0', sign: '#8d8478', altar: '#d4a73c', altarOff: '#6f675a',
  gold: '#e0b840', consumable: '#e05a6a', gear: '#8fb3d9', material: '#b09a7a', quest: '#c78ae0', chest: '#8a5a2b', lid: '#6e4520',
  wood: '#9a7a4e', note: '#efe6cf', stone: '#7d7a74', gateOpen: '#5b8fd6', gateShut: '#3a3d42' };

export function addModMeshes(scene, mods, mat, { lib = null, ground = null, states = null, trails = null, debris = null, styled = () => false, kit = () => null, folk = false } = {}) {
  const list = mods.filter((m) => m.shapes);
  if (!list.length) return null;
  const meshes = new Map();
  // Three keys lit shaders by the number of lights. A fire trap must
  // not cause the whole scene to recompile during a wave. Keep a small
  // fixed set on the scene, even when no moving flame is in range.
  const lamps = [], sources = [];
  if (trails?.frontier && list.some(m=>m.id==='line')) {
    for (let i=0;i<2;i++) {
      const lamp=new THREE.PointLight('#ffb060',0,9,1.6);
      lamps.push(lamp);
      scene.add(lamp);
    }
  }
  const ways = list.some((m) => m.id === 'pets') ? createWaysView(scene) : null;
  // plain colours: the grid of the level's material turns a thin ring into mostly lines
  const flat = (color) => new THREE.MeshLambertMaterial({ color });
  const ringMat = flat(COLORS.ring); const hotMat = flat(COLORS.hot); const ropeMat = flat(COLORS.rope); const noMat = flat(COLORS.no);
  const Y = new THREE.Vector3(0, 1, 0);

  // Additional ornament follows the actual placement. No synthetic combat or build states.
  const finish = new THREE.MeshLambertMaterial({ vertexColors: true });
  function mount(g, part) {
    const slot = g.userData;
    if (slot.trimPart === part) return;
    if (slot.ornament) slot.ornament.visible = !!part;
    if (part) {
      slot.ornament ??= new THREE.Mesh(part.geometry, finish);
      slot.ornament.geometry = part.geometry;
      slot.ornament.matrixAutoUpdate = false;
      slot.ornament.matrix.copy(part.matrixWorld);
      if (!slot.ornament.parent) g.add(slot.ornament);
    }
    slot.trimPart = part;
  }

  // Attach to the same animated head as the rig. Never change its collider.
  function headwear(rig, job) {
    const hat = new THREE.Group(), bone = rig.B('Head');
    hat.applyMatrix4(bone.matrixWorld.clone().invert().multiply(new THREE.Matrix4().setPosition(rig.rest.Head)));
    bone.add(hat);
    const add = (geo, color, x, y, z) => {
      const m = new THREE.Mesh(geo,flat(color));
      m.position.set(x,y,z); hat.add(m); return m;
    };
    const brass = '#ffc158';
    if (job === 'smith') {
      for (const dx of [-.092,.092]) {
        add(new THREE.TorusGeometry(.081,.023,6,12),brass,dx,.253,.26);
        add(new THREE.CircleGeometry(.078,12),'#235266',dx,.253,.259);
      }
      add(new THREE.BoxGeometry(.41,.05,.08),'#4c312d',0,.253,.2);
      add(new THREE.CylinderGeometry(.204,.269,.111,12),'#80312c',0,.328,-.016);
      add(new THREE.CylinderGeometry(.265,.27,.022,12),brass,0,.285,-.016);
    } else if (job === 'keeper' || job === 'herbal') {
      for (const side of [-1,1]) {
        add(new THREE.ConeGeometry(.095,.21,7),'#e16451',side*.145,.367,0).rotation.z=-side*.3;
        add(new THREE.SphereGeometry(.064,8,6),brass,side*.18,.188,.06);
      }
    } else {
      const green = job === 'ranger' || job === 'tamer';
      const cloth = { ranger: '#205450', tamer: '#8a5a2c', hawker: '#2a4a8a' }[job] || '#ac5435';
      add(new THREE.CylinderGeometry(.305,.316,.046,14),cloth,0,.265,.024);
      add(new THREE.CylinderGeometry(.142,.222,.157,14),cloth,0,.344,.014);
      add(new THREE.CylinderGeometry(.208,.222,.036,14),brass,0,.31,.014);
      if (green) add(new THREE.SphereGeometry(.088,7,6),'#b1efa0',.215,.398,0).scale.set(.47,1.47,.35);
    }
    return hat;
  }

  // The camp's batched structures own their geometry
  // and materials. Sell, destroy or rebuild without retaining invisible towers.
  function releaseFort(id, g) {
    g.removeFromParent();
    g.traverse(o => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    meshes.delete(id);
  }
  function make(s) {
    const g = new THREE.Group(); scene.add(g);
    if(s.type==='object'){
      const mesh=new THREE.Mesh(new THREE.BoxGeometry(1,1,1),flat(s.color));
      mesh.castShadow=mesh.receiveShadow=true;
      g.add(mesh);
    }else if(s.type==='landmark')g.userData.landmark=landmark(g,s,residentLabel,fitLabel);
    else if(s.type==='cargo')g.userData.cargo=cargoMesh(g,s,finish);
    else if(s.type==='surface')g.userData.pool=surfaceMesh(g);
    else if(s.type==='fieldSign') g.add(fieldSign(s.model,s.aim));
    else if (s.type === 'beacon') {
      const basin = new THREE.Mesh(new THREE.CylinderGeometry(.84,.4,.53,8),flat('#ad6136'));
      basin.position.y=.765;g.add(basin);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(.78,.088,6,16),flat('#ffca66'));
      rim.rotation.x=Math.PI/2;rim.position.y=1.04;g.add(rim);
      const fire = new THREE.Mesh(new THREE.OctahedronGeometry(.61),new THREE.MeshBasicMaterial({color:'#ff9a38'}));
      fire.position.y=1.55;g.add(fire);
      const heart=new THREE.Mesh(new THREE.OctahedronGeometry(.36),new THREE.MeshBasicMaterial({color:'#fff196'}));
      heart.position.y=1.92;g.add(heart);
      const spark=new THREE.Mesh(new THREE.OctahedronGeometry(.23),new THREE.MeshBasicMaterial({color:'#6df9fa'}));
      spark.position.y=2.75;g.add(spark);
      Object.assign(g.userData,{basin,rim,fire,heart,spark});
      if(trails?.frontier){
        const cage=new THREE.Mesh(signalLamp(),new THREE.MeshLambertMaterial({vertexColors:true}));
        const wick=hearthFire(), halo=fireGlow();
        wick.mesh.scale.set(.337,.375,.337);wick.mesh.position.y=.688;
        halo.scale.setScalar(.96);halo.position.y=1.304;
        g.add(cage,wick.mesh,halo);
        Object.assign(g.userData,{cage,wick,halo});
      }
    } else if (s.type === 'ring') {
      const h = s.ring[1] - s.at[1];
      if (!s.air) { const pole = new THREE.Mesh(new THREE.BoxGeometry(0.08, h - 0.3, 0.08), mat(COLORS.pole)); pole.position.y = (h - 0.3) / 2; g.add(pole); }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.06, 8, 20), ringMat); ring.position.y = h; g.add(ring);
      g.userData.ring = ring;
    } else if (s.type === 'bond' || s.type === 'cast') {
      const m = new THREE.MeshBasicMaterial({ color: s.color, transparent: true, opacity: 0.88, depthWrite: false });
      const rim = new THREE.Mesh(new THREE.TorusGeometry(1, 0.055, 6, 36), m);
      rim.rotation.x = -Math.PI / 2; g.add(rim);
      const mote = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), m); g.add(mote);
      Object.assign(g.userData, { m, rim, mote });
    } else if (s.type === 'mark') {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 12, 8), hotMat); g.add(ball);
      g.userData.ball = ball;
    } else if (s.type === 'gull') {
      // a gull, whitebox: a body block and two wing slabs that flap (mods/life.js)
      const white = flat('#eef0f2');
      g.add(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.42), white));
      const wing = (x) => { const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.18), white); w.geometry.translate(x * 0.18, 0, 0); g.add(w); return w; };
      g.userData.wings = [wing(-1), wing(1)];
    } else if (s.type === 'puff') {
      const m = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.6), new THREE.MeshBasicMaterial({ color: '#9a9ea4', transparent: true, opacity: 0.5, depthWrite: false }));
      g.add(m); g.userData.puff = m;
    } else if (s.type === 'rope') {
      const line = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1, 6), ropeMat); g.add(line);
      g.userData.line = line;
    } else if (s.type === 'person' && lib) {
      const who = folk && FOLK[s.attire] ? s.attire : null; // a body of its own (folk.js)
      const fig = createFigure(lib, { color: COLORS.person, weapon: null, states, ...(who && { scale: scaleOf(who), layer: bearing(who) }) }); g.add(fig.root); // the game's own clips (SU.7)
      const own = who && embody(fig, who);
      g.userData.size = who ? scaleOf(who) : 1; // shorter legs step quicker over the same ground
      g.userData.fig = fig;
      const tailor=trails?.frontier || who ? tailorFor(s.attire) : null;
      g.userData.resident=!!tailor;
      g.userData.dress = costume(fig.rig, true, tailor, own?.fit);
      if (s.attire && !tailor) g.userData.hat = headwear(fig.rig, s.attire);
      if (s.name) { const l = residentLabel(s.name); l.position.y = who ? nameAt(who) : 2.25; g.add(l); g.userData.label = l; } // one on its rounds: its name goes with it
    } else if (s.type === 'sign') {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(...s.size), mat(COLORS.sign)); slab.position.y = s.size[1] / 2; g.add(slab);
    } else if (s.type === 'altar') {
      const on = flat(COLORS.altar); const off = flat(COLORS.altarOff);
      const block = new THREE.Mesh(new THREE.BoxGeometry(...s.size), on); block.position.y = s.size[1] / 2; g.add(block);
      const top = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.4), on); top.position.y = s.size[1] + 0.45; g.add(top);
      Object.assign(g.userData, { top, block, on, off });
    } else if (s.type === 'plume') {
      // A soft shaft over a place worth walking to, seen over the trees from
      // the fire. Unlit, unfogged, no depth written: it hides nothing.
      const m = new THREE.MeshBasicMaterial({ vertexColors: true, color: s.color, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.NormalBlending });
      for (const [r, a] of [[.95, .34], [.36, .62]]) {
        const geo = new THREE.CylinderGeometry(r * 1.25, r, 30, 12, 6, true).translate(0, 15, 0);
        const y = geo.attributes.position, c = new Float32Array(y.count * 4);
        for (let i = 0; i < y.count; i++) { const k = 1 - y.getY(i) / 30; c.set([1, 1, 1, a * Math.min(1, k * 1.5) * Math.min(1, (1 - k) * 12 + .15)], i * 4); }
        geo.setAttribute('color', new THREE.BufferAttribute(c, 4));
        const shaft = new THREE.Mesh(geo, m); shaft.renderOrder = 3; g.add(shaft);
      }
      g.userData.shaft = m;
    } else if (s.type === 'stuck') {
      const L = LOOKS[s.look] || LOOKS.spear, skin = styled() && dressPart(document.body.dataset.drawing || 'cel', L), m = new THREE.Group();
      if (skin) m.add(new THREE.Mesh(skin, new THREE.MeshLambertMaterial({ vertexColors: true })));
      else for (const p of L.parts) { const b = new THREE.Mesh(new THREE.BoxGeometry(...p.size), flat(p.color)); b.position.fromArray(p.at); m.add(b); }
      const tip = Math.max(...L.parts.map((p) => p.at[1] + p.size[1] / 2));
      m.position.y = -tip + .3; const lean = new THREE.Group(); lean.add(m); lean.rotation.set(Math.PI - .34, 0, .16); g.add(lean);
      const light = new THREE.Mesh(new THREE.CylinderGeometry(.1, .16, 7, 8, 1, true), new THREE.MeshBasicMaterial({ color: '#8ff5e0', transparent: true, opacity: .3, depthWrite: false, side: THREE.DoubleSide }));
      light.position.y = 3.5; g.add(light);
    } else if (s.type === 'pickup') {
      if (s.form === 'gold') {
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(.62), flat('#56606c')); rock.scale.y = .8; rock.position.y = .4; g.add(rock);
        g.userData.nuggets = Array.from({ length: s.hits }, (_, i) => {
          const m = new THREE.Mesh(new THREE.OctahedronGeometry(.2), flat('#ffc62e'));
          m.position.set(Math.sin(i * 2.4) * .5, .45 + (i % 3) * .22, Math.cos(i * 2.4) * .5); g.add(m); return m;
        });
        return g;
      }
      if (s.form === 'ore' || s.form === 'berry') {
        const berry = s.form === 'berry';
        for (const side of [-1,0,1]) {
          const crystal = new THREE.Mesh(berry ? new THREE.SphereGeometry(.156,9,6) : new THREE.OctahedronGeometry(.264),
            flat(berry ? '#f04d52' : '#ffa939'));
          crystal.position.set(side*.21,side ? -.025 : .13,0);
          if (!berry) crystal.scale.y = side ? 1.3 : 1.9;
          crystal.rotation.z = -side*.4; g.add(crystal);
          if (berry) {
            const leaf = new THREE.Mesh(new THREE.SphereGeometry(.194,7,5),flat('#499767'));
            leaf.scale.y = .39; leaf.position.set(side*.2,.22,.006); leaf.rotation.z=side*.45; g.add(leaf);
          }
        }
        const light = new THREE.Mesh(new THREE.OctahedronGeometry(.086),new THREE.MeshBasicMaterial({color:'#fffada'}));
        light.scale.y=1.9; light.position.y=.76; g.add(light);
        return g;
      }
      const m = s.gold ? new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.06, 16), flat(COLORS.gold)) : new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.3, 0.3), flat(COLORS[s.kind] || COLORS.material));
      if (s.gold) m.rotation.x = Math.PI / 2;
      g.add(m); g.userData.thing = m;
    } else if (s.type === 'chest') {
      const [w, h, d] = s.size;
      const body = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.7, d), flat(COLORS.chest)); body.position.y = h * 0.35; g.add(body);
      const hinge = new THREE.Group(); hinge.position.set(0, h * 0.7, -d / 2); g.add(hinge);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.3, d), flat(COLORS.lid)); lid.position.set(0, h * 0.15, d / 2); hinge.add(lid);
      g.userData.box = [body, lid];
      g.userData.hinge = hinge;
    } else if (s.type === 'board') {
      const [w, h, d] = s.size;
      for (const x of [-w / 2 + 0.08, w / 2 - 0.08]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), flat(COLORS.wood)); post.position.set(x, h / 2, -0.04); g.add(post); }
      const plank = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.5, d), flat(COLORS.wood)); plank.position.y = h * 0.7; g.add(plank);
      for (const [x, y] of [[-0.5, 0.78], [0.05, 0.66], [0.55, 0.76]]) { const note = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.5, 0.02), flat(COLORS.note)); note.position.set(x, h * y, d / 2 + 0.01); g.add(note); }
    } else if (s.type === 'boat') {
      const hull = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.6, 3.6), flat(COLORS.lid)); hull.position.y = 0.3; g.add(hull);
      const seat = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.4), flat(COLORS.wood)); seat.position.set(0, 0.55, 0.3); g.add(seat);
      const oar = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 2.6), flat(COLORS.wood)); oar.position.set(0.9, 0.7, 0); oar.rotation.y = 0.3; g.add(oar);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.25), flat('#f2d36b')); lamp.position.set(0, 1.0, 1.6); g.add(lamp);
    } else if (s.type === 'bell') {
      // the night's start point as a post with a bell (mods/raid.js shape: 'bell'): a watch rung in, not a boat
      for (const x of [-0.7, 0.7]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.16), flat(COLORS.wood)); post.position.set(x, 1.3, 0); g.add(post); }
      const beam = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.16, 0.2), flat(COLORS.wood)); beam.position.y = 2.6; g.add(beam);
      const bell = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.36, 0.5, 8), flat('#c9a24a')); bell.position.y = 2.2; g.add(bell);
    } else if (s.type === 'plot') {
      const stake = new THREE.Mesh(new THREE.BoxGeometry(0.15, 1.6, 0.15), flat(COLORS.wood)); stake.position.y = 0.8; g.add(stake);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.08), flat(COLORS.note)); plank.position.y = 1.35; g.add(plank);
      g.userData.plank = plank; g.userData.built = flat('#7fc27a'); g.userData.open = plank.material;
    } else if (s.type === 'cask') {
      const [w, h] = s.size;
      const body = new THREE.Mesh(new THREE.CylinderGeometry(w / 2, w / 2 * 0.85, h, 14), flat(COLORS.wood)); body.position.y = h / 2; g.add(body);
      for (const y of [0.2, 0.8]) { const hoop = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 + 0.02, w / 2 + 0.02, 0.06, 14), flat(COLORS.stone)); hoop.position.y = h * y; g.add(hoop); }
      const top = new THREE.Mesh(new THREE.CylinderGeometry(w / 2 - 0.05, w / 2 - 0.05, 0.03, 14), flat('#5a3b22')); top.position.y = h + 0.01; g.add(top);
      g.userData.top = top; g.userData.spiked = flat('#7bc47f');
    } else if (s.type === 'keg') {
      const keg = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.55, 12), flat('#3a2c22')); keg.position.y = 0.28; g.add(keg);
      const fuse = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), hotMat); fuse.position.y = 0.62; g.add(fuse);
      g.userData.fuse = fuse;
    } else if (s.type === 'post') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.07, 8, 28), flat('#e8d27a')); ring.rotation.x = Math.PI / 2; ring.position.y = 0.06; g.add(ring);
      g.userData.ring = ring;
      if (s.guide!=null) {
        // A dark medallion keeps the plus legible even on bright paths. Both
        // use the cursor material variant, without a new sprite or font atlas.
        const pin=g.userData.pin=new THREE.Group();
        const layer=(geometry,color,opacity,order)=>{
          const m=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
            color,transparent:true,opacity,depthWrite:false,depthTest:false,side:THREE.DoubleSide
          }));
          m.rotation.x=-Math.PI/2;m.renderOrder=order;pin.add(m);
        };
        const rim=new THREE.Shape();
        rim.absarc(0,0,.79,0,Math.PI*2,false);
        const hole=new THREE.Path();
        hole.absarc(0,0,.69,0,Math.PI*2,true);
        rim.holes.push(hole);
        const plus=new THREE.Shape([[-1,-4],[1,-4],[1,-1],[4,-1],[4,1],[1,1],
          [1,4],[-1,4],[-1,1],[-4,1],[-4,-1],[-1,-1]].map(([x,y])=>new THREE.Vector2(x*.095,y*.095)));
        layer(new THREE.CircleGeometry(.8,24),'#092d34',.76,12);
        layer(new THREE.ShapeGeometry([rim,plus]),'#ffdfa1',.98,13);
        g.add(pin);
      }
    } else if (s.type === 'parts') {
      const fort=trails?.frontier && s.rank!=null && styled() ? s : null;
      const t = trails ? watchTower(s.parts,null,fort) : createThing(s.parts);
      g.add(t.root); g.userData.thing = t;
      if(s.crewed!=null)g.userData.signal=crewSignal(g);
      g.userData.bounds = new THREE.Box3().setFromObject(t.root);
      if(trails?.frontier && s.id==='guard' && t.flames.length){
        const fire=g.userData.fire=hearthFire();
        const halo=g.userData.halo=fireGlow();
        halo.scale.setScalar(2.381);halo.position.y=1.796;
        t.root.add(fire.mesh,halo);
      }
      if (trails && s.rank != null) {
        g.userData.fort = s.parts;
        g.userData.detailed = !!fort;
        if (s.ranged && t.aims.length) {
          // The forward end of the rotating weapon, in its axle coordinates.
          // Average a row of equal-length bolts on a repeating crossbow.
          const pos = t.aims[0].geometry.getAttribute('position');
          const tip = new THREE.Box3();
          let front = -Infinity;
          for (let i = 0; i < pos.count; i++) front = Math.max(front, pos.getZ(i));
          for (let i = 0; i < pos.count; i++) if (pos.getZ(i) > front - .02)
            tip.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i));
          g.userData.tip = tip.getCenter(new THREE.Vector3());
          if(fort && s.muzzle && !s.hire)g.userData.winch=winch(t.aims[0],s);
        }
      }
      if (s.lit && !lamps.length) { const l = new THREE.PointLight('#ffb060', 2.2, 9, 1.6); l.position.y = 1.4; g.add(l); g.userData.light = l; }
      const back = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.02), new THREE.MeshBasicMaterial({ color: '#222', depthTest: false }));
      const fill = new THREE.Mesh(new THREE.BoxGeometry(1, 0.1, 0.03), new THREE.MeshBasicMaterial({ color: '#e8a33a', depthTest: false }));
      fill.geometry.translate(0.5, 0, 0); fill.position.x = -0.5;
      const bar = new THREE.Group(); bar.add(back, fill); bar.renderOrder = 20; back.renderOrder = fill.renderOrder = 20;
      const top = Math.max(...s.parts.map((p) => p.at[1] + (p.shape === 'ball' ? p.size[0] / 2 : p.size[1] / 2)));
      bar.position.y = top + 0.5; g.add(bar); Object.assign(g.userData, { bar, fill });
      const bright = color => new THREE.MeshBasicMaterial({color,transparent:true,depthWrite:false});
      if (s.ranged || s.reach) {
        const band = new THREE.Mesh(new THREE.RingGeometry(.97,1,52),bright(s.frost?'#65eef8':s.lit?'#ff833f':'#f2ce76'));
        band.rotation.x=-Math.PI/2; band.position.y=.11; g.add(band);
        g.userData.band=band;
      }
    } else if (s.type === 'gate') {
      const G = s.gate; const stone = flat(COLORS.stone);
      for (const k of [-1, 1]) { const post = new THREE.Mesh(new THREE.BoxGeometry(G.post, G.h + 0.4, G.deep + 0.2), stone); post.position.set(k * (G.w + G.post) / 2, (G.h + 0.4) / 2, 0); g.add(post); }
      const top = new THREE.Mesh(new THREE.BoxGeometry(G.w + 2 * G.post, 0.4, G.deep + 0.2), stone); top.position.y = G.h + 0.2; g.add(top);
      const wall = new THREE.Mesh(new THREE.BoxGeometry(G.w, G.h, 0.1), flat(COLORS.gateShut)); wall.position.set(0, G.h / 2, -G.deep / 2); g.add(wall);
      Object.assign(g.userData, { wall, lit: flat(COLORS.gateOpen), shut: wall.material });
    }
    return g;
  }
  let clock = 0;

  // Like a roof, a drawn structure can be between the camera and the
  // hero even though the physical camera sweep has no solid to hit.
  const ray = new THREE.Ray(); const hit = new THREE.Vector3();
  function structureOpacity(g, feet, eye) {
    const box = g.userData.bounds;
    ray.origin.copy(eye).sub(g.position).applyAxisAngle(Y, -g.rotation.y);
    if (box.containsPoint(ray.origin)) return 0;
    // A bow or awning can overhang the hero even when its base is in
    // front. Do not ghost the thing the player is turning to inspect.
    if (g.userData.fort && (g.position.x-feet[0])*(eye.x-feet[0]) +
        (g.position.z-feet[2])*(eye.z-feet[2]) < 0) return 1;
    ray.direction.set(feet[0], feet[1] + 1.25, feet[2]).sub(eye).applyAxisAngle(Y, -g.rotation.y);
    const length = ray.direction.lengthSq();
    ray.direction.normalize();
    return ray.intersectBox(box, hit) !== null && hit.distanceToSquared(ray.origin) < length ? 0.12 : 1;
  }
  // Visible deposits and battle drops share geometry by appearance. A
  // collected item releases its slot immediately, even across camera pans.
  const piles=new Map(), propPose=new THREE.Object3D();
  const focus=new THREE.Frustum(), projection=new THREE.Matrix4();
  const region=new THREE.Sphere(new THREE.Vector3(),2);
  function pile(s,reduced) {
    const fixed=['ore','berry','gold'].includes(s.form);
    const key=fixed ? s.form+(s.spent?':spent':s.left ? ':'+s.left : ':ripe') : s.kind || 'material';
    let bin=piles.get(key);
    if(!bin) piles.set(key,bin={geometry:fixed ? harvest(s.form,s.spent,s.left):spoils(key),groups:[],count:0});
    let group=bin.groups[Math.floor(bin.count++/32)];
    if(!group){
      group=new THREE.InstancedMesh(bin.geometry,finish,32);
      group.count=0;
      group.frustumCulled=false;
      group.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      bin.groups.push(group); scene.add(group);
    }
    propPose.position.fromArray(s.at);
    if(!fixed) propPose.position.y+=.263;
    propPose.rotation.y=fixed || reduced ? 0 : clock*.78;
    propPose.updateMatrix();
    group.setMatrixAt(group.count++,propPose.matrix);
  }
  // A wall is many of one piece: one batch for each look, however long it runs.
  const walls=new Map(), tint=new THREE.Color(), hurtAt=new Map();
  function rampart(s) {
    let bin=walls.get(s.parts);
    if(!bin)walls.set(s.parts,bin={geometry:watchTower(s.parts,finish).root.children[0].geometry,mesh:null,n:0,size:0});
    if(bin.n>=bin.size){
      const old=bin.mesh, size=bin.size=Math.max(48,bin.size*2);
      const mesh=bin.mesh=new THREE.InstancedMesh(bin.geometry,finish,size);
      mesh.frustumCulled=false;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      if(old){for(let i=0;i<bin.n;i++){old.getMatrixAt(i,propPose.matrix);mesh.setMatrixAt(i,propPose.matrix);old.getColorAt(i,tint);mesh.setColorAt(i,tint);}
        scene.remove(old);old.dispose();}
      scene.add(mesh);
    }
    propPose.position.fromArray(s.at);
    // A wall about to give way leans.
    propPose.rotation.set(s.wear>.5?(s.wear-.5)*.22:0,s.yaw || 0,0,'YXZ');
    propPose.updateMatrix();
    propPose.rotation.set(0,0,0,'XYZ');
    bin.mesh.setMatrixAt(bin.n,propPose.matrix);
    const w=s.wear;
    tint.setRGB(s.hit?1.5:1-.3*w,s.hit?.75:1-.55*w,s.hit?.7:1-.6*w);
    bin.mesh.setColorAt(bin.n++,tint);
    if(s.hit && debris && clock-(hurtAt.get(s.id) ?? -9)>.4){hurtAt.set(s.id,clock);debris.burst(s.at,.8,'wood');}
  }
  // The squares to build on: drawn once over the ground, seen only from above.
  let lattice=null;
  function squares(s) {
    if(!lattice){
      const {cell:c,frame,reach}=s, n=Math.floor(reach/c), points=[], colors=[];
      const height=(x,z)=>(ground(x,z) ?? s.at[1])+.09;
      const line=(x0,z0,x1,z1,color,wide=.07)=>{
        const k=Math.ceil(Math.hypot(x1-x0,z1-z0));
        const w=wide/2/Math.hypot(x1-x0,z1-z0), sx=-(z1-z0)*w, sz=(x1-x0)*w;
        for(let i=0;i<k;i++){
          const q=[i/k,(i+1)/k].flatMap(t=>[-1,1].map(e=>{
            const x=x0+(x1-x0)*t+sx*e,z=z0+(z1-z0)*t+sz*e;
            return [x,height(x,z),z];
          }));
          for(const j of [0,1,2,2,1,3]){points.push(...q[j]);colors.push(...color);}
        }
      };
      const [ox,,oz]=s.at, faint=[1,1,1,.34], strong=[1,.82,.36,.95];
      for(let i=-n;i<=n;i++){
        // (inside the round the camp may be built in)
        const h=Math.floor(Math.sqrt(Math.max(0,reach*reach-i*i*c*c))/c)*c;
        line(ox+i*c,oz-h,ox+i*c,oz+h,faint);line(ox-h,oz+i*c,ox+h,oz+i*c,faint);
      }
      if(frame)for(const k of [-1,1]){
        line(ox-frame,oz+k*frame,ox+frame,oz+k*frame,strong,.17);line(ox+k*frame,oz-frame,ox+k*frame,oz+frame,strong,.17);
      }
      const g=new THREE.BufferGeometry();
      g.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
      g.setAttribute('color',new THREE.Float32BufferAttribute(colors,4));
      const lines=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,side:THREE.DoubleSide}));
      lines.renderOrder=3;
      const mark=new THREE.Mesh(new THREE.RingGeometry(.32,.62,24).rotateX(-Math.PI/2),
        new THREE.MeshBasicMaterial({color:'#7eefaf',transparent:true,opacity:.95,depthTest:false,depthWrite:false}));
      mark.renderOrder=16;
      lattice={lines,mark};scene.add(lines,mark);
    }
    lattice.lines.visible=true;
    if(s.mark){lattice.mark.visible=true;lattice.mark.position.set(s.mark[0],s.mark[1]+.12,s.mark[2]);}
  }
  function update(feet, eye = null, dt = 0, fromAbove = false, camera = null, reduced = false, defending = false, accents = true) {
    clock += dt;
    for(const bin of piles.values()){
      bin.count=0;
      for(const group of bin.groups) group.count=0;
    }
    if(camera)focus.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const bin of walls.values())bin.n=0;
    if(lattice)lattice.lines.visible=lattice.mark.visible=false;
    const packs=trails && styled();
    const seen = new Set();
    ways?.begin();
    sources.length = 0;
    let hearth;
    for (const m of list) {
      for (const s of m.shapes()) {
        if (s.type === 'way') { ways?.add(s); continue; }
        const id = `${m.id}:${s.id}`; seen.add(id);
        if(s.type==='rampart'){rampart(s);continue;}
        if(s.type==='lattice'){if(fromAbove)squares(s);continue;}
        const old = meshes.get(id);
        if (trails?.frontier && (s.type==='person' || s.type==='pickup' || s.type==='chest' || s.type==='beacon')) {
          // Keep small props on the atlas. Defer their mesh and animation
          // outside the local view, with a margin for returning travellers.
          const d=fromAbove && eye ? Math.hypot(s.at[0]-eye.x,s.at[2]-eye.z)
            : Math.hypot(s.at[0]-feet[0],s.at[2]-feet[2]);
          const range=fromAbove ? 67+Math.max(0,eye?.y-feet[1]-6) : 46;
          if(d>range+(old?.visible?5:0)) {
            if(old?.parent) { old.visible=false; old.removeFromParent(); }
            continue;
          }
        }
        if (s.type==='pickup' && s.spent && (!packs || !['ore','berry','gold'].includes(s.form))) {
          if(old)old.visible=false;
          continue;
        }
        if (s.type==='pickup' && packs && !s.gold) {
          if(old)old.visible=false;
          region.center.fromArray(s.at);
          if(!camera || focus.intersectsSphere(region))pile(s,reduced);
          continue;
        }
        if (old?.userData.fort && (old.userData.fort !== s.parts ||
          old.userData.detailed !== !!(trails?.frontier && styled())))releaseFort(id,old);
        if (!meshes.has(id)) meshes.set(id, make(s));
        const g = meshes.get(id);
        if(!g.parent)scene.add(g);
        g.visible = true;
        if(s.type==='object'){
          const mesh=g.children[0];
          mesh.scale.fromArray(s.size);
          mesh.material.color.set(s.color);
          g.position.fromArray(s.at);
          g.position.y+=s.size[1]/2;
          g.rotation.y=s.yaw;
        }else if(s.type==='landmark')g.userData.landmark(s,reduced?0:clock,eye,feet);
        else if(s.type==='cargo')g.userData.cargo(s,packs);
        else if(s.type==='surface')g.userData.pool(s,reduced?0:clock,!!trails?.frontier && styled());
        else if(s.type==='fieldSign'){
          g.position.fromArray(s.at);
          g.rotation.y = s.aim && eye ? Math.atan2(eye.x-s.at[0],eye.z-s.at[2]) : s.yaw;
          const pulse=g.children[0].userData.pulse;
          if(pulse) {
            const k=Math.sin(4*clock);
            pulse.halo.position.y=pulse.h+.09*k;
            pulse.halo.scale.setScalar(1+.13*k);
          }
        } else if (s.type === 'beacon') {
          g.position.set(...s.at);
          const {basin,rim,cage,fire,heart,spark,wick,halo}=g.userData;
          // The signal is decorative. Lower the lit lantern below sights
          // during a defence. Keep a visible ember and the saved link.
          g.scale.setScalar(s.resting ? .36 : 1);
          spark.visible=!s.resting;
          const lantern=cage && styled();
          if(cage)cage.visible=lantern;
          basin.visible=rim.visible=!lantern;
          fire.visible=heart.visible=s.lit;
          if(wick)wick.mesh.visible=halo.visible=!!lantern && s.lit;
          if(lantern){
            fire.visible=heart.visible=false;
            if(s.lit){
              wick.step(reduced?0:clock,1);
              if(eye)halo.lookAt(eye);
            }
            spark.position.y=s.lit ? .853 : 1.336;
            spark.scale.setScalar(s.lit ? .27 : 1.136);
            spark.rotation.y=reduced?0:clock;
            continue;
          }
          fire.position.y=1.55;heart.position.y=1.92;
          fire.scale.setScalar(1);heart.scale.setScalar(1);spark.scale.setScalar(1);
          fire.scale.y=1.54+.23*Math.sin(clock*7);heart.scale.y=1.64+.27*Math.sin(clock*11);
          spark.position.y=(s.lit?2.84:1.71)+.106*Math.sin(clock*2);
          spark.rotation.y=clock; spark.scale.y=1.84;
        } else if (s.type === 'ring') {
          g.position.set(...s.at);
          if (eye && Math.hypot(eye.x - s.at[0], eye.z - s.at[2]) < 1.8 && eye.y > Math.min(s.at[1], s.ring[1] - 1) - 0.5 && eye.y < s.ring[1] + 1) g.visible = false;
          g.userData.ring.material = s.hot ? hotMat : ringMat;
          g.userData.ring.rotation.y += s.hot ? 0.04 : 0;
        } else if (s.type === 'bond') {
          const { m, rim, mote } = g.userData;
          m.color.set(s.color); g.position.set(...s.at);
          rim.position.y = 0.08; rim.scale.setScalar(s.stationed ? 0.96 : 0.58);
          mote.position.y = 1.65 + (reduced ? 0 : .08*Math.sin(clock*4));
          if(!reduced)mote.rotation.y+=dt*2.5;
          mote.visible = s.stationed && !fromAbove;
          if(s.stationed){ m.color.set('#69ffca'); rim.scale.setScalar(.87); }
        } else if (s.type === 'cast') {
          // One glint at the caster, the actual splash at the victim.
          // A full cylinder hid everything between them in crossed fire.
          const { m, rim, mote } = g.userData, fade=Math.min(1,s.t/.26);
          m.color.set(s.color); m.opacity=.85*Math.sqrt(fade);
          mote.position.fromArray(s.at);mote.position.y+=.42;mote.scale.setScalar(1+fade);
          rim.position.fromArray(s.to);rim.position.y-=.2;
          rim.scale.setScalar(s.radius*(reduced?.88:1-.7*fade*fade));
        } else if (s.type === 'mark') {
          g.position.set(...s.at);
          g.userData.ball.material = s.ok ? hotMat : noMat;
        } else if (s.type === 'gull') {
          g.position.set(s.at[0], s.at[1] + 0.12, s.at[2]); g.rotation.y = s.yaw || 0;
          const a = s.flap ? Math.sin(clock * 14 + s.at[0]) * 0.7 : -0.15;
          g.userData.wings[0].rotation.z = -a; g.userData.wings[1].rotation.z = a;
        } else if (s.type === 'puff') {
          g.position.set(...s.at); const k = 0.5 + s.k * 1.6; g.scale.set(k, k, k);
          g.userData.puff.material.opacity = 0.5 * (1 - s.k);
        } else if (s.type === 'rope') {
          const a = new THREE.Vector3(feet[0], feet[1] + (s.chest ?? 1.45), feet[2]); const b = new THREE.Vector3(...s.to);
          const d = b.clone().sub(a); const l = d.length();
          g.position.copy(a).addScaledVector(d, 0.5);
          g.userData.line.scale.set(1, Math.max(0.01, l), 1);
          g.quaternion.setFromUnitVectors(Y, d.normalize());
        } else if (s.type === 'altar') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const lit = s.state !== 'locked' && s.state !== 'spent'; const u = g.userData;
          u.block.material = u.top.material = lit ? u.on : u.off;
          u.top.visible = s.state !== 'spent';
          u.top.rotation.y += s.open ? 0.08 : lit ? 0.01 : 0;
        } else if (s.type === 'plume') {
          // From above the map already says where. Up close the thing itself does.
          g.position.set(...s.at); g.visible = !fromAbove && !defending && s.fade > .02;
          g.userData.shaft.opacity = s.fade * (reduced ? .9 : .84 + .12 * Math.sin(clock * 1.7 + s.at[0]));
        } else if (g.userData.nuggets) {
          g.position.set(...s.at);
          g.userData.nuggets.forEach((n, i) => { n.visible = i < s.left; });
        } else if (s.type === 'stuck') g.position.set(...s.at);
        else if (s.type === 'pickup') {
          g.position.set(s.at[0], s.at[1] + 0.35 + 0.08 * Math.sin(clock * 3 + s.at[0]), s.at[2]);
          g.rotation.y += dt * 2;
        } else if (s.type === 'chest') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const want = s.opened ? -1.9 : 0; const h = g.userData.hinge; h.rotation.x += (want - h.rotation.x) * Math.min(1, dt * 6);
          // Bands follow the real hinge. Never maintain a second "open" state in the skin.
          if (styled() && !g.userData.trim) {
            const [w, high, d] = s.size; const trim = [];
            const brass = flat('#e8ad52');
            const band = (parent, x, y, width, height, depth) => {
              const bar = new THREE.Mesh(new THREE.BoxGeometry(width, height, depth), brass);
              bar.position.set(x, y, parent === h ? d / 2 : 0); parent.add(bar); trim.push(bar);
            };
            for (const side of [-1, 1]) {
              band(g, side * w * 0.37, high * 0.35, w * 0.078, high * 0.7, d + 0.03);
              band(h, side * w * 0.37, high * 0.15, w * 0.078, high * 0.31, d + 0.03);
            }
            band(g, 0, high * 0.58, w * 0.18, high * 0.22, d + 0.05);
            band(h, 0, high * 0.02, w + 0.02, high * 0.05, d + 0.03);
            g.userData.trim = trim;
          }
          const pack = kit();
          const dressed = !!(pack?.trunk && pack?.lid);
          if (dressed && g.userData.skin !== pack) {
            g.userData.skin = pack;
            for (const piece of g.userData.carved || []) piece.removeFromParent();
            const brass = finish;
            g.userData.carved = [pack.trunk, pack.lid].map((part, i) => {
              const m = new THREE.Mesh(part.geometry, brass);
              m.matrixAutoUpdate = false; m.castShadow = m.receiveShadow = true;
              m.matrix.makeScale(...s.size).multiply(part.matrixWorld);
              (i ? h : g).add(m); return m;
            });
          }
          for (const m of g.userData.box) m.visible = !dressed;
          for (const m of g.userData.carved || []) m.visible = dressed;
          for (const m of g.userData.trim || []) m.visible = styled() && !dressed;
        } else if (s.type === 'board' || s.type === 'boat' || s.type === 'bell') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
        } else if (s.type === 'plot') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          g.userData.plank.material = s.built ? g.userData.built : g.userData.open;
        } else if (s.type === 'cask') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          if (s.spiked) g.userData.top.material = g.userData.spiked;
        } else if (s.type === 'keg') {
          g.position.set(...s.at);
          g.userData.fuse.visible = Math.sin(clock * 20) > -0.3;
        } else if (s.type === 'post') {
          if(s.guide===false || (trails && !fromAbove && Math.hypot(s.at[0]-feet[0],s.at[2]-feet[2])>2.1)){
            g.visible=false; continue;
          }
          if(g.userData.pin) {
            g.userData.pin.visible=fromAbove && s.guide;
            g.userData.ring.visible=!fromAbove;
            if(fromAbove && !s.guide){ g.visible=false;continue; }
          }
          mount(g, (trails?.frontier || g.userData.pin) && fromAbove ? null : kit()?.pad);
          g.position.set(...s.at); const k = trails?.frontier && fromAbove ? .75 : 1 + 0.06 * Math.sin(clock * 3); g.userData.ring.scale.set(k, k, k);
        } else if (s.type === 'parts') {
          const u = g.userData; g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          const opacity = eye && !fromAbove ? structureOpacity(g, feet, eye) : 1;
          const pack = kit();
          if (m.id === 'line') {
            const base = trails ? null : s.id === 'guard' && u.thing.flames.length ? pack?.brazier : u.thing.aims.length && !s.hire ? pack?.bastion : null;
            mount(g, opacity < 1 ? null : base);
          }
          u.signal?.(s.crewed,opacity);
          if (opacity !== (u.opacity ?? 1)) {
            u.opacity = opacity;
            u.thing.root.visible = opacity > 0;
            for (const m of u.thing.mats) {
              const clear = opacity < 1; if (m.transparent !== clear) m.needsUpdate = true; // another program only when it starts or stops being see-through
              m.transparent = clear; m.opacity = opacity; m.depthWrite = !clear;
            }
          }
          for (const a of u.thing.aims) {
            const yaw=a.rotation.y=(s.aim || 0)-(s.yaw || 0);
            if(s.ranged && !s.hire) {
              // In whitebox the arms, stock and rail are separate joints.
              // Swing the entire assembly about its axle, not each piece in place.
              const p=a.userData.rest ??= a.position.clone();
              const z=p.z-(reduced?0:.22*Math.sin(Math.PI*(s.flash||0)));
              const c=Math.cos(yaw),d=Math.sin(yaw);
              a.position.set(c*p.x+d*z,p.y,c*z-d*p.x);
            }
          }
          // A throwing arm turns about its axle, and the whole of it turns to face what it throws at.
          if(u.thing.arms && s.arm)for(const a of u.thing.arms){
            const yaw=(s.aim || 0)-(s.yaw || 0),up=-1.75*(s.swing || 0),[y,z]=s.arm;
            a.rotation.set(up,yaw,0,'YXZ');
            const py=y-(y*Math.cos(up)-z*Math.sin(up)),pz=z-(y*Math.sin(up)+z*Math.cos(up));
            a.position.set(Math.sin(yaw)*pz,py,Math.cos(yaw)*pz);
          }
          if(u.thing.lifts)for(const leaf of u.thing.lifts)leaf.position.y=1.78*(s.open || 0)*(2-(s.open || 0));
          u.winch?.(s.load,styled());
          if(u.fort && debris){
            if(s.hp<u.health && s.hit)debris.burst(s.at,s.ranged ? 1.2 : .65,'wood');
            if(s.hpMax>0 && (s.hp!==u.health || styled()!==u.coloured)){
              u.health=s.hp;
              u.coloured=styled();
              const wear=u.coloured ? 1-s.hp/s.hpMax : 0;
              for(const material of u.thing.mats)if(material.vertexColors)material.color.setRGB(1-.31*wear,1-.61*wear,1-.71*wear);
            }
          }
          if(u.fire){
            const show=styled() && opacity===1;
            u.fire.mesh.visible=u.halo.visible=show;
            if(show && eye){
              u.halo.lookAt(eye);
              u.halo.material.opacity=(.31+(reduced?0:.036*Math.sin(clock*7)))*(.55+.45*s.hp/s.hpMax);
            }
            for(const f of u.thing.flames) f.visible=!show;
            if(show)u.fire.step(reduced?0:clock,s.hp/s.hpMax);
          }
          for (const f of u.thing.flames) { const k = 0.85 + 0.25 * Math.sin(clock * 17 + f.id) * Math.sin(clock * 7.3); f.scale.set(1, k, 1); }
          if (s.lit && lamps.length) sources.push(s.at);
          if (u.fire) hearth=s.at;
          if (u.light) u.light.intensity = 2 + 0.5 * Math.sin(clock * 11);
          for (const m of u.thing.mats) m.emissive?.setRGB(s.hit ? 0.8 : 0, 0, 0);
          // A brief warm/cold glint identifies the firing arm long enough
          // to follow the bolt. Keep the support and other turrets quiet.
          if(accents && s.glow && !s.hit && !reduced)for(const arm of u.thing.aims){
            const glow=(arm.material || arm.children[0]?.material)?.emissive;
            glow?.set(s.pierced?'#68deff':'#ffb333').multiplyScalar(s.glow*.95);
          }
          u.bar.visible = s.hp != null && s.hp < s.hpMax && opacity===1 &&
            (!defending || !trails || s.id==='guard' || s.recent || s.hp<=s.hpMax*.35 ||
             Math.hypot(s.at[0]-feet[0],s.at[2]-feet[2])<3);
          if (u.bar.visible) { u.fill.scale.x = Math.max(0.001, s.hp / s.hpMax); if (eye) u.bar.lookAt(eye); }
          if (u.band) {
            // At the camp the ground shows what a trap or a lamp reaches, day and night, from either eye. The painted ring is
            // for the one being looked at.
            const lies=!!s.reach && !!trails?.frontier && styled();
            if(lies){
              const patch=u.patch ||= groundPatch(g,ground,s.frost?'ice':s.lit?'fire':'heal');
              patch.root.visible=true;patch.fit(s.at,s.reach,g.rotation.y);
              patch.glow(s.picked || s.busy ? 1 : fromAbove ? .7 : .85);
            }else if(u.patch)u.patch.root.visible=false;
            const show=!!s.reach && !defending && (lies ? fromAbove && !!s.picked : fromAbove || !trails?.frontier);
            const painted=show && trails?.frontier && styled();
            u.band.visible = show && !painted;
            if(u.stamp)u.stamp.visible=false;
            if(painted) {
              const stamp=u.stamp ||= rangeStamp(g,ground);
              stamp.material.opacity=.86;
              stamp.rotation.y=-g.rotation.y;
              stamp.fit(s.at,s.reach,s.frost?'ice':s.lit?'fire':'aim',true);
            }else if (show) {
              u.band.scale.setScalar(s.reach);
              u.band.material.opacity = trails?.frontier ? .23 : fromAbove ? .62 : .24;
            }
          }
        } else if (s.type === 'gate') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          g.userData.wall.material = s.open ? g.userData.lit : g.userData.shut;
        } else if (s.type === 'person' || s.type === 'sign') {
          g.position.set(...s.at); g.rotation.y = s.yaw || 0;
          if (g.userData.hat) g.userData.hat.visible = styled();
          if (g.userData.resident) {
            const dx=feet[0]-s.at[0],dz=feet[2]-s.at[2];
            const look=(s.talking || (!s.doing || s.doing==='idle') && dx*dx+dz*dz<12) &&
              dx*dx+dz*dz>.09 ? Math.atan2(dx,dz) : s.yaw||0;
            const prev=g.userData.facing ?? look;
            g.rotation.y=g.userData.facing=prev+Math.atan2(Math.sin(look-prev),Math.cos(look-prev))*(1-Math.exp(-8*dt));
          }
          const style=styled()?kit():null;
          if (g.userData.dress && g.userData.style !== style) {
            g.userData.style = style; g.userData.dress(g.userData.style);
          }
          if (eye && g.userData.label) {
            fitLabel(g.userData.label, eye, g.position);
            if(trails)g.userData.label.visible=!fromAbove && !defending && eye.distanceTo(g.position)>2.3 && eye.distanceTo(g.position)<18;
          }
          // on its rounds (people.js): walking (carrying), at its work, sitting, talking with the hero, or standing
          const pose = s.doing === 'walk' ? (s.carry ? 'carry' : s.speed > 2.5 ? 'run' : 'walk') : s.doing === 'work' ? 'work'
            : s.doing === 'sit' ? (s.talking ? 'sitTalk' : 'sit') : s.reply ? s.reply : s.talking || s.doing === 'talk' ? 'talk' : 'idle';
          g.userData.fig?.update({ pose, speed: (s.speed || 0) / (g.userData.size || 1), t: clock, acc: 0, turn: 0, armed: false }, dt, null);
        }
      }
    }
    ways?.end();
    if (lamps.length) {
      const distance = at => (at[0]-feet[0])**2+(at[2]-feet[2])**2;
      if (sources.length>lamps.length) sources.sort((a,b)=>distance(a)-distance(b));
      for (const [i,lamp] of lamps.entries()) {
        const at = sources[i];
        const fire=at && trails.frontier && styled() && at===hearth;
        lamp.intensity = at ? (fire?15:2)+(reduced?0:Math.sin(clock*11)*(fire?1.3:.5)) : 0;
        if (at) lamp.position.set(at[0],at[1]+1.4,at[2]);
      }
    }
    for(const bin of piles.values()) for(const group of bin.groups){
      group.visible=group.count>0;
      if(group.visible) group.instanceMatrix.needsUpdate=true;
    }
    for(const {mesh,n} of walls.values())if(mesh){
      mesh.count=n;mesh.visible=n>0;
      if(n){mesh.instanceMatrix.needsUpdate=true;mesh.instanceColor.needsUpdate=true;}
    }
    for (const [id, g] of meshes) if (!seen.has(id)) {
      if (g.userData.fort) { releaseFort(id, g); continue; }
      g.visible = false;
    }
  }
  // A free socket's name belongs to the ring. It must disappear in the
  // same frame as that ring, including when a camp building covers it.
  update.postVisible=id=>!!meshes.get('line:post:'+id)?.visible;
  update.rebind=mods=>list.splice(0,list.length,...mods.filter(m=>m.shapes));
  update.people=()=>[...meshes].filter(([,g])=>g.userData.fig && g.visible && g.parent).map(([id])=>id);
  return update;
}
