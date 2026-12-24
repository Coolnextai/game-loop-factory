// One bad frame must not end the game. The loop used to book its next frame
// on its own last line, so any error on the way there froze the picture for
// good, with nothing on the screen to say why (a phone has no console).
//
// Two different stops, two different traces:
//  an error  the frame is dropped, the next one still comes; said once on screen
//  a hang    nothing after it runs, so the step is written down BEFORE it is
//            taken and rubbed out once frames flow again. Still there on the
//            next visit: that step is where it stopped.
// Pure: the store, the clock of frames and the words on screen are handed in.

export const SETTLE = 24; // good frames after a marked step before its trace goes

export function createSteady({ store = null, key = 'glf-last-step', settle = SETTLE, say = () => {}, recover = () => {} } = {}) {
  const read = () => { try { return JSON.parse(store?.getItem(key) || 'null'); } catch { return null; } };
  const write = (v) => { try { if (v) store?.setItem(key, JSON.stringify(v)); else store?.removeItem(key); } catch { /* a full or closed store: no trace, the game goes on */ } };
  const before = read(); // where the last visit stopped, if it did
  write(null);
  let step = null, good = 0, faults = 0;
  const told = new Set();
  const fault = (error, where) => {
    faults++;
    const word = String(error?.message || error || '未知').slice(0, 90);
    const id = (where || step || '主循环') + '：' + word;
    if (!told.has(id) && told.size < 5) { told.add(id); say(id, error); }
    // A handler that fails too must not take the loop down with it.
    try { recover(error, where || step); } catch { /* the frame is already lost */ }
  };
  return {
    get faults() { return faults; },
    get step() { return step; },
    stopped: before?.step || null,
    /** About to do something heavy or rare: leave its name behind. */
    mark(name) { step = name; good = 0; write({ step: name }); },
    /** How far that got, within the same frame only: later frames cost nothing. */
    trace(name) { if (step && !good) write({ step: step + ' · ' + name }); },
    /** Leaving on purpose is not a stop. */
    clear() { step = null; write(null); },
    /** Part of a frame that the rest can do without (the picture, the map). */
    guard(where, fn) { try { return fn(); } catch (error) { fault(error, where); return undefined; } },
    /** One whole frame. True when nothing went wrong in it. */
    frame(fn) {
      const was = faults;
      try { fn(); } catch (error) { fault(error); }
      if (faults !== was) { good = 0; return false; }
      if (step && ++good >= settle) this.clear();
      return true;
    },
  };
}
