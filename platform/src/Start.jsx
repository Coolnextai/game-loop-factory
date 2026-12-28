// The studio first screen. SU.26 adds a first playable tower defence alongside cards and examples.
//   抽玩法卡     three gameplay cards drawn; keep some, change the rest, look at all; pick one or two. Each card is
//                read from its module's declarations (src/act/deck.js, studio-data deckOf): what you get to choose,
//                what it costs, how the world answers, which cards it fits with. 试玩 plays it on the right, where it
//                happens (a try made for it, else a game that has it: studio-data deckOf). Two picked are checked: fitting ones say how, the others why not.
//   示例游戏     a game the platform has; it opens on its parts.
// Generating a new game from the cards picked is the next item (SU.22); until then the hand points at the
// example games that have those gameplays.
import { published } from '../../src/act/release.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Check, CircleAlert, Layers, Pin, PinOff, Play, Plus, RotateCcw, Shuffle, X } from 'lucide-react';
import { checkHand, draw, HAND_MAX } from '../../src/act/deck.js';
import { FirstGame } from './FirstGame.jsx';

const N = 3;

export function StartPage({ data, wide, open, created, first }) {
  const deck = data.deck;
  const [tab, setTab] = useState(first ? 'wish' : 'cards');
  const [shown, setShown] = useState(() => draw(deck.cards, { n: N }));
  const [kept, setKept] = useState([]);
  const [hand, setHand] = useState([]);
  const [all, setAll] = useState(false);
  const [look, setLook] = useState(() => (wide ? shown[0] : null)); // the card being played on the right
  const card = (id) => deck.cards.find((c) => c.id === id);
  const check = useMemo(() => checkHand(hand, deck.cards, deck.trades), [hand, deck]);
  const swap = () => {
    const next = draw(deck.cards, { n: N, keep: kept, shown });
    setShown(next);
    if (wide && !next.includes(look)) setLook(next[0]);
  };
  const keep = (id) => setKept((k) => (k.includes(id) ? k.filter((x) => x !== id) : [...k, id]));
  const take = (id) => setHand((h) => (h.includes(id) ? h.filter((x) => x !== id) : [...h, id]));
  const games = data.projects.filter((p) => p.kind === 'game');
  const list = all ? deck.cards.map((c) => c.id) : shown;
  const lookAt = look && card(look);
  // On a phone the game sits above the cards (not pinned: the cards need the room); 试玩 scrolls up to it.
  const view = useRef(null);
  useEffect(() => { if (!wide && look) view.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, [look, wide]);
  const preview = lookAt && (
    <section ref={view} className={`viewport startview${wide ? '' : ' inline'}`} aria-label="试玩">
      <div className="vphead">
        <b>{lookAt.name}</b>
        <span className="muted">{lookAt.play ? `在「${lookAt.play.of}」里玩` : '还没有能试的地方'}</span>
        <div className="grow" />
        {lookAt.play && <a className="iconbtn" href={lookAt.play.url} target="_blank" rel="noreferrer" aria-label="新窗口打开" title="新窗口打开"><ArrowUpRight /></a>}
        {!wide && <button type="button" className="iconbtn" aria-label="收起" onClick={() => setLook(null)}><X /></button>}
      </div>
      {lookAt.play ? <iframe key={lookAt.play.url} className="game" src={lookAt.play.url} title={`试玩：${lookAt.name}`} allow="fullscreen; gamepad; autoplay" /> : <div className="empty dark">这张卡还没有哪个游戏用过，等生成第一版（下一项）就能试</div>}
      <div className="vpfoot"><span className="muted">点一下画面再按键；按键写在画面上</span></div>
    </section>
  );
  const handBox = (
    <div className={`hand${check.ok ? ' ok' : ''}`}>
      <div className="handrow">
        <b>这个游戏玩：</b>
        {hand.length ? hand.map((id) => <button type="button" key={id} className="chip on" onClick={() => take(id)} aria-label={`去掉${card(id).name}`}>{card(id).name}<X /></button>) : <span className="muted">从卡上点「选进游戏」，一两张</span>}
      </div>
      {check.links.map((l) => <p key={`${l.a}${l.b}`} className="good"><Check />{l.why}</p>)}
      {hand.length > 0 && check.problems.map((x) => <p key={x} className="badline"><CircleAlert />{x}</p>)}
      {hand.length > 0 && check.notes.map((x) => <p key={x} className="noteline">{x}</p>)}
      {check.ok && <Landing hand={hand} card={card} games={games} open={open} />}
    </div>
  );
  return (
    <div className={`start${wide ? '' : ' narrow'}${tab === 'wish' ? ' first' : ''}`}>
      <div className="startmain">
        <div className="starthead">
          <h1>做一个游戏，先定它玩什么</h1>
          <nav className="seg" role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'cards'} onClick={() => setTab('cards')}><Layers />抽玩法卡</button>
            <button type="button" role="tab" aria-selected={tab === 'games'} onClick={() => setTab('games')}><Play />从示例游戏开始</button>
            <button type="button" role="tab" aria-selected={tab === 'wish'} onClick={() => setTab('wish')}>说个想法</button>
          </nav>
        </div>
        {!wide && tab === 'cards' && preview}
        {tab === 'wish' ? <FirstGame games={games} open={created} first={first} inventions={data.inventions} developed={data.developed} /> : tab === 'cards' ? (
          <>
            <p className="lead">{all ? `全部 ${deck.cards.length} 张玩法卡。` : `抽了 ${N} 张：想要的点「留下」，其余的换掉；`}选一两张进这个游戏，卡上写着它和哪些咬得上。</p>
            <div className="cards">
              {list.map((id) => {
                const c = card(id); const inHand = hand.includes(id); const isKept = kept.includes(id);
                return (
                  <article key={id} className={`gcard${inHand ? ' in' : ''}${look === id ? ' look' : ''}`}>
                    <header>
                      <span className={`loop ${c.loop}`}>{c.loopName}</span>
                      {!all && <button type="button" className={`pin${isKept ? ' on' : ''}`} onClick={() => keep(id)} aria-pressed={isKept}>{isKept ? <Pin /> : <PinOff />}{isKept ? '留着' : '留下'}</button>}
                    </header>
                    <h2>{c.name}</h2>
                    <p className="about">{c.about}</p>
                    <dl>
                      <dt>你多了什么选择</dt><dd>{c.choice}</dd>
                      <dt>要付出什么</dt><dd>{c.cost}</dd>
                      {c.answer && <><dt>对手怎么回应</dt><dd>{c.answer}</dd></>}
                    </dl>
                    <div className="fits">
                      <span>咬得上</span>
                      {c.fits.length ? c.fits.map((f) => <em key={f} className={hand.includes(f) ? 'on' : ''}>{card(f).name}</em>) : <em className="none">没有（单独成一个游戏）</em>}
                    </div>
                    <footer>
                      <button type="button" className="btn" onClick={() => setLook(id)} disabled={!c.play} aria-pressed={look === id}><Play />{c.play ? '试玩' : '还不能试'}</button>
                      <button type="button" className={`btn${inHand ? ' primary' : ''}`} onClick={() => take(id)} disabled={!inHand && hand.length >= HAND_MAX}>{inHand ? <Check /> : <Plus />}{inHand ? '已选' : '选进游戏'}</button>
                    </footer>
                  </article>
                );
              })}
            </div>
            <div className="deckbar">
              {!all && <button type="button" className="btn" onClick={swap} disabled={kept.length >= N}><Shuffle />换掉没留的</button>}
              <button type="button" className="link" onClick={() => setAll(!all)}>{all ? `回到抽的 ${N} 张` : `看全部 ${deck.cards.length} 张`}</button>
              {hand.length > 0 && <button type="button" className="link" onClick={() => setHand([])}><RotateCcw />重选</button>}
            </div>
            {handBox}
            {!wide && hand.length > 0 && <HandBar hand={hand} card={card} ok={check.ok} />}
          </>
        ) : (
          <>
            <p className="lead">从一个做好的游戏开始，点右边的部件单独试、说一句话就改。试玩时打开菜单里的「画风对照」，可以随时换回白模。</p>
            <div className="games">
              {games.map((g) => {
                const plays = (g.parts || []).filter((x) => x.group === 'play' && x.state !== 'none' && x.state !== 'off').map((x) => x.name);
                return (
                  <button type="button" key={g.id} className="gamecard" onClick={() => open(g.id)}>
                    {g.img ? <img src={published(g.img)} alt="" loading="lazy" /> : <span className="noimg" />}
                    <span className="body">
                      <b>{g.name}<em className="tag">{g.tag}</em></b>
                      <small>{g.wish}</small>
                      <span className="plays">{plays.map((x) => <i key={x}>{x}</i>)}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </div>
      {wide && tab !== 'wish' && (preview || <section className="viewport startview"><div className="empty dark">点一张卡的「试玩」，这里就放它</div></section>)}
    </div>
  );
}

/** Phone: the hand box is in the page flow (it is tall); a slim bar stays pinned at the bottom saying what is picked
 *  and whether it fits, and takes you down to the box. */
function HandBar({ hand, card, ok }) {
  const [seen, setSeen] = useState(false); // the box itself is on screen: the bar would only repeat it
  useEffect(() => {
    const box = document.querySelector('.start .hand');
    if (!box || typeof IntersectionObserver === 'undefined') return undefined;
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { threshold: 0.3 });
    io.observe(box);
    return () => io.disconnect();
  }, []);
  const go = () => document.querySelector('.start .hand')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (seen) return null;
  return (
    <button type="button" className={`handbar${ok ? ' ok' : ' bad'}`} onClick={go}>
      <b>{hand.map((id) => card(id).name).join(' + ')}</b>
      <span>{ok ? <><Check />咬得上，往下看</> : <><CircleAlert />{hand.length > 1 ? '咬不上，往下看为什么' : '往下看'}</>}</span>
    </button>
  );
}

/** Where a hand that fits goes now: the example games with those gameplays (generating one is the next item). */
function Landing({ hand, card, games, open }) {
  const has = (g, id) => (g.parts || []).some((x) => x.id === id && x.state !== 'none' && x.state !== 'off');
  const ranked = games.map((g) => ({ g, n: hand.filter((id) => has(g, id)).length })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
  return (
    <div className="landing">
      <p>按这{hand.length > 1 ? '两' : '一'}种玩法生成一个新游戏，是下一步（还在做）。现在可以从有它们的示例游戏开始改：</p>
      <div className="landgames">
        {ranked.length ? ranked.map(({ g, n }) => (
          <button type="button" key={g.id} className="btn" onClick={() => open(g.id)}>
            {g.name}<small>{n === hand.length ? (hand.length > 1 ? '两种都有' : '有这种') : `有${hand.filter((id) => has(g, id)).map((id) => card(id).name).join('、')}`}</small>
          </button>
        )) : <span className="muted">还没有示例游戏用这{hand.length > 1 ? '两' : ''}种玩法</span>}
      </div>
    </div>
  );
}
