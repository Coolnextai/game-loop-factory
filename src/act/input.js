// Keyboard + mouse (pointer lock), gamepad and touch, read once per frame into
//   { stick: [x, y] (x right, y forward, length <= 1), look: [dYaw, dPitch] (radians),
//     zoom, jump, crouch, sprint, walk, pressed: Set of keys pressed this frame }
// The caller turns stick into a world direction with the camera.

const MOUSE = 0.0024; // radians per pixel
const PAD_LOOK = 3.2; // radians per second at full right stick
const DEAD = 0.15;

export function createInput(canvas) {
  const keys = new Set();
  let pressed = new Set();
  let look = [0, 0]; let zoom = 0; let last = { jump: false, crouch: false };
  const touch = { move: null, look: null, jump: false, crouch: false };

  // keys typed into the page's own controls (the feel sliders) are not the hero's
  const ours = (e) => /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName || '');
  addEventListener('keydown', (e) => {
    if (e.repeat || ours(e)) return;
    keys.add(e.code); pressed.add(e.code);
    if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => keys.clear());
  // mouse: click locks the pointer; where the page may not lock it (an embedded
  // frame), dragging with the button down turns the view instead
  const coarse = matchMedia('(pointer: coarse)').matches;
  let drag = false;
  canvas.addEventListener('click', () => {
    if (coarse) return;
    try { const r = canvas.requestPointerLock?.(); r?.catch?.(() => {}); } catch { /* refused: drag instead */ }
  });
  canvas.addEventListener('mousedown', (e) => { if (e.button === 0) drag = true; });
  addEventListener('mouseup', () => { drag = false; });
  addEventListener('mousemove', (e) => {
    if (document.pointerLockElement === canvas || drag) { look[0] -= e.movementX * MOUSE; look[1] += e.movementY * MOUSE; }
  });
  canvas.addEventListener('wheel', (e) => { zoom += Math.sign(e.deltaY) * 0.12; e.preventDefault(); }, { passive: false });

  // touch: left half is a floating stick (pushed far, a sprint), right half drags the view; two buttons
  const btn = (label, cls, prop) => {
    const b = document.createElement('button'); b.textContent = label; b.className = `touch-btn ${cls}`;
    b.addEventListener('touchstart', (e) => { touch[prop] = true; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    b.addEventListener('touchend', (e) => { touch[prop] = false; e.preventDefault(); e.stopPropagation(); }, { passive: false });
    document.body.appendChild(b);
  };
  if (coarse) { btn('跳', 'jump', 'jump'); btn('蹲', 'crouch', 'crouch'); }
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
      if (touch.look?.id === t.identifier) { look[0] -= (t.clientX - touch.look.x) * 0.006; look[1] += (t.clientY - touch.look.y) * 0.006; touch.look.x = t.clientX; touch.look.y = t.clientY; }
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
      const g = pad();
      if (g) {
        const lx = dz(g.axes[0] || 0); const ly = dz(g.axes[1] || 0);
        if (lx || ly) { sx = lx; sy = -ly; }
        look[0] -= dz(g.axes[2] || 0) * PAD_LOOK * dt; look[1] += dz(g.axes[3] || 0) * PAD_LOOK * 0.7 * dt;
        jump = jump || !!g.buttons[0]?.pressed;
        crouch = crouch || !!g.buttons[1]?.pressed;
        sprint = sprint || !!g.buttons[10]?.pressed || !!g.buttons[5]?.pressed;
      }
      if (touch.move) {
        // full run at 60 px from where the thumb landed; past 100 px is a sprint
        const R = 60; const dx = (touch.move.x - touch.move.x0) / R; const dy = (touch.move.y - touch.move.y0) / R;
        sx = Math.max(-1, Math.min(1, dx)); sy = Math.max(-1, Math.min(1, -dy));
        if (Math.hypot(dx, dy) > 100 / R) sprint = true;
      }
      jump = jump || touch.jump; crouch = crouch || touch.crouch;
      const l = Math.hypot(sx, sy); if (l > 1) { sx /= l; sy /= l; }
      // a key tapped between two frames is down for no frame: count its keydown
      const jumpPressed = pressed.has('Space') || (jump && !last.jump);
      const crouchPressed = pressed.has('ControlLeft') || pressed.has('KeyC') || (crouch && !last.crouch);
      last = { jump, crouch };
      const out = { stick: [sx, sy], look, zoom, jump, crouch, sprint, walk, jumpPressed, crouchPressed, pressed };
      look = [0, 0]; zoom = 0; pressed = new Set();
      return out;
    },
  };
}
