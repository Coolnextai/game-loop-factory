// A creative brief belongs to one work. Keep the author's own words and the changes the engine actually
// made. Old requests are context, not rules about what the author may choose next.
import { levelsOf, campaignNights } from './campaign.js';

const short = (s, n) => String(s ?? '').slice(0, n);
const constraint = /记住|不要|保留|坚持|以后|必须|一定|禁止|全程|绝不|别改|始终|不许|never|always|keep\b/i;
export function intentContext(edits, scene = '') {
  const records = [...(edits?.earlier || []), ...(edits?.history || [])];
  const words = records.filter((h) => !h.manual && !/^手改 \d+ 处$/.test(h.text));
  const want = words[0];
  const recent = records.slice(-5);
  const choices = words.filter((h) => h !== want && !recent.includes(h) && constraint.test(h.text));
  const missing = records.filter((h) => h.said?.some((s) => s.startsWith('还做不出来'))).slice(-3);
  const record = (h) => ({ 愿望: short(h.text, 300), 实际记录: short(h.said?.join('，'), 380) });
  const data = {
    创作者保留的方向: edits?.brief || undefined,
    最初的愿望: want && record(want),
    过去明确的偏好: choices.length ? choices.slice(-8).map((h) => short(h.text, 240)) : undefined,
    近期修改: recent.length ? recent.map(record) : undefined,
    曾经未实现: missing.length ? missing.map(record) : undefined,
    本次本人选中的试玩现场: scene ? short(scene, 720) : undefined,
  };
  const json = JSON.stringify(data);
  return json === '{}' ? '' : `作品记录（供理解上下文，已撤回的修改不在里面。新要求优先。按实际游戏核对未实现的部分）：\n${json}\n\n`;
}

// Reject clear contradictions. The author judges the rest on a concrete preview, including intent that
// cannot be proved from data. A numerical buff or adding any number of mechanics is a valid edit.
const look = (c) => ['theme', 'rename'].includes(c.op) || (c.op === 'set' && ['name', 'color', 'look', 'title', 'sky', 'tint'].includes(c.k));
const substantive = /难度|简单一?点|容易|更难|更强|更弱|伤害|攻击力|速度|生命值|血量|跳高|多来|加一波|抓宠|捉宠|守城|easier|harder|damage/i;
const named = /[改取更]名|改叫|改成叫|名字|叫作|叫做|重命名|rename/i;
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const number = (s) => +s || '零一二三四五六七八九十'.indexOf(s);
export function inspectEdit(name, game, next, text, changes, cannot = []) {
  const before = levelsOf(name, game);
  const after = levelsOf(name, next);
  const changed = Object.keys(after).filter((id) => !same(before[id], after[id]));
  const titles = changed.map((id) => before[id]?.title || id);
  const problems = [];
  if (!changed.length) problems.push('游戏内容没有变化，请核对原值');
  if (changes.every(look) && substantive.test(text) && !named.test(text) && !cannot.length) {
    problems.push('玩家要求改变玩法效果，只改了名字或外观。请改实际规则或写明做不出的部分');
  }
  const maps = Object.values(before).map((s) => s.grow?.next).filter(Boolean);
  const targets = maps.filter((m) => m.name && text.includes(m.name));
  const nights = [...text.matchAll(/第\s*(\d+|[一二三四五六七八九十])\s*夜/g)];
  if (nights.length === 1 && changes.every((c) => ['wave', 'waves'].includes(c.op))) {
    const n = number(nights[0][1]);
    const where = campaignNights(name, game).find((m) => n >= m.start && (!m.end || n <= m.end));
    if (where && !changed.includes(where.id) && changed.length) problems.push(`第 ${n} 夜在${where.name}（${where.id}），这次没有改到那里`);
  }
  if (/只改|仅改|只在|只有/.test(text) && targets.length === 1 && changed.some((id) => id !== targets[0].to)) {
    problems.push(`只要求改变${targets[0].name}，却还改了${titles.join('、')}`);
  }
  for (const c of changes) {
    if (c.op === 'wave' && /只改|仅改/.test(text)) {
      const n = /第\s*(\d+|[一二三四五六七八九十])\s*波/.exec(text)?.[1];
      if (n && number(n) !== c.n && text.match(/第[^波]{1,4}波/g)?.length === 1) problems.push('修改的波次和指定的不一致');
    }
  }
  return { problems, titles };
}

export const reviewWords = (r) => [
  `涉及${r.titles.join('、')}`, ...r.said, ...(r.cannot.length ? [`还做不出来：${r.cannot.join('、')}`] : []),
].join('\n');
