// Synchronous, ordered delivery. Each dispatch snapshots listeners, including
// wildcard subscribers. No retained history unless the owner records it.
export function createEvents(record = () => {}) {
  const listeners = new Map();
  function on(type, fn) {
    listeners.set(type, [...(listeners.get(type) || []), fn]);
    return () => listeners.set(type, (listeners.get(type) || []).filter(g => g !== fn));
  }
  function emit(type, fields = {}) {
    const e = { type, ...fields };
    record(e);
    for (const fn of [...(listeners.get(type) || []), ...(listeners.get('*') || [])]) fn(e);
    return e;
  }
  return { on, emit };
}
