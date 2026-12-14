// An open-world game as files in a wish project: the same layout as adventure3d
// (game/*.json, game/logic.js, game.json, GAME.md), with this family's id and a
// GAME.md that describes a world rather than a list of objectives.
import * as adventure from '../adventure3d/files.js';

export const FAMILY = 'openworld';
export const { sourcesOf, readCurrentAnswer } = adventure;

// hero games (openworld/2): the kit's keys first, then the world's own verbs on L U I (or on the kit's buttons)
const HERO_KEYS = { a: 'Space', b: 'L', x: 'U', y: 'I', atk: 'J', use: 'E', guard: 'K', dodge: 'Shift' };
// a verb on one of the kit's own buttons shares its key: 'J 攻击/扬沙', not a second 'J 扬沙'
export function controlsLine(design) {
  const by = { atk: ['攻击'], guard: ['格挡'], dodge: ['翻滚'] };
  for (const v of design.verbs || []) {
    const k = /^\s*(a|b|x|y|atk|use|guard|dodge)\b/i.exec(v.input || '')?.[1]?.toLowerCase();
    if (k) (by[k] ||= []).push(v.name || v.id);
  }
  return ['WASD 移动', ...Object.entries(by).map(([k, names]) => `${HERO_KEYS[k]} ${names.join('/')}`)].join(' · ');
}

const list = (v) => (Array.isArray(v) ? v : []);

export function gameMd(d) {
  const lines = [`# ${d.title}`, '', d.pitch || '', '', d.fantasy || '', '', '## 这个世界', '', d.premise || '', ''];
  for (const c of list(d.core)) lines.push(`- **${c.name}**：${c.rule || ''}`);
  lines.push('', '## 动作', '');
  for (const v of list(d.verbs)) lines.push(`- **${v.name}**（${v.input}${v.unlockedBy ? `，${v.unlockedBy} 后获得` : ''}）：${v.does}`);
  if (list(d.combos).length) { lines.push('', '## 组合', ''); for (const c of d.combos) lines.push(`- **${c.name}**：${c.how || ''}`); }
  lines.push('', '## 地方', '');
  for (const b of list(d.biomes)) lines.push(`- **${b.name}**：${b.feel || ''}${b.offers ? `；${b.offers}` : ''}`);
  for (const s of list(d.sites)) lines.push(`- ${s.name}（约 ${s.count} 处）：${s.holds || ''}`);
  if (list(d.inhabitants).length) { lines.push('', '## 住在这里的', ''); for (const a of d.inhabitants) lines.push(`- **${a.name}**${a.hostile ? '（危险）' : ''}：${a.routine || ''}`); }
  if (list(d.events).length) { lines.push('', '## 世界自己会发生的事', ''); for (const e of d.events) lines.push(`- **${e.name || e.id}**：${e.what || ''}`); }
  if (d.goal?.label) lines.push('', '## 远处的目标（可选）', '', `${d.goal.label}${d.goal.where ? `：${d.goal.where}` : ''}`);
  lines.push('', '## 失败', '', d.failure || '', '', '## 这个世界的不同之处', '', d.distinct || '', '');
  return lines.join('\n');
}

export const initGameProject = (dir, wish) => adventure.initGameProject(dir, wish, FAMILY);
export const writeGameFiles = (dir, ans) => adventure.writeGameFiles(dir, ans, { family: FAMILY, md: gameMd, controls: controlsLine });
