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
import { writeEdits } from '../../src/act/edit.js';

const decimals = (step) => (String(step).split('.')[1] || '').length;
const fix = (v, step) => +(+v).toFixed(decimals(step));
/** The key a change waits under in the draft: the same value set twice is one change. */
export const draftKey = (of, id, k, key) => JSON.stringify([of, id, k, key ?? null]);
const showV = (f, v) => (v == null || v === '' ? '原样' : f.type === 'number' || f.type === 'counts' ? `${v}${f.unit || ''}` : f.type === 'choice' ? f.options.find((o) => o.id === v)?.name || v : f.type === 'boxes' ? `${v.length} 块` : String(v));
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const SHOWN = new Set(['clip', 'boxes']); // the field types the 3D preview draws

const ON = [{ id: true, name: '开' }, { id: false, name: '关' }];
const STATE_PILL = { on: ['开着', 'info'], off: ['关了', 'warn'], none: ['没有', 'muted'], always: ['', ''], picked: ['', ''] };

export function DataPage({ p, chat, at, go, pick }) {
  const [full, setConfig] = useState(null); // every component and field, as the AI sees them
  const [ai, setAi] = useState('');
  const [failed, setFailed] = useState(null);
  const [tab, setTab] = useState(at || '');
  const [draft, setDraft] = useState(() => new Map());
  const [dry, setDry] = useState(null);
  const [kept, setKept] = useState(null);
  const [refused, setRefused] = useState(null);
  const [focus, setFocus] = useState(null); // what the 3D preview shows: { c, e, k } (a clip field, or an entry's boxes) // the last 保存 was not kept: why (the solver's word), until the draft changes
  useEffect(() => { if (at) setTab(at); }, [at]);
  useEffect(() => { setDraft(new Map()); setKept(null); }, [p.id]);
  // the game as it is now, as its components see it: again after every change kept (here, by the chat, or an undo)
  useEffect(() => {
    if (!p.chat) return undefined;
    let live = true; setFailed(null);
    configFor(p).then((r) => { if (!live) return; if (r.config) { setConfig(r.config); setAi(r.ai || ''); } else setFailed(r.why || '读不到'); });
    return () => { live = false; };
  }, [p.id, p.chat, chat.history.length]); // eslint-disable-line react-hooks/exhaustive-deps
  const changes = useMemo(() => [...draft.values()].map((d) => d.ch), [draft]);
  useEffect(() => setRefused(null), [draft]);
  // each change tried at once (no solver): what it would do, or what is wrong
  useEffect(() => {
    if (!changes.length) { setDry(null); return undefined; }
    let live = true;
    const t = setTimeout(() => dryRun(p, changes).then((r) => live && setDry(r)), 200);
    return () => { live = false; clearTimeout(t); };
  }, [changes, p]);
  const set = useCallback((c, e, f, key, was, v) => setDraft((m) => {
    const n = new Map(m); const k = draftKey(c.id, e.id, f.k, key);
    if (same(v, was)) n.delete(k);
    else n.set(k, { ch: { op: 'set', of: c.id, id: e.id, k: f.k, ...(key != null ? { key } : {}), v }, of: c.id, was, label: `${e.name === c.name ? c.name : e.name}·${f.name}${key != null ? `（${e.names?.[f.k]?.[key] || e.add?.[f.k]?.find((x) => x.id === key)?.name || key}）` : ''}`, f });
    return n;
  }), []);
  // a part's 要不要 / 选哪种 (parts.js, SU.18) waits in the same draft and is kept the same way: one 'part' change
  const setPart = useCallback((r, v) => setDraft((m) => {
    const n = new Map(m); const k = draftKey('part', r.id, 'v', null);
    if (same(v, r.value)) n.delete(k);
    else n.set(k, { ch: { op: 'part', id: r.id, v }, of: `part:${r.id}`, was: r.value, label: r.name, f: { type: 'choice', name: r.name, options: r.options || ON } });
    return n;
  }), []);
  const save = async () => {
    const r = await chat.keep(changes, `手改 ${changes.length} 处`);
    if (!r.why) { setDraft(new Map()); setKept(r.said); } else setRefused(r.why);
  };

  const parts = p.parts || [];
  const page = (body) => <div className="scroll"><div className="page"><h1>部件</h1><div className="empty">{body}</div></div></div>;
  if (!parts.length) return page(`「${p.name}」没有部件可看。`);
  if (p.chat && failed) return page(`配置没读到：${failed}`);
  if (p.chat && !full) return page(<><LoaderCircle className="spin" /> 读取这个游戏用到的部件…</>);
  const shown = full ? forPeople(full) : [];
  // `at` may name a part or one of its components (a link from the canvas)
  const P = parts.find((x) => x.id === tab) || parts.find((x) => x.components.includes(tab)) || parts[0];
  const mine = (r) => [...draft.values()].filter((d) => d.of === `part:${r.id}` || r.components.includes(d.of)).length;
  const groups = [...new Set(parts.map((x) => x.groupName))].map((g) => [g, parts.filter((x) => x.groupName === g)]);
  return (
    <div className="scroll datascroll">
      <div className="page wide datapage">
        <header className="pagehead">
          <h1>部件</h1>
          <p className="lead">一个游戏由这些部件组成。每个部件先定要不要、选哪种，再调好不好：好不好在它的展台上看（亲手试、旁观演示、绕着看），常要亲手调的几样放在这里，别的细节写成说明交给 AI，在左边说一句你想要的感觉就行。关掉的部件东西还在，打开就回来；改了什么都要先证明还打得完才存。</p>
        </header>
        {full && <Differs full={full} draft={draft} set={set} busy={chat.busy} />}
        <div className="basegrid">
          <nav className="baselists" aria-label="部件">
            {groups.map(([g, xs]) => (
              <div className="navgroup" key={g}>
                <small>{g}</small>
                {xs.map((x) => {
                  const n = mine(x); const [pill, tone] = STATE_PILL[x.state];
                  return (
                    <button type="button" key={x.id} aria-pressed={x.id === P.id} className={x.state === 'none' || x.state === 'off' ? 'dim' : ''} onClick={() => setTab(x.id)}>
                      <b>{x.name}</b><em>{x.state === 'picked' ? x.stateText : ''}</em>
                      {pill && <i className={`tagpill ${tone}`}>{pill}</i>}
                      {n > 0 && <i className="tagpill warn">改了 {n}</i>}
                    </button>
                  );
                })}
              </div>
            ))}
          </nav>
          <section className="baselist partpanel">
            <div className="basehead"><h2>{P.module && <Puzzle />}{P.name}{P.name !== P.base && <small>底座里叫“{P.base}”</small>}</h2></div>
            <p className="about">{P.about}</p>
            <PartPick r={P} draft={draft} setPart={setPart} busy={chat.busy || !p.chat} />
            <PartStage r={P} shown={shown} pick={pick} p={p} draftGame={changes.length && !dry?.why ? dry?.game : null} />
            <h3 className="parth">能调什么</h3>
            <PartKnobs r={P} full={full} shown={shown} draft={draft} set={set} busy={chat.busy} focus={focus} setFocus={setFocus} chat={!!p.chat} />
          </section>
        </div>
        {ai && (
          <details className="aitext">
            <summary>AI 读到的说明（{ai.length} 字）：部件和组件自己写的“是什么、范围、现在是多少”，聊天里的模型和 <code>glf act config</code> 读的都是它</summary>
            <pre>{ai}</pre>
          </details>
        )}
      </div>
      {(changes.length > 0 || chat.busy || kept) && (
        <div className="draftbar" role="status">
          {chat.busy ? (
            <div className="drafttext"><LoaderCircle className="spin" /><span>{chat.step || '在改…'}</span></div>
          ) : changes.length ? (
            <div className="drafttext">
              <b>还没存：{changes.length} 处</b>
              {refused ? <span className="bad"><CircleAlert />没存：{refused}</span> : dry?.why ? <span className="bad"><CircleAlert />{dry.why}</span> : <span>{(dry?.said || [...draft.values()].map((d) => `${d.label} ${showV(d.f, d.was)} → ${showV(d.f, d.ch.v)}`)).join('；')}</span>}
            </div>
          ) : (
            <div className="drafttext ok"><b>存好了，还打得完</b><span>{kept.join('；')}</span></div>
          )}
          <div className="draftbtns">
            {changes.length > 0 && !chat.busy && <Btn icon={<X />} onClick={() => setDraft(new Map())}>全部撤掉</Btn>}
            {changes.length > 0 && <Btn kind="primary" icon={<Save />} onClick={save} disabled={chat.busy || !!dry?.why || !!refused}>检查并保存</Btn>}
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

/** 要不要、选哪种 (parts.js): a switch, a few kinds to pick from, or a part every game has. */
function PartPick({ r, draft, setPart, busy }) {
  const d = draft.get(draftKey('part', r.id, 'v', null));
  const now = d ? d.ch.v : r.value;
  let body;
  if (r.pick === 'always') body = <span className="muted">每个游戏都有，不能关；好不好在下面调。</span>;
  else if (r.pick === 'switch' && !r.has) body = <span className="muted">这个游戏里没有它的东西，打开也没有。要加，在左边说加什么、加在哪。</span>;
  else {
    const opts = r.pick === 'one' ? r.options : ON;
    body = (
      <>
        <div className="seg" role="radiogroup" aria-label={r.name}>
          {opts.map((o) => (
            <button type="button" role="radio" key={String(o.id)} aria-checked={now === o.id} disabled={busy || o.ready === false} title={o.about || ''} onClick={() => setPart(r, o.id)}>
              {o.name}{o.ready === false && <small>还没做</small>}
            </button>
          ))}
        </div>
        {r.pick === 'switch' && r.neededBy.length > 0 && <span className="muted">{r.neededBy.join('、')}要用它，关掉的话那些也玩不了，检查会拦住。</span>}
        {r.pick === 'switch' && r.state === 'off' && !d && <span className="muted">关了：东西还在游戏里，打开就回来。</span>}
      </>
    );
  }
  return <div className="partrow"><b>要不要</b><div>{body}</div></div>;
}

/** Where it is looked at (its stage, parts.js STAGES), and what there is to look at it with now. */
let lsStore = null; try { lsStore = localStorage; } catch { /* no store: the stage opens on the game as kept */ }
/** Where a part is looked at: its stage (src/act/stage.js, SU.19), made from its declaration and this game's data,
 *  right here beside its knobs; with changes waiting in the draft it opens on the game as the draft has it
 *  (written under a name of its own, as the versions side by side are), so a number changed shows there. */
function PartStage({ r, shown, pick, p, draftGame }) {
  const [open, setOpen] = useState(false); const [n, again] = useState(0);
  useEffect(() => { setOpen(false); }, [r.id, p.id]);
  const preview = r.components.some((id) => { const c = shown.find((x) => x.id === id); return c && (c.fields.some((f) => SHOWN.has(f.type)) || c.entries.some((e) => e.view)); });
  const draftAs = `${p.game}~stage`; // a name of its own whose camp is still the game's (main.js fromGame: <camp>~…)
  const gameKey = useMemo(() => (draftGame ? JSON.stringify(draftGame).length + ':' + Math.random() : ''), [draftGame]);
  useEffect(() => { if (draftGame && lsStore) writeEdits(lsStore, draftAs, { game: draftGame, history: [] }); }, [gameKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const as = draftGame ? draftAs : p.game !== p.level ? p.game : '';
  const src = `act/?level=${encodeURIComponent(p.level)}&stage=${encodeURIComponent(r.id)}${as ? `&as=${encodeURIComponent(as)}` : ''}`;
  const can = r.stage && p.level && r.state !== 'off' && r.state !== 'none';
  return (
    <div className="partrow">
      <b>在哪看</b>
      <div>
        <span>{r.stageName}{r.stageAbout ? `：${r.stageAbout}` : ''}</span>
        <div className="stagelinks">
          {can && <button type="button" className="link small" onClick={() => setOpen(!open)}>{open ? '收起展台' : `打开展台：${r.stageName}`}</button>}
          {can && <a className="link small" href={src} target="_blank" rel="noreferrer">新窗口</a>}
          {r.tries.map((t) => <button type="button" key={t.id} className="link small" onClick={() => pick?.(t.id)}>单独玩「{t.name}」</button>)}
          {preview && <span className="muted">下面有 3D 预览。</span>}
          {r.stage && !can && <span className="muted">{r.state === 'off' ? '关着：打开以后才有展台。' : '这个游戏里还没有它的东西。'}</span>}
          {!r.stage && <span className="muted">在整局里看。</span>}
        </div>
        {open && can && (
          <div className="partstage">
            <iframe key={`${src}#${gameKey}#${n}`} src={src} title={`${r.name}的展台`} allow="fullscreen; gamepad; autoplay" />
            <p className="muted">{draftGame ? '展台按草稿里的改动开着（还没存）。' : '展台按现在存着的游戏开着。'}点一下画面再按键；<button type="button" className="link small" onClick={() => again((x) => x + 1)}>重开</button></p>
          </div>
        )}
      </div>
    </div>
  );
}

/** The part's knobs: its components (config.js) opened to people, with the 3D preview where they have one;
 *  the rest are the AI's, named so a person knows what to say. */
function PartKnobs({ r, full, shown, draft, set, busy, focus, setFocus, chat }) {
  if (!r.components.length) return <p className="muted">它还没声明能调什么：它的数和样子还写在代码里，要改先在聊天里说，做不到的模型会说做不到。</p>;
  if (!chat) return <p className="muted">能调：{r.components.join('、')}。这里不是一整局游戏，去某个游戏里调。</p>;
  const mineFull = r.components.map((id) => full.find((x) => x.id === id)).filter(Boolean);
  if (!mineFull.length) return <p className="muted">{r.state === 'off' ? '关了：打开以后才有东西可调。' : '这个游戏里还没有它的东西可调。'}</p>;
  return (
    <>
      {mineFull.map((F) => {
        const C = shown.find((x) => x.id === F.id);
        if (!C) return <p className="muted" key={F.id}>「{F.name}」的 {F.fields.length} 样都交给 AI：在左边说你想要的感觉。</p>;
        return (
          <div className="partcomp" key={C.id}>
            {mineFull.length > 1 && <h4>{C.name}{!C.module && <small>{C.entries.length} 条</small>}</h4>}
            {C.fields.some((f) => SHOWN.has(f.type)) || C.entries.some((e) => e.view) ? (
              <div className="cfgshow">
                <Component c={C} draft={draft} set={set} busy={busy} focus={focus} setFocus={setFocus} cards />
                <Preview c={C} draft={draft} focus={focus} />
              </div>
            ) : <Component c={C} draft={draft} set={set} busy={busy} />}
            {F.fields.length > C.fields.length && <p className="muted">另外 {F.fields.length - C.fields.length} 样交给 AI（{F.fields.filter((f) => !C.fields.some((x) => x.k === f.k)).map((f) => f.name).slice(0, 6).join('、')}{F.fields.length - C.fields.length > 6 ? '……' : ''}）。</p>}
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
function Differs({ full, draft, set, busy }) {
  const rows = full.flatMap((c) => c.entries.flatMap((e) => c.fields.filter((f) => f.type !== 'counts' && e.fields.includes(f.k) && e.defaults?.[f.k] !== undefined && !same(e.values[f.k], e.defaults[f.k]))
    .map((f) => ({ c, e, f }))));
  if (!rows.length) return null;
  return (
    <details className="differs" open={rows.length <= 6}>
      <summary><b>这一局和底座不一样的 {rows.length} 处</b><span>（你改的、AI 改的都在这；点 <RotateCcw className="inl" /> 回到底座的样子）</span></summary>
      <ul>
        {rows.map(({ c, e, f }) => {
          const d = draft.get(draftKey(c.id, e.id, f.k, null));
          return (
            <li key={`${c.id}/${e.id}/${f.k}`} className={d ? 'going' : ''}>
              <span>{e.name === c.name ? c.name : `${c.name}·${e.name}`}的{f.name}{!f.people && <i className="tagpill">AI 管</i>}</span>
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
