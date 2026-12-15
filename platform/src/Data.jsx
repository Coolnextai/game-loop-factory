// The 改数据 page (plan SU.6; the user, 12-15: "要能很方便的改和调整"): the game's data as tables, every number
// changed in place — a click on − or +, or typed in — with no JSON and no sentence to write. A changed cell
// shows what it was and goes back with one click; the changes wait together (each one tried at once, without
// the solver, so a wrong one shows as it is made) and are kept with one 保存: applied, checked, played through
// by the solver and saved like a sentence (remake.js keepChanges), so the chat's undo, the two versions and the
// blind link work the same. The tables and every change come from tables.js.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Columns2, LoaderCircle, Minus, Play, Plus, RotateCcw, Save, Undo2, X } from 'lucide-react';
import { Btn } from './ui.jsx';
import { draftKey } from './tables.js';
import { dryRun, tablesOf } from './useChat.js';

const decimals = (step) => (String(step).split('.')[1] || '').length;
const fix = (v, step) => +(+v).toFixed(decimals(step));

export function DataPage({ p, chat, at, go }) {
  const [tables, setTables] = useState(null);
  const [failed, setFailed] = useState(null);
  const [tab, setTab] = useState(at || 'foes');
  const [draft, setDraft] = useState(() => new Map());
  const [dry, setDry] = useState(null);
  const [kept, setKept] = useState(null);
  useEffect(() => { if (at) setTab(at); }, [at]);
  useEffect(() => { setDraft(new Map()); setKept(null); }, [p.id]);
  // the tables of the game as it is now: again after every change kept (here, by the chat, or an undo)
  useEffect(() => {
    if (!p.chat) return undefined;
    let live = true; setFailed(null);
    tablesOf(p).then((r) => { if (!live) return; if (r.tables) setTables(r.tables); else setFailed(r.why || '读不到'); });
    return () => { live = false; };
  }, [p.id, p.chat, chat.history.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => [...draft.values()].map((d) => ({ ...d.ch, [d.f]: d.v })), [draft]);
  // each change tried at once (no solver): what it would do, or what is wrong
  useEffect(() => {
    if (!changes.length) { setDry(null); return undefined; }
    let live = true;
    const t = setTimeout(() => dryRun(p, changes).then((r) => live && setDry(r)), 200);
    return () => { live = false; clearTimeout(t); };
  }, [changes, p]);
  const set = useCallback((cell, label, v) => setDraft((m) => {
    const n = new Map(m); const k = draftKey(cell.ch, cell.f);
    if (v === cell.v) n.delete(k); else n.set(k, { ch: cell.ch, f: cell.f, v, was: cell.v, label });
    return n;
  }), []);
  const addRow = (a, id) => setDraft((m) => { const n = new Map(m); const ch = { ...a.ch, [a.f]: id }; const f = Object.keys(a.extra)[0]; n.set(draftKey(ch, f), { ch, f, v: a.extra[f], was: 0, label: `${a.label}：${a.options.find((o) => o.id === id)?.name}` }); return n; });
  const save = async () => {
    const text = `手改 ${changes.length} 处`;
    const r = await chat.keep(changes, text);
    if (!r.why) { setDraft(new Map()); setKept(r.said); if (r.tables) setTables(r.tables); }
  };

  if (!p.chat) return <div className="scroll"><div className="page"><h1>改数据</h1><div className="empty">「{p.name}」的数据还不能在这里改：现在能改的是营地类的游戏（海盗岛和它的单独玩）。</div></div></div>;
  if (failed) return <div className="scroll"><div className="page"><h1>改数据</h1><div className="empty">数据没读到：{failed}</div></div></div>;
  if (!tables) return <div className="scroll"><div className="page"><h1>改数据</h1><div className="empty"><LoaderCircle className="spin" /> 读取这个游戏现在的数据…</div></div></div>;
  const T = tables.find((x) => x.id === tab) || tables[0];
  const mine = (id) => [...draft.values()].filter((d) => tables.find((x) => x.id === id)?.rows.some((r) => Object.values(r.cells).some((c) => c && typeof c === 'object' && draftKey(c.ch, c.f) === draftKey(d.ch, d.f)))).length;
  return (
    <div className="scroll datascroll">
      <div className="page wide datapage">
        <header className="pagehead">
          <h1>改数据</h1>
          <p className="lead">「{p.name}」现在的数据。点 − / + 或者直接填数，改过的格子会标出原来的值，点 <RotateCcw className="inl" /> 还原。几处改完一起点“检查并保存”：和说一句话改是同一条路，先证明还打得完才存，存了能撤回、能和改之前并排玩。只改这一局，别的游戏不受影响。</p>
        </header>
        <nav className="datatabs" aria-label="哪张表">
          {tables.map((x) => {
            const n = mine(x.id);
            return <button type="button" key={x.id} aria-pressed={x.id === T.id} onClick={() => setTab(x.id)}>{x.name}<em>{x.rows.length}</em>{n > 0 && <i className="tagpill warn">改了 {n}</i>}</button>;
          })}
        </nav>
        <section className="baselist">
          <p className="about">{T.about}</p>
          <div className="tablewrap">
            <table className="basetable datatable">
              <thead><tr>{T.cols.map((c) => <th key={c.k}>{c.name}</th>)}</tr></thead>
              <tbody>
                {T.rows.map((r) => (
                  <tr key={r.id}>
                    {T.cols.map((c) => {
                      const cell = r.cells[c.k];
                      if (!cell || typeof cell !== 'object') return <td key={c.k} className={String(cell ?? '').length > 16 ? 'wrap' : ''}>{cell}</td>;
                      const d = draft.get(draftKey(cell.ch, cell.f));
                      const label = `${Object.values(r.cells).find((x) => typeof x === 'string' && x) || r.id}·${c.name}`;
                      return <td key={c.k} className="num"><Stepper cell={cell} value={d ? d.v : cell.v} changed={!!d} onChange={(v) => set(cell, label, v)} disabled={chat.busy} /></td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            {!T.rows.length && <div className="empty">这一局没有{T.name}。</div>}
          </div>
          {T.add?.map((a) => a.options.length > 0 && (
            <label className="addrow" key={a.label}>
              <Plus /><span>{a.label}</span>
              <select value="" onChange={(e) => e.target.value && addRow(a, e.target.value)} disabled={chat.busy}>
                <option value="">选一样东西…</option>
                {a.options.filter((o) => !draft.has(draftKey({ ...a.ch, [a.f]: o.id }, Object.keys(a.extra)[0]))).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </select>
            </label>
          ))}
        </section>
      </div>
      {(changes.length > 0 || chat.busy || kept) && (
        <div className="draftbar" role="status">
          {chat.busy ? (
            <div className="drafttext"><LoaderCircle className="spin" /><span>{chat.step || '在改…'}</span></div>
          ) : changes.length ? (
            <div className="drafttext">
              <b>还没存：{changes.length} 处</b>
              {dry?.why ? <span className="bad"><CircleAlert />{dry.why}</span> : <span>{(dry?.said || [...draft.values()].map((d) => `${d.label} ${d.was} → ${d.v}`)).join('；')}</span>}
            </div>
          ) : (
            <div className="drafttext ok"><b>存好了，还打得完</b><span>{kept.join('；')}</span></div>
          )}
          <div className="draftbtns">
            {changes.length > 0 && !chat.busy && <Btn icon={<X />} onClick={() => setDraft(new Map())}>全部撤掉</Btn>}
            {changes.length > 0 && <Btn kind="primary" icon={<Save />} onClick={save} disabled={chat.busy || !!dry?.why}>检查并保存</Btn>}
            {!changes.length && kept && !chat.busy && (
              <>
                <Btn icon={<Play />} onClick={() => go('play')}>去玩改过的</Btn>
                <Btn icon={<Columns2 />} onClick={() => go('compare')}>和改之前并排玩</Btn>
                <Btn icon={<Undo2 />} onClick={async () => { await chat.undo(); setKept(null); }}>撤回这次</Btn>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

/** A number changed in place: − and +, or typed in (Enter keeps it, Esc leaves it, ↑ ↓ step). */
function Stepper({ cell, value, changed, onChange, disabled }) {
  const [typing, setTyping] = useState(null);
  const ref = useRef(null);
  const clamp = (v) => fix(Math.min(cell.max, Math.max(cell.min, v)), cell.step);
  const commit = () => { if (typing != null && typing !== '' && Number.isFinite(+typing)) onChange(clamp(+typing)); setTyping(null); };
  useEffect(() => { if (typing != null) ref.current?.select(); }, [typing != null]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={`stepper${changed ? ' changed' : ''}`}>
      <button type="button" aria-label="少一点" onClick={() => onChange(clamp(value - cell.step))} disabled={disabled || value <= cell.min}><Minus /></button>
      {typing != null ? (
        <input ref={ref} value={typing} inputMode="decimal" onChange={(e) => setTyping(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setTyping(null); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTyping(String(clamp((+typing || value) + (e.key === 'ArrowUp' ? cell.step : -cell.step)))); } }} />
      ) : (
        <button type="button" className="val" onClick={() => !disabled && setTyping(String(value))} title="点一下直接填">{value}{cell.unit}</button>
      )}
      <button type="button" aria-label="多一点" onClick={() => onChange(clamp(value + cell.step))} disabled={disabled || value >= cell.max}><Plus /></button>
      {changed && <><small>原 {cell.v}</small><button type="button" className="undo1" aria-label="还原" title="还原" onClick={() => onChange(cell.v)} disabled={disabled}><RotateCcw /></button></>}
    </span>
  );
}
