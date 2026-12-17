// This module worker imports the navigation engine, which starts asynchronously.
// Posting immediately after new Worker can lose the first request during that await.
export function checker(start, startupMs = 60000) {
  let instance = null;
  let seq = 0;
  const waiting = new Map();
  function fail(w, err) {
    if (instance !== w) return;
    clearTimeout(w.timer);
    w.worker?.terminate();
    instance = null;
    const why = `后台检查未完成，原版没动。${err.message || ''}`;
    for (const job of waiting.values()) job.resolve({ why });
    waiting.clear();
  }
  function send(w, job) {
    try { w.worker.postMessage(job.message); delete job.message; }
    catch (err) { fail(w, err); }
  }
  function open() {
    const w = instance = { ready: false };
    try {
      w.worker = start();
      w.timer = setTimeout(() => fail(w, new Error('启动超时，请再试一次。')), startupMs);
      w.worker.onerror = w.worker.onmessageerror = (err) => fail(w, err);
      w.worker.onmessage = ({ data }) => {
        if (w !== instance) return;
        if (data.ready && !w.ready) {
          w.ready = true;
          clearTimeout(w.timer);
          for (const job of waiting.values()) send(w, job);
          return;
        }
        const job = waiting.get(data.id);
        if (!job) return;
        if (data.step) job.onStep(data.step);
        else { waiting.delete(data.id); job.resolve(data.done); }
      };
    } catch (err) { fail(w, err); }
  }
  return (msg, onStep = () => {}) => new Promise((resolve) => {
    const id = ++seq;
    const job = { resolve, onStep, message: { id, ...msg } };
    waiting.set(id, job);
    if (!instance) open();
    else if (instance.ready) send(instance, job);
  });
}
