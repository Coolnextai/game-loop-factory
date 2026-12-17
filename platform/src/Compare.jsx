// Two versions side by side, and the blind test (plan SU.3): after the chat changed the game, the one who made
// it plays the version before and the version after next to each other; to hear from others, a blind test
// link gives them the two as A and B, and the line they send back is pasted here and counted. The studio
// only counts: which version is better is the players' to say (docs/20 §7, 12-10).
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Check, Copy, FlaskConical, RotateCcw, Trash2, X } from 'lucide-react';
import { readEdits } from '../../src/act/edit.js';
import { CHOICES, makeBlind, openVersion, readReplies, tally, versionName, versionOf } from './versions.js';
import { Btn, IconBtn } from './ui.jsx';

let store = null; try { store = localStorage; } catch { /* no save on this device */ }
const TESTS = 'glf-blind';
const readTests = () => { try { return JSON.parse(store?.getItem(TESTS) || '[]'); } catch { return []; } };
const writeTests = (t) => { try { store?.setItem(TESTS, JSON.stringify(t.slice(-30))); } catch { /* */ } };

function Side({ label, edits, k, setK, src, n }) {
  return (
    <div className="side">
      <div className="sidebar">
        <b>{label}</b>
        <select value={k} onChange={(e) => setK(Number(e.target.value))} aria-label={`${label}是哪一版`}>
          {Array.from({ length: edits.history.length + 1 }, (_, i) => <option key={i} value={i}>{versionName(edits, i)}</option>)}
        </select>
        <a className="iconbtn" href={src} target="_blank" rel="noreferrer" aria-label="新窗口" title="新窗口"><ArrowUpRight /></a>
      </div>
      <iframe key={`${src}#${n}`} className="game" src={src} title={`${label}：白模`} allow="fullscreen; gamepad; autoplay" />
    </div>
  );
}

export function ComparePage({ p, rev, wide, back }) {
  const edits = useMemo(() => readEdits(store, p.game), [p.game, rev]);
  const n = edits?.history.length || 0;
  const [ks, setKs] = useState([Math.max(0, n - 1), n]);
  const [shown, setShown] = useState(0); // on a narrow screen, one at a time
  const [again, setAgain] = useState(0);
  const [blind, setBlind] = useState(false);
  useEffect(() => setKs([Math.max(0, n - 1), n]), [p.game, n]);
  const sides = useMemo(() => (edits && n ? ks.map((k) => ({ k, ...openVersion(store, p.play, p.game, versionOf(edits, Math.min(k, n))) })) : []), [edits, n, ks, p.play, p.game]);
  if (!edits || !n || sides.some((s) => s.why)) {
    return (
      <div className="stage compare">
        <div className="stagebar"><button type="button" className="back" onClick={back}><ArrowLeft />回到游戏</button><b>{p.name}</b></div>
        <div className="empty dark">{sides.find((s) => s.why)?.why || `「${p.name}」还没改过。先说一句改它，或者在部件里改个数保存，改好以后就能把改之前和改之后并排开着玩，也能做盲测页给别人玩。`}</div>
      </div>
    );
  }
  const names = wide ? ['左边', '右边'] : ['第一版', '第二版']; // a phone shows one at a time: there is no left
  const setK = (i) => (k) => setKs((x) => (i ? [x[0], k] : [k, x[1]]));
  return (
    <div className="stage compare">
      <div className="stagebar">
        <button type="button" className="back" onClick={back}><ArrowLeft />回到游戏</button>
        <b>{p.name} · 两版对比</b>
        {!wide && <div className="places">{names.map((x, i) => <button type="button" key={x} aria-pressed={shown === i} onClick={() => setShown(i)}>{x}</button>)}</div>}
        <div className="grow" />
        <IconBtn label="两边都重新开始" onClick={() => setAgain((x) => x + 1)}><RotateCcw /></IconBtn>
        <button type="button" className="btn ghost" onClick={() => setBlind(true)}><FlaskConical /><span>做盲测页</span></button>
      </div>
      <div className={`sides${wide ? '' : ' one'}`}>
        {sides.map((s, i) => (wide || shown === i) && <Side key={i} label={names[i]} edits={edits} k={s.k} setK={setK(i)} src={s.src} n={again} />)}
      </div>
      <p className="stagehint">两边各有自己的存档，互不影响。点一下哪边的画面，按键就给哪边。哪版好玩你说了算，这里不打分。</p>
      {blind && <BlindDialog p={p} edits={edits} ks={ks} close={() => setBlind(false)} />}
    </div>
  );
}

function BlindDialog({ p, edits, ks, close }) {
  const [tests, setTests] = useState(readTests);
  const [question, setQuestion] = useState('');
  const [made, setMade] = useState(null);
  const [why, setWhy] = useState('');
  const [paste, setPaste] = useState('');
  const [said, setSaid] = useState('');
  const [copied, setCopied] = useState('');
  const mine = tests.filter((t) => t.game === p.game).reverse();
  const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(location.hostname) || location.protocol === 'file:';
  const save = (t) => { setTests(t); writeTests(t); };
  const linkOf = (t) => t.link;
  const copy = async (text, what) => { try { await navigator.clipboard.writeText(text); setCopied(what); } catch { setCopied(''); } };
  const make = async () => {
    if (ks[0] === ks[1]) { setWhy('左右两边是同一版：先在对比页上把两边选成不同的版本'); return; }
    const r = await makeBlind(p, edits, ks, { question: question.trim() });
    if (r.why) { setWhy(r.why); return; }
    const test = { ...r.test, link: new URL(`blind.html#${r.hash}`, location.href).href, question: question.trim() };
    save([...tests, test]); setMade(test); setWhy('');
  };
  const take = () => {
    const rs = readReplies(paste);
    if (!rs.length) { setSaid('没找到回复：要粘贴对方发回来的整句话（末尾有 [GLF:…] 那一段）'); return; }
    let got = 0; let other = 0;
    const next = tests.map((t) => {
      const add = rs.filter((r) => r.id === t.id && !t.replies.some((x) => x.line === r.line));
      got += add.length;
      return add.length ? { ...t, replies: [...t.replies, ...add] } : t;
    });
    other = rs.filter((r) => !tests.some((t) => t.id === r.id)).length;
    save(next); setPaste('');
    setSaid(`收进 ${got} 条${other ? `；${other} 条不是这台设备上做的盲测，对不上` : ''}${rs.length - got - other > 0 ? `；${rs.length - got - other} 条已经收过` : ''}`);
  };
  return (
    <div className="scrim" onClick={close}>
      <div className="dialog blind" role="dialog" aria-label="盲测" onClick={(e) => e.stopPropagation()}>
        <div className="dialoghead"><h3><FlaskConical />盲测：交给别人玩，收回他们选哪版</h3><IconBtn label="关上" onClick={close}><X /></IconBtn></div>
        <div className="dialogbody">
          <section>
            <h4>做一个</h4>
            <p>拿对比页上左右两版：<b>{versionName(edits, ks[0])}</b> 和 <b>{versionName(edits, ks[1])}</b>。对方看到的是 A 和 B，哪个是哪版随机定，只有这台设备记得。</p>
            <input value={question} placeholder="想问对方的一句话（可以不填），比如：夜里哪一版更紧张？" onChange={(e) => setQuestion(e.target.value)} />
            <Btn kind="primary" onClick={make}>做盲测链接</Btn>
            {why && <p className="warn">{why}</p>}
            {local && <p className="warn">现在开的是本机地址，链接只有这台电脑打得开。要发给别人，用 GitHub Pages 上的创作台做。</p>}
            {made && (
              <div className="made">
                <code>{linkOf(made)}</code>
                <Btn icon={copied === made.id ? <Check /> : <Copy />} onClick={() => copy(linkOf(made), made.id)}>{copied === made.id ? '复制了' : '复制链接'}</Btn>
                <p>发给别人。对方两版都玩过以后选一个，会得到一句话，让他把那句话发回给你，粘贴到下面。</p>
              </div>
            )}
          </section>
          <section>
            <h4>收回复</h4>
            <textarea rows={3} value={paste} placeholder="把对方发回来的话粘贴在这里，几条一起贴也行" onChange={(e) => setPaste(e.target.value)} />
            <Btn onClick={take} disabled={!paste.trim()}>收进来</Btn>
            {said && <p className="muted">{said}</p>}
          </section>
          <section>
            <h4>这个游戏做过的盲测</h4>
            {!mine.length && <p className="muted">还没有。</p>}
            {mine.map((t) => {
              const n = tally(t);
              return (
                <div className="test" key={t.id}>
                  <div className="row">
                    <b>{t.id}</b><span className="muted">{new Date(t.at).toLocaleString()}</span><div className="grow" />
                    <IconBtn label="复制链接" onClick={() => copy(t.link, t.id)}>{copied === t.id ? <Check /> : <Copy />}</IconBtn>
                    <IconBtn label="删掉这个盲测" onClick={() => save(tests.filter((x) => x.id !== t.id))}><Trash2 /></IconBtn>
                  </div>
                  {t.question && <p className="muted">问：{t.question}</p>}
                  <p>{n.total ? `${n.total} 人回了：` : '还没人回。'}{n.total > 0 && [t.a.name, t.b.name, '差不多'].map((k) => `${k} ${n[k]} 票`).join('，')}</p>
                  {t.replies.filter((r) => r.why).map((r, i) => <p className="reason" key={i}>选“{r.choice === '=' ? '差不多' : r.choice === 'A' ? t.a.name : t.b.name}”：{r.why}</p>)}
                </div>
              );
            })}
          </section>
          <p className="muted">这里只数票、列理由，不替你判断哪版好玩。三个选项是：{Object.values(CHOICES).join('、')}。</p>
        </div>
      </div>
    </div>
  );
}
