import { DRAWINGS } from './direction.js';
import { looks } from './presentation.js';

const marks = {
  valley: '<path d="M2 20L10 5l4 7 3-5 5 13z M7 11l3 2 2-2M16 4h1"/>',
  coast: '<path d="M12 3v14M4 17h16l-3 4H7zM5 14l5-9v9zm10-9 5 9h-5z"/>',
  lunar: '<path d="M12 3A9 9 0 1021 13 8 8 0 0112 3zM18 3v6m-3-3h6"/>',
  plain: '<path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10"/>',
  meadow: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  snow: '<path d="M12 2v20M3 7l18 10M3 17L21 7M9 4l3 3 3-3M9 20l3-3 3 3M4 11l4-1-1-4m13 7-4 1 1 4M4 13l4 1-1 4m13-7-4-1 1-4"/>',
  light: '<circle cx="9" cy="9" r="3.5"/><path d="M9 2v1.5M9 14.5V16M2 9h1.5M14.5 9H16M4 4l1 1m8-1-1 1M4 14l1-1m9 1l7 7m-4-9 4 3m-9 2 3 4"/>',
  pin: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 018 0v3M12 14v3"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
};

/**
 * A dressed level is lit unless this device turned that off. A bare one has no panel to turn it off with, so it stays as drawn.
 * A link (light=on, light=off) wins and changes nothing kept.
 */
export function lightWanted(dressed, search = '', store = null) {
  const asked = new URLSearchParams(search).get('light');
  if (asked === 'on' || asked === 'off') return asked === 'on';
  try { return dressed && store?.getItem('glf-light') !== '0'; } catch { return dressed; }
}

// Ephemeral comparisons. No navigation, progress writes, or edits to the work under review.
export function artBar({ view, audio, pets, notify, store = null, legacy = false }) {
  const wrap = document.createElement('div');
  wrap.className = 'artbar'; wrap.hidden = true;
  wrap.setAttribute('role', 'group'); wrap.setAttribute('aria-label', '画风对照');
  function button(key, name, go) {
    const b = document.createElement('button');
    b.type = 'button'; b.title = name; b.dataset.look = key;
    b.setAttribute('aria-label', name);
    if (marks[key]) b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + marks[key] + '</svg>';
    if (key !== 'close') b.append(document.createTextNode(name));
    b.onclick = () => { b.blur(); go(); };
    wrap.append(b); return b;
  }
  const opener = button('open', '画风', () => expand(!wrap.classList.contains('expanded')));
  function expand(on) {
    wrap.classList.toggle('expanded', on);
    opener.setAttribute('aria-expanded', String(on));
  }
  // Legacy palettes still load from saved games and explicit comparison links.
  const options = looks.filter(x => legacy || ['plain', 'valley', 'coast', 'lunar'].includes(x.id)).map(({ id, name }) => button(id, name, () => {
    show(id, view.presentation.pin); expand(false);
  }));
  const picker = document.createElement('select');
  picker.setAttribute('aria-label', '画风');
  for (const { id, name } of DRAWINGS) picker.add(new Option(name, id));
  function draw(id) {
    picker.value = view.setDrawing(id);
    document.body.dataset.drawing = picker.value;
  }
  picker.onchange = () => { draw(picker.value); picker.blur(); expand(false); };
  wrap.append(picker);
  // Light is separate from the drawing: any drawing can have it (light.js).
  let chosen = false;
  const lamp = button('light', '光影', () => {
    chosen = true; light(!view.lit);
    try { store?.setItem('glf-light', view.lit ? '1' : '0'); } catch { /* not kept on this device */ }
  });
  function light(on) { lamp.setAttribute('aria-pressed', String(view.setLight(on))); }
  const settle = dressed => { if (!chosen) light(lightWanted(dressed, globalThis.location?.search, store)); };
  settle(false);
  const lock = pets ? button('pin', '锁定伙伴', () => {
    const { id, pin } = view.presentation;
    show(id, pin ? null : id);
    notify(pin ? '伙伴装扮随主题变化' : '已保留当前伙伴外观');
  }) : null;
  button('close', '收起画风对照', () => { wrap.hidden = true; expand(false); });
  document.addEventListener('pointerdown', (e) => {
    if (wrap.classList.contains('expanded') && !wrap.contains(e.target)) expand(false);
  });
  function show(id, keep) {
    if (!wrap.isConnected) document.body.append(wrap);
    wrap.hidden = false;
    let active;
    try {
      active = view.setPresentation(id, keep, (notes, pitch) => audio.sfx('companion', { notes, pitch }));
    } catch (error) {
      console.warn('画风加载失败', error);
      active = view.setPresentation('plain', keep);
      notify('这套画风暂不可用，已回到白模');
    }
    settle(!!active.world);
    const edition = active.world?.edition;
    if (edition) document.body.dataset.edition = edition;
    else delete document.body.dataset.edition;
    if (active.companion) document.body.dataset.petLook = active.pin || active.id;
    else delete document.body.dataset.petLook;
    audio.setEdition?.(edition);
    if (active.world) document.body.dataset.art = edition ? 'valley' : active.id;
    else delete document.body.dataset.art;
    for (const b of options) b.setAttribute('aria-pressed', String(b.dataset.look === active.id));
    if (lock) {
      lock.disabled = !active.world;
      lock.setAttribute('aria-pressed', String(!!active.pin));
      lock.lastChild.textContent = active.pin ? '已锁定' : '锁定伙伴';
      lock.title = active.pin ? '解除伙伴外观锁定' : '保留这套伙伴外观';
    }
  }
  return { show, draw, light, toggle() {
    // (on the camp's quiet screen it is out of sight until asked for: asking opens it)
    if (!wrap.hidden && (wrap.classList.contains('expanded') || !document.body.classList.contains('neat'))) wrap.hidden = true;
    else { show(view.presentation.id, view.presentation.pin); expand(true); }
  } };
}
