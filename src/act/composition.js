// Compose existing functions over one owner of state. The owner may swap the
// entire state on load. Only write() publishes a new snapshot. During a turn
// rules must work on the draft, never on external objects or irreversible I/O.
import { createEvents } from './events.js';

const sync = value => {
  if (typeof value?.then === 'function') {
    Promise.resolve(value).catch(() => {});
    throw Error('组合中的计算必须同步完成，异步操作请在提交后进行');
  }
  return value;
};
const named = value => typeof value === 'string' && value.length > 0;

/**
 * read() -> current structured-cloneable data, write(next) -> replace it once.
 * use({id, on: eventName | names, run}) or use({id, select: state => key, run}).
 * A selector observes the net change after each queued event, not intermediate
 * writes within that event. Prefer scalar keys, or supply equal(a,b).
 */
export function createComposition({ read, write, copy = structuredClone, validate, limit = 256 }) {
  if (typeof read !== 'function' || typeof write !== 'function' || typeof copy !== 'function' ||
      !Number.isSafeInteger(limit) || limit < 1) throw Error('需要 read、write、copy 和正整数 limit');
  const rules = new Map();
  const published = createEvents();
  let active = false, warnings;
  // A failing observer does not suppress other independent observers.
  const on = (name, fn) => published.on(name, e => {
    try { sync(fn(e)); } catch (err) { warnings.push(String(err?.message ?? err)); }
  });

  function use({ id, on, select, equal = Object.is, run }) {
    if (!named(id) || rules.has(id) || typeof run !== 'function') throw Error('规则需要唯一 id 和 run');
    const names = Array.isArray(on) ? on.slice() : [on];
    if (select !== undefined ? on !== undefined || typeof select !== 'function' || typeof equal !== 'function'
      : !names.length || !names.every(named)) throw Error('每条规则用 on 或 select 选择触发方式');
    const rule = { id, names, select, equal, run };
    rules.set(id, rule);
    return () => { if (rules.get(id) === rule) rules.delete(id); };
  }

  function dispatch(type, fields = {}, { preview = false } = {}) {
    if (active) throw Error('请在规则中使用 emit，不能递归提交');
    active = true;
    const trace = [], events = [], queue = [];
    const reject = reason => { throw Error(String(reason)); };
    let open = true, cause = null;
    function enqueue(task) {
      if (!open) reject('本次组合已结束');
      if (queue.length >= limit) reject('组合超出 ' + limit + ' 步，检查循环触发');
      queue.push({ ...task, cause });
    }
    function emit(name, data = {}) {
      if (!named(name) || name === '*') reject('需要具体事件名');
      const event = Object.freeze({ ...structuredClone(data), type: name });
      enqueue({ event });
      return event;
    }
    try {
      const current = sync(read()), state = sync(copy(current));
      if (current && typeof current === 'object' && state === current) reject('copy 必须生成独立状态');
      const registered = [...rules.values()];
      const watching = registered.filter(r => r.select);
      const keys = watching.map(r => sync(r.select(state)));
      emit(type, fields);
      for (let i = 0; i < queue.length; i++) {
        const task = queue[i], { event, rule } = task;
        const step = { cause: task.cause, event: event.type, rules: [] };
        trace.push(step);
        cause = i;
        if (!rule) events.push(event);
        const targets = rule ? [rule] : registered.filter(r => !r.select &&
          (r.names.includes(event.type) || r.names.includes('*')));
        for (const r of targets) {
          step.rules.push(r.id);
          sync(r.run({ state, event, emit, reject, before: task.before, value: task.value }));
        }
        for (const [index, watcher] of watching.entries()) {
          const before = keys[index], value = sync(watcher.select(state));
          if (!sync(watcher.equal(before, value))) {
            keys[index] = value;
            enqueue({ event, rule: watcher, before, value });
          }
        }
      }
      open = false;
      if (validate && sync(validate(state)) === false) reject('状态校验未通过');
      if (preview) return { ok: true, committed: false, state, events, trace };
      if (sync(write(state)) === false) reject('状态未提交');
      // External listeners only see completed changes. A broken notification
      // cannot undo a committed result or report it as a failed transaction.
      warnings = [];
      for (const event of events) published.emit(event.type, event);
      return { ok: true, committed: true, events, trace, warnings };
    } catch (e) {
      return { ok: false, committed: false, error: String(e?.message ?? e), events: [], trace };
    } finally { open = false; active = false; }
  }
  return { use, dispatch, on };
}
