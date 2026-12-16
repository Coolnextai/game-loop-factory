// The gameplay cards (plan SU.21; docs/20 §1.1 step 1, the user 12-15: "更上一层是，玩法，这个通过卡片抽卡的形式给
// 用户，或者选择示例游戏"). A card is not drawn by hand: it is read from a gameplay module's own declarations — its
// part (parts.js: group 'play', about) and where it hangs on a game's skeleton (design.js HANG: which loop, the
// choice it adds, what that costs, how the world answers, the verbs it is played with, the sorts of resource it
// moves). A new module that declares these is a card with nothing else written (test/act-deck.test.js).
// Not the cards a player picks inside a game (mods/cards.js: 选卡, which is itself one of these gameplays).
//
//   cardsOf(mods, { parts, hang }) -> [card]   every gameplay module (part.group 'play', hanging on a loop)
//       card: { id, name, about, loop, loopName, verbs: [{ id, name }], moves: [{ id, name }], line, lineName,
//               choice, cost, answer, needs, fits: [id] }   fits: the other cards it fits with (fitOf)
//   fitOf(a, b, trades)        -> { ok, by, sorts, verbs, why }  two cards fit when what one does changes the other's
//       choice, by one of three rules, each read from declarations (any card, not these ones):
//         same   they move the same sort of resource (hang.moves)
//         trade  the base turns one's sort into the other's: a part that declares trades (items.js: the shop, any
//                goods, tools or relics for gold) — one step, not goods → gold → tools
//         grows  one is a growth line that makes stronger a verb the other is played with (hang.grows / hang.verbs)
//       Sharing a verb only is not fitting: the two are played with the same hands but neither changes the other.
//   checkHand(ids, cards, trades) -> { ok, cards, links, problems, notes }  a game's one or two gameplays (step 2's
//       fit check): one or two cards; two must fit; a hand with no gameplay of a run or the long line is noted (what
//       is a run of it?), not refused
//   draw(cards, { n, keep, shown, rnd }) -> [id]  n cards: the kept ones, then others at random, those just shown
//       left for last (换 means new ones)
//   handText(ids, cards)       -> the hand in a sentence, for a person and for the model (步骤 2 落到的东西)

// No imports: the studio's page runs the hand check on the cards its data carries, without the runtime. Who
// makes the cards passes the declarations in: cardsOf(MODS, { parts: PARTS, hang: HANG }) (studio-data, tests).

/** What the base turns into what (a part's trades): [{ with, sorts, name }]. */
export const tradesOf = (parts) => parts.filter((p) => p.trades).map((p) => p.trades);

export const LOOP_NAMES = { moment: '每一下', run: '一趟', long: '长线' };
const LOOP_SAY = { moment: '几秒里的选择', run: '一趟里的选择（一夜、一天、一关）', long: '一趟一趟攒下来的' };
export const HAND_MAX = 2;

/** Every gameplay module as a card, from its declarations. */
export function cardsOf(mods, { parts, hang }) {
  const HANG = hang; const trades = tradesOf(parts);
  const cards = mods.filter((m) => m.part?.group === 'play' && m.hang?.loop).map((m) => {
    const h = m.hang;
    return {
      id: m.id, name: m.name, about: m.part.about || '',
      loop: h.loop, loopName: LOOP_NAMES[h.loop], loopSay: LOOP_SAY[h.loop],
      verbs: (h.verbs || []).map((v) => ({ id: v, name: HANG.verbs[v] || v })),
      moves: (h.moves || []).map((s) => ({ id: s, name: HANG.sorts[s] || s })),
      line: h.line || null, lineName: h.line ? HANG.lines[h.line] || h.line : null,
      grows: (h.grows || []).map((v) => ({ id: v, name: HANG.verbs[v] || v })),
      choice: h.choice || '', cost: h.cost || '', answer: h.answer || '', needs: (m.part.needs || []).map((n) => parts.find((p) => p.id === n)?.name || n),
    };
  });
  for (const c of cards) c.fits = cards.filter((o) => o.id !== c.id && fitOf(c, o, trades).ok).map((o) => o.id);
  return cards;
}

/** Whether two cards fit, and why (or why not), in a person's words. */
export function fitOf(a, b, trades) {
  const names = (xs) => xs.map((x) => x.name).join('、');
  const sorts = a.moves.filter((s) => b.moves.some((t) => t.id === s.id));
  const verbs = a.verbs.filter((v) => b.verbs.some((w) => w.id === v.id));
  if (sorts.length) return { ok: true, by: 'same', sorts, verbs, why: `都动${names(sorts)}：「${a.name}」里得的、丢的${names(sorts)}，就是「${b.name}」里拿来做选择的` };
  // the base turns one into the other (one step)
  for (const t of trades) for (const [x, y] of [[a, b], [b, a]]) {
    const give = x.moves.find((s) => t.sorts.includes(s.id)); const take = y.moves.find((s) => s.id === t.with);
    if (give && take) return { ok: true, by: 'trade', sorts: [give, take], verbs, why: `「${x.name}」得来的${give.name}在${t.name}那里换成${take.name}，${take.name}是「${y.name}」里拿来做选择的` };
  }
  // one makes stronger what the other is played with
  for (const [x, y] of [[a, b], [b, a]]) {
    const v = x.grows.filter((g) => y.verbs.some((w) => w.id === g.id));
    if (v.length) return { ok: true, by: 'grows', sorts: [], verbs: v, why: `「${x.name}」让${names(v)}变强，「${y.name}」就是靠${names(v)}玩的` };
  }
  const own = (c) => (c.moves.length ? `「${c.name}」动的是${names(c.moves)}` : `「${c.name}」不动任何资源`);
  return {
    ok: false, by: null, sorts: [], verbs,
    why: `${own(a)}，${own(b)}，没有一种两边都碰，也换不过去${verbs.length ? `（只是都要${names(verbs)}）` : ''}：放在一起各玩各的，一边的结果改变不了另一边的选择`,
  };
}

/** A game's one or two gameplays: whether they make a game, and what to fix if not. */
export function checkHand(ids, cards, trades) {
  const problems = []; const notes = []; const links = [];
  const hand = [];
  for (const id of ids) {
    const c = cards.find((x) => x.id === id);
    if (!c) problems.push(`没有叫 ${id} 的玩法卡`); else if (!hand.includes(c)) hand.push(c);
  }
  if (!hand.length && !problems.length) problems.push('先选一张玩法卡');
  if (hand.length > HAND_MAX) problems.push(`一个游戏先用一两种玩法（选了 ${hand.length} 张）；别的以后一张张加`);
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) {
    const f = fitOf(hand[i], hand[j], trades);
    if (f.ok) links.push({ a: hand[i].id, b: hand[j].id, why: f.why }); else problems.push(`「${hand[i].name}」和「${hand[j].name}」咬不上：${f.why}。换一张能和其中一张接上的（卡上写着和哪些咬得上）`);
  }
  if (hand.length && !hand.some((c) => c.loop === 'run' || c.loop === 'long')) {
    notes.push(`选的都是${LOOP_NAMES.moment}的玩法，没有一趟或长线的：玩家玩什么算打完一趟、为什么再来一趟，还没有着落；可以再加一张一趟的卡`);
  }
  const needs = [...new Set(hand.flatMap((c) => c.needs))];
  if (needs.length) notes.push(`要带上的部件：${needs.join('、')}（生成第一版时一起带上）`);
  return { ok: !problems.length && hand.length > 0, cards: hand.map((c) => c.id), links, problems, notes };
}

/** n cards to show: the kept ones first, then others at random, those just shown taken last. */
export function draw(cards, { n = 3, keep = [], shown = [], rnd = Math.random } = {}) {
  const kept = keep.filter((id) => cards.some((c) => c.id === id)).slice(0, n);
  const rest = cards.map((c) => c.id).filter((id) => !kept.includes(id));
  const shuffle = (xs) => { const a = [...xs]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const fresh = shuffle(rest.filter((id) => !shown.includes(id)));
  const again = shuffle(rest.filter((id) => shown.includes(id)));
  return [...kept, ...fresh, ...again].slice(0, n);
}

/** The hand in a sentence. */
export function handText(ids, cards) {
  const hand = ids.map((id) => cards.find((c) => c.id === id)).filter(Boolean);
  if (!hand.length) return '还没选玩法';
  return `这个游戏用${hand.map((c) => `「${c.name}」`).join('和')}：${hand.map((c) => c.choice).filter(Boolean).join('；')}`;
}
