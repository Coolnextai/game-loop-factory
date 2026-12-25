// The frame and its contents share one quad. A nearby bar can cover a distant
// one, but its fill can never be drawn separately over somebody else's frame.
import * as THREE from 'three';

const quad = new THREE.PlaneGeometry(1, 1);
const back = new THREE.Color('#1e2228');

// The bar is one unbroken quad. Test sight to the actual body rather
// than clipping half a label off at the roof. Bodies do not block sight.
export function barOccluded(phys,eye,feet,height){
  const x=feet.x-eye.x,y=feet.y+height*.85-eye.y,z=feet.z-eye.z;
  const d=Math.hypot(x,y,z);
  if(d<=.3)return false;
  const hit=phys.ray([eye.x,eye.y,eye.z],[x/d,y/d,z/d],d-.3);
  return !!hit;
}

const material = (color, ink) => new THREE.ShaderMaterial({
  transparent: true, depthTest: false, depthWrite: false,
  uniforms: { back: { value: back }, color: { value: color }, ink: { value: ink } },
  vertexShader: `
      varying vec2 at;
      void main() {
        at = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
  fragmentShader: `
      varying vec2 at;
      uniform vec3 color, back, ink;
      void main() {
        bool filled = at.x >= ink.x && at.x < ink.z && at.y >= ink.y && at.y < 1.0 - ink.y;
        gl_FragColor = vec4(filled ? color : back, 1.0);
        #include <colorspace_fragment>
      }`,
});

/** What the thin bar under a foe's health says of its footing (null: whole, nothing to show): how much is left, and how it stands. */
export function footingOf(f) {
  if (!(f.poiseMax > 0) || f.side !== 'foe' || f.act?.kind === 'down') return null;
  if (f.act?.kind === 'stagger') return { left: Math.min(1, f.act.t / f.act.dur), tone: 'open' };
  if (f.poise >= f.poiseMax) return null;
  const left = Math.max(0, f.poise / f.poiseMax);
  return { left, tone: left <= 1 / 3 ? 'near' : 'worn' };
}
const FOOTING = { worn: '#e9eef5', near: '#ff9a2e', open: '#ffd21a' };

/** footing: a game that shows how near a foe is to reeling (level.turns). */
export function createHealthBar(f, hover = 0, cap = Infinity, footing = false) {
  const color = new THREE.Color(f.side === 'ally' ? '#38e2a8' : f.pet ? '#ffd873' : '#d94b3d');
  const ink = new THREE.Vector3(); // left, bottom and right of the filled area, in UVs
  const mesh = new THREE.Mesh(quad, material(color, ink));
  // It hangs from the health bar, so whatever hides or moves that does the same to it.
  const tint = new THREE.Color(), level = new THREE.Vector3();
  const under = footing ? new THREE.Mesh(quad, material(tint, level)) : null;
  if (under) { under.name = 'footing'; under.renderOrder = 20; under.visible = false; mesh.add(under); }
  // The same pixel rectangle drives the quad and the crowd test. No
  // second projection of an interpolated enemy, no sliding bars sideways.
  const rect={x:0,y:0,w:0,h:0,hidden:false};
  mesh.name = 'healthbar';
  mesh.renderOrder = 20;
  mesh.visible = false;

  let reversed=false;
  function update(feet, camera, canvas, pixelRatio, attacking=false, focused=false) {
    if(attacking!==reversed){
      reversed=attacking;
      color.set(f.pet && f.side!=='ally'?'#ffd873':(f.side==='foe')===attacking?'#38e2a8':'#d94b3d');
    }
    // Three skips only literal false. Ordinary foes have no 'pet' property.
    // A lane attacker can be marching on the gate without pursuing the hero.
    mesh.visible = !f.gone && (!f.obscured || !!(focused && f.inBowSight)) && f.act?.kind !== 'down'
      && !!(f.aware || f.lane || f.hp < f.hpMax || f.side === 'hero' || f.side === 'ally' || f.pet);
    if (!mesh.visible) return;

    // Start at the interpolated body centre. Raise the bar in camera space so
    // looking down at a foe near the edge never pushes it sideways.
    const grow = f.grow || 1;
    const half = f.ch.T.height * grow / 2;
    const p = mesh.position.copy(feet);
    p.y += half + hover * grow;
    p.applyMatrix4(camera.matrixWorldInverse);
    if (-p.z < camera.near || -p.z > camera.far || !canvas.height) { mesh.visible = false; return; }
    const pixel = -2 * p.z / (camera.projectionMatrix.elements[5] * canvas.height);
    const dpr = Math.max(1, pixelRatio);
    // A companion crossing the camera must not fill the player's view.
    const pitch = Math.max(pixel, .94/(cap*dpr));
    const w = Math.round(Math.max(0.94 / pitch, 14 * dpr));
    const h = Math.round(Math.max(0.13 / pitch, 4 * dpr));
    const edge = Math.round(Math.max(0.02 / pitch, dpr));
    const ratio = f.hpMax > 0 ? THREE.MathUtils.clamp(f.hp / f.hpMax, 0, 1) : 0;
    const inside = w - 2 * edge;
    // A living, wounded foe keeps at least one lit and one empty pixel.
    const fill = ratio > 0 && ratio < 1
      ? THREE.MathUtils.clamp(Math.round(inside * ratio), 1, inside - 1)
      : inside * ratio;
    ink.set(edge / w, edge / h, (edge + fill) / w);

    // Snap the outer edges to drawing-buffer pixels, including on high-DPI screens.
    const x = (canvas.width - w) / 2, y = (canvas.height - h) / 2;
    p.y += half + Math.max(0.35, (h / 2 + 2 * dpr) * pixel);
    p.x = (Math.round(x + p.x / pixel) - x) * pixel;
    p.y = (Math.round(y + p.y / pixel) - y) * pixel;
    rect.x=p.x/pixel;
    rect.y=p.y/pixel;
    rect.w=w;rect.h=h;
    rect.body=(2*half+.35)/pixel;
    p.applyMatrix4(camera.matrixWorld);
    mesh.scale.set(w * pixel, h * pixel, 1);
    mesh.quaternion.copy(camera.quaternion);
    if (!under) return;
    const now = footingOf(f); under.visible = !!now;
    if (!now) return;
    const thin = Math.max(Math.round(h * 0.6), 3 * dpr), rim = Math.min(edge, dpr);
    under.scale.y = thin / h; under.position.y = -(h + thin) / 2 / h;
    tint.set(FOOTING[now.tone]); level.set(edge / w, rim / thin, (edge + Math.round(inside * now.left)) / w);
  }
  return { mesh, rect, update, bind(actor) { f=actor; mesh.visible=false; rect.hidden=false; } };
}

// Both rectangles use drawing-buffer coordinates from the interpolated
// anchors. A name above a pet may cover a second row even with separated bars.
export function coversRaider(actors,bar,height,ratio,focus=null){
  const r=bar.rect, half=height*r.h/bar.mesh.scale.y/2;
  const y=r.y+r.h/2+half*1.46;
  for(const {f,bar:other} of actors){
    if((!f.lane && f!==focus) || f.side==='ally' || !other.mesh.visible)continue;
    const q=other.rect;
    if(Math.abs(q.x-r.x)<half*ratio+q.w/2+2 &&
       y-half<q.y+q.h/2+2 && y+half>q.y-q.body-2)return true;
  }
  return false;
}

// During a raid or aimed shot, keep the focused body, leader, wounded
// and uninjured marchers in that order. A little extra separation before
// restoring a hidden bar prevents flicker at the boundary of two squads.
export function separateBars(actors, focus) {
  const visible=[];
  for (const {f,bar} of actors) {
    if(!bar.mesh.visible || (f!==focus && !f.lane && f.side!=='ally' && f.side!=='hero'))continue;
    const r=bar.rect;
    r.priority=f===focus?5:f.def?.boss?4:f.hp<f.hpMax?3:f.side==='ally'?2:1;
    visible.push(bar);
  }
  visible.sort((a,b)=>b.rect.priority-a.rect.priority);
  const kept=[];
  for(const bar of visible){
    const r=bar.rect, gap=r.hidden?4:1;
    r.hidden=kept.some(q=>Math.abs(r.x-q.x)<(r.w+q.w)/2+gap && Math.abs(r.y-q.y)<(r.h+q.h)/2+gap);
    if(r.hidden)bar.mesh.visible=false;
    else kept.push(r);
  }
}
