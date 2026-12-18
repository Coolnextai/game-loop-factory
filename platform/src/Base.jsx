// The 底座 page (plan SU.5): every list the base is made of, read from the lists themselves (base.js, built
// into studio/base.json): what is in it, what stands in for something missing, what its check says, and which
// places use it. One table draws every list, so a list added to base.js shows here with no new code. A row whose
// component declares what of it can be set (config.js, SU.12) shows that and the base's values. Read only
// for now: changing a game's data is SU.6, swapping clips and looks SU.7, the UI skin SU.8, saving to the
// repository SU.9.
import { published } from '../../src/act/release.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Boxes, CircleAlert, Check, Search, X } from 'lucide-react';
import { Btn, IconBtn } from './ui.jsx';
import { tagKind } from './base.js';

export function BasePage({ view, setView }) {
  const [cat, setCat] = useState(null);
  const [failed, setFailed] = useState(null);
  const [q, setQ] = useState('');
  const [only, setOnly] = useState('');
  const [row, setRow] = useState(null);
  const nav = useRef(null);
  useEffect(() => { fetch(published('studio/base.json')).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(setCat).catch((e) => setFailed(String(e))); }, []);
  const L = cat?.lists.find((x) => x.id === view) || cat?.lists[0];
  useEffect(() => { setQ(''); setOnly(''); setRow(null); nav.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }, [L?.id]);
  const tags = useMemo(() => [...new Set((L?.rows || []).map((r) => r.tag).filter(Boolean))], [L]);
  const rows = useMemo(() => {
    if (!L) return [];
    const w = q.trim().toLowerCase();
    return L.rows.filter((r) => (!only || r.tag === only) && (!w || [r.name, r.id, ...Object.values(r.cells), ...r.uses].join(' ').toLowerCase().includes(w)));
  }, [L, q, only]);
  // a row whose component says what of it can be set (config.js, SU.12): matched by the list it says it is and the entry's id
  const cfgFor = (r) => { for (const c of cat?.config || []) { if (c.base !== L?.id) continue; const e = c.entries.find((x) => x.id === r.id); if (e) return { c, e }; } return null; };
  const usesCol = !!L?.rows.some((r) => r.uses.length); // lists whose own columns say where (the clips) leave it out
  if (failed) return <div className="scroll"><div className="page"><div className="empty">底座的清单没读到（{failed}）。先跑 <code>node scripts/platform-build.mjs site</code>。</div></div></div>;
  if (!cat) return <div className="scroll"><div className="page"><div className="empty">读取中…</div></div></div>;
  const total = cat.lists.reduce((a, x) => a + x.counts.rows, 0);
  const stand = cat.lists.reduce((a, x) => a + x.counts.standin, 0);
  const issues = cat.lists.reduce((a, x) => a + x.counts.issues, 0);
  return (
    <div className="scroll">
      <div className="page wide basepage">
        <header className="pagehead">
          <h1>底座</h1>
          <p className="lead">每个游戏都站在上面的东西，一张张清单：按键、人物和动作、武器和样子、敌人、摆设和素材、玩法模块、界面。内容、顶替、检查结果、谁在用，都是从代码里真读出来的。点一条看它能配什么，那是组件自己说的；在某一局里改，去那个游戏的“配置”页；换素材、改底座本身提交进仓库在后面几项（SU.7～SU.9）。</p>
          <div className="basesum">
            <span><b>{cat.lists.length}</b> 张清单</span><span><b>{total}</b> 条</span>
            <span className={stand ? 'warn' : ''}><b>{stand}</b> 条顶替或还没做成清单</span>
            <span className={issues ? 'bad' : 'ok'}>{issues ? <><b>{issues}</b> 个检查问题</> : <><Check />检查都过</>}</span>
          </div>
        </header>
        <div className="basegrid">
          <nav className="baselists" aria-label="清单" ref={nav}>
            {cat.lists.map((x) => (
              <button type="button" key={x.id} aria-pressed={x.id === L.id} onClick={() => setView(x.id)}>
                <b>{x.name}</b>
                <em>{x.counts.rows}</em>
                {x.counts.issues > 0 && <i className="tagpill bad">{x.counts.issues} 个问题</i>}
                {x.counts.standin > 0 && <i className="tagpill warn">{x.counts.standin} 待补</i>}
                {x.counts.unused > 0 && <i className="tagpill muted">{x.counts.unused} 没用上</i>}
              </button>
            ))}
          </nav>
          <section className="baselist">
            <div className="basehead">
              <h2><Boxes />{L.name}<small>{L.counts.rows} 条</small></h2>
              <span className="scope">{L.scope}</span>
            </div>
            <p className="about">{L.about}</p>
            <p className="file">在 <code>{L.file}</code></p>
            {L.issues.length > 0
              ? <ul className="plain warnlist">{L.issues.map((x) => <li key={x}><CircleAlert />{x}</li>)}</ul>
              : <p className="okline"><Check />这张清单的检查都过</p>}
            {L.gaps.length > 0 && <ul className="plain basegaps">{L.gaps.map((x) => <li key={x}>{x}</li>)}</ul>}
            <div className="basefilter">
              <label className="search"><Search /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="找一条：名字、片段、用在哪…" /></label>
              {tags.length > 0 && (
                <div className="chipsrow">
                  <button type="button" aria-pressed={!only} onClick={() => setOnly('')}>全部</button>
                  {tags.map((t) => <button type="button" key={t} aria-pressed={only === t} onClick={() => setOnly(only === t ? '' : t)}>{t}</button>)}
                </div>
              )}
            </div>
            <div className="tablewrap">
              <table className="basetable">
                <thead><tr>{L.cols.map((c) => <th key={c.k}>{c.name}</th>)}{usesCol && <th>用到的地方</th>}</tr></thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} onClick={() => setRow(r)} tabIndex={0} onKeyDown={(e) => e.key === 'Enter' && setRow(r)}>
                      {L.cols.map((c, i) => <td key={c.k} className={String(r.cells[c.k] ?? '').length > 16 ? 'wrap' : ''}>{i === 0 && r.tag && <i className={`tagpill ${tagKind(r.tag)}`}>{r.tag}</i>}{r.cells[c.k]}</td>)}
                      {usesCol && <td className="uses wrap">{r.uses.length ? r.uses.join('、') : '—'}</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {!rows.length && <div className="empty">没有对得上的。</div>}
            </div>
          </section>
        </div>
      </div>
      {row && <RowDetail L={L} row={row} close={() => setRow(null)} config={cfgFor(row)} />}
    </div>
  );
}

function RowDetail({ L, row, close, config }) {
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [close]);
  const bench = L.bench?.[row.id];
  return (
    <div className="scrim" onClick={close}>
      <div className="dialog baserow" role="dialog" aria-label={row.name} onClick={(e) => e.stopPropagation()}>
        <div className="dialoghead"><h3>{L.name} · {row.name}</h3><IconBtn label="关上" onClick={close}><X /></IconBtn></div>
        <div className="dialogbody">
          {row.tag && <p><i className={`tagpill ${tagKind(row.tag)}`}>{row.tag}</i></p>}
          <dl className="kv">{L.cols.map((c) => <div key={c.k}><dt>{c.name}</dt><dd>{row.cells[c.k] || '—'}</dd></div>)}<div><dt>用到的地方</dt><dd>{row.uses.join('、') || '—'}</dd></div></dl>
          {config && <CanSet c={config.c} e={config.e} />}
          <details><summary>清单里的原样数据</summary><pre>{JSON.stringify(row.raw, null, 2)}</pre></details>
          <p className="muted">在 <code>{L.file}</code>。{config ? '这一局里改：去游戏的“配置”页；改底座本身（所有游戏都变）要提交进仓库，在 SU.9。' : '它还没说自己能配什么。'}</p>
        </div>
        <div className="dialogfoot">
          {bench && <a className="btn" href={bench} target="_blank" rel="noreferrer"><ArrowUpRight /><span>去动作台看</span></a>}
          <Btn onClick={close}>好</Btn>
        </div>
      </div>
    </div>
  );
}

/** What of a base entry can be set, as its component declares it (config.js, SU.12): each field, the base's value, the range. */
function CanSet({ c, e }) {
  const range = (f) => (f.type === 'number' ? `${f.min ?? ''} ～ ${f.max ?? ''}${f.unit || ''}，一次 ${f.step}` : f.type === 'text' ? `最多 ${f.max || 16} 个字` : f.type === 'color' ? '颜色' : f.type === 'counts' ? '每样几个' : f.type === 'clip' ? '动作库里任一段' : f.type === 'choice' ? f.options.map((o) => o.name).join('、') : f.type === 'boxes' ? `最多 ${f.most || 12} 块方块` : f.type);
  return (
    <div className="cfgbase">
      <h4>能配什么（{c.name}自己说的）</h4>
      <table className="basetable">
        <thead><tr><th>哪项</th><th>底座的值</th><th>能改到</th></tr></thead>
        <tbody>
          {c.fields.filter((f) => e.fields.includes(f.k)).map((f) => (
            <tr key={f.k}><td>{f.name}</td><td>{e.defaults[f.k] === '' || e.defaults[f.k] == null ? '原样' : Array.isArray(e.defaults[f.k]) ? `${e.defaults[f.k].length} 块` : f.type === 'choice' ? f.options.find((o) => o.id === e.defaults[f.k])?.name || e.defaults[f.k] : `${e.defaults[f.k]}${f.type === 'number' ? f.unit || '' : ''}`}</td><td>{range(f)}</td></tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
