// SU.23 (the user, 12-15: the studio showed the agent's view, a part was tried through a small blue link): there is no
// 部件 page any more. These are the parts' pieces the main screen (Make.jsx) puts beside the game: the draft, a part's
// switch, its knobs, what it changed, the draft bar. What follows is how they came to be.
// The 部件 page (plan SU.18; the user, 12-15: a game is made of parts, each first 要不要、选哪种, then 好不好, looked at
// on a stage that shows only it). The tree is the game's parts (src/act/parts.js, from each part's own declaration):
// grouped, each with whether the game has it, its switch or its kinds, where it is looked at, and its knobs —
// the components it declares (below: what was the 配置 page). A part switched waits in the same draft as a value
// and is kept the same way (one 'part' change, checked and played through).
// Before SU.18 it was the 配置 page (plan SU.12; SU.6 made it by hand for the pirate island, the user corrected that, 12-15: "不要为这个
// 游戏专门做，而是我们的思路所衍生的这个组件的配置"). Every component the game uses says what of it can be set
// (src/act/config.js gathers the declarations: kinds of foe, items, bounties, loot tables, merchants, the places
// foes stand, each gameplay module); this page draws whatever they say and knows none of them. A number is
// changed with − / + or typed in, a name typed, a colour picked, a count per thing (a merchant's stock, the foes
// of a place) stepped or added. A changed value shows what it was and goes back with one click; where the base
// gives a value, one the game changed from it says so. The changes wait together (each one tried at once,
// without the solver) and are kept with one 保存: every one a 'set' change, applied, checked, played through and
// saved like a sentence (remake.js keepChanges), so the chat's undo, the two versions and the blind link work the same.
// SU.7: a field may be a clip of the animation pack (picked from the list) or a look's boxes (each one's size, place
// and colour); a component with either shows a 3D preview beside it (act/preview.html, the game's own figure), which
// plays the clip or wears the look as the draft has it, before anything is kept.
// SU.13 (the user, 12-15: the configuration is mostly context for an AI; for people, open what should be open): a
// field shows here only if its component opened it to people (people: true); everything else is the AI's, set by
// saying it in the chat. What differs from the base, whoever changed it, is listed on top with a way back; what the
// AI reads (config.js aiContext) can be looked at, folded away at the bottom.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { CircleAlert, Columns2, LoaderCircle, Minus, Play, Plus, Puzzle, RotateCcw, Save, Trash2, Undo2, X } from 'lucide-react';
import { Btn } from './ui.jsx';
import { configFor, dryRun } from './useChat.js';

const decimals = (step) => (String(step).split('.')[1] || '').length;
const fix = (v, step) => +(+v).toFixed(decimals(step));
/** The key a change waits under in the draft: the same value set twice is one change. */
export const draftKey = (of, id, k, key) => JSON.stringify([of, id, k, key ?? null]);
const showV = (f, v) => (v == null || v === '' ? '原样' : f.type === 'number' || f.type === 'counts' ? `${v}${f.unit || ''}` : f.type === 'choice' ? f.options.find((o) => o.id === v)?.name || v : f.type === 'boxes' ? `${v.length} 块` : String(v));
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const SHOWN = new Set(['clip', 'boxes']); // the field types the 3D preview draws

const ON = [{ id: true, name: '开' }, { id: false, name: '关' }];
const STATE_PILL = { on: ['开着', 'info'], off: ['关了', 'warn'], none: ['没有', 'muted'], always: ['', ''], picked: ['', ''] };

/**
 * The parts' draft (SU.23: what was the 部件 page's state, now the main screen's): every component and field as the
 * AI sees them, what people may set (forPeople), the changes waiting (a value, a part switched), each tried at once
 * without the solver (dryRun: what it would do, or what is wrong, and the game as it would be, for the stage), and
 * kept with one 检查并保存 like a sentence (chat.keep: applied, checked, played through, saved).
 */
export function usePartDraft(p, chat) {
  const [full, setConfig] = useState(null); // every component and field, as the AI sees them
  const [ai, setAi] = useState('');
  const [failed, setFailed] = useState(null);
  const [draft, setDraft] = useState(() => new Map());
  const [dry, setDry] = useState(null);
  const [kept, setKept] = useState(null);
  const [refused, setRefused] = useState(null); // the last 保存 was not kept: why (the solver's word), until the draft changes
  const [focus, setFocus] = useState(null); // what the 3D preview shows: { c, e, k } (a clip field, or an entry's boxes)
  useEffect(() => { setDraft(new Map()); setKept(null); }, [p.id]);
  // the game as it is now, as its components see it: again after every change kept (here, by the chat, or an undo)
  useEffect(() => {
    if (!p.chat) { setConfig(null); return undefined; }
    let live = true; setFailed(null);
    configFor(p).then((r) => { if (!live) return; if (r.config) { setConfig(r.config); setAi(r.ai || ''); } else setFailed(r.why || '读不到'); });
    return () => { live = false; };
  }, [p.id, p.chat, chat.rev]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => [...draft.values()].map((d) => d.ch), [draft]);
  useEffect(() => setRefused(null), [draft]);
  useEffect(() => {
    if (!changes.length) { setDry(null); return undefined; }
    let live = true;
    setDry(null);
    const t = setTimeout(() => dryRun(p, changes).then((r) => live && setDry(r)), 120);
    return () => { live = false; clearTimeout(t); };
  }, [changes, p]);
  const set = useCallback((c, e, f, key, was, v) => setDraft((m) => {
    const n = new Map(m); const k = draftKey(c.id, e.id, f.k, key);
    if (same(v, was)) n.delete(k);
    else n.set(k, { rev: chat.rev, ch: { op: 'set', of: c.id, id: e.id, k: f.k, ...(key != null ? { key } : {}), v }, of: c.id, was, label: `${e.name === c.name ? c.name : e.name}·${f.name}${key != null ? `（${e.names?.[f.k]?.[key] || e.add?.[f.k]?.find((x) => x.id === key)?.name || key}）` : ''}`, f });
    return n;
  }), [chat.rev]);
  // a part's 要不要 / 选哪种 (parts.js, SU.18) waits in the same draft and is kept the same way: one 'part' change
  const setPart = useCallback((r, v) => setDraft((m) => {
    const n = new Map(m); const k = draftKey('part', r.id, 'v', null);
    if (same(v, r.value)) n.delete(k);
    else n.set(k, { rev: chat.rev, ch: { op: 'part', id: r.id, v }, of: `part:${r.id}`, was: r.value, label: r.name, f: { type: 'choice', name: r.name, options: r.options || ON } });
    return n;
  }), [chat.rev]);
  const save = async () => {
    if ([...draft.values()].some((d) => d.rev !== chat.rev)) {
      setRefused('这份草稿来自上一版，请在新版重新选择要改的内容。'); return;
    }
    const r = await chat.keep(changes, `手改 ${changes.length} 处`);
    if (!r.why) { setDraft(new Map()); setKept(r.said); } else setRefused(r.why);
  };
  const shown = useMemo(() => (full ? forPeople(full) : []), [full]);
  const mine = (r) => [...draft.values()].filter((d) => d.of === `part:${r.id}` || r.components.includes(d.of)).length;
  return { full, ai, failed, shown, draft, set, setPart, changes, dry, kept, setKept, refused, save, clear: () => setDraft(new Map()), focus, setFocus, mine, draftGame: changes.length && !dry?.why ? dry?.game : null };
}

/** The changes waiting, and what was kept: one bar under the parts. */
export function DraftBar({ d, chat, compare }) {
  const { changes, dry, refused, kept } = d;
  if (!(changes.length > 0 || chat.busy || kept)) return null;
  return (
    <div className="draftbar" role="status">
      {chat.busy ? (
        <div className="drafttext"><LoaderCircle className="spin" /><span>{chat.step || '在改…'}</span></div>
      ) : changes.length ? (
        <div className="drafttext">
          <b>还没存：{changes.length} 处</b>
          {refused ? <span className="bad"><CircleAlert />没存：{refused}</span> : dry?.why ? <span className="bad"><CircleAlert />{dry.why}</span> : <span>{(dry?.said || [...d.draft.values()].map((x) => `${x.label} ${showV(x.f, x.was)} → ${showV(x.f, x.ch.v)}`)).join('；')}</span>}
        </div>
      ) : (
        <div className="drafttext ok"><b>已检查并保存</b><span>{kept.join('；')}</span></div>
      )}
      <div className="draftbtns">
        {changes.length > 0 && !chat.busy && <Btn icon={<X />} onClick={d.clear}>撤掉</Btn>}
        {changes.length > 0 && <Btn kind="primary" icon={<Save />} onClick={d.save} disabled={chat.busy || !!chat.pending || !dry || !!dry.why || !!refused}>保存</Btn>}
        {!changes.length && kept && !chat.busy && (
          <>
            <Btn icon={<Columns2 />} onClick={compare}>和改之前比</Btn>
            <Btn icon={<Undo2 />} onClick={async () => { await chat.undo(); d.setKept(null); }}>撤回</Btn>
          </>
        )}
      </div>
    </div>
  );
}

/** 要不要、选哪种 (parts.js): a switch, a few kinds to pick from; nothing for a part every game has. */
export function PartPick({ r, draft, setPart, busy }) {
  const d = draft.get(draftKey('part', r.id, 'v', null));
  const now = d ? d.ch.v : r.value;
  if (r.pick === 'always') return null;
  if (r.pick === 'switch' && !r.has) return <p className="muted">这个游戏里还没有它。要加，在聊天里说加什么、加在哪。</p>;
  const opts = r.pick === 'one' ? r.options : ON;
  return (
    <div className="partpick">
      <div className="seg" role="radiogroup" aria-label={r.name}>
        {opts.map((o) => (
          <button type="button" role="radio" key={String(o.id)} aria-checked={now === o.id} disabled={busy || o.ready === false} title={o.about || ''} onClick={() => setPart(r, o.id)}>
            {o.name}{o.ready === false && <small>还没做</small>}
          </button>
        ))}
      </div>
      {r.pick === 'switch' && r.neededBy.length > 0 && <small className="muted">{r.neededBy.join('、')}要用它，关了那些也玩不了。</small>}
      {!!r.experiences?.length && <small className="muted">改动后要试试{r.experiences.join('、')}。</small>}
      {r.pick === 'switch' && r.state === 'off' && !d && <small className="muted">关着：东西还在，打开就回来。</small>}
    </div>
  );
}

/** The part's knobs: its components (config.js) opened to people, with the 3D preview where they have one;
 *  the rest are the AI's, named so a person knows what to say. */
export function PartKnobs({ r, full, shown, draft, set, busy, focus, setFocus, chat }) {
  const say = <p className="muted">想怎么改，在聊天里说你想要的感觉。</p>;
  if (!r.components.length || !chat || !full) return say;
  const mineFull = r.components.map((id) => full.find((x) => x.id === id)).filter(Boolean);
  if (!mineFull.length) return say;
  if (!mineFull.some((F) => shown.some((x) => x.id === F.id))) return say;
  return (
    <>
      {mineFull.map((F) => {
        const C = shown.find((x) => x.id === F.id);
        if (!C) return null;
        return (
          <div className="partcomp" key={C.id}>
            {mineFull.length > 1 && <h4>{C.name}{!C.module && <small>{C.entries.length} 条</small>}</h4>}
            {C.fields.some((f) => SHOWN.has(f.type)) || C.entries.some((e) => e.view) ? (
              <div className="cfgshow">
                <Component c={C} draft={draft} set={set} busy={busy} focus={focus} setFocus={setFocus} cards />
                <Preview c={C} draft={draft} focus={focus} />
              </div>
            ) : <Component c={C} draft={draft} set={set} busy={busy} cards />} {/* beside the game there is no room for a table: a card per entry */}
            {F.fields.length > C.fields.length && <p className="muted">别的（{F.fields.filter((f) => !C.fields.some((x) => x.k === f.k)).map((f) => f.name).slice(0, 4).join('、')}{F.fields.length - C.fields.length > 4 ? '……' : ''}）在聊天里说。</p>}
          </div>
        );
      })}
    </>
  );
}

/** What people see (SU.13): only the fields a component opened to them; a component with none is left to the AI. */
export function forPeople(config) {
  return config.map((c) => {
    const fields = c.fields.filter((f) => f.people);
    const ks = new Set(fields.map((f) => f.k));
    const entries = c.entries.map((e) => ({ ...e, fields: e.fields.filter((k) => ks.has(k)) })).filter((e) => e.fields.length);
    return fields.length && entries.length ? { ...c, fields, entries } : null;
  }).filter(Boolean);
}

/**
 * Everything this game has that is not the base's, opened to people or not (what the model changed is here too):
 * a line each, and the way back to the base's value as one more change in the draft.
 */
export function Differs({ full, draft, set, busy, only = null }) {
  const rows = full.filter((c) => !only || only.includes(c.id)).flatMap((c) => c.entries.flatMap((e) => c.fields.filter((f) => f.type !== 'counts' && e.fields.includes(f.k) && e.defaults?.[f.k] !== undefined && !same(e.values[f.k], e.defaults[f.k]))
    .map((f) => ({ c, e, f }))));
  if (!rows.length) return null;
  return (
    <details className="differs" open={rows.length <= 4}>
      <summary><b>这一局改过的 {rows.length} 处</b><span>点后面的按钮回到原来的样子</span></summary>
      <ul>
        {rows.map(({ c, e, f }) => {
          const d = draft.get(draftKey(c.id, e.id, f.k, null));
          return (
            <li key={`${c.id}/${e.id}/${f.k}`} className={d ? 'going' : ''}>
              <span>{e.name === c.name ? c.name : `${c.name}·${e.name}`}的{f.name}{!f.people && <i className="tagpill">聊天里改的</i>}</span>
              <span className="muted">底座 {showV(f, e.defaults[f.k])} → 现在 {showV(f, e.values[f.k])}</span>
              <button type="button" className="undo1" aria-label="回到底座的样子" title="回到底座的样子" disabled={busy || !!d} onClick={() => set(c, e, f, null, e.values[f.k], e.defaults[f.k])}><RotateCcw /></button>
            </li>
          );
        })}
      </ul>
    </details>
  );
}

/**
 * One component's entries, drawn from its fields: a table when every field is one value (many kinds of foe,
 * many items), a card per entry when a field is a count per thing (a merchant's stock) or there is one entry
 * (a module's numbers).
 */
function Component({ c, draft, set, busy, focus = null, setFocus = () => {}, cards = false }) {
  // beside a 3D preview there is no room for a table: a card per entry
  const counts = cards || c.fields.some((f) => f.type === 'counts' || f.type === 'boxes');
  const one = (e, f, key) => {
    const d = draft.get(draftKey(c.id, e.id, f.k, key));
    const was = key != null ? (e.values[f.k]?.[key] ?? 0) : e.values[f.k];
    const look = () => setFocus({ c: c.id, e: e.id, k: f.k });
    return <Field f={f} was={was} value={d ? d.ch.v : was} changed={!!d} base={key == null ? e.defaults?.[f.k] : undefined} disabled={busy} clips={c.sources?.clips} standin={e.standins?.[f.k]} onChange={(v) => { set(c, e, f, key, was, v); if (SHOWN.has(f.type) || e.view) look(); }} onLook={SHOWN.has(f.type) ? look : null} looking={focus?.c === c.id && focus?.e === e.id && focus?.k === f.k} />;
  };
  if (!counts && c.entries.length > 1) {
    const cols = c.fields.filter((f) => c.entries.some((e) => e.fields.includes(f.k)));
    return (
      <div className="tablewrap">
        <table className="basetable datatable">
          <thead><tr><th>{c.name}</th>{cols.map((f) => <th key={f.k}>{f.name}</th>)}</tr></thead>
          <tbody>
            {c.entries.map((e) => (
              <tr key={e.id}>
                <td className="wrap"><b>{e.name}</b>{e.note && <small className="note">{e.note}</small>}</td>
                {cols.map((f) => <td key={f.k} className="num">{e.fields.includes(f.k) ? one(e, f) : <span className="muted">—</span>}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div className="cfgcards">
      {c.entries.map((e) => (
        <article className={`cfgcard${focus?.c === c.id && focus?.e === e.id ? ' looking' : ''}`} key={e.id}>
          {(c.entries.length > 1 || e.name !== c.name) && <h3>{e.name}{e.note && <small className="note">{e.note}</small>}</h3>}
          {c.fields.filter((f) => e.fields.includes(f.k)).map((f) => (f.type === 'counts' ? (
            <div className="cfgcounts" key={f.k}>
              <h4>{f.name}</h4>
              {Object.keys(e.values[f.k] || {}).concat([...draft.values()].filter((d) => d.of === c.id && d.ch.id === e.id && d.ch.k === f.k && !(d.ch.key in (e.values[f.k] || {}))).map((d) => d.ch.key)).map((key) => (
                <div className="cfgrow" key={key}><span>{e.names[f.k]?.[key] || e.add[f.k]?.find((x) => x.id === key)?.name || key}</span>{one(e, f, key)}</div>
              ))}
              {!Object.keys(e.values[f.k] || {}).length && <div className="muted">还没有</div>}
              {e.add[f.k]?.length > 0 && (
                <label className="addrow">
                  <Plus /><span>加一样</span>
                  <select value="" disabled={busy} onChange={(ev) => ev.target.value && set(c, e, f, ev.target.value, 0, Math.max(1, f.min ?? 1))}>
                    <option value="">选…</option>
                    {e.add[f.k].filter((o) => !draft.has(draftKey(c.id, e.id, f.k, o.id))).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                  </select>
                </label>
              )}
            </div>
          ) : f.type === 'boxes' ? (
            <div className="cfgcounts" key={f.k}><h4>{f.name}</h4>{one(e, f)}</div>
          ) : (
            <div className="cfgrow" key={f.k}><span>{f.name}</span>{one(e, f)}</div>
          )))}
        </article>
      ))}
    </div>
  );
}

/** One value, by its type: a number stepped or typed, a name typed, a colour picked, an option, a clip, boxes. */
function Field({ f, was, value, changed, base, disabled, onChange, clips, standin, onLook, looking }) {
  const off = base !== undefined && base !== null && base !== '' && was !== base; // the game changed it from the base's
  const tail = (
    <>
      {changed && <><small>原 {showV(f, was)}</small><button type="button" className="undo1" aria-label="还原" title="还原" onClick={() => onChange(was)} disabled={disabled}><RotateCcw /></button></>}
      {!changed && off && <small className="frombase" title="底座的值；这一局改过">底座 {showV(f, base)}</small>}
    </>
  );
  if (f.type === 'choice') {
    return (
      <span className={`stepper${changed ? ' changed' : ''}`}>
        <select className="choice" aria-label={f.name} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {f.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>{tail}
      </span>
    );
  }
  if (f.type === 'clip') {
    return (
      <span className={`stepper clip${changed ? ' changed' : ''}${looking ? ' looking' : ''}`}>
        <button type="button" className="playone" aria-label={`预览${f.name}`} title="在右边放给你看" onClick={onLook}><Play /></button>
        <select className="choice" aria-label={f.name} value={value ?? ''} disabled={disabled} onChange={(e) => onChange(e.target.value)} onFocus={onLook}>
          {Object.entries(clips || {}).map(([name, dur]) => <option key={name} value={name}>{name}（{dur.toFixed(1)} 秒）</option>)}
        </select>
        {standin && !changed && <small className="frombase" title={`缺：${standin}`}>顶替</small>}{tail}
      </span>
    );
  }
  if (f.type === 'boxes') return <Boxes f={f} value={value} changed={changed} disabled={disabled} onChange={onChange} onLook={onLook} tail={tail} />;
  if (f.type === 'text') return <span className={`stepper text${changed ? ' changed' : ''}`}><TextBox value={value} max={f.max} disabled={disabled} onChange={onChange} />{tail}</span>;
  if (f.type === 'color') {
    return (
      <span className={`stepper${changed ? ' changed' : ''}`}>
        <input type="color" aria-label={f.name} value={value || '#999999'} disabled={disabled} onChange={(e) => onChange(e.target.value)} />
        {!value && <small>原样</small>}{tail}
      </span>
    );
  }
  return <Stepper f={f} value={value} disabled={disabled} onChange={onChange} changed={changed}>{tail}</Stepper>;
}

function TextBox({ value, max, disabled, onChange }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  const commit = () => { const v = t.trim().slice(0, max || 16); if (v && v !== value) onChange(v); else setT(value); };
  return <input className="textval" value={t} maxLength={max || 16} disabled={disabled} onChange={(e) => setT(e.target.value)} onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setT(value); }} />;
}

/** A number changed in place: − and +, or typed in (Enter keeps it, Esc leaves it, ↑ ↓ step). */
function Stepper({ f, value, changed, onChange, disabled, children }) {
  const [typing, setTyping] = useState(null);
  const ref = useRef(null);
  const step = f.step || 1; const min = f.min ?? -Infinity; const max = f.max ?? Infinity;
  const clamp = (v) => fix(Math.min(max, Math.max(min, v)), step);
  const commit = () => { if (typing != null && typing !== '' && Number.isFinite(+typing)) onChange(clamp(+typing)); setTyping(null); };
  useEffect(() => { if (typing != null) ref.current?.select(); }, [typing != null]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <span className={`stepper${changed ? ' changed' : ''}`}>
      <button type="button" aria-label="少一点" onClick={() => onChange(clamp(value - step))} disabled={disabled || value <= min}><Minus /></button>
      {typing != null ? (
        <input ref={ref} value={typing} inputMode="decimal" onChange={(e) => setTyping(e.target.value)} onBlur={commit}
          onKeyDown={(e) => { if (e.key === 'Enter') commit(); else if (e.key === 'Escape') setTyping(null); else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); setTyping(String(clamp((+typing || value) + (e.key === 'ArrowUp' ? step : -step)))); } }} />
      ) : (
        <button type="button" className="val" onClick={() => !disabled && setTyping(String(value))} title="点一下直接填">{value}{f.unit}</button>
      )}
      <button type="button" aria-label="多一点" onClick={() => onChange(clamp(value + step))} disabled={disabled || value >= max}><Plus /></button>
      {children}
    </span>
  );
}

/**
 * A look's boxes (SU.7): each box a colour, its size (长 宽 高) and its place from the socket (x y z), in metres;
 * one more box (a copy of the last), one fewer. Every change is the whole list: one change, one line said.
 */
function Boxes({ f, value, changed, disabled, onChange, onLook, tail }) {
  const put = (i, k, j, v) => onChange(value.map((b, n) => (n !== i ? b : { ...b, [k]: j == null ? v : b[k].map((x, m) => (m === j ? v : x)) })));
  const num = (i, k, j, lo, hi) => (
    <input type="number" step="0.01" min={lo} max={hi} value={value[i][k][j]} disabled={disabled} aria-label={`第 ${i + 1} 块 ${k === 'size' ? '长宽高' : 'xyz'}[${j}]`}
      onFocus={onLook} onChange={(e) => { const v = +e.target.value; if (Number.isFinite(v)) put(i, k, j, Math.min(hi, Math.max(lo, +v.toFixed(3)))); }} />
  );
  return (
    <div className={`boxes${changed ? ' changed' : ''}`}>
      <div className="boxhead"><span /><span>长 宽 高（米）</span><span>位置 x y z（米）</span><span /></div>
      {value.map((b, i) => (
        <div className="boxrow" key={i}>
          <input type="color" aria-label={`第 ${i + 1} 块的颜色`} value={b.color} disabled={disabled} onFocus={onLook} onChange={(e) => put(i, 'color', null, e.target.value)} />
          <span className="trio">{[0, 1, 2].map((j) => <span key={j}>{num(i, 'size', j, f.min ?? 0.005, f.max ?? 3)}</span>)}</span>
          <span className="trio">{[0, 1, 2].map((j) => <span key={j}>{num(i, 'at', j, -(f.reach ?? 3), f.reach ?? 3)}</span>)}</span>
          <button type="button" className="undo1" aria-label={`去掉第 ${i + 1} 块`} disabled={disabled || value.length <= 1} onClick={() => onChange(value.filter((x, n) => n !== i))}><Trash2 /></button>
        </div>
      ))}
      <div className="boxfoot">
        <button type="button" className="link small" disabled={disabled || value.length >= (f.most || 12)} onClick={() => onChange([...value, { ...value.at(-1), at: value.at(-1).at.map((x, j) => (j === 1 ? +(x + 0.1).toFixed(3) : x)) }])}><Plus /> 加一块</button>
        <span className="stepper">{tail}</span>
      </div>
    </div>
  );
}

/**
 * The 3D preview (SU.7): the game's own figure in act/preview.html, sent what is in focus as the draft has it —
 * a clip field's clip, or an entry's whole look (the component's view) with the draft's values over it.
 */
function Preview({ c, draft, focus }) {
  const ref = useRef(null); const [ready, setReady] = useState(false);
  useEffect(() => { const h = (e) => { if (e.data?.glf === 'preview-ready' && e.source === ref.current?.contentWindow) setReady(true); }; addEventListener('message', h); return () => removeEventListener('message', h); }, []);
  // what to show: the focus, or the first thing of this component the preview can draw
  const at = useMemo(() => {
    const ok = focus?.c === c.id && c.entries.find((e) => e.id === focus.e);
    const e = ok || c.entries[0]; if (!e) return null;
    const k = ok ? focus.k : c.fields.find((f) => SHOWN.has(f.type) && e.fields.includes(f.k))?.k;
    const f = c.fields.find((x) => x.k === k);
    const v = (kk) => { const d = draft.get(draftKey(c.id, e.id, kk, null)); return d ? d.ch.v : e.values[kk]; };
    if (f?.type === 'clip') return { kind: 'clip', clip: v(k), name: `${e.name}·${f.name}` };
    if (!e.view) return null;
    const over = Object.fromEntries(e.fields.map((kk) => [kk, v(kk)]));
    return { ...e.view, look: { ...e.view.look, ...over } };
  }, [c, draft, focus]);
  useEffect(() => { if (ready) ref.current?.contentWindow?.postMessage({ glf: 'preview', show: at }, '*'); }, [ready, at]);
  return (
    <aside className="cfgpreview" aria-label="3D 预览">
      <iframe ref={ref} src="act/preview.html" title="3D 预览" />
      <small>{ready ? '拖动能转着看；这是没存的样子' : '3D 预览加载中…'}</small>
    </aside>
  );
}
