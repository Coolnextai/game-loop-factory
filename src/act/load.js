// Who is holding the picture up: the graphics card, the game's own work, or neither. A softer picture only helps the card,
// so nobody lowers it before asking here (light.js pacer), and the corner of the screen says the same thing (pulse.js).

/** How long the card worked on a picture, in ms; null where the browser does not tell. The answer comes a few pictures late. */
export function gpuClock(gl) {
  const ext = gl?.getExtension?.('EXT_disjoint_timer_query_webgl2'), free = [], out = []; let ms = null, now = null;
  return {
    get ms() { return ms; },
    begin() {
      if (!ext || now || gl.isContextLost()) return;
      while (out.length && gl.getQueryParameter(out[0], gl.QUERY_RESULT_AVAILABLE)) {
        const q = out.shift(), took = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; free.push(q);
        // The card was taken away in between: the number means nothing. One long picture is a hitch, not a slow card.
        if (!gl.getParameter(ext.GPU_DISJOINT_EXT) && took > 0) ms = ms == null ? took : ms + (Math.min(took, ms * 4) - ms) * .1;
      }
      if (out.length < 4) gl.beginQuery(ext.TIME_ELAPSED_EXT, now = free.pop() || gl.createQuery());
    },
    end() { if (!now) return; gl.endQuery(ext.TIME_ELAPSED_EXT); out.push(now); now = null; },
  };
}

/** The card as its maker calls it, and whether there is one at all: without it the processor paints every pixel. */
export function cardOf(gl) {
  let full = '';
  try { const ext = gl.getExtension('WEBGL_debug_renderer_info'); full = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER) || ''); } catch { /* not told */ }
  const name = (/^ANGLE \([^,]*, (.*), [^,]*\)$/.exec(full)?.[1] ?? full).replace(/^ANGLE Metal Renderer: /, '')
    .replace(/\((R|TM|0x[0-9a-f]+)\)/gi, '').replace(/ (Direct3D|OpenGL|Vulkan).*$/, '').replace(/\s+/g, ' ').trim();
  return { name, none: /swiftshader|llvmpipe|softpipe|software|basic render/i.test(full) };
}

/** 'card', 'game', 'neither' or, where the browser does not tell and the game is not to blame, 'unknown'. All in ms. */
export function heldBy(frame, { own = 0, gpu = null } = {}) {
  if (gpu != null && gpu >= 12 && gpu >= own) return 'card';
  if (own >= frame * .6) return 'game';
  return gpu == null ? 'unknown' : 'neither';
}
