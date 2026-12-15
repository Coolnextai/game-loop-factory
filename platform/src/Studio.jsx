// The studio (plan SU.1): Playfold 6.0's shell — a top bar with the project and the pages, the producer's
// conversation on the left, the canvas on the right — with our own flow in it (docs/24): a wish, the design
// skeleton, the gameplay modules and the data, the checks and the solver, the whitebox, and you playing it.
// Playfold's machine play-testing pages (parallel runs, RSI, the fun review) are left out on purpose: whether
// a game is fun is the player's to say (docs/20 §7, 12-10).
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUp, Boxes, Check, SlidersHorizontal, Columns2, ChevronDown, ChevronRight, CircleAlert, History, KeyRound, Layers, LoaderCircle, MessageSquareText, Network, PanelLeftClose, Play, Undo2, Workflow, X } from 'lucide-react';
import { FlowSurface } from './FlowSurface.jsx';
import { blocksFor } from './Nodes.jsx';
import { Detail, PlayPage, RecordsPage, SkeletonPage } from './Pages.jsx';
import { ComparePage } from './Compare.jsx';
import { BasePage } from './Base.jsx';
import { DataPage } from './Data.jsx';
import { Btn, IconBtn, Logo } from './ui.jsx';
import { keyStore, useChat } from './useChat.js';

const PAGES = [
  { id: 'canvas', name: '创作台', icon: <Workflow /> },
  { id: 'skeleton', name: '策划骨架', icon: <Network /> },
  { id: 'data', name: '改数据', icon: <SlidersHorizontal /> },
  { id: 'base', name: '底座', icon: <Boxes /> },
  { id: 'play', name: '试玩', icon: <Play /> },
  { id: 'compare', name: '两版对比', icon: <Columns2 /> },
  { id: 'records', name: '记录', icon: <History /> },
];
const HINTS = { model: ['加个捉精灵', '夜里改成守城', '镇子改成雪山'] };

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
  const built = useMemo(() => data?.projects.find((x) => x.id === state.p) || data?.projects[0], [data, state.p]);
  // the game as the chat changed it (SU.2): its canvas worked out again by the same checks; else as built
  const chat = useChat(built);
  const p = useMemo(() => (built && chat.live ? { ...chat.live, img: built.img, talked: chat.history.map((h) => h.text) } : built), [built, chat.live, chat.history]);
  const go = useCallback((page, section = null) => { setState((s) => ({ ...s, page, view: (page === 'base') !== (s.page === 'base') ? '' : s.view })); setAt(section); setDrawer(false); }, []);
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
  const stage = page === 'play' || page === 'compare'; // the whitebox takes the whole width
  const showRail = !stage && page !== 'base' && (wide ? rail : drawer); // the base's tables take the width too
  return (
    <div className={`shell page-${page}${wide ? '' : ' narrow'}`}>
      <header className="top">
        <div className="brand">
          {(!wide || !rail) && !stage ? <IconBtn label="和制作人说话" onClick={() => (wide ? setRail(true) : setDrawer(true))}><MessageSquareText /></IconBtn> : null}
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
        {showRail && <Rail p={p} chat={chat} close={() => (wide ? setRail(false) : setDrawer(false))} go={go} pick={pick} input={input} drawer={!wide} />}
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
          {page === 'play' && <PlayPage p={p} rev={chat.rev} view={state.view} setView={setView} back={() => go('canvas')} />}
          {page === 'compare' && <ComparePage p={p} rev={chat.rev} wide={wide} back={() => go('canvas')} />}
          {page === 'data' && <DataPage p={p} chat={chat} at={at} go={go} />}
          {page === 'base' && <BasePage view={state.view} setView={setView} />}
          {page === 'records' && <RecordsPage />}
        </main>
      </div>
      {!wide && !stage && (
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
  if (p.talked?.length) out.push(`你说过 ${p.talked.length} 句（${p.talked.map((t) => `“${t}”`).join('、')}），一共改了：${p.changes.join('；')}。`);
  else if (p.changes) out.push(`这一句改成了：${p.changes.join('；')}。`);
  const main = p.modules.find((m) => m.main);
  out.push(main ? `主玩法是「${main.name}」，另外开着 ${p.modules.length - 1} 个：${p.modules.filter((m) => !m.main).map((m) => m.name).join('、')}。` : `开着 ${p.modules.length} 个玩法：${p.modules.map((m) => m.name).join('、')}。`);
  if (p.sources.n) out.push(`${p.sources.n} 件东西${p.sources.homeless.length ? `，${p.sources.homeless.join('、')} 拿不到` : '都有来处'}。`);
  if (p.solve?.none) out.push(p.solve.none + '。');
  else if (p.solve) out.push(p.solve.done ? `求解器把整局走了一遍，${p.solve.steps} 步打得完${p.changes ? '，加的东西都走得到' : ''}。` : `求解器卡住了：${[...p.solve.stuck, ...(p.solve.problems || [])][0]}。`);
  if (p.checkup?.issues.length) out.push(`体检 ${p.checkup.parts.length} 个部件里 ${p.checkup.issues.length} 个没过，先读作底座缺哪一项。`);
  return out;
}

function Rail({ p, chat, close, go, pick, input, drawer }) {
  const [text, setText] = useState('');
  const [askKey, setAskKey] = useState(false);
  const [keyText, setKeyText] = useState('');
  const talk = useRef(null);
  const hints = p.chat === 'model' ? HINTS.model : [];
  const can = p.chat === 'model';
  useEffect(() => { talk.current?.scrollTo({ top: talk.current.scrollHeight, behavior: 'smooth' }); }, [chat.talk.length, chat.step]);
  useEffect(() => { if (chat.talk.at(-1)?.key) setAskKey(true); }, [chat.talk]);
  const send = (t) => {
    const v = (t ?? text).trim();
    if (!v || chat.busy || !can) return;
    chat.send(v);
    setText('');
  };
  const saveKey = () => {
    const k = keyText.trim(); if (!k) return;
    keyStore.set(k); setKeyText(''); setAskKey(false);
    const waiting = chat.talk.at(-1)?.key; // a sentence was waiting for the key: carry on with it
    if (waiting) chat.send(waiting, { again: true });
  };
  const why = p.tag === '底座' ? '动作底座是测试场，没有一整局可以改；要改，去海盗岛或者某一种玩法里说。' : '这张图还不能用一句话改（只有海盗岛这样的营地游戏能改）；去海盗岛或者守城、捉精灵里说。';
  return (
    <aside className={`rail${drawer ? ' drawer' : ''}`}>
      <div className="railhead">
        <span className="who"><Workflow /></span>
        <b>制作人</b>
        <div className="grow" />
        <IconBtn label={drawer ? '关上' : '收起'} onClick={close}>{drawer ? <X /> : <PanelLeftClose />}</IconBtn>
      </div>
      <div className="talk" ref={talk}>
        <div className="me">{p.said ? p.said : p.tag === '底座' ? '看看底座能做什么' : p.tag === '样板关' ? p.wish : `单独玩「${p.name}」`}</div>
        <div className="them">
          <small>制作人 · 按真跑的检查说</small>
          {producerSays(p).map((x) => <p key={x}>{x}</p>)}
          <button type="button" className="link" onClick={() => go(p.skeleton ? 'skeleton' : 'canvas')}>{p.skeleton ? '看策划骨架' : '看制作过程'} <ChevronRight /></button>
        </div>
        <button type="button" className="round" onClick={() => go('play')}>
          <Check />
          <span><b>{p.name}{p.talked?.length ? ` · 改过 ${p.talked.length} 句` : ''}</b><small>{p.modules.length} 个玩法 · {p.solve?.done ? '证明打得完' : p.solve?.none ? '没有终点' : '待求解'}</small></span>
          <ChevronRight />
        </button>
        {chat.talk.map((x, i) => (x.me ? <div className="me" key={i}>{x.me}</div> : (
          <div className={`them${x.failed ? ' failed' : ''}`} key={i}>
            <small>制作人{x.failed ? ' · 没改' : x.done ? ' · 改好了' : ''}</small>
            {[].concat(x.them).map((l) => <p key={l}>{l}</p>)}
            {x.cannot?.length > 0 && <p className="cannot">还做不出来：{x.cannot.join('；')}</p>}
            {x.failed && <p className="muted">游戏没变。</p>}
            {x.done && <p className="muted">{x.done.none ? x.done.none : x.done.done ? `检查过了，求解器走完一整局：${x.done.steps} 步打得完，加的东西都走得到。` : '求解没过。'}右边的画布和试玩已经换成改过的。</p>}
            {x.done && <div className="links"><button type="button" className="link" onClick={() => go('play')}>去玩改过的 <ChevronRight /></button><button type="button" className="link" onClick={() => go('compare')}>和改之前并排玩 <ChevronRight /></button></div>}
          </div>
        )))}
        {chat.busy && <div className="them working"><small>制作人 · 正在改</small><p><LoaderCircle className="spin" />{chat.step}</p><p className="muted">求解器要把整局走一遍，大概半分钟到一分钟；这期间可以继续看画布。</p></div>}
      </div>
      <div className="compose">
        {chat.history.length > 0 && !chat.busy && (
          <div className="undo">
            <span>已经改了 {chat.history.length} 句，最后一句“{chat.history.at(-1).text}”</span>
            <button type="button" onClick={chat.undo}><Undo2 />撤销这一句</button>
          </div>
        )}
        {can && hints.length > 0 && <div className="hints">{hints.map((h) => <button type="button" key={h} disabled={chat.busy} onClick={() => send(h)}>{h}</button>)}</div>}
        {askKey ? (
          <form className="box-in key" onSubmit={(e) => { e.preventDefault(); saveKey(); }}>
            <label><KeyRound /><input type="password" autoComplete="off" value={keyText} placeholder="DeepSeek 的 key（sk-…）" onChange={(e) => setKeyText(e.target.value)} /></label>
            <div className="inrow">
              <span>只存在这台设备的浏览器里，只发给 api.deepseek.com；游戏里的聊天也用它</span>
              <Btn kind="primary" type="submit" disabled={!keyText.trim()}>存</Btn>
              <Btn type="button" onClick={() => setAskKey(false)}>不填</Btn>
            </div>
          </form>
        ) : (
          <div className="box-in">
            <textarea ref={input} rows={3} value={text} disabled={!can} placeholder={can ? (chat.busy ? '正在改上一句…' : '说一句想怎么改…') : why} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
            <div className="inrow">
              <span>{can ? <>DeepSeek · 用你自己的 key · <button type="button" className="keylink" onClick={() => setAskKey(true)}>{keyStore.get() ? '换 key' : '填 key'}</button></> : '这里不能改'}</span>
              <IconBtn label="发送" className="send" disabled={!text.trim() || chat.busy || !can} onClick={() => send()}><ArrowUp /></IconBtn>
            </div>
          </div>
        )}
        <p className="keys">Enter 发送　Shift + Enter 换行</p>
      </div>
      {p.tag !== '样板关' && <button type="button" className="toharbor" onClick={() => pick('harbor')}>回到海盗岛 <ChevronRight /></button>}
    </aside>
  );
}
