// Build two complete interchangeable skins offline. No GLTF exporter, zip reader or image
// decoder in the player. The default expedition, skeleton, room and weapon sockets stay intact.
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import * as T from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { compact } from './art-pack.mjs';
import { expedition } from './atelier-models.mjs';
import { PLACE_TREES, placeTree } from './place-trees.mjs';

const [, , nature, sounds] = process.argv;
if (!sounds) throw Error('node scripts/edition-pack.mjs Nature.zip InterfaceSounds.zip');
const dir = new URL('../src/act/assets/', import.meta.url);
const hash = data => createHash('sha256').update(data).digest('hex');
const receipt = {
  original: 'scripts/atelier-models.mjs + scripts/edition-pack.mjs (Apache-2.0)',
  author: 'Kenney (kenney.nl)', license: 'CC0-1.0', terms: 'https://creativecommons.org/publicdomain/zero/1.0/',
  nature: { name: 'Nature Kit 2.1', url: 'https://opengameart.org/content/nature-kit', sha256: hash(await fs.readFile(nature)) },
  audio: { name: 'Interface Sounds 1.0', url: 'https://opengameart.org/content/interface-sounds', sha256: hash(await fs.readFile(sounds)) },
  files: {},
};
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
};
async function save(file, bytes, inputs) {
  await fs.writeFile(new URL(file, dir), bytes);
  receipt.files[file] = { inputs, bytes: bytes.length, sha256: hash(bytes) };
  console.log(file, bytes.length);
}
const tau = 2 * Math.PI, gold = '#ffd466', ivory = '#fff1ce', coral = '#fc532e';
function design(moon) {
  const trim = moon ? '#7046aa' : '#108d95', fabric = moon ? '#30285f' : '#f7bc51';
  const navy = moon ? '#22204e' : '#184069', light = moon ? '#68ffea' : ivory;
  return {
    palette: {
      '#ffae26': moon ? '#68509c' : '#eaf8ff', '#f78825': trim, '#f89028': trim,
      '#108b88': trim, '#135364': navy, '#fc4022': moon ? '#28d9ce' : coral,
      '#c82926': moon ? '#258aa3' : coral, '#ab2822': navy, '#f37b1c': gold,
      '#ff6234': light, '#813c27': navy, '#b9612d': trim, '#d47c32': navy, '#66c4b4': light,
      '#a53226': navy, '#bf3824': moon ? '#4c2f84' : '#007991', '#dc4b2b': trim,
      '#e35324': moon ? '#7456bc' : '#44bfca', '#78252a': navy, '#552a2a': navy,
      '#ffdeb0': moon ? '#8278ac' : '#fff2de', '#ffb44b': moon ? '#ffbf63' : '#57c1d9',
      '#ac4830': trim, '#763424': gold,
    },
    hat({ band, block, oval, paint, sides }) {
      if (moon) {
        // Floppy brim, crooked cone, constellation studs and a cut-out crescent.
        for (const [y, r, c] of [[.24,.46,navy],[.263,.456,gold],[.281,.449,fabric]])
          band(c, 0, y, 0, r * .94, r, .026, .96, -.1, 0, .06);
        band(fabric, 0,.43,-.008,.151,.298,.33,1,0,0,.08);
        band(trim,-.064,.619,-.01,.073,.164,.207,1,0,0,.52);
        band(fabric,-.171,.692,-.008,.006,.089,.184,1,0,0,1.52);
        band(trim,0,.33,0,.278,.30,.077);
        band(gold,0,.373,0,.27,.275,.016);
        paint(new T.TorusGeometry(.066,.019,6,16,4.46),gold,0,.365,-.278,0,0,.83);
        for (const s of sides) {
          block(light,s*.16,.354,-.233,.043,.043,.017,0,-s*.51,.79);
          oval(gold,s*.35,.285,-.191,.029,.025,.027);
        }
        oval(light,-.26,.69,0,.038,.047,.038);
      } else {
        // Broad straw boater, woven lip, ribbon and a daisy on the port side.
        for (let i = 0; i < 4; i++) band(i%2 ? '#ffe3a1' : fabric,0,.23+i*.014,0,.42-i*.016,.431-i*.016,.018,1,.09);
        band('#ffd680',0,.345,0,.239,.282,.175);
        band(navy,0,.318,0,.267,.282,.064);
        for (const s of sides) block(coral,s*.084,.315,-.266,.178,.081,.053,0,-s*.32,s*.28);
        for (let i=0;i<7;i++) oval(ivory,-.247+.068*Math.sin(i*tau/7),.37+.062*Math.cos(i*tau/7),-.181,.044,.047,.03);
        oval('#fba118',-.247,.37,-.21,.052,.052,.03);
      }
    },
    pack({ paint, block, oval }) {
      if (moon) {
        paint(new T.TorusGeometry(.128,.014,5,16),gold,0,-.029,-.39);
        paint(new T.OctahedronGeometry(.087).scale(.73,1.16,.6),light,0,-.029,-.403);
        for (const s of [-1,1]) block(gold,s*.099,.103,-.38,.133,.027,.027,0,0,s*.68);
      } else {
        for(let i=0;i<8;i++) paint(new T.TorusGeometry(.133,.036,7,4,tau/8), i%2 ? coral : ivory,0,-.02,-.39,0,0,tau*i/8);
        oval(navy,0,-.02,-.38,.06,.06,.02);
      }
    },
    roof({ band, block, oval, sides, paint }) {
      // A beacon sits above the original eaves. The physical roof and door don't move.
      const x = 1.04;
      band(moon ? '#776193' : ivory,x,2.18,0,.827,1.04,2.09);
      for(const y of [1.83,2.96,3.18]) band(y===2.96?gold:navy,x,y,0,.99,1.01,.112);
      band(moon ? '#ffc767' : '#80e9fa',x,3.58,0,.748,.798,.79);
      for(let i=0;i<8;i++)block(navy,x+Math.sin(i*tau/8)*.769,3.58,Math.cos(i*tau/8)*.769,.085,.875,.085);
      band(navy,x,4,0,1.1,1.15,.105);
      band(trim,x,moon?4.9:4.47,0,.054,1.19,moon?1.8:.906);
      band(gold,x,4.148,0,1.04,1.1,.064);
      if (moon) {
        paint(new T.TorusGeometry(.455,.122,6,18,4.57),gold,x,6.13,0,0,0,.91);
        paint(new T.OctahedronGeometry(.19),light,x+.18,6.21,0);
        for(const s of sides){
          band(trim,-2.23,1.53,s*1.4,.04,.79,1.8);
          oval(gold,-2.23,2.47,s*1.4,.119,.165,.119);
        }
      } else {
        band(navy,x,5.26,0,.04,.047,1);
        block(coral,x+.47,5.526,0,.943,.435,.051);
        block(gold,x+.47,5.55,0,.216,.211,.06,0,0,.785);
      }
    },
    spinner({ block, oval, finish, paint, band }) {
      for(let i=0;i<4;i++){
        const a=tau*i/4;
        function strip(c,r,w,h,z){block(c,-Math.sin(a)*r,Math.cos(a)*r,z,w,h,.063,0,0,a)}
        if (moon) {
          strip(gold,.615,.069,1.215,0);
          paint(new T.OctahedronGeometry(.245).scale(.71,1.28,.53),light,-Math.sin(a)*1.16,Math.cos(a)*1.16,0,0,0,a);
        } else {
          strip(navy,1.04,.119,2.08,0);
          strip(ivory,1.28,.377,1.64,-.073);
          strip(coral,1.92,.382,.226,-.113);
          strip(trim,.783,.379,.109,-.113);
        }
      }
      if (moon) paint(new T.TorusGeometry(.89,.041,5,32),gold,0,0,0);
      oval(gold,0,0,0,.261,.261,.218);
      oval(navy,0,0,-.119,.153,.153,.153);
      finish('pinwheel');
      // The aim marker and breathing construction ring remain readable on top.
      band(navy,0,-.032,0,.927,1.08,.112);
      band(trim,0,.024,0,.84,.89,.029);
      band(navy,0,.039,0,.72,.79,.018);
      for(let i=0;i<8;i++){
        const a = i * tau/8;
        const point = (r,y) => [Math.sin(a)*r,y,Math.cos(a)*r];
        block(i%2?gold:light,...point(.75,.055),.074,.018,.152,0,a+.77);
        if (i%2===0) block(ivory,...point(.21,.05),.083,.016,.343,0,a);
      }
      finish('pad');
      // Dressed sentry base, separate from the aim joint and projectile.
      band(navy,0,.106,0,.826,.917,.214);
      band(trim,0,.245,0,.786,.816,.096);
      for(let i=0;i<8;i++){
        const a=i*tau/8;
        block(i%2?light:gold,Math.sin(a)*.727,.281,Math.cos(a)*.727,.137,.11,.167,0,a+.75);
      }
      finish('bastion');
      for(let i=0;i<12;i++){
        const a=i*tau/12;
        const point=(r,y)=>[Math.sin(a)*r,y,Math.cos(a)*r];
        block(i%2 ? trim : navy,...point(1.42,.28),.746,.49,.51,0,a);
        block(gold,...point(1.42,.55),.747,.064,.49,0,a);
        if(i%3!==0) continue;
        band(navy,...point(1.4,.86),.113,.18,.68);
        paint(new T.OctahedronGeometry(.247).scale(1,1.62,1),light,...point(1.4,1.33));
      }
      finish('brazier');
    },
    shutters({ block,sides }) {
      for(const s of sides)for(const dx of sides){
        block(trim,.72*dx,0,s*.243,.266,1.484,.126);
        for(let j=0;j<5;j++)block(navy,.71*dx,j*.26-.52,s*.31,.221,.07,.07);
      }
    },
  };
}

async function naturePart(kit, name, file, dimensions, colors) {
  const data = execFileSync('unzip', ['-p', nature, 'Models/GLTF format/' + file + '.glb']);
  const { scene } = await new GLTFLoader().parseAsync(Uint8Array.from(data).buffer, '');
  scene.updateMatrixWorld(true);
  const pieces = [], bounds = new T.Box3().setFromObject(scene);
  const spans = bounds.getSize(new T.Vector3()), center = bounds.getCenter(new T.Vector3());
  const [w,h,d,base] = dimensions;
  scene.traverse(mesh => {
    if (!mesh.isMesh) return;
    const material = mesh.material.name;
    const palette = colors[material] || colors.default;
    const g = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
    g.translate(-center.x,-bounds.min.y,-center.z).scale(w/spans.x,h/spans.y,d/spans.z).translate(0,base,0);
    for (const key of Object.keys(g.attributes)) if (!['normal','position'].includes(key)) g.deleteAttribute(key);
    const p = g.attributes.position, shade = new T.Color(palette[0]), sun = new T.Color(palette[1]);
    const color = new T.Float32BufferAttribute(p.count*3,3);
    for(let i=0;i<p.count;i++){
      const t=T.MathUtils.clamp(((p.getY(i)-base)/h-.27)*1.45,0,1);
      const c=shade.clone().lerp(sun,t*t);
      color.setXYZ(i,c.r,c.g,c.b);
    }
    g.setAttribute('color',color);pieces.push(g);
  });
  const model=new T.Mesh(mergeGeometries(pieces),kit.children[0].material);
  model.name=name;
  const old=kit.getObjectByName(name);
  if(old) kit.remove(old);
  kit.add(model);
}
for (const id of ['coast','lunar']) {
  const moon = id === 'lunar', kit = expedition(design(moon));
  const palettes = {
    default:moon?['#351846','#ee62b8']:['#0c685e','#bdd951'],
    woodBark:moon?['#24153c','#7c5790']:['#70344a','#eba877'],
    woodBarkDark:['#262044','#8f5984'], leafsDark:moon?['#102d50','#71d3ce']:['#12645f','#71bd85'],
    stone:moon?['#342658','#9caaff']:['#786e76','#f9dfb4'],
    colorRed:moon?['#bc2989','#ffbcff']:['#eb3260','#ffeac9'],
    _defaultMat:['#e5955b','#fff4c9'],wood:['#533152','#f1be89'],
  };
  const models = {
    broadleaf:[PLACE_TREES[id].from],
    boulder:['stone_largeC',[1,1.1,1,-.105]],
    thicket:['plant_bushDetailed',[1,1.04,1,-.035]],
    rail:['fence_planks',[4,1,.2,0]],
    snowPine:[moon?'tree_pineRoundD':'tree_pineTallA_detailed',[.94,1.07,.94,-.03]],
    lily:['lily_large',[.94,.32,.94,0]],
    grove:[moon?'mushroom_redGroup':'plant_bushLarge',[.92,.68,.92,-.064]],
  };
  for(const [slot,[file,dimensions]] of Object.entries(models))if(slot!=='broadleaf')await naturePart(kit,slot,file,dimensions,palettes);
  const old=kit.getObjectByName('broadleaf'), tree=new T.Mesh(placeTree(id),kit.children[0].material); tree.name='broadleaf'; if(old)kit.remove(old); kit.add(tree);
  // Existing authored tree-wide colliders only supply the canopy. Keep the real trunk.
  const crown=kit.getObjectByName('maple').geometry;
  const p=crown.attributes.position, colors=crown.attributes.color;
  const lo=new T.Color(moon?'#401461':'#086555'), hi=new T.Color(moon?'#ff98da':'#c7e94d');
  for(let i=0;i<p.count;i++){
    const t=T.MathUtils.clamp((p.getY(i)+.02)*1.38,0,1);
    const c=lo.clone().lerp(hi,t*t);
    colors.setXYZ(i,c.r,c.g,c.b);
  }
  const bytes = await new GLTFExporter().parseAsync(kit,{ binary:true });
  await save(id+'.glb',await compact(Buffer.from(bytes),{simplify:true}),Object.fromEntries(Object.entries(models).map(([k,v])=>[k,v[0]])));
  const sound = moon?'glass_001':'pluck_001';
  const clip = execFileSync('unzip',['-p',sounds,'Audio/'+sound+'.ogg']);
  const wav = execFileSync('ffmpeg',['-loglevel','error','-i','pipe:0','-ac','1','-ar','24000','-f','s16le','pipe:1'],{input:clip});
  await save(id+'.bin',wav,{sound,format:'mono PCM s16le 24000 Hz'});
}
await fs.writeFile(new URL('editions.json',dir),JSON.stringify(receipt,null,2)+'\n');
