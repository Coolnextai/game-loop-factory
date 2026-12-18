// What each node of the canvas shows (Playfold's Board.tsx blocks, with our own flow in them): every number
// comes from studio/data.json, which scripts/studio-data.mjs makes by running the real checks and the solver.
import { published } from '../../src/act/release.js';
import { ArrowUpRight, Box, ChevronRight, Database, FileText, Gamepad2, Maximize2, Network, Play, Puzzle, ShieldCheck, Undo2 } from 'lucide-react';
import { Btn, IconBtn } from './ui.jsx';

const Title = ({ icon, name, sub, onOpen, openLabel = '打开', grab = true }) => (
  <div className="title" data-grab={grab ? '' : undefined}>
    {icon}
    <h3>{name}</h3>
    {sub && <span className="sub">{sub}</span>}
    <div className="grow" />
    {onOpen && <IconBtn label={openLabel} onClick={onOpen}><ArrowUpRight /></IconBtn>}
  </div>
);

const Idle = ({ children }) => <div className="idle">{children}</div>;

export function blocksFor(p, { go, playAt, view, setView, ask, show }) {
  const sk = p.skeleton; const cu = p.checkup; const so = p.solve; const da = p.data; const src = p.sources;
  // a gameplay with a stage of its own is tried there, on the main screen (SU.23: it was a project of its own)
  const tryOfMod = (id) => p.parts?.some((x) => x.id === id && x.stage && x.state !== 'none');
  const loopShort = (l) => l.name.split('：')[1] || l.name;
  // what of the game can be set: its components' own word (config.js, SU.12); a component opens on the 配置 page
  const cfg = p.chat && p.configs ? p.configs : null;
  // only what is opened to people (SU.13); the rest is set by saying it in the chat
  const canSet = (id) => !!cfg?.some((c) => c.id === id && c.people);
  return {
    wish: (
      <div className="box">
        <Title icon={<FileText />} name="愿望" sub={p.talked?.length ? `你改过 ${p.talked.length} 句` : p.said ? '一句话加的' : p.id === 'base' ? '底座' : '玩家想玩什么'} />
        <p className="brief">{p.wish}</p>
        {p.said && <div className="said">“{p.said}”</div>}
        {p.talked?.map((t, i) => <div className="said you" key={i}>你说：“{t}”</div>)}
        {!p.said && <button type="button" className="link small" onClick={ask}>{p.talked?.length ? '再说一句' : '说一句改它'} <ChevronRight /></button>}
      </div>
    ),
    skeleton: (
      <div className="box">
        <Title icon={<Network />} name="策划骨架" sub="制作人" onOpen={sk ? () => go('skeleton') : null} openLabel="看整副骨架" />
        {sk ? (
          <>
            <ul className="loops">
              {sk.loops.map((l) => <li key={l.id}><b>{l.short}</b><span>{loopShort(l)}</span></li>)}
            </ul>
            <div className="foot">
              <span>{sk.acts.length} 幕 · {sk.resources.length} 种资源 · {sk.growth.length} 条线</span>
              <button type="button" className="link" onClick={() => go('skeleton', 'checkup')}>体检 <ChevronRight /></button>
            </div>
          </>
        ) : <Idle>这张图还没写策划骨架</Idle>}
      </div>
    ),
    play: (
      <div className="box">
        <Title icon={<Puzzle />} name="玩法" sub={`${p.modules.length} 个开着`} />
        <ul className="mods">
          {[...p.modules].sort((a, b) => b.main - a.main).map((m) => {
            const t = !m.main ? tryOfMod(m.id) : null;
            return (
              <li key={m.id} className={m.main ? 'main' : ''}>
                <div>
                  <b>{m.name}</b>
                  <small>{m.loop ? `挂在「${m.loop}」这层` : '底座能力'}</small>
                </div>
                <span className="modacts">
                  {canSet(m.id) && <button type="button" className="link small" onClick={() => go('data', m.id)}>部件</button>}
                  {m.added ? <em className="tag add">一句话加的</em> : m.main ? <em className="tag">主玩法</em> : t ? <button type="button" className="link small" onClick={() => go('data', m.id)}>单独试</button> : null}
                </span>
              </li>
            );
          })}
        </ul>
        <div className="foot">
          <span>玩法是模块，能拼在一起</span>
          {p.focus && <button type="button" className="link" onClick={() => show('focus')}>四关 <ChevronRight /></button>}
        </div>
      </div>
    ),
    data: (
      <div className="box">
        <Title icon={<Database />} name="数据" sub="地方、敌人、人物、东西、悬赏都是数据" onOpen={p.chat ? () => go('data') : null} openLabel="部件" />
        <div className="tiles">
          {cfg ? cfg.filter((c) => !c.module).map((c) => (
            c.people ? (
              <button type="button" key={c.id} className="tile" onClick={() => go('data', c.id)}>
                <span className="n"><b>{c.n}</b>条</span>
                <span className="what">{c.name}</span>
                <small>{c.some.join('、') || '—'}</small>
              </button>
            ) : (
              <div key={c.id} className="tile quiet" title="细节交给 AI：在左边说一句话改">
                <span className="n"><b>{c.n}</b>条</span>
                <span className="what">{c.name}</span>
                <small>{c.some.join('、') || '—'}</small>
              </div>
            )
          )) : [
            ['地方', da.places, '个'],
            ['敌人', da.foes, '种'],
            ['人物', da.people, '个'],
            ['悬赏', da.bounties, '个'],
            ['东西', src.classes.flatMap((c) => c.items.map((i) => i.name)).concat(src.loose.map((i) => i.name)), '件'],
          ].map(([name, xs, unit]) => (
            <button type="button" key={name} className="tile" onClick={() => show('data', name)}>
              <span className="n"><b>{xs.length}</b>{unit}</span>
              <span className="what">{name}</span>
              <small>{xs.slice(0, 3).join('、') || '—'}</small>
            </button>
          ))}
        </div>
        <div className="foot">
          {p.chat && <button type="button" className="link" onClick={() => go('data')}>部件 <ChevronRight /></button>}
          <span>{da.levels.length} 张图 · {da.chests} 个箱子 · 商店 {da.goods} 种货</span>
          {src.classes.length ? <button type="button" className="link" onClick={() => go('skeleton', 'sources')}>东西从哪来 <ChevronRight /></button> : null}
        </div>
      </div>
    ),
    checks: (
      <div className="box">
        <Title icon={<ShieldCheck />} name="检查和求解" sub="程序把关，不靠 AI 试玩" />
        <div className="metrics">
          <Metric name="骨架格式" ok={!cu || !cu.bad.length} value={cu ? (cu.bad.length ? `${cu.bad.length} 处错` : '过') : '—'} sub={cu ? '引用、挂点都对' : '没有骨架'} />
          <Metric name="四关体检" ok={cu ? cu.pass === cu.parts.length : null} value={cu ? `${cu.pass} / ${cu.parts.length}` : '—'} sub={cu ? (cu.issues.length ? `${cu.issues.length} 个没过，读作底座缺口` : '都过') : '没有骨架'} onClick={cu ? () => go('skeleton', 'checkup') : null} />
          <Metric name="东西来处" ok={!src.homeless.length && !src.loose.length} value={`${src.n - src.homeless.length} / ${src.n}`} sub={src.homeless.length ? `${src.homeless.join('、')} 拿不到` : '每件都拿得到'} onClick={src.classes.length ? () => go('skeleton', 'sources') : null} />
          <Metric name="求解" ok={so ? (so.none ? null : so.done) : null} value={!so ? '—' : so.none ? '不用' : so.done ? `${so.steps} 步` : '卡住'} sub={!so ? '这次没跑' : so.none ? '测试场没有终点' : so.done ? '证明打得完' : (so.stuck[0] || so.problems?.[0] || '')} onClick={so && !so.none ? () => show('solve') : null} />
          {p.changes && <Metric name={p.talked?.length ? '一句话改的' : '一句话加的'} ok={so ? so.done && !so.problems?.length : null} value={so ? (so.problems?.length ? '没走到' : '走得到') : '—'} sub={`${p.changes.length} 处改动`} onClick={() => show('changes')} />}
        </div>
        <div className="foot">
          <span>{so?.how || '先查格式，再让求解器把整局走一遍'}</span>
          <button type="button" className="link" onClick={() => show('solve')}>求解过程 <ChevronRight /></button>
        </div>
      </div>
    ),
    build: (
      <div className="box">
        <Title icon={<Box />} name="白模" sub="three.js + Rapier" onOpen={() => go('play')} openLabel="进去玩" />
        <button type="button" className="shot" onClick={() => playAt(view)} aria-label="进去玩">
          {p.img ? <img src={published(p.img)} alt={`${p.name}的白模`} /> : <Idle>白模</Idle>}
          <span className="chip">白模</span>
          <span className="go"><Play /></span>
        </button>
        {p.views.length > 0 && (
          <label className="where">
            <span>从</span>
            <select value={view || ''} onChange={(e) => setView(e.target.value)}>
              <option value="">开局的地方</option>
              {p.views.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </select>
            <span>开始</span>
          </label>
        )}
        <div className="foot">
          <b className="gamename">{p.name}</b>
          <button type="button" className="link" onClick={() => go('base')}>底座清单 <ChevronRight /></button>
          <Btn kind="primary" icon={<Play />} onClick={() => playAt(view)}>试玩</Btn>
        </div>
      </div>
    ),
    trial: (
      <div className="box">
        <Title icon={<Gamepad2 />} name="你来试玩" sub="好不好玩你说了算" />
        <ol className="steps">
          <li><b>玩一会儿</b><span>点“试玩”，在画面里玩；存档单独一份，不动别的进度</span></li>
          <li><b>哪里不对，说一句</b><span>在左边说，比如“{p.chat === 'model' ? '加个捉精灵' : '货郎多卖一把铁刃'}”</span></li>
          <li><b>改完先过检查和求解</b><span>证明还打得完才换上；不对能撤销</span></li>
        </ol>
        <p className="note"><Undo2 />这里没有机器替你判断哪版好玩</p>
        <div className="foot">
          <a className="link" href={p.play} target="_blank" rel="noreferrer">在新窗口打开 <ArrowUpRight /></a>
          <IconBtn label="进去玩" onClick={() => go('play')}><Maximize2 /></IconBtn>
        </div>
      </div>
    ),
  };
}

function Metric({ name, value, sub, ok, onClick }) {
  const cls = ok === true ? 'ok' : ok === false ? 'bad' : '';
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag type={onClick ? 'button' : undefined} className={`metric ${cls}`} onClick={onClick || undefined}>
      <span className="name">{name}</span>
      <b>{value}</b>
      <small>{sub}</small>
    </Tag>
  );
}
