// Only the renderer is adaptive. The simulation, recorded inputs and HUD keep their original units.
export function newBudget(width: number) {
  return { width, res: width, slow: 0, quick: 0, stalled: 0, fallback: false, frame: -1, lastStart: 0 }
}

export function observeFrame(state: ReturnType<typeof newBudget>, frame: number, began: number, ms: number) {
  if (frame === state.frame || state.fallback) return
  // Include the delay from an asynchronous GPU readback without counting pauses,
  // backgrounded tabs, editor scrubbing, a new level or idle preview animation.
  const elapsed = began - state.lastStart,
    delta = frame - state.frame
  const consecutive = state.frame > 0 && delta >= 1 && delta <= 8 && elapsed > 0 && (elapsed < 560 || ms > 78)
  state.lastStart = began
  state.frame = frame
  if (!consecutive) {
    state.slow = state.quick = state.stalled = 0
    return
  }
  const time = Math.max(ms, elapsed)
  if (time > 37 || ms > 28) {
    state.slow += time > 78 ? 2 : 1
    state.quick = 0
  } else if (ms < 11 && time < 23) {
    state.quick++
    state.slow = 0
  } else {
    state.quick = 0
    state.slow = Math.max(0, state.slow - 1)
  }
  // Give a real GPU time to absorb shader compilation and brief gaps. Only a
  // sustained sub-16 Hz response at minimum detail warrants changing renderers.
  if (state.res <= 528) {
    state.stalled = time > 63 ? state.stalled + 1 : Math.max(0, state.stalled - 2)
    if (state.stalled >= 7) state.fallback = true
  }
  if (state.slow >= 4) {
    state.res = Math.max(528, Math.floor((state.res * (time > 78 ? 0.56 : 0.72)) / 16) * 16)
    state.slow = 0
  }
  if (state.quick >= 110) {
    state.res = Math.min(state.width, Math.round((state.res * 1.16) / 16) * 16)
    state.quick = state.stalled = 0
  }
}
