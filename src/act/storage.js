// One opaque JSON value per key. No imposed schema, envelope or world.
export function jsonSlot(store, key, { validate = () => true, migrate = v => v } = {}) {
  function read() {
    let text;
    try { text = store.getItem(key); } catch { return { ok: false, error: 'storage' }; }
    if (text == null) return { ok: false, error: 'empty' };
    try {
      const value = migrate(JSON.parse(text));
      return validate(value) ? { ok: true, value } : { ok: false, error: 'invalid' };
    } catch { return { ok: false, error: 'invalid' }; }
  }
  function write(value) {
    let text;
    try {
      text = JSON.stringify(value);
      if (!validate(JSON.parse(text))) return { ok: false, error: 'invalid' };
    } catch { return { ok: false, error: 'invalid' }; }
    try { store.setItem(key, text); return { ok: true }; }
    catch { return { ok: false, error: 'storage' }; }
  }
  // The isolated player has a parent storage bridge. Await its acknowledgement
  // if the action requires durable storage before reporting success.
  async function commit(value) {
    const result = write(value);
    if (!result.ok || typeof store.flush !== 'function') return result;
    try { await store.flush(); return result; }
    catch { return { ok: false, error: 'storage' }; }
  }
  return { read, write, commit };
}
