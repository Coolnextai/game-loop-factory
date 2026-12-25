// Rest-space art for a shared traveller and its environment. Original geometry.
// A style changes the cut of the silhouette inside the solid the whitebox gives a thing. Themes continue to supply the buildings,
// equipment sockets, weather, companion accessories and level data.
import * as T from 'three';
import fs from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { pixelKit } from './pixel-pack.mjs';
import { TREES, LAID_OUT } from './tree-forms.mjs';
import { checkCrown } from './crown-check.mjs';
import { hug } from '../src/act/crown.js';
import { compact } from './art-pack.mjs';

const gold = '#ffbc43', pearl = '#fff0c1', night = '#1d2341', red = '#eb2721', shade = '#961932';
const teal = '#008b89', deep = '#084356', leather = '#542939', honey = '#ffa51d';
const sides = [-1,1], tau = Math.PI * 2;

export function figureArt(style) {
  const desert=style==='badlands', hard = style === 'ink' || desert, pixel = style === 'pixel' || style === 'retro';
  const scene = new T.Scene();
  const material = new T.MeshStandardMaterial({ vertexColors: true });
  const parts = [];
  function paint(shape, color, x, y, z, rx = 0, ry = 0, rz = 0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.deleteAttribute('uv');
    const c = new T.Color(color), a = new T.Float32BufferAttribute(g.attributes.position.count * 3, 3);
    for (let i = 0; i < a.count; i++) a.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', a);
    g.rotateX(rx).rotateZ(rz).rotateY(ry).translate(x,y,z);
    if (hard || !g.attributes.normal) g.computeVertexNormals();
    parts.push(g);
  }
  const block = (c,x,y,z,w,h,d,...r) => paint(new T.BoxGeometry(w,h,d),c,x,y,z,...r);
  const egg = (c,x,y,z,w,h,d,...r) => paint(new T.SphereGeometry(1,hard?7:12,hard?5:8).scale(w,h,d),c,x,y,z,...r);
  const band = (c,x,y,z,a,b,h,d=1,...r) => paint(new T.CylinderGeometry(a,b,h,hard?7:14).scale(1,1,d),c,x,y,z,...r);
  function quad(color, ...ring) {
    const g = new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute([0,1,2,0,2,3].flatMap(i => ring[i]),3));
    paint(g,color,0,0,0);
  }
  function finish(name) {
    const node = new T.Mesh(mergeVertices(mergeGeometries(parts.splice(0)), .00001),material);
    node.name = name;
    scene.add(node);
  }
  // Curved, tapered locks and cloth panels. Parallel rings also give the back a silhouette in motion.
  function sweep(c, path, width, thick) {
    const v = [], faces = [], n = hard ? 4 : 8;
    path.forEach(([x,y,z,r],k) => {
      for (let i = 0; i < n; i++) {
        const a = tau*i/n;
        v.push(x + width*r*Math.cos(a),y,z + thick*r*Math.sin(a));
        if (k) {
          const p = (k-1)*n+i, q = (k-1)*n+(i+1)%n;
          faces.push(p,q,p+n,q,q+n,p+n);
        }
      }
    });
    const shape = new T.BufferGeometry();
    shape.setAttribute('position',new T.Float32BufferAttribute(v,3));
    shape.setIndex(faces);
    shape.computeVertexNormals();
    paint(shape,c,0,0,0);
  }
  if (pixel) {
    pixelKit({block, finish}, style === 'retro');
  } else {
    const hair = hard ? '#2a2133' : '#462339', copper = hard ? '#e7501b' : '#793038';
    const scale = hard ? .147 : .186;
    egg('#ffbd89',0,.096,.033,scale,.183,scale*.91);
    egg(hair,0,.164,-.035,scale*1.13,.195,scale*1.16);
    for (const s of sides) {
      egg(night,s*.071,.118,scale*.953,.022,.044,.02);
      egg('#1a867c',s*.071,.11,scale*.964,.017,.03,.02);
      egg('#fff',s*.066,.13,scale*.991,.009,.012,.02);
      egg(hair,s*.066,.164,scale*.951,.05,.01,.016,0,0,s*.15);
      egg('#e77562',s*.112,.07,scale*.845,.03,.009,.009,0,s*.6);
      sweep(copper,[[s*.09,.31,.054,.35],[s*.148,.204,.1,.94],[s*.165,.05,.10,.65],[s*.205,-.079,.1,.025]],.062,.038);
    }
    if (desert) {
      // A sunbleached ranger with a rolled brim, bolt-on lenses and dust guard.
      band('#251930',0,.273,0,.453,.425,.044,.84,.064);
      band('#cd7737',0,.303,0,.425,.46,.039,.86,.064);
      band('#9a4227',0,.382,-.013,.163,.246,.165,.93);
      band(night,0,.351,-.013,.238,.251,.069);
      for(const s of sides){
        band(night,s*.082,.11,.184,.078,.078,.049,1,1.57);
        band('#54f3ed',s*.082,.11,.214,.059,.063,.018,1,1.57);
        block('#ffeac4',s*.082,.13,.233,.089,.014,.015,0,0,-.29);
        block(honey,s*.204,.17,0,.057,.071,.109);
      }
      band('#bc3020',0,.024,.052,.204,.138,.127,.89);
      block('#eeb437',0,.351,.232,.081,.08,.04,0,0,.785);
    } else if (hard) {
      // Squared respirator, serrated crest, exposed brass and leather.
      block(deep,0,.02,.144,.205,.107,.098);
      for (const s of sides) {
        band(honey,s*.114,.015,.145,.049,.06,.072,1,Math.PI/2);
        block('#c44f20',s*.164,.103,.018,.042,.147,.128);
        block(night,s*.181,.099,.021,.026,.089,.093);
      }
      for (let i=0;i<7;i++) {
        const z=.14-.046*i, h=.16+.115*Math.sin(i*.54);
        band(i%2?honey:copper,0,.3+h*.3,z,.008,.078,h,.72,-.29-i*.102,0,i%2?.13:-.14);
      }
      band(honey,0,.159,0,.19,.184,.043);
      for(const s of sides) egg('#1d5b6c',s*.072,.155,.162,.067,.04,.025);
    } else {
      for (let i=-4;i<=4;i++) {
        const x=i*.045;
        sweep(i%2?hair:copper,[[x*.4,.316,-.052,.46],[x,.17,-.157,.88],
          [x*1.02,.041,-.172,.78],[x*1.35+.025,-.06+.023*(i%2),-.21,.025]],.072,.07);
      }
      for (let i=-2;i<=2;i++) {
        const x=i*.065;
        sweep(copper,[[x*.59,.326,.026,.45],[x,.245,.138,.92],[x-.062,.156+Math.abs(i)*.014,.216,.012]],.068,.038);
      }
      // High ponytail, forked bow, swept bangs and a long gold-edged ribbon.
      egg(hair,-.029,.292,-.172,.107,.097,.111);
      for (let i=-2;i<=2;i++) {
        const x=i*.031;
        sweep(i%2?copper:'#592335',[[-.03,.337,-.185,.43],[x-.105,.308,-.28,.87],
          [x-.146,.156,-.382,.86],[x*1.4-.172,-.075,-.402,.77],
          [x*1.6-.243,-.234,-.44,.63],[x*2-.347,-.32+.045*i,-.462,.02]],.074,.071);
      }
      for (const s of sides) {
        egg(teal,s*.091-.026,.351,-.226,.106,.04,.049,0,.08,s*.48);
        egg(pearl,s*.113-.025,.394,-.242,.082,.013,.02,0,.08,s*.47);
      }
      egg(gold,-.023,.352,-.25,.043,.04,.046);
      sweep(teal,[[.044,.338,-.256,.84],[.151,.198,-.265,.86],[.225,.073,-.299,.66],[.32,.01,-.30,.026]],.049,.021);
    }
    finish('Head');
    band(shade,0,-.038,-.01,.192,.23,.128,.87);
    egg(red,0,-.025,-.04,.254,.082,.224,-.095,0,.17);
    egg(hard?gold:pearl,.119,.008,-.224,.055,.042,.04);
    for (const i of [0,1]) {
      sweep(i?shade:red,[[.125,.004,-.192,.49],[.192,-.117,-.253,.82],[.312,-.258,-.33,.84],
        [.43+i*.087,-.341-i*.16,-.4,.66],[.518+i*.117,-.393-i*.197,-.481,.034]],.095,.024);
    }
    finish('neck_01');
    band(hard?leather:pearl,0,-.015,0,hard?.285:.201,.167,.367,.79);
    if (desert) {
      block('#281e39',0,-.052,-.193,.405,.473,.171);
      block('#147777',0,-.04,-.257,.363,.394,.103);
      for(const s of sides){
        band(honey,.19*s,-.037,-.205,.068,.068,.366);
        block(night,s*.099,-.013,-.331,.044,.321,.046,0,0,s*.53);
        block(pearl,s*.099,-.013,-.355,.02,.298,.018,0,0,s*.53);
      }
      band('#d27938',0,-.275,-.25,.088,.088,.51,1,0,0,1.57);
      block(red,0,-.013,-.365,.086,.086,.021,0,0,.785);
    } else if (hard) {
      // Riveted leather harness and an angular plated pack with an enamel insignia.
      block(night,0,-.021,-.169,.449,.44,.159);
      block('#9d4025',0,-.024,-.251,.391,.381,.065);
      block(honey,0,-.037,-.302,.296,.278,.056);
      for (const s of sides) {
        block(deep,s*.196,-.002,-.256,.054,.346,.108);
        for (let i=0;i<3;i++) block(pearl,s*.187,.142-i*.146,-.318,.024,.023,.01);
        band(s<0?teal:'#71708a',s*.242,-.105,-.186,.064,.059,.33);
        band(night,s*.242,-.14,-.186,.071,.074,.05);
        block(night,.05*s,-.046,-.344,.042,.175,.014,0,0,s*.53);
      }
      block(pearl,0,.052,-.338,.119,.032,.011);
      for(let i=0;i<4;i++)block(night,.074+i*.025,.027-i*.013,-.333,.008,.057,.014,0,0,.68);
    } else {
      // Split cape and central brocade. Leave the actual weapon arm and blade socket free.
      for(const s of sides) {
        const edge = [[.043*s,.126,-.134,.69],[.131*s,-.036,-.182,1],
          [.151*s,-.315,-.218,.99],[.198*s,-.59,-.292,.9],[.267*s,-.768,-.35,.035]];
        sweep(s>0?teal:deep,edge,.154,.073);
        sweep(gold,edge.map(([x,y,z,r])=>[x+s*.101*r,y,z-.051,r]),.014,.012);
        sweep(pearl,edge.map(([x,y,z,r])=>[x+s*.071*r,y,z-.065,r]),.009,.008);
        egg(gold,s*.129,-.238,-.299,.017,.065,.009,0,0,.44*s);
      }
      block(gold,0,-.101,-.278,.128,.128,.017,0,0,.785);
      block(deep,0,-.101,-.289,.096,.096,.014,0,0,.785);
      block(pearl,0,-.101,-.301,.049,.049,.008,0,0,.785);
    }
    finish('spine_03');
    band(hard?night:teal,0,-.062,.013,.168,hard?.214:.275,.382,.81);
    for (const [y,r,c,w] of [[.012,.19,leather,.088],[-.019,.199,gold,.021],[-.235,hard?.222:.28,gold,.025]])
      band(c,0,y,.014,r,r,w,.81);
    block(leather,-.191,-.042,0,.104,.114,.153);
    finish('spine_01');
    egg(night,0,0,.042,.2,.129,.139);finish('pelvis');
    for(const s of sides) {
      const side=s>0?'l':'r';
      egg(hard?night:pearl,s*.137,0,0,.207,hard?.132:.084,hard?.133:.089);
      if(hard) {
        egg(s>0?honey:teal,s*.05,.045,0,.17,.148,.176);
        for(let i=-1;i<=1;i++)band(pearl,s*.046,.179,i*.086,.001,.044,.109,1,i*.47,0,-s*.32);
      } else {
        band(teal,s*.153,0,0,.092,.092,.051,1,0,0,1.57);
        band(gold,s*.18,0,0,.093,.093,.013,1,0,0,1.57);
      }
      finish('upperarm_'+side);
      for (const [p,r,w,c] of [[.08,.071,.226,hard?leather:pearl],[.17,.089,.127,deep],[.221,.091,.028,gold],[.265,.065,.08,leather]])
        band(c,p*s,0,0,r,r,w,1,0,0,1.57);
      finish('lowerarm_'+side);
      egg(leather,s*.068,0,0,.103,.061,.072);finish('hand_'+side);
      band(hard?'#515471':night,0,-.183,0,.093,.073,.442);finish('thigh_'+side);
      band(deep,0,-.216,0,.093,.069,.405);
      for(const [y,r,h,c] of [[-.116,.107,.069,hard?honey:pearl],[-.156,.105,.014,gold],[-.34,.087,.056,leather]])
        band(c,0,y,0,r,r,h);
      finish('calf_'+side);
    }
  }
  for (const name of style==='retro' ? ['broadleaf','maple','snowPine'] : ['broadleaf','maple']) {
    TREES[style]({ block, band, paint, quad, T },name);
    let tree=mergeGeometries(parts.splice(0));
    if (!LAID_OUT.includes(style)) hug(tree);
    checkCrown(tree,style+' '+name);
    parts.push(tree);finish(name);
    if (style==='pixel') { TREES.pixel({ block, quad },name,2);finish(name+'_far'); }
  }
  return scene;
}

export async function buildDrawing(style) {
  globalThis.FileReader ??= class {
    async readAsArrayBuffer(blob) { this.result = await blob.arrayBuffer(); this.onloadend(); }
  };
  const bytes = await new GLTFExporter().parseAsync(figureArt(style),{binary:true});
  // A single voxel can be a highlight or a stitch. Preserve small components.
  return compact(Buffer.from(bytes),{simplify:style !== 'retro' && style !== 'pixel'});
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for(const style of ['cel','ink','pixel','retro','badlands']) {
    const data=await buildDrawing(style);
    await fs.writeFile(new URL('../src/act/assets/drawing-'+style+'.glb',import.meta.url),data);
    console.log(style,data.length);
  }
}
