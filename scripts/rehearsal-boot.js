// Self-contained player on a plain static host. Never retry a game
// which has already started. Keep the ordinary module entry for restricted browsers.
import { unpack, decoder } from '../src/act/packs.js';
const version = new URL(import.meta.url).search;
const stage = message => {
  const el=document.getElementById('boot');
  if(el && !el.classList.contains('err'))el.textContent=message;
};
// An explicit level can be fetched while the engine is in flight. This
// hint cannot replace edits, saves, a stage or an inline creation.
const hash=new URLSearchParams(location.hash.slice(1)), query=new URLSearchParams(location.search);
const level=hash.get('level') || query.get('level');
// A studio work has its own data in the browser. There may be no level
// file at all, and an example with the same name would be stale.
const initial = !hash.has('spec') && !query.has('as') && /^[a-zA-Z0-9_-]+$/.test(level || '') &&
  fetch('levels/'+level+'.json'+version).then(r => r.ok ? r.json() : null).catch(() => null);
const hint=document.createElement('link');
hint.rel='preload'; hint.as='fetch'; hint.crossOrigin='anonymous';
hint.href='build.json'+version;
document.head.append(hint);
if (initial) initial.then(spec => {
  if (!spec?.presentation?.trails?.frontier || query.has('stage')) return;
  // Start the browser's GPU process once, using the actual canvas. No
  // second context and no game objects. Only the postprocess path can
  // skip drawing-buffer MSAA. A plain scene keeps Three's default setup.
  const drawing=query.get('drawing') || spec.parts?.artStyle;
  if (!drawing || drawing==='original') return;
  const canvas=document.getElementById('view');
  const gl=canvas?.getContext('webgl2',{alpha:true,antialias:false,preserveDrawingBuffer:true});
  if (gl) { gl.clear(gl.COLOR_BUFFER_BIT); gl.flush(); }
}).catch(() => {});

async function load(blob) {
  const url = URL.createObjectURL(blob);
  try { await import(version ? url + '#' + version.slice(1) : url); } finally { URL.revokeObjectURL(url); }
}

async function compact() {
  try {
    await load(new Blob(['export {}'], { type:'text/javascript' }));
    const pack = __ARCHIVE__;
    stage('加载游戏程序 · '+pack.mb+' MB');
    const key = version || '?asset='+encodeURIComponent(pack.integrity.slice(-16));
    const bytes = await unpack(pack.file+key,pack,'high');
    stage('正在准备游戏环境…');
    // Pass binary bytes to the blob module once. The actual Rapier API and
    // the plain ESM fallback stay unchanged. Never retry an executing game.
    // Rapier accepts a promise for a native module. Compile while parsing
    // the rest of the player and initializing Recast, with a bytes fallback.
    const binary = bytes.subarray(0,pack.wasm);
    const wasm = WebAssembly.compile(binary).catch(() => binary);
    return { wasm, module:new Blob([bytes.subarray(pack.wasm)], { type:'text/javascript' }) };
  } catch (error) {
    stage('正在加载兼容版本…');
    console.warn('无法使用压缩包，改用普通入口',error);
  }
}

let app = await compact();
if (app) {
  const key = Symbol.for('act.boot');
  globalThis[key] = { wasm:app.wasm, initial, level, decoder };
  try { await load(app.module); } finally { delete globalThis[key]; app = null; }
} else { const entry='./main.js'+version; await import(entry); }
