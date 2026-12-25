// Keyboard + mouse (pointer lock), gamepad and touch, read once per frame. Which keys press which button is the
// action table's (actions.js BUTTONS): this file reads keys only through it. Read into
//   { stick: [x, y] (x right, y forward, length <= 1), look: [dYaw, dPitch] (radians),
//     zoom, jump, crouch, sprint, walk, attack, guard (held) and jumpPressed, crouchPressed,
//     attackPressed, rollPressed, lockPressed, hook (held), hookPressed, hookReleased, talkPressed, flick (-1 / 1: a quick sideways flick of the view
//     this frame, to the left / right: locked on, it moves the lock), pressed: Set of keys pressed this frame
//     (a gamepad button pressed this frame is in it as Pad<n>: the panels read them, panel.js),
//     down / hit: { button: bool } every button of the table down now / pressed this frame (main.js turns the
//     buttons with a tap or a hold, the power and the bag, into actions by the situation, actions.js) }
// The caller turns stick into a world direction with the camera.
//   keyboard: J attack (hold: heavy; a bow: held it draws, let go it flies), K guard (a bow: raises it), L or E roll,
//     Q lock on, X the hook (a gameplay module's:
//     hold to aim at the crosshair, let go to shoot; a tap shoots at once), F talk (to the person in reach;
//     again: the next line), U the great powers (tap and hold, by what the hero has), I the bag (hold: the
//     other weapon)
//   mouse (once the pointer is locked): left attack, right guard or aim, middle lock on
//   gamepad: X / RT attack, LT guard or aim, B roll, R3 lock on, A jump, Y crouch, L3 sprint, RB hook, d-pad up talk,
//     d-pad down the powers, Back the bag
// Touch buttons, each named for what it does, as its key does: 攻击 J, 跳跃 Space, 翻滚 L, 格挡 K,
//   下蹲 C, 锁定 Q (a bow in hand: held, 攻击 raises and draws it, a drag on it aims, let go it flies); createInput(canvas, { hook, talk, bag }): with bag, 背包 and 大招, pressed like I and U (a tap
//   and a hold), each shown, and named, by what it does now (showButtons, from actions.js available); with hook, 钩索
//   (a level with the hook: held, a drag on it turns the view to aim, and letting go shoots); with talk, the F button,
//   shown only while F would do something and named for it: 开箱, 悬赏, 说话, 买卖, 继续, 选卡 (showAct(word),
//   from mods/index.js fAction: the phone reaches what the keyboard reaches)

import { BUTTONS, SYSTEM } from './actions.js';

const MOUSE = 0.0024; // radians per pixel
const PAD_LOOK = 3.2; // radians per second at full right stick
const DEAD = 0.15;
// crouched on Ctrl, the game's own keys are the game's: not the browser's find, bookmark or save
const OWN = new Set([...SYSTEM.stick, ...Object.entries(BUTTONS).flatMap(([b, d]) => b === 'crouch' ? [] : d.keys)]);
const FLICK = 55; // px of quick sideways look (mouse, or a swipe on the right half) that make a flick

export function createInput(canvas, { hook: hookBtn = false, talk: talkBtn = false, bag: bagBtn = false } = {}) {
  const keys = new Set();
  let pressed = new Set(); let released = new Set();
  let gunUp = false; // a gun raised (main.js says): the thumb on 攻击 drags the crosshair, as on 钩
  let look = [0, 0]; let zoom = 0; let nearer = false; let last = { jump: false, crouch: false, attack: false, guard: false, roll: false, lock: false, hook: false, talk: false };
  const touch = { move: null, look: null, jump: false, crouch: false, attack: false, guard: false, roll: false, lock: false, hook: false, talk: false, power: false, bag: false, wheel: false };
  const touchHit = new Set(); // touch buttons pressed since the last read (a quick tap is down for no frame)
  const mouse = new Set(); // Mouse0 Mouse1 Mouse2 down (a button of the table, as a key)
  // the device used last ('key' | 'touch' | 'pad'): how keys are shown (ui.js chip)
  let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'key';
  addEventListener('keydown', () => { device = 'key'; }, { capture: true });
  let touchedAt = -1e9; // a phone sends a mouse press after a touch: that is still the phone
  addEventListener('mousedown', () => { if (performance.now() - touchedAt > 1000) device = 'key'; }, { capture: true });
  addEventListener('touchstart', () => { device = 'touch'; touchedAt = performance.now(); }, { capture: true, passive: true });
  let flickX = 0; let flickCool = 0; let lastRX = 0; let lastPad = [];
  // from above (modes.js, SB.2): the pointer is free, a click or a tap points at a place, a drag moves the view
  // along the ground, the wheel or two fingers zoom. pointer: { hover: [x, y], taps: [[x, y]], drag: [dx, dy] (css px) }
  let top = false; let hover = null; let taps = []; let dragPx = [0, 0]; let pdown = null; let pinch = null; let orbit = null;
  function orbitBy(dx,dy) { look[0] -= dx * .008; look[1] += dy * .006; }
  function clearPointer() {
    pdown = pinch = orbit = hover = null;
    drag = false; travel = Infinity; taps = []; dragPx = [0, 0]; look = [0, 0]; zoom = 0;
    mouse.clear(); touch.move = null; touch.look = null;
  }

  // keys typed into the page's own controls (the feel sliders) are not the hero's
  const ours = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => {
    // A native dialog may close on Escape before the next input.read().
    // Leave Escape, Tab, space and navigation to that dialog alone.
    if (e.repeat || ours(e) || document.querySelector('dialog[open]')) return;
    keys.add(e.code); pressed.add(e.code);
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code) || e.ctrlKey && OWN.has(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); released.add(e.code); });
  addEventListener('blur', () => { keys.clear(); clearPointer(); });
  // An unlocked tap must also attack, even in an iframe without pointer lock.
  // A drag is a camera turn only. Neither mode changes nor HUD clicks can
  // finish an old gesture. Locked presses still support holding to charge.
  const coarse = matchMedia('(pointer: coarse)').matches;
  let drag = false, travel = Infinity;
  canvas.addEventListener('click', () => {
    if (coarse || top || travel >= 6) return;
    travel = Infinity;
    pressed.add('Mouse0');
    try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* refused: drag instead */ }
  });
  const locked = () => document.pointerLockElement === canvas;
  canvas.addEventListener('mousedown', (e) => {
    if (top) {
      if (e.button === 2 || e.button === 1) {
        e.preventDefault(); orbit = { x:e.clientX, y:e.clientY, button:e.button };
        hover = pdown = null;
      } else if (e.button === 0 && !orbit) pdown = { x: e.clientX, y: e.clientY, moved: 0 };
      return;
    }
    if (e.button === 0) {
      // the other button held (a bow up, a shield): this one strikes, even where the page may not lock the pointer
      drag = !locked() && !mouse.has('Mouse2');
      travel = drag ? 0 : Infinity;
      if (!drag) { mouse.add('Mouse0'); pressed.add('Mouse0'); }
    }
    if (e.button === 2) {
      mouse.add('Mouse2'); pressed.add('Mouse2');
      if (!locked() && !coarse) try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* refused: it turns the view as it is held */ }
    }
    if (e.button === 1) { pressed.add('Mouse1'); e.preventDefault(); }
  });
  addEventListener('mouseup', (e) => {
    if (orbit?.button === e.button) orbit = null;
    if (e.button === 0 && top && pdown) { if (pdown.moved < 6 && performance.now() - touchedAt > 1000) taps.push([e.clientX, e.clientY]); pdown = null; }
    if (e.button === 0) drag = false; mouse.delete(`Mouse${e.button}`);
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // Moving to the toolbar ends the old ground hover, even on a stationary camera.
  canvas.addEventListener('mouseleave', () => { hover = null; });
  addEventListener('mousemove', (e) => {
    if (top) {
      if (orbit) {
        orbitBy(e.clientX - orbit.x, e.clientY - orbit.y);
        orbit.x = e.clientX; orbit.y = e.clientY; return;
      }
      hover = e.target === canvas ? [e.clientX, e.clientY] : null;
      if (pdown) { pdown.moved += Math.abs(e.movementX) + Math.abs(e.movementY); if (pdown.moved >= 6) { dragPx[0] += e.movementX; dragPx[1] += e.movementY; } }
      return;
    }
    if (drag) travel += Math.abs(e.movementX) + Math.abs(e.movementY);
    if (document.pointerLockElement === canvas || drag || mouse.has('Mouse2')) { look[0] -= e.movementX * MOUSE; look[1] += e.movementY * MOUSE; flickX += e.movementX; }
  });
  canvas.addEventListener('wheel', (e) => { zoom += Math.sign(e.deltaY) * 0.12; nearer = e.altKey || e.ctrlKey; e.preventDefault(); }, { passive: false });

  // touch: left half is a floating stick (pushed far, a sprint), right half drags the view; buttons
  const btn = (label, cls, prop) => {
    const b = document.createElement('button'); b.textContent = label; b.className = `touch-btn ${cls}`;
    b.addEventListener('touchstart', (e) => { touch[prop] = true; touchHit.add(prop); e.preventDefault(); e.stopPropagation(); }, { passive: false });
    b.addEventListener('touchend', (e) => { touch[prop] = false; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    b.addEventListener('touchcancel', () => { touch[prop] = false; touchHit.delete(prop); });
    document.body.appendChild(b);
  };
  if (coarse) {
    btn('攻击', 'attack', 'attack');
    {
      // a gun up: the thumb on 攻击 drags the view (the crosshair), as on 钩; lifting it does not fire
      const b = document.querySelector('.touch-btn.attack'); let at = null;
      b.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; at = { x: t.clientX, y: t.clientY }; });
      b.addEventListener('touchmove', (e) => {
        const t = e.changedTouches[0]; if (!at || !gunUp) return;
        look[0] -= (t.clientX - at.x) * 0.005; look[1] += (t.clientY - at.y) * 0.005; at = { x: t.clientX, y: t.clientY };
        e.preventDefault(); e.stopPropagation();
      }, { passive: false });
      b.addEventListener('touchend', () => { at = null; });
    } btn('跳跃', 'jump', 'jump'); btn('翻滚', 'roll', 'roll');
    btn('格挡', 'guard', 'guard'); btn('下蹲', 'crouch', 'crouch'); btn('锁定', 'lock', 'lock');
    if (hookBtn) {
      btn('钩索', 'hook', 'hook');
      // the thumb on 钩 aims: dragging it turns the view, lifting it shoots
      const b = document.querySelector('.touch-btn.hook'); let at = null;
      b.addEventListener('touchstart', (e) => { const t = e.changedTouches[0]; at = { x: t.clientX, y: t.clientY }; });
      b.addEventListener('touchmove', (e) => {
        const t = e.changedTouches[0]; if (!at) return;
        look[0] -= (t.clientX - at.x) * 0.005; look[1] += (t.clientY - at.y) * 0.005; at = { x: t.clientX, y: t.clientY };
        e.preventDefault(); e.stopPropagation();
      }, { passive: false });
      b.addEventListener('touchend', () => { at = null; });
    }
    if (talkBtn) { btn('互动', 'talk', 'talk'); document.querySelector('.touch-btn.talk').hidden = true; }
    if (bagBtn) {
      // the buttons with a tap and a hold (the bag; the great powers): held like any other, named and shown by
      // showButtons for what they do now; a hold's word under the tap's
      for (const b of ['bag', 'power']) {
        btn(BUTTONS[b].touch, b, b);
        const el = document.querySelector(`.touch-btn.${b}`); el.hidden = b !== 'bag';
        el.innerHTML = `<span>${BUTTONS[b].touch}</span><small></small>`;
      }
      btn(BUTTONS.wheel.touch, 'wheel', 'wheel'); // the weapon wheel (SR.4): a tap opens it
    }
  }
  canvas.addEventListener('touchstart', (e) => {
    if (top) { topTouch(e, 'start'); e.preventDefault(); return; }
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && !touch.move) touch.move = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY };
      else if (!touch.look) touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    if (top) { topTouch(e, 'move'); e.preventDefault(); return; }
    for (const t of e.changedTouches) {
      if (touch.move?.id === t.identifier) { touch.move.x = t.clientX; touch.move.y = t.clientY; }
      if (touch.look?.id === t.identifier) {
        look[0] -= (t.clientX - touch.look.x) * 0.006; look[1] += (t.clientY - touch.look.y) * 0.006;
        flickX += (t.clientX - touch.look.x) * 1.3; touch.look.x = t.clientX; touch.look.y = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  // from above, on a phone: one finger drags the ground (a tap that hardly moved points), two pinch
  function topTouch(e, what) {
    if (e.type==='touchcancel') { pinch = pdown = null; return; }
    const ts = [...e.targetTouches];
    if (ts.length >= 2) {
      const d = Math.hypot(ts[0].clientX - ts[1].clientX, ts[0].clientY - ts[1].clientY);
      const x=(ts[0].clientX+ts[1].clientX)/2, y=(ts[0].clientY+ts[1].clientY)/2;
      if (pinch && what==='move') {
        if (d>1 && pinch.d>1) zoom -= Math.log(d / pinch.d);
        orbitBy(x-pinch.x, y-pinch.y);
      }
      pinch = {d,x,y}; pdown = null; return;
    }
    pinch = null;
    const t = e.changedTouches[0];
    if (what === 'start' && ts.length === 1) pdown = { x: t.clientX, y: t.clientY, lx: t.clientX, ly: t.clientY, moved: 0, id: t.identifier };
    else if (what === 'move' && pdown && t.identifier === pdown.id) {
      const dx = t.clientX - pdown.lx; const dy = t.clientY - pdown.ly; pdown.lx = t.clientX; pdown.ly = t.clientY;
      pdown.moved += Math.abs(dx) + Math.abs(dy); if (pdown.moved >= 10) { dragPx[0] += dx; dragPx[1] += dy; }
    } else if (what === 'end' && pdown && t.identifier === pdown.id) { if (pdown.moved < 10) taps.push([t.clientX, t.clientY]); pdown = null; }
  }
  const end = (e) => {
    if (top) { topTouch(e, 'end'); return; }
    for (const t of e.changedTouches) { if (touch.move?.id === t.identifier) touch.move = null; if (touch.look?.id === t.identifier) touch.look = null; } };
  canvas.addEventListener('touchend', end); canvas.addEventListener('touchcancel', end);

  function pad() {
    for (const p of navigator.getGamepads?.() || []) if (p && p.connected) return p;
    return null;
  }
  const dz = (v) => (Math.abs(v) < DEAD ? 0 : (v - Math.sign(v) * DEAD) / (1 - DEAD));

  return {
    keys,
    /** The F touch button: word, what F would do now (开箱, 说话…), shown under that name; null hides it. */
    get device() { return device; },
    showAct(word, name = '') {
      const b = document.querySelector('.touch-btn.talk'); if (!b) return;
      if (b.hidden !== !word) b.hidden = !word;
      // The target already has a nameplate. Leave only the verb on the thumb
      // button when "打开训练补给箱" would spill into the guard button.
      const verb = name && word?.length>3 && word.endsWith(name) ? word.slice(0,-name.length).trim() : word;
      const action = verb || word || '互动';
      if (b.textContent !== action) {
        b.textContent = action;
        b.classList.toggle('long',action.length>3);
      }
      if (b.dataset.target !== name) b.dataset.target = name;
      const label = name && !action.includes(name) ? `${action} · ${name}` : action;
      if (b.getAttribute('aria-label') !== label) b.setAttribute('aria-label', label);
    },
    // Once an aimed action is confirmed, wait for the next pointer motion
    // before showing a different action under the same, stationary cursor.
    clearHover() { hover=null; },
    // Same two axes on a small screen with only one free thumb. A drag
    // owns the pointer until release and cannot click the quick-turn action.
    bindOrbit(button) {
      let start=null, dragged=false;
      button.addEventListener('pointerdown', e=>{
        if(!top || e.button!==0 || !e.isPrimary)return;
        dragged=false; start={id:e.pointerId,x:e.clientX,y:e.clientY};
        button.setPointerCapture(e.pointerId);
      });
      button.addEventListener('pointermove', e=>{
        if(!top || start?.id!==e.pointerId)return;
        const dx=e.clientX-start.x, dy=e.clientY-start.y;
        if(!dragged && Math.hypot(dx,dy)<5)return;
        dragged=true; orbitBy(dx,dy);
        start.x=e.clientX; start.y=e.clientY;
      });
      button.addEventListener('lostpointercapture',()=>{start=null;});
      button.addEventListener('click',e=>{
        if(dragged && e.detail){e.stopImmediatePropagation();e.preventDefault();}
        dragged=false;
      },true);
    },
    /** The way of playing (modes.js): from above ('top') the pointer points; anything else is the body's input. */
    handover() {
      clearPointer();keys.clear();pressed.clear();released.clear();touchHit.clear();
      for(const key of Object.keys(touch))if(typeof touch[key]==='boolean')touch[key]=false;
    },
    setMode(id) { top = id === 'top'; clearPointer(); },
    /** A gun is up (SR.2): a drag of the thumb on 攻击 turns the view, the crosshair with it. */
    setGunUp(on) { gunUp = !!on; },
    /** The attack button's word (攻击, 拉弓, 松手, 装填), and the other hand's (格挡, 举盾; none: a bow needs only the one thumb). */
    /** The weapon button drawn as what is in the hand (armsbar.js). */
    showWeaponIcon(icon, name) {
      const b = document.querySelector('.touch-btn.wheel'); if (!b || b.dataset.name === name) return;
      b.dataset.name = name; b.setAttribute('aria-label', '换武器，现在是' + name);
      b.innerHTML = icon + '<span></span>'; b.lastChild.textContent = name;
    },
    showWeapon(word, other = '格挡') {
      const a = document.querySelector('.touch-btn.attack'); if (a && word && a.textContent !== word) a.textContent = word;
      const g = document.querySelector('.touch-btn.guard'); if (!g) return;
      if (g.hidden !== !other) { g.hidden = !other; touch.guard = false; }
      if (typeof other === 'string' && g.textContent !== other) g.textContent = other; // (true: shown, its word someone else's)
    },
    /**
     * The phone's buttons with a tap and a hold, from actions.js available(situation): each shown only while
     * it does something, named for its tap, its hold's word under it ("长按 换武器"); ready lights it.
     */
    showButtons(list, ready = {}) {
      for (const b of ['bag', 'power']) {
        const el = document.querySelector(`.touch-btn.${b}`); if (!el) continue;
        const a = list.find((x) => x.button === b);
        if (el.hidden !== !a) el.hidden = !a;
        if (!a) continue;
        const [t, h] = el.children; const tw = a.tap || a.hold; const hw = a.tap && a.hold ? `长按 ${a.hold}` : '';
        if (t.textContent !== tw) t.textContent = tw;
        if (h.textContent !== hw) h.textContent = hw;
        el.classList.toggle('ready', !!ready[b]);
      }
    },
    /** Reads this frame's input; dt is the frame time in seconds. */
    read(dt) {
      let sx = 0; let sy = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) sy += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) sy -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) sx += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) sx -= 1;
      // every button of the table: down if a key of it is (or a mouse button), hit if one went down this frame
      const down = {}; const hit = {};
      for (const [b, d] of Object.entries(BUTTONS)) {
        down[b] = d.keys.some((k) => keys.has(k) || mouse.has(k));
        hit[b] = d.keys.some((k) => pressed.has(k));
      }
      let { jump, crouch, sprint, attack, guard, roll, lock, hook } = down; const walk = down.walk;
      let talk = down.use;
      // a flick: a quick sideways look (it dies away in a tenth of a second or so), or the right stick snapped over
      flickCool -= dt; flickX *= Math.exp(-dt * 10);
      let flick = 0;
      const g = pad();
      const rx = g ? dz(g.axes[2] || 0) : 0;
      if (Math.abs(rx) > 0.75 && Math.abs(lastRX) < 0.4) flick = Math.sign(rx);
      lastRX = rx;
      if (!flick && Math.abs(flickX) > FLICK && flickCool <= 0) flick = Math.sign(flickX);
      if (flick) { flickX = 0; flickCool = 0.3; }
      if (g) {
        g.buttons.forEach((b, i) => { const on = !!b?.pressed; if (on && !lastPad[i]) { pressed.add(`Pad${i}`); device = 'pad'; } lastPad[i] = on; });
        for (const b of ['power', 'bag', 'wheel']) for (const i of BUTTONS[b].pad) { if (g.buttons[i]?.pressed) down[b] = true; if (pressed.has(`Pad${i}`)) hit[b] = true; }
        const lx = dz(g.axes[0] || 0); const ly = dz(g.axes[1] || 0);
        if (lx || ly) { sx = lx; sy = -ly; }
        look[0] -= dz(g.axes[2] || 0) * PAD_LOOK * dt; look[1] += dz(g.axes[3] || 0) * PAD_LOOK * 0.7 * dt;
        jump = jump || !!g.buttons[0]?.pressed;
        roll = roll || !!g.buttons[1]?.pressed;
        const on = (b) => BUTTONS[b].pad.some((i) => (g.buttons[i]?.value || 0) > 0.4 || !!g.buttons[i]?.pressed);
        attack = attack || on('attack');
        crouch = crouch || !!g.buttons[3]?.pressed;
        guard = guard || on('guard'); lock = lock || on('lock'); hook = hook || on('hook');
        talk = talk || !!g.buttons[12]?.pressed;
        sprint = sprint || !!g.buttons[10]?.pressed;
      }
      if (touch.move) {
        // full run at 60 px from where the thumb landed; past 100 px is a sprint
        const R = 60; const dx = (touch.move.x - touch.move.x0) / R; const dy = (touch.move.y - touch.move.y0) / R;
        sx = Math.max(-1, Math.min(1, dx)); sy = Math.max(-1, Math.min(1, -dy));
        if (Math.hypot(dx, dy) > 100 / R) sprint = true;
      }
      jump = jump || touch.jump; crouch = crouch || touch.crouch || touchHit.has('crouch'); // a tap shorter than a frame still counts for one
      attack = attack || touch.attack; guard = guard || touch.guard; roll = roll || touch.roll; lock = lock || touch.lock; hook = hook || touch.hook; talk = talk || touch.talk;
      const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }
      // a key tapped between two frames is down for no frame: count its keydown (a touch button's touchstart too)
      const jumpPressed = hit.jump || touchHit.has('jump') || (jump && !last.jump);
      const crouchPressed = hit.crouch || touchHit.has('crouch') || (crouch && !last.crouch);
      const attackPressed = hit.attack || touchHit.has('attack') || (attack && !last.attack);
      hit.guard=hit.guard || touchHit.has('guard') || (guard && !last.guard);
      const rollPressed = hit.roll || touchHit.has('roll') || (roll && !last.roll);
      const lockPressed = hit.lock || touchHit.has('lock') || (lock && !last.lock);
      const hookPressed = hit.hook || touchHit.has('hook') || (hook && !last.hook);
      const hookReleased = (BUTTONS.hook.keys.some((k) => released.has(k)) && !hook) || (!hook && last.hook);
      const talkPressed = hit.use || touchHit.has('talk') || (talk && !last.talk);
      last = { jump, crouch, attack, guard, roll, lock, hook, talk };
      for (const b of ['power', 'bag', 'wheel']) { down[b] = down[b] || touch[b]; hit[b] = hit[b] || touchHit.has(b); }
      touchHit.clear();
      const pointer = top ? { hover, taps, drag: dragPx } : null;
      if (top) {
        // In detached view the two idle combat bindings turn the orbit.
        look[0] += (Number(down.lock) - Number(down.roll)) * dt * 2;
        taps = []; dragPx = [0, 0];
      }
      const out = { pointer, talkHeld: talk, stick: [sx, sy], look, zoom, jump, crouch, sprint, walk, nearer, attack, guard, lockHeld: lock, jumpPressed, crouchPressed, attackPressed, rollPressed, lockPressed, hook, hookPressed, hookReleased, talkPressed, flick, pressed, down, hit };
      look = [0, 0]; zoom = 0; pressed = new Set(); released = new Set();
      return out;
    },
  };
}
