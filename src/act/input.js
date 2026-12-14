// Keyboard + mouse (pointer lock), gamepad and touch, read once per frame into
//   { stick: [x, y] (x right, y forward, length <= 1), look: [dYaw, dPitch] (radians),
//     zoom, jump, crouch, sprint, walk, attack, guard (held) and jumpPressed, crouchPressed,
//     attackPressed, rollPressed, lockPressed, hook (held), hookPressed, hookReleased, talkPressed, flick (-1 / 1: a quick sideways flick of the view
//     this frame, to the left / right: locked on, it moves the lock), pressed: Set of keys pressed this frame
//     (a gamepad button pressed this frame is in it as Pad<n>: the panels read them, panel.js) }
// The caller turns stick into a world direction with the camera.
//   keyboard: J attack (hold: heavy), K guard, L or E roll, Q lock on, X the hook (a gameplay module's:
//     hold to aim at the crosshair, let go to shoot; a tap shoots at once), F talk (to the person in reach;
//     again: the next line)
//   mouse (once the pointer is locked): left attack, right guard, middle lock on
//   gamepad: X attack, LB / LT guard, B roll, R3 lock on, A jump, Y crouch, RB / L3 sprint, RT hook, d-pad up talk, Back the bag
// Touch buttons, each named for what it does, as its key does: 攻击 J, 跳跃 Space, 翻滚 L, 格挡 K,
//   下蹲 C, 锁定 Q; createInput(canvas, { hook, talk, bag }): with bag, 背包 (a tap is I: the bag panel) and 换武器
//   (a tap is V, shown while the bag holds another weapon); with hook, 钩索
//   (a level with the hook: held, a drag on it turns the view to aim, and letting go shoots); with talk, the F button,
//   shown only while F would do something and named for it: 开箱, 悬赏, 说话, 买卖, 继续, 选卡 (showAct(word),
//   from mods/index.js fAction: the phone reaches what the keyboard reaches)

const MOUSE = 0.0024; // radians per pixel
const PAD_LOOK = 3.2; // radians per second at full right stick
const DEAD = 0.15;
const FLICK = 55; // px of quick sideways look (mouse, or a swipe on the right half) that make a flick

export function createInput(canvas, { hook: hookBtn = false, talk: talkBtn = false, bag: bagBtn = false } = {}) {
  const keys = new Set();
  let pressed = new Set(); let released = new Set();
  let look = [0, 0]; let zoom = 0; let last = { jump: false, crouch: false, attack: false, guard: false, roll: false, lock: false, hook: false, talk: false };
  const touch = { move: null, look: null, jump: false, crouch: false, attack: false, guard: false, roll: false, lock: false, hook: false, talk: false };
  const mouse = { attack: false, guard: false };
  // the device used last ('key' | 'touch' | 'pad'): how keys are shown (ui.js chip)
  let device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'key';
  addEventListener('keydown', () => { device = 'key'; }, { capture: true });
  let touchedAt = -1e9; // a phone sends a mouse press after a touch: that is still the phone
  addEventListener('mousedown', () => { if (performance.now() - touchedAt > 1000) device = 'key'; }, { capture: true });
  addEventListener('touchstart', () => { device = 'touch'; touchedAt = performance.now(); }, { capture: true, passive: true });
  let flickX = 0; let flickCool = 0; let lastRX = 0; let lastPad = [];

  // keys typed into the page's own controls (the feel sliders) are not the hero's
  const ours = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => {
    if (e.repeat || ours(e)) return;
    keys.add(e.code); pressed.add(e.code);
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => { keys.delete(e.code); released.add(e.code); });
  addEventListener('blur', () => keys.clear());
  // mouse: click locks the pointer; where the page may not lock it (an embedded
  // frame), dragging with the button down turns the view instead
  const coarse = matchMedia('(pointer: coarse)').matches;
  let drag = false;
  canvas.addEventListener('click', () => {
    if (coarse) return;
    try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* refused: drag instead */ }
  });
  const locked = () => document.pointerLockElement === canvas;
  canvas.addEventListener('mousedown', (e) => {
    // with the pointer locked the buttons fight; without, the left button drags the view
    if (e.button === 0 && locked()) { mouse.attack = true; pressed.add('Mouse0'); } else if (e.button === 0) drag = true;
    if (e.button === 2) { mouse.guard = true; }
    if (e.button === 1) { pressed.add('Mouse1'); e.preventDefault(); }
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) { drag = false; mouse.attack = false; } if (e.button === 2) mouse.guard = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas || drag) { look[0] -= e.movementX * MOUSE; look[1] += e.movementY * MOUSE; flickX += e.movementX; }
  });
  canvas.addEventListener('wheel', (e) => { zoom += Math.sign(e.deltaY) * 0.12; e.preventDefault(); }, { passive: false });

  // touch: left half is a floating stick (pushed far, a sprint), right half drags the view; buttons
  const btn = (label, cls, prop) => {
    const b = document.createElement('button'); b.textContent = label; b.className = `touch-btn ${cls}`;
    b.addEventListener('touchstart', (e) => { touch[prop] = true; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    b.addEventListener('touchend', (e) => { touch[prop] = false; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    document.body.appendChild(b);
  };
  if (coarse) {
    btn('攻击', 'attack', 'attack'); btn('跳跃', 'jump', 'jump'); btn('翻滚', 'roll', 'roll');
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
      const b = document.createElement('button'); b.textContent = '背包'; b.className = 'touch-btn bag';
      b.addEventListener('touchstart', (e) => { pressed.add('KeyI'); e.preventDefault(); e.stopPropagation(); }, { passive: false });
      document.body.appendChild(b);
      // a quick weapon swap (样板关 SP.18): a tap is V; shown only while the bag holds another weapon
      const w = document.createElement('button'); w.textContent = '换武器'; w.className = 'touch-btn swap'; w.hidden = true;
      w.addEventListener('touchstart', (e) => { pressed.add('KeyV'); e.preventDefault(); e.stopPropagation(); }, { passive: false });
      document.body.appendChild(w);
      // the great powers (样板关 SP.17): 雷击 is U, 慢时 is O; each shown only once the hero has it
      // a stone to throw (stone.js): G; shown in a level with stones
      for (const [word, cls, key] of [['雷击', 'power', 'KeyU'], ['慢时', 'slow', 'KeyO'], ['扔石', 'stone', 'KeyG']]) {
        const p = document.createElement('button'); p.textContent = word; p.className = `touch-btn ${cls}`; p.hidden = true;
        p.addEventListener('touchstart', (e) => { pressed.add(key); e.preventDefault(); e.stopPropagation(); }, { passive: false });
        document.body.appendChild(p);
      }
    }
  }
  canvas.addEventListener('touchstart', (e) => {
    for (const t of e.changedTouches) {
      if (t.clientX < innerWidth / 2 && !touch.move) touch.move = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: t.clientX, y: t.clientY };
      else if (!touch.look) touch.look = { id: t.identifier, x: t.clientX, y: t.clientY };
    }
    e.preventDefault();
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => {
    for (const t of e.changedTouches) {
      if (touch.move?.id === t.identifier) { touch.move.x = t.clientX; touch.move.y = t.clientY; }
      if (touch.look?.id === t.identifier) {
        look[0] -= (t.clientX - touch.look.x) * 0.006; look[1] += (t.clientY - touch.look.y) * 0.006;
        flickX += (t.clientX - touch.look.x) * 1.3; touch.look.x = t.clientX; touch.look.y = t.clientY;
      }
    }
    e.preventDefault();
  }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (touch.move?.id === t.identifier) touch.move = null; if (touch.look?.id === t.identifier) touch.look = null; } };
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
    showAct(word) {
      const b = document.querySelector('.touch-btn.talk'); if (!b) return;
      if (b.hidden !== !word) b.hidden = !word;
      if (word && b.textContent !== word) b.textContent = word;
    },
    /** The attack button's word (攻击, 开枪 with a loaded gun, 枪托 while it reloads) and whether 换武器 shows. */
    showWeapon(word, swap) {
      const a = document.querySelector('.touch-btn.attack'); if (a && word && a.textContent !== word) a.textContent = word;
      const w = document.querySelector('.touch-btn.swap'); if (w && w.hidden !== !swap) w.hidden = !swap;
    },
    /** The stone button (stone.js): shown in a level with stones. */
    showStone(on) { const b = document.querySelector('.touch-btn.stone'); if (b && b.hidden !== !on) b.hidden = !on; },
    /** The great powers' buttons: shown while the hero has each; ready lights the one that can go now. */
    showPowers(thunder, slow) {
      for (const [cls, st] of [['power', thunder], ['slow', slow]]) {
        const b = document.querySelector(`.touch-btn.${cls}`); if (!b) continue;
        if (b.hidden !== !st) b.hidden = !st;
        b.classList.toggle('ready', st === 'ready');
      }
    },
    /** Reads this frame's input; dt is the frame time in seconds. */
    read(dt) {
      let sx = 0; let sy = 0;
      if (keys.has('KeyW') || keys.has('ArrowUp')) sy += 1;
      if (keys.has('KeyS') || keys.has('ArrowDown')) sy -= 1;
      if (keys.has('KeyD') || keys.has('ArrowRight')) sx += 1;
      if (keys.has('KeyA') || keys.has('ArrowLeft')) sx -= 1;
      let jump = keys.has('Space');
      let crouch = keys.has('ControlLeft') || keys.has('KeyC');
      let sprint = keys.has('ShiftLeft') || keys.has('ShiftRight');
      const walk = keys.has('AltLeft') || keys.has('KeyZ');
      let attack = keys.has('KeyJ') || mouse.attack;
      let guard = keys.has('KeyK') || mouse.guard;
      let roll = keys.has('KeyL') || keys.has('KeyE');
      let lock = keys.has('KeyQ');
      let hook = keys.has('KeyX');
      let talk = keys.has('KeyF');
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
        const lx = dz(g.axes[0] || 0); const ly = dz(g.axes[1] || 0);
        if (lx || ly) { sx = lx; sy = -ly; }
        look[0] -= dz(g.axes[2] || 0) * PAD_LOOK * dt; look[1] += dz(g.axes[3] || 0) * PAD_LOOK * 0.7 * dt;
        jump = jump || !!g.buttons[0]?.pressed;
        roll = roll || !!g.buttons[1]?.pressed;
        attack = attack || !!g.buttons[2]?.pressed;
        crouch = crouch || !!g.buttons[3]?.pressed;
        guard = guard || !!g.buttons[4]?.pressed || (g.buttons[6]?.value || 0) > 0.4;
        lock = lock || !!g.buttons[11]?.pressed;
        hook = hook || (g.buttons[7]?.value || 0) > 0.4;
        talk = talk || !!g.buttons[12]?.pressed;
        sprint = sprint || !!g.buttons[10]?.pressed || !!g.buttons[5]?.pressed;
      }
      if (touch.move) {
        // full run at 60 px from where the thumb landed; past 100 px is a sprint
        const R = 60; const dx = (touch.move.x - touch.move.x0) / R; const dy = (touch.move.y - touch.move.y0) / R;
        sx = Math.max(-1, Math.min(1, dx)); sy = Math.max(-1, Math.min(1, -dy));
        if (Math.hypot(dx, dy) > 100 / R) sprint = true;
      }
      jump = jump || touch.jump; crouch = crouch || touch.crouch;
      attack = attack || touch.attack; guard = guard || touch.guard; roll = roll || touch.roll; lock = lock || touch.lock; hook = hook || touch.hook; talk = talk || touch.talk;
      const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }
      // a key tapped between two frames is down for no frame: count its keydown
      const jumpPressed = pressed.has('Space') || (jump && !last.jump);
      const crouchPressed = pressed.has('ControlLeft') || pressed.has('KeyC') || (crouch && !last.crouch);
      const attackPressed = pressed.has('KeyJ') || pressed.has('Mouse0') || (attack && !last.attack);
      const rollPressed = pressed.has('KeyL') || pressed.has('KeyE') || (roll && !last.roll);
      const lockPressed = pressed.has('KeyQ') || pressed.has('Mouse1') || (lock && !last.lock);
      const hookPressed = pressed.has('KeyX') || (hook && !last.hook);
      const hookReleased = (released.has('KeyX') && !hook) || (!hook && last.hook);
      const talkPressed = pressed.has('KeyF') || (talk && !last.talk);
      const powerPressed = pressed.has('KeyU'); const slowPressed = pressed.has('KeyO'); const throwPressed = pressed.has('KeyG');
      last = { jump, crouch, attack, guard, roll, lock, hook, talk };
      const out = { stick: [sx, sy], look, zoom, jump, crouch, sprint, walk, attack, guard, jumpPressed, crouchPressed, attackPressed, rollPressed, lockPressed, hook, hookPressed, hookReleased, talkPressed, powerPressed, slowPressed, throwPressed, flick, pressed };
      look = [0, 0]; zoom = 0; pressed = new Set(); released = new Set();
      return out;
    },
  };
}
