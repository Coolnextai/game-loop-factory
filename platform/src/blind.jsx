// The blind test page (plan SU.3): someone given a link plays two versions of a game, A and B, without knowing
// which is which, picks the one they found more fun (or neither) with a reason, and sends back a line of text
// to the one who made the link; the studio counts it. The versions are made here from the link's changes on
// the site's own levels (versions.js) and played on the game page (act/?as=…), each on a save of its own.
import { published } from '../../src/act/release.js';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Check, Copy, FlaskConical } from 'lucide-react';
import '@fontsource-variable/manrope/wght.css';
import './studio.css';
import { writeEdits } from '../../src/act/edit.js';
import { blindGame, CHOICES, readBlind, replyText } from './versions.js';
import { entryOf, playOf } from './entries.js';
import { Btn, Logo } from './ui.jsx';

let store = null; try { store = localStorage; } catch { /* */ }
const load = async (n) => { const r = await fetch(published(`act/levels/${n}.json`)); if (!r.ok) throw new Error(`读不到关卡 ${n}`); return r.json(); };

function Blind() {
  const [body, setBody] = useState(null);
  const [failed, setFailed] = useState('');
  const [src, setSrc] = useState({});
  const [side, setSide] = useState('a');
  const [seen, setSeen] = useState({ a: true, b: false });
  const [choice, setChoice] = useState('');
  const [why, setWhy] = useState('');
  const [reply, setReply] = useState('');
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    (async () => {
      const b = await readBlind(location.hash);
      if (b.why) { setFailed(b.why); return; }
      if (!store) { setFailed('这个浏览器不让存东西（可能是无痕模式），游戏开不了：换个普通窗口打开'); return; }
      const play = playOf(entryOf(b.p));
      const out = {};
      for (const s of ['a', 'b']) {
        const r = await blindGame(b, s, load);
        if (r.why) { setFailed(r.why); return; }
        const as = `blind-${b.id}-${s}`;
        if (!writeEdits(store, as, { game: r.game, history: [] })) throw new Error('浏览器没能保存盲测版本，请先检查存储空间。');
        out[s] = `${play}${play.includes('?') ? '&' : '?'}as=${as}`;
      }
      setBody(b); setSrc(out);
    })().catch((e) => setFailed(String(e.message || e)));
  }, []);
  const pick = (s) => { setSide(s); setSeen((x) => ({ ...x, [s]: true })); };
  const send = () => setReply(replyText(body.id, choice, why));
  const copy = async () => { try { await navigator.clipboard.writeText(reply); setCopied(true); } catch { setCopied(false); } };

  if (failed) return <div className="blindpage"><div className="empty dark">{failed}</div></div>;
  if (!body) return <div className="loading"><Logo />准备两个版本…</div>;
  return (
    <div className="blindpage">
      <header className="blindtop">
        <Logo /><b>玩法工坊 · 盲测</b>
        <div className="grow" />
        <div className="places">{['a', 'b'].map((s) => <button type="button" key={s} aria-pressed={side === s} onClick={() => pick(s)}>版本 {s.toUpperCase()}{seen[s] && side !== s ? ' ✓' : ''}</button>)}</div>
      </header>
      <p className="blindintro">同一个游戏的两个版本，A 和 B。两个都玩一会儿（各几分钟就行），然后选你觉得更好玩的。{body.q && <b> 想问你：{body.q}</b>}</p>
      <iframe key={side} className="game" src={src[side]} title={`版本 ${side.toUpperCase()}`} allow="fullscreen; gamepad; autoplay" />
      <div className="choose">
        {!reply ? (
          <>
            <div className="opts">{Object.entries(CHOICES).map(([k, name]) => <button type="button" key={k} aria-pressed={choice === k} onClick={() => setChoice(k)}>{name}</button>)}</div>
            <input value={why} placeholder="为什么？一句话就行（可以不写）" onChange={(e) => setWhy(e.target.value)} />
            <Btn kind="primary" icon={<FlaskConical />} disabled={!choice} onClick={send}>选好了</Btn>
            {!(seen.a && seen.b) && <span className="hint">版本 {seen.a ? 'B' : 'A'} 还没玩过，点上面的按钮换过去</span>}
          </>
        ) : (
          <>
            <p>谢谢！把下面这句话发回给给你链接的人：</p>
            <code>{reply}</code>
            <div className="opts"><Btn kind="primary" icon={copied ? <Check /> : <Copy />} onClick={copy}>{copied ? '复制了' : '复制这句话'}</Btn><Btn onClick={() => setReply('')}>改一下</Btn></div>
          </>
        )}
      </div>
    </div>
  );
}

createRoot(document.getElementById('root')).render(<Blind />);
