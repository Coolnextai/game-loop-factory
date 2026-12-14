// The pages beside the canvas: the whole design skeleton and its checkup, the whitebox to play, the records of
// earlier generations; and the small windows a node opens (the solver's steps, the data, what one sentence changed).
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, ChevronDown, Play, RotateCcw, X } from 'lucide-react';
import { Btn, IconBtn, Mark } from './ui.jsx';

// ------------------------------------------------------------------ the skeleton (docs/24 §2.1, docs/25)

export function SkeletonPage({ p, at }) {
  const ref = useRef(null);
  useEffect(() => { if (at) ref.current?.querySelector(`#${at}`)?.scrollIntoView({ block: 'start' }); }, [at, p.id]);
  const sk = p.skeleton; const cu = p.checkup; const src = p.sources;
  if (!sk) return (
    <div className="scroll"><div className="page"><h1>策划骨架</h1><div className="empty">「{p.name}」还没写策划骨架。现在只有海盗岛写了（<code>src/act/design/harbor.json</code>）；新游戏先写骨架，新想法挂到骨架上，再写规则和代码（docs/24）。</div></div></div>
  );
  return (
    <div className="scroll" ref={ref}>
      <div className="page">
        <header className="pagehead">
          <h1>策划骨架</h1>
          <p className="lead">{sk.name}。新想法先在这里找到位置：挂在哪层循环、给玩家什么选择、要付出什么、对手怎么回应、在哪条变强的线上。{sk.restored && <span className="warn">有几处是按 docs/22 还原的，等你改。</span>}</p>
        </header>
        <section className="card"><h2>玩家想当什么</h2><p className="big">{sk.fantasy}</p></section>
        <section>
          <h2>三层循环</h2>
          <div className="grid3">
            {sk.loops.map((l) => (
              <div className="card" key={l.id}>
                <h3><em>{l.short}</em>{l.name}</h3>
                <p>{l.what}</p>
                <ul className="choices">{l.choices.map((c) => <li key={c}>{c}</li>)}</ul>
              </div>
            ))}
          </div>
        </section>
        <section>
          <h2>{sk.acts.length} 幕</h2>
          <div className="grid3">
            {sk.acts.map((a) => <div className="card" key={a.name}><h3>{a.name}</h3><p>头目：{a.boss}</p><p className="muted">打完开：{a.opens}</p></div>)}
          </div>
        </section>
        <section className="split">
          <div className="card">
            <h2>资源</h2>
            <div className="chips">{sk.resources.map((r) => <span key={r.name} className="chiplet">{r.name}<small>{r.kind}</small></span>)}</div>
            <h2>咬合</h2>
            <ul className="plain">{sk.interlocks.map((x) => <li key={x}>{x}</li>)}</ul>
          </div>
          <div className="card">
            <h2>变强的线</h2>
            <table className="t"><thead><tr><th>线</th><th>你怎么变强</th><th>对手怎么跟着变</th></tr></thead>
              <tbody>{sk.growth.map((g) => <tr key={g.name}><td><b>{g.name}</b></td><td>{g.hero}</td><td>{g.foe || <span className="bad">不跟着变</span>}</td></tr>)}</tbody></table>
          </div>
        </section>
        <section id="checkup">
          <h2>体检：{cu.parts.length} 个部件，{cu.pass} 个四关都过</h2>
          <p className="lead">四关：{cu.checks.join('、')}。没过的先读作底座缺哪一项，不是样板要调的数。</p>
          {cu.groups.length > 0 && (
            <div className="gaps">
              {cu.groups.map((g) => <div key={g.id} className={`gap ${g.id}`}><b>{g.label}</b><span>{g.names.join('、')}</span><small>{g.fix}</small></div>)}
            </div>
          )}
          <div className="card flush">
            <table className="t parts">
              <thead><tr><th>部件</th><th>循环</th>{cu.checks.map((c) => <th key={c}>{c}</th>)}<th>给玩家的选择</th></tr></thead>
              <tbody>
                {cu.parts.map((x) => (
                  <tr key={x.id} className={x.ok ? '' : 'fail'}>
                    <td><b>{x.name}</b><small>{x.kind === 'mod' ? '玩法模块' : '底座'}</small></td>
                    <td>{x.loop || '—'}</td>
                    {cu.checks.map((c) => <td key={c}><Mark m={x.marks[c]} /></td>)}
                    <td className="muted">{x.choice || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {[...cu.flows, ...cu.foes].length > 0 && <ul className="plain warnlist">{[...cu.flows, ...cu.foes].map((x) => <li key={x}>{x}</li>)}</ul>}
        </section>
        {src.classes.length > 0 && (
          <section id="sources">
            <h2>东西从哪来：{src.n} 件，{src.n - src.homeless.length} 件拿得到</h2>
            <p className="lead">四条路各给一种选择：掉落（打还是绕）、箱子（冒不冒险去开）、商店（攒的钱挑哪样）、奖励（把事办成就固定拿到）。每类东西走哪几条路在骨架里定，检查从关卡数据里查真从哪来。</p>
            <div className="card flush">
              <table className="t">
                <thead><tr><th>类</th><th>走哪几条路</th><th>关卡里真从哪来</th></tr></thead>
                <tbody>{src.classes.map((c) => (
                  <tr key={c.name}><td><b>{c.name}</b></td><td>{c.ways.join('、')}{c.luck ? '' : '，不靠运气'}</td>
                    <td>{c.items.map((i) => <span key={i.name} className="chiplet">{i.name}<small>{i.ways.join('、')}{i.need ? ' · 推进要' : ''}</small></span>)}</td></tr>
                ))}</tbody>
              </table>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ play: the whitebox in the page

export function PlayPage({ p, rev = 0, view, setView, back }) {
  const [n, again] = useState(0);
  const src = view ? `${p.play}${p.play.includes('?') ? '&' : '?'}view=${encodeURIComponent(view)}` : p.play;
  const frame = useRef(null);
  useEffect(() => { frame.current?.focus(); }, [src, n]);
  return (
    <div className="stage">
      <div className="stagebar">
        <button type="button" className="back" onClick={back}><ArrowLeft />返回创作台</button>
        <b>{p.name}</b>
        {p.views.length > 0 && (
          <div className="places">
            {p.views.slice(0, 6).map((v) => <button type="button" key={v.id} aria-pressed={view === v.id} onClick={() => setView(v.id)}>{v.name}</button>)}
          </div>
        )}
        <div className="grow" />
        <IconBtn label="重新载入" onClick={() => again((x) => x + 1)}><RotateCcw /></IconBtn>
        <a className="btn ghost" href={src} target="_blank" rel="noreferrer"><ArrowUpRight /><span>新窗口</span></a>
      </div>
      <iframe key={`${src}#${n}#${rev}`} ref={frame} className="game" src={src} title={`${p.name}：白模`} allow="fullscreen; gamepad; autoplay" />
      <p className="stagehint">点一下画面再按键：WASD 走，空格跳，鼠标转镜头，J 攻击；手机上用屏上的按钮。游戏里的“菜单”能看按键。</p>
    </div>
  );
}

// ------------------------------------------------------------------ records: the generations of 12-12

const VIA = { open: '通道', key: '钥匙门', switch: '开关门', plate: '压板门', breakable: '碎墙', gap: '沟', ledge: '台', crateLedge: '垫箱上台', drop: '跳下', hook: '钩索' };
const LOCKED = new Set(['key', 'switch', 'plate', 'breakable', 'crateLedge', 'hook']);
const STAGE = { check: '格式检查没过', solve: '求解没过：走不到终点', bypassed: '有锁能绕过去', build: '搭不出来', ok: '检查、求解、搭建都通过', error: '出错' };

function DungeonMap({ d }) {
  const rooms = d?.rooms || [];
  if (!rooms.length) return null;
  const C = 56; const P = 14;
  const xs = rooms.flatMap((r) => [r.at[0], r.at[0] + (r.size?.[0] || 1)]); const zs = rooms.flatMap((r) => [r.at[1], r.at[1] + (r.size?.[1] || 1)]);
  const x0 = Math.min(...xs); const z0 = Math.min(...zs);
  const W = (Math.max(...xs) - x0) * C + 2 * P; const H = (Math.max(...zs) - z0) * C + 2 * P;
  const X = (gx) => P + (gx - x0) * C; const Z = (gz) => P + (gz - z0) * C;
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const mid = (r) => [X(r.at[0]) + (r.size?.[0] || 1) * C / 2, Z(r.at[1]) + (r.size?.[1] || 1) * C / 2];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="map">
      {rooms.map((r) => {
        const w = (r.size?.[0] || 1) * C; const hh = (r.size?.[1] || 1) * C;
        const fill = r.id === d.start ? '#ece8ff' : r.id === d.goal ? '#e6f5ec' : '#fff';
        const it = r.items || []; const boss = (r.foes || []).includes('boss'); const others = (r.foes || []).length - (boss ? 1 : 0);
        const marks = [it.some((i) => i.kind === 'key') && '钥', it.some((i) => i.kind === 'switch') && '关', it.some((i) => i.kind === 'hook') && '索', it.some((i) => i.kind === 'person') && '人', boss && '首领', others && `敌${others}`, r.reward === 'card' && '卡'].filter(Boolean).join(' ');
        return (
          <g key={r.id}>
            <rect x={X(r.at[0]) + 3} y={Z(r.at[1]) + 3} width={w - 6} height={hh - 6} rx="6" fill={fill} stroke="#b9bdd0" />
            <text x={X(r.at[0]) + w / 2} y={Z(r.at[1]) + hh / 2 + 4} textAnchor="middle" fontSize="12" fill="#22232e">{r.name || r.id}</text>
            {marks && <text x={X(r.at[0]) + w / 2} y={Z(r.at[1]) + hh / 2 + 19} textAnchor="middle" fontSize="10" fill="#626678">{marks}</text>}
          </g>
        );
      })}
      {(d.links || []).map((l, i) => {
        const a = byId.get(l.a); const b = byId.get(l.b);
        if (!a || !b) return null;
        const [ax, ay] = mid(a); const [bx, by] = mid(b); const m = [(ax + bx) / 2, (ay + by) / 2];
        return (
          <g key={i}>
            <circle cx={m[0]} cy={m[1]} r="9" fill={LOCKED.has(l.via) ? '#fdeee6' : '#f1f0f8'} stroke={LOCKED.has(l.via) ? '#c2410c' : '#a8a3c8'} />
            <text x={m[0]} y={m[1] + 4} textAnchor="middle" fontSize="10" fill="#22232e">{(VIA[l.via] || l.via)[0]}</text>
          </g>
        );
      })}
    </svg>
  );
}

// the dungeon handed to the runtime in the link (act/main.js reads #spec=): the link itself can be passed on
function specHref(spec) {
  let bin = ''; for (const c of new TextEncoder().encode(JSON.stringify(spec))) bin += String.fromCharCode(c);
  return `act/#spec=${btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
}

export function RecordsPage() {
  const [recs, set] = useState(null);
  const [open, toggle] = useState(null);
  useEffect(() => { fetch('gen/examples.json').then((r) => r.json()).then(set).catch(() => set([])); }, []);
  return (
    <div className="scroll">
      <div className="page">
        <header className="pagehead">
          <h1>记录</h1>
          <p className="lead">12-12 的旧一版：说一句愿望，DeepSeek 写出一份地牢说明，程序检查它、证明能通关、搭出来。每一轮摊开给你看，都还能玩。现在改游戏是在左边说一句（守城、捉精灵就是这么加的）。</p>
        </header>
        <div className="records">
          <div className="card rec">
            <h3>机关地牢 <em className="tag">底座的机关</em></h3>
            <p>门、钥匙、开关、压板、推箱、可破坏的墙。一座地牢写成一份说明，程序证明每道锁都绕不过去、能通关，再搭出来。</p>
            <a className="btn primary" href="act/?level=dungeons"><Play /><span>玩</span></a>
          </div>
          {recs == null ? <div className="empty">读取中…</div> : recs.map((rec) => {
            const d = rec.dungeon; const on = open === rec.id;
            return (
              <div className={`card rec${on ? ' open' : ''}`} key={rec.id}>
                <button type="button" className="rechead" onClick={() => toggle(on ? null : rec.id)}>
                  <div>
                    <h3>{d?.name ? `《${d.name}》` : '没做成'} <em className={`tag${rec.ok ? '' : ' bad'}`}>{rec.ok ? '能通关' : '没过'}</em></h3>
                    <p>{rec.wish}</p>
                    <small>{rec.ok ? `${d.rooms.length} 个房间 · ${d.cards?.length || 0} 张卡 · ${rec.rounds.length} 轮` : `${rec.rounds.length} 轮都没过`}</small>
                  </div>
                  <ChevronDown className={on ? 'flip' : ''} />
                </button>
                {on && (
                  <div className="proc">
                    <ol className="rounds">
                      {rec.rounds.map((r, i) => (
                        <li key={i} className={r.stage === 'ok' ? 'ok' : 'bad'}>
                          <b>{i === 0 ? '模型写地牢说明' : `第 ${i + 1} 轮：带着问题重写`}</b>
                          <small>{[r.secs != null && `${r.secs.toFixed(1)} 秒`, r.cost != null && `¥${r.cost.toFixed(3)}`].filter(Boolean).join(' · ')}</small>
                          <span>{r.error || STAGE[r.stage] || r.stage}</span>
                          {r.problems?.length > 0 && <ul>{r.problems.slice(0, 5).map((x) => <li key={x}>{x}</li>)}</ul>}
                        </li>
                      ))}
                      {rec.ok && <li className="ok"><b>求解：证明能通关</b><span>从起点 {rec.plan} 步走到终点，搜过 {rec.states} 个状态；每道锁都挡在路上</span></li>}
                    </ol>
                    <div>
                      <DungeonMap d={d} />
                      {d?.cards?.length > 0 && <ul className="plain">{d.cards.map((c) => <li key={c.name}><b>{c.name}</b>：{c.text}</li>)}</ul>}
                      {rec.ok && <a className="btn primary" href={specHref(d)}><Play /><span>开始玩</span></a>}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ the small windows a node opens

export function Detail({ what, p, close }) {
  const body = useMemo(() => {
    const [kind, arg] = what;
    if (kind === 'solve') {
      const s = p.solve;
      if (!s) return { title: '求解', el: <p>这次构建没跑求解器（--fast）。</p> };
      if (s.none) return { title: '求解', el: <p>{s.none}</p> };
      return {
        title: s.done ? `求解：${s.steps} 步打得完` : '求解：卡住了',
        el: (
          <>
            <p className="muted">{s.how}{s.secs ? `；这次算了 ${s.secs} 秒` : ''}。</p>
            {s.first.length > 0 && <><h4>开头几步</h4><ol className="plain">{s.first.map((x) => <li key={x}>{x}</li>)}</ol></>}
            {s.last.length > 0 && <><h4>最后几步</h4><ol className="plain">{s.last.map((x) => <li key={x}>{x}</li>)}</ol></>}
            {s.stuck.length > 0 && <><h4>卡在</h4><ul className="plain warnlist">{s.stuck.map((x) => <li key={x}>{x}</li>)}</ul></>}
            {s.problems?.length > 0 && <><h4>一句话加的没走到</h4><ul className="plain warnlist">{s.problems.map((x) => <li key={x}>{x}</li>)}</ul></>}
          </>
        ),
      };
    }
    if (kind === 'changes') return { title: `一句话：“${p.said}”`, el: <><p className="muted">这一句改成了这些（和聊天里改的同一套：remake.js），改完检查、求解器证明还打得完、加的东西走得到：</p><ul className="plain">{p.changes.map((x) => <li key={x}>{x}</li>)}</ul></> };
    if (kind === 'focus') {
      const f = p.focus;
      return { title: `「${f.name}」的四关`, el: <><div className="marks">{Object.entries(f.marks).map(([k, m]) => <span key={k}>{k} <Mark m={m} /></span>)}</div>{f.choice && <p><b>给玩家的选择：</b>{f.choice}</p>}{f.cost && <p><b>代价：</b>{f.cost}</p>}{f.answer && <p><b>对手怎么回应：</b>{f.answer}</p>}{!f.ok && <p className="muted">没过的先读作底座缺口（{f.gaps.join('、')}），看“策划骨架”里的体检。</p>}</> };
    }
    if (kind === 'data') {
      const da = p.data;
      const lists = { 地方: da.places, 敌人: da.foes, 人物: da.people, 悬赏: da.bounties, 东西: p.sources.classes.flatMap((c) => c.items.map((i) => `${i.name}（${c.name}）`)).concat(p.sources.loose.map((i) => i.name)) };
      return { title: `${arg}：${lists[arg].length}`, el: <><div className="chips">{lists[arg].map((x) => <span className="chiplet" key={x}>{x}</span>)}</div><p className="muted">都是关卡数据（src/act/levels）。{p.data.levels.length > 1 ? `这局有 ${p.data.levels.length} 张图：${p.data.levels.join('、')}。` : ''}</p></> };
    }
    return { title: '', el: null };
  }, [what, p]);
  useEffect(() => { const k = (e) => e.key === 'Escape' && close(); addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [close]);
  return (
    <div className="scrim" onClick={close}>
      <div className="dialog" role="dialog" aria-label={body.title} onClick={(e) => e.stopPropagation()}>
        <div className="dialoghead"><h3>{body.title}</h3><IconBtn label="关上" onClick={close}><X /></IconBtn></div>
        <div className="dialogbody">{body.el}</div>
        <div className="dialogfoot"><Btn onClick={close}>好</Btn></div>
      </div>
    </div>
  );
}
