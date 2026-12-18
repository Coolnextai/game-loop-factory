// The studio's 3D preview (plan SU.7): one figure on a floor, the same figure the game draws (figure.js, gear.js),
// showing what the 配置 page is changing as it is changed, before anything is kept:
//   a clip   the figure plays it over and over (a body's state: which clip shows standing, swimming, ...)
//   a look   a weapon in the hand and, beside it, put away where it hangs (the back or the hip); a coat or a charm
//            where it sits. The boxes are the draft's, so a box made longer is longer here at once.
// The page that holds it sends what to show: postMessage({ glf: 'preview', show }) with
//   show = { kind: 'clip', clip, name? } | { kind: 'look', look: { id, name, socket, sheath?, parts, grip2? } }
// and hears { glf: 'preview-ready' } once the figure can be drawn. #clip=<name> or #look=<id> opens on one
// (the page check, a link). Drag to turn the figure round.
import * as THREE from 'three';
import { published } from './release.js';
import { loadLibrary } from './clips.js';
import { createFigure } from './figure.js';
import { dressFigure } from './gear.js';
import { LOOKS } from './looks.js';

const canvas = document.getElementById('view');
const say = document.getElementById('say'); const tags = document.getElementById('tags');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(2, devicePixelRatio || 1));
const scene = new THREE.Scene(); scene.background = new THREE.Color('#eef0f4');
scene.add(new THREE.HemisphereLight('#ffffff', '#b9bcc6', 2.2));
const sun = new THREE.DirectionalLight('#ffffff', 1.6); sun.position.set(2, 4, 3); scene.add(sun);
const floor = new THREE.Mesh(new THREE.CircleGeometry(3, 48), new THREE.MeshLambertMaterial({ color: '#dfe2e8' }));
floor.rotation.x = -Math.PI / 2; scene.add(floor);
const grid = new THREE.GridHelper(6, 12, '#c4c8d2', '#d3d6de'); grid.position.y = 0.002; scene.add(grid);
const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 50);
const view = { yaw: -0.6, pitch: 0.12, dist: 4.2 };

const lib = loadLibrary(await (await fetch(published('anim/ual.json'))).json());
let figs = []; let now = null; let t = 0;

function clear() {
  for (const f of figs) { scene.remove(f.root); f.root.traverse((o) => { o.geometry?.dispose(); }); }
  figs = []; tags.textContent = '';
}
const tag = (text) => { const s = document.createElement('span'); s.textContent = text; tags.append(s); };

/** Shows what the studio sends (or what the address names): a clip played, or a look in the hand and put away. */
function show(s) {
  clear(); now = s; t = 0;
  if (!s) { say.textContent = '选一项动作或者装备，这里给你看'; return; }
  if (s.kind === 'clip') {
    if (!lib.clips[s.clip]) { say.innerHTML = `<b>动作库里没有「${s.clip}」</b>`; return; }
    figs.push(createFigure(lib, { weapon: null })); scene.add(figs[0].root);
    say.innerHTML = `<b>${s.name || s.clip}</b><span>${s.clip} · ${lib.clips[s.clip].dur.toFixed(2)} 秒，循环放</span>`;
  } else if (s.kind === 'look') {
    const L = s.look; const hand = L.socket === 'hand';
    for (const held of hand ? [true, false] : [true]) {
      const f = createFigure(lib, { weapon: null });
      dressFigure(f.rig).wear(hand ? { weapon: L } : { body: L });
      f.held = held; f.root.position.x = hand ? (held ? -0.55 : 0.55) : 0;
      scene.add(f.root); figs.push(f);
    }
    if (hand) { tag('拿在手里'); tag(L.sheath === 'hip' ? '收起来：腰上' : '收起来：背上'); }
    say.innerHTML = `<b>${L.name || L.id}</b><span>${L.parts.length} 块方块${hand ? '' : `，挂在${{ chest: '胸前', hip: '腰上', back: '背上' }[L.socket] || L.socket}`}</span>`;
  }
}

function frame(dt) {
  t += dt;
  for (const f of figs) {
    if (now?.kind === 'clip') f.showClip(now.clip, t % lib.clips[now.clip].dur);
    else {
      f.showClip(f.held ? 'Sword_Idle' : 'Idle_Loop', t % 2);
      // showClip puts the weapon in the hand: the one beside shows it put away
      if (!f.held && f.rig.inHand) { f.rig.inHand.visible = false; const hip = now.look.sheath === 'hip'; f.rig.onBack.visible = !hip; if (f.rig.onHip) f.rig.onHip.visible = hip; }
    }
  }
  const tx = 0; const ty = 0.95;
  camera.position.set(tx + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist, ty + Math.sin(view.pitch) * view.dist, Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist);
  camera.lookAt(tx, ty, 0);
}

function resize() {
  const w = canvas.clientWidth; const h = canvas.clientHeight;
  renderer.setSize(w, h, false); camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix();
  view.dist = camera.aspect < 0.8 ? 5.4 : 4.2;
}
addEventListener('resize', resize); resize();
let drag = null;
canvas.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => {
  if (!drag) return;
  view.yaw -= (e.clientX - drag[0]) * 0.01; view.pitch = Math.max(-0.2, Math.min(0.9, view.pitch + (e.clientY - drag[1]) * 0.006));
  drag = [e.clientX, e.clientY];
});
canvas.addEventListener('pointerup', () => { drag = null; });

addEventListener('message', (e) => { if (e.data?.glf === 'preview') show(e.data.show || null); });
const q = new URLSearchParams(location.hash.slice(1));
if (q.get('clip')) show({ kind: 'clip', clip: q.get('clip') });
else if (q.get('look') && LOOKS[q.get('look')]) show({ kind: 'look', look: { id: q.get('look'), ...LOOKS[q.get('look')] } });
else show(null);

let last = performance.now();
renderer.setAnimationLoop((ms) => { frame(Math.min(0.05, (ms - last) / 1000)); last = ms; renderer.render(scene, camera); });
window.__preview = { show, shown: () => ({ figs: figs.length, now, inHand: figs.map((f) => !!f.rig.inHand?.visible) }) };
parent?.postMessage({ glf: 'preview-ready' }, '*');
