// The studio (plan SU.1): Playfold 6.0's shell — a top bar with the project and the pages, the producer's
// conversation on the left, the canvas on the right — with our own flow in it (docs/24): a wish, the design
// skeleton, the gameplay modules and the data, the checks and the solver, the whitebox, and you playing it.
// Playfold's machine play-testing pages (parallel runs, RSI, the fun review) are left out on purpose: whether
// a game is fun is the player's to say (docs/20 §7, 12-10).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Check, ChevronDown, ChevronRight, CircleAlert, History, Layers, MessageSquareText, Network, PanelLeftClose, Play, Workflow, X } from 'lucide-react';
import { FlowSurface } from './FlowSurface.jsx';
import { blocksFor } from './Nodes.jsx';
import { Detail, PlayPage, RecordsPage, SkeletonPage } from './Pages.jsx';
import { Btn, IconBtn, Logo } from './ui.jsx';

const PAGES = [
  { id: 'canvas', name: '创作台', icon: <Workflow /> },
  { id: 'skeleton', name: '策划骨架', icon: <Network /> },
  { id: 'play', name: '试玩', icon: <Play /> },
  { id: 'records', name: '记录', icon: <History /> },
];
const HINTS = { model: ['加个捉精灵', '夜里改成守城', '镇子改成雪山'], words: ['货郎多卖一把铁刃', '射手血多一倍'] };

// where the studio is, in the address: ?p=<project>&page=<page>&view=<place> (a link to it can be passed on)
const readQuery = () => { const q = new URLSearchParams(location.search); return { p: q.get('p') || 'harbor', page: PAGES.some((x) => x.id === q.get('page')) ? q.get('page') : 'canvas', view: q.get('view') || '' }; };
const writeQuery = (s) => { const q = new URLSearchParams(); if (s.p !== 'harbor') q.set('p', s.p); if (s.page !== 'canvas') q.set('page', s.page); if (s.view) q.set('view', s.view); const u = `${location.pathname}${q.toString() ? `?${q}` : ''}`; if (u !== location.pathname + location.search) history.replaceState(null, '', u); };

const useWide = () => {
  const [wide, set] = useState(() => matchMedia('(min-width: 860px)').matches);
  useEffect(() => { const m = matchMedia('(min-width: 860px)'); const f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f); }, []);
  return wide;
};

export function Studio() {
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(null);
  const [state, setState] = useState(readQuery);
  const [at, setAt] = useState(null); // a section of the skeleton page to scroll to
  const [detail, setDetail] = useState(null);
  const [rail, setRail] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const wide = useWide();
  const input = useRef(null);
  useEffect(() => { fetch('studio/data.json').then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then(setData).catch((e) => setFailed(String(e))); }, []);
  useEffect(() => writeQuery(state), [state]);
  const p = useMemo(() => data?.projects.find((x) => x.id === state.p) || data?.projects[0], [data, state.p]);
  const go = useCallback((page, section = null) => { setState((s) => ({ ...s, page })); setAt(section); setDrawer(false); }, []);
  const pick = useCallback((id) => { setState((s) => ({ ...s, p: id, view: '' })); setDetail(null); }, []);
  const setView = (view) => setState((s) => ({ ...s, view }));
  const playAt = (view) => setState((s) => ({ ...s, page: 'play', view: view || '' }));
  const ask = () => { if (!wide) setDrawer(true); else setRail(true); setTimeout(() => input.current?.focus(), 50); };

  if (failed) return <div className="fatal">创作台的数据没读到（{failed}）。先跑 <code>node scripts/platform-build.mjs site --serve</code>。</div>;
  if (!data || !p) return <div className="loading"><Logo />读取中…</div>;
  const tries = data.projects.filter((x) => x.tag !== '样板关' && x.tag !== '底座');
  const blocks = blocksFor(p, { go, playAt, view: state.view, setView, ask, tries, pick, show: (...w) => setDetail(w) });
  const allOk = (!p.checkup || !p.checkup.bad.length) && !p.sources.homeless.length && (!p.solve || p.solve.none || p.solve.done);
  const status = (
    <div className="status">
      <button type="button" onClick={() => setDetail(['solve'])}>
        {allOk ? <Check className="okc" /> : <CircleAlert className="badc" />}
        <span>{allOk ? '检查和求解都过' : '有没过的检查'}</span>
        <ChevronRight />
      </button>
      <em>版本 {data.commit}</em>
    </div>
  );
  const page = state.page;
  const showRail = page !== 'play' && (wide ? rail : drawer);
  return (
    <div className={`shell page-${page}${wide ? '' : ' narrow'}`}>
      <header className="top">
        <div className="brand">
          {(!wide || !rail) && page !== 'play' ? <IconBtn label="和制作人说话" onClick={() => (wide ? setRail(true) : setDrawer(true))}><MessageSquareText /></IconBtn> : null}
          <a className="logo" href="./" aria-label="玩法工坊"><Logo /><b>玩法工坊</b></a>
          <span className="sep" />
          <ProjectMenu projects={data.projects} p={p} pick={pick} />
        </div>
        {wide && (
          <nav className="pages">
            {PAGES.map((x) => <button type="button" key={x.id} aria-pressed={page === x.id} onClick={() => go(x.id)}>{x.icon}{x.name}</button>)}
          </nav>
        )}
        <div className="tools">
          {wide && <span className="ver">底座 + 玩法 + 数据</span>}
          <a className="btn dark" href={p.play} target="_blank" rel="noreferrer"><Play /><span>{wide ? '新窗口玩' : '玩'}</span></a>
        </div>
      </header>
      <div className="body">
        {showRail && <Rail p={p} close={() => (wide ? setRail(false) : setDrawer(false))} go={go} pick={pick} input={input} drawer={!wide} />}
        {!wide && drawer && <div className="drawerscrim" onClick={() => setDrawer(false)} />}
        <main className="main">
          {page === 'canvas' && (
            <>
              <div className="toolbar">
                <div className="count"><Layers /><b>制作过程</b><span>{p.name} · 7 个节点</span></div>
                <div className="lane"><em>愿望</em><ChevronRight /><em>骨架</em><ChevronRight /><em>玩法和数据</em><ChevronRight /><em>检查和求解</em><ChevronRight /><em>白模</em><ChevronRight /><em>你来试玩</em></div>
              </div>
              <FlowSurface blocks={blocks} status={status} />
            </>
          )}
          {page === 'skeleton' && <SkeletonPage p={p} at={at} />}
          {page === 'play' && <PlayPage p={p} view={state.view} setView={setView} back={() => go('canvas')} />}
          {page === 'records' && <RecordsPage />}
        </main>
      </div>
      {!wide && page !== 'play' && (
        <nav className="tabs">
          {PAGES.map((x) => <button type="button" key={x.id} aria-pressed={page === x.id} onClick={() => go(x.id)}>{x.icon}<span>{x.name}</span></button>)}
        </nav>
      )}
      {detail && <Detail what={detail} p={p} close={() => setDetail(null)} />}
    </div>
  );
}

function ProjectMenu({ projects, p, pick }) {
  const [open, set] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    const off = (e) => { if (!ref.current?.contains(e.target)) set(false); };
    addEventListener('pointerdown', off);
    return () => removeEventListener('pointerdown', off);
  }, [open]);
  const groups = [['样板关', projects.filter((x) => x.tag === '样板关')], ['每种玩法单独玩', projects.filter((x) => x.tag !== '样板关' && x.tag !== '底座')], ['底座', projects.filter((x) => x.tag === '底座')]];
  return (
    <div className="projmenu" ref={ref}>
      <button type="button" className="proj" aria-expanded={open} onClick={() => set(!open)}><b>{p.name}</b><ChevronDown /></button>
      {open && (
        <div className="menu" role="menu">
          {groups.map(([name, xs]) => xs.length > 0 && (
            <div key={name}>
              <h4>{name}</h4>
              {xs.map((x) => (
                <button type="button" role="menuitem" key={x.id} aria-current={x.id === p.id} onClick={() => { pick(x.id); set(false); }}>
                  <span>{x.name}</span>
                  {x.tag !== '样板关' && x.tag !== '底座' && <em className={`tag${x.tag === '一句话加的' ? ' add' : ''}`}>{x.tag}</em>}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** What the producer says about this game: made from the data, not written by hand. */
function producerSays(p) {
  const out = [];
  if (p.skeleton) {
    const sk = p.skeleton;
    out.push(`我把它挂在三层循环上：${sk.loops.map((l) => `${l.short}（${l.name.split('：')[1] || l.name}）`).join('、')}。`);
  }
  if (p.changes) out.push(`这一句改成了：${p.changes.join('；')}。`);
  const main = p.modules.find((m) => m.main);
  out.push(main ? `主玩法是「${main.name}」，另外开着 ${p.modules.length - 1} 个：${p.modules.filter((m) => !m.main).map((m) => m.name).join('、')}。` : `开着 ${p.modules.length} 个玩法：${p.modules.map((m) => m.name).join('、')}。`);
  if (p.sources.n) out.push(`${p.sources.n} 件东西${p.sources.homeless.length ? `，${p.sources.homeless.join('、')} 拿不到` : '都有来处'}。`);
  if (p.solve?.none) out.push(p.solve.none + '。');
  else if (p.solve) out.push(p.solve.done ? `求解器把整局走了一遍，${p.solve.steps} 步打得完${p.changes ? '，加的东西都走得到' : ''}。` : `求解器卡住了：${[...p.solve.stuck, ...(p.solve.problems || [])][0]}。`);
  if (p.checkup?.issues.length) out.push(`体检 ${p.checkup.parts.length} 个部件里 ${p.checkup.issues.length} 个没过，先读作底座缺哪一项。`);
  return out;
}

function Rail({ p, close, go, pick, input, drawer }) {
  const [text, setText] = useState('');
  const [said, setSaid] = useState([]);
  useEffect(() => setSaid([]), [p.id]);
  const hints = HINTS[p.chat] || [];
  const send = (t) => {
    const v = (t ?? text).trim();
    if (!v) return;
    setSaid((s) => [...s, { me: v }, { them: '在这里直接改要等下一项（SU.2）接上。现在点“试玩”，在游戏里打开聊天说这一句，改法和检查是同一套。', play: true }]);
    setText('');
  };
  return (
    <aside className={`rail${drawer ? ' drawer' : ''}`}>
      <div className="railhead">
        <span className="who"><Workflow /></span>
        <b>制作人</b>
        <div className="grow" />
        <IconBtn label={drawer ? '关上' : '收起'} onClick={close}>{drawer ? <X /> : <PanelLeftClose />}</IconBtn>
      </div>
      <div className="talk">
        <div className="me">{p.said ? p.said : p.tag === '底座' ? '看看底座能做什么' : p.tag === '样板关' ? p.wish : `单独玩「${p.name}」`}</div>
        <div className="them">
          <small>制作人 · 按真跑的检查说</small>
          {producerSays(p).map((x) => <p key={x}>{x}</p>)}
          <button type="button" className="link" onClick={() => go(p.skeleton ? 'skeleton' : 'canvas')}>{p.skeleton ? '看策划骨架' : '看制作过程'} <ChevronRight /></button>
        </div>
        <button type="button" className="round" onClick={() => go('play')}>
          <Check />
          <span><b>{p.name}</b><small>{p.modules.length} 个玩法 · {p.solve?.done ? '证明打得完' : p.solve?.none ? '没有终点' : '待求解'}</small></span>
          <ChevronRight />
        </button>
        {said.map((x, i) => (x.me ? <div className="me" key={i}>{x.me}</div> : (
          <div className="them" key={i}><small>制作人</small><p>{x.them}</p>{x.play && <button type="button" className="link" onClick={() => go('play')}>去试玩 <ChevronRight /></button>}</div>
        )))}
      </div>
      <div className="compose">
        {hints.length > 0 && <div className="hints">{hints.map((h) => <button type="button" key={h} onClick={() => send(h)}>{h}</button>)}</div>}
        <div className="box-in">
          <textarea ref={input} rows={3} value={text} placeholder="说一句想怎么改…" onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
          <div className="inrow">
            <span>{p.chat === 'model' ? 'DeepSeek · 用你自己的 key' : p.chat ? '按词改' : '这张图不能改'}</span>
            <IconBtn label="发送" className="send" disabled={!text.trim()} onClick={() => send()}><ArrowUp /></IconBtn>
          </div>
        </div>
        <p className="keys">Enter 发送　Shift + Enter 换行</p>
      </div>
      {p.tag !== '样板关' && <button type="button" className="toharbor" onClick={() => pick('harbor')}>回到海盗岛 <ChevronRight /></button>}
    </aside>
  );
}
