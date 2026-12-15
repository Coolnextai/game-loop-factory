// A game's data as tables to change by hand (plan SU.6; the user, 12-15: "要能很方便的改和调整"): the kinds of
// foe, the things and their prices, the bounties, the merchants' shelves, the loot tables, and how many foes
// of each kind stand where. Every number that can be changed carries the change that changes it (remake.js:
// the same changes the model writes), so a cell set to a new value is one change, applied, checked, played
// through and kept like a sentence; an undo, the two versions and the blind link work the same.
// Pure: the studio's worker hands in the game (as the chat and the hand edits left it).
//
//   dataTables(name, game) -> [{ id, name, about, cols: [{ k, name }], rows, add? }]
//   row  = { id, cells: { [k]: text | edit } }
//   edit = { v, min, max, step, unit?, ch, f }   ch: the change without its value; f: the field the value goes in
//   add  = { label, options: [{ id, name }], ch, f, extra }   one more row: the change ch with { [f]: option, ...extra }
import { FOES } from '../../src/act/combat.js';
import { levelsOf, labelOf } from '../../src/act/remake.js';

const PHASE = { day: '白天', night: '夜里' };
const r2 = (x) => Math.round(x * 100) / 100;
const num = (v, min, max, step, ch, f, unit = '') => ({ v: r2(v), min, max: Math.max(max, v), step, unit, ch, f });

/** What a foe kind is now: its base's numbers with the game's own changes over them (camp.foeKinds). */
function kindNow(camp, id) {
  const k = camp.foeKinds?.[id] || {}; const base = k.base || id; const F = FOES[base] || {};
  const blow = (x, b) => (x && b && b.dmg ? x.dmg / b.dmg : null);
  const dmg = blow(k.attacks?.[0], F.attacks?.[0]) ?? blow(k.shot, F.shot) ?? 1;
  return { name: k.name || F.name || id, base, hp: k.hp ?? F.hp, speed: k.speed ?? F.speed, notice: k.notice ?? F.notice, scale: k.scale ?? F.scale ?? 1, dmg, critter: !!k.critter, made: !!camp.foeKinds?.[id] && !FOES[id] };
}

export function dataTables(name, game) {
  const levels = levelsOf(name, game); const camp = game.camp;
  const items = camp.items || []; const itemName = (id) => items.find((i) => i.id === id)?.name || id;
  const L = (id) => labelOf(name, game, id);
  const foes = Object.entries(levels).flatMap(([lv, s]) => (s.pieces || []).filter((p) => p.kind === 'foe').map((p) => ({ lv, p })));
  const types = [...new Set([...foes.map((x) => x.p.type), ...Object.keys(camp.foeKinds || {})])].filter((t) => t !== 'dummy' && (FOES[t] || camp.foeKinds?.[t]));
  const out = [];

  out.push({
    id: 'foes', name: '敌人种类', about: '每种敌人有多硬、多快、多远看得见你、打人多疼。改的是这一局里的这种敌人，别的游戏不受影响。',
    cols: [{ k: 'name', name: '敌人' }, { k: 'hp', name: '血' }, { k: 'speed', name: '速度（米/秒）' }, { k: 'notice', name: '看得见（米）' }, { k: 'dmg', name: '伤害倍数' }, { k: 'scale', name: '个子' }, { k: 'n', name: '一共几个' }],
    rows: types.map((t) => {
      const k = kindNow(camp, t); const ch = { op: 'kind', id: t };
      return {
        id: t,
        cells: {
          name: `${k.name}${k.critter ? '（能捉）' : k.made ? `（从${FOES[k.base]?.name || k.base}改来）` : ''}`,
          hp: num(k.hp, 1, 400, 1, ch, 'hp'), speed: num(k.speed, 0, 9, 0.2, ch, 'speed'), notice: num(k.notice || 2, 2, 40, 1, ch, 'notice'),
          dmg: num(k.dmg, 0.1, 4, 0.1, ch, 'dmg', '×'), scale: num(k.scale, 0.3, 2.5, 0.05, ch, 'scale', '×'),
          n: String(foes.filter((x) => x.p.type === t).length),
        },
      };
    }),
  });

  out.push({
    id: 'items', name: '东西和价格', about: '每样东西值多少钱：商人按这个价卖，收你的货按它打折（卖价比例在货架那里）。',
    cols: [{ k: 'name', name: '东西' }, { k: 'kind', name: '种类' }, { k: 'value', name: '价格（金）' }],
    rows: items.map((it) => ({ id: it.id, cells: { name: it.name, kind: { material: '材料', consumable: '用掉的', gear: '装备', quest: '任务物品', relic: '遗物' }[it.kind] || it.kind, value: it.value > 0 ? num(it.value, 1, 9999, it.value >= 50 ? 5 : 1, { op: 'price', item: it.id }, 'value') : '不卖' } })),
  });

  out.push({
    id: 'quests', name: '悬赏', about: '每个悬赏要什么、要几个、赏多少钱。要“带回来几个”的能改数量；打倒某个头目的只能改赏金。',
    cols: [{ k: 'name', name: '悬赏' }, { k: 'want', name: '要什么' }, { k: 'n', name: '要几个' }, { k: 'gold', name: '赏金（金）' }],
    rows: (camp.quests || []).map((q) => {
      const ch = { op: 'quest', quest: q.id }; const g = q.goal || {};
      const want = g.has ? itemName(g.has) : g.count?.startsWith('foe-down:') ? `打倒${kindNow(camp, g.count.slice(9)).name}` : g.count || '—';
      const earn = (q.reward || []).find((r) => r.earn != null)?.earn ?? 0;
      return { id: q.id, cells: { name: q.name, want, n: g.n != null && g.has ? num(g.n, 1, 50, 1, ch, 'n') : g.n != null ? String(g.n) : '—', gold: num(earn, 0, 5000, 5, ch, 'gold') } };
    }),
  });

  const sellers = Object.entries(levels).flatMap(([lv, s]) => (s.pieces || []).filter((p) => p.kind === 'person' && p.shop).map((p) => ({ lv, p })));
  out.push({
    id: 'shop', name: '货架', about: '商人卖什么、卖几个。数量改成 0 就不卖了；下面能给他上架一样新东西。价格在“东西和价格”里改。',
    cols: [{ k: 'who', name: '商人' }, { k: 'name', name: '东西' }, { k: 'n', name: '有几个' }, { k: 'price', name: '价格' }, { k: 'show', name: '什么时候上架' }],
    rows: sellers.flatMap(({ p }) => (p.shop.stock || []).map((s) => ({
      id: `${p.id}:${s.item}`,
      cells: { who: p.name, name: itemName(s.item), n: num(s.n ?? 1, 0, 99, 1, { op: 'stock', person: p.id, item: s.item }, 'n'), price: `${items.find((i) => i.id === s.item)?.value ?? '?'} 金`, show: s.show?.flag ? `做到“${s.show.flag}”以后` : '一开始就有' },
    }))),
    add: sellers.length ? sellers.map(({ p }) => ({ label: `给${p.name}上架`, options: items.filter((i) => !(p.shop.stock || []).some((s) => s.item === i.id) && i.kind !== 'quest').map((i) => ({ id: i.id, name: i.name })), ch: { op: 'stock', person: p.id }, f: 'item', extra: { n: 1 } })) : null,
  });

  const tables = Object.values(levels).flatMap((s) => s.loot || []);
  out.push({
    id: 'loot', name: '掉落', about: '箱子和敌人按掉落表掉东西：一张表掉几次，每次按权重抽一条（权重大的容易出）。',
    cols: [{ k: 'table', name: '掉落表' }, { k: 'what', name: '掉什么' }, { k: 'w', name: '掉几次 / 权重' }, { k: 'odds', name: '大约几成' }],
    rows: tables.flatMap((t) => {
      const sum = (t.entries || []).reduce((a, e) => a + (e.w ?? 1), 0) || 1;
      return [
        { id: `${t.id}`, cells: { table: t.id, what: '一次掉几样', w: num(t.rolls ?? 1, 1, 6, 1, { op: 'loot', table: t.id }, 'rolls', ' 次'), odds: '' } },
        ...(t.entries || []).map((e, i) => ({
          id: `${t.id}#${i}`,
          cells: { table: '', what: e.item ? itemName(e.item) : e.gold ? `钱 ${[].concat(e.gold).join('～')}` : e.table ? `另一张表 ${e.table}` : '什么也不掉', w: num(e.w ?? 1, 0, 20, 1, { op: 'loot', table: t.id, entry: i }, 'w'), odds: `${Math.round(((e.w ?? 1) / sum) * 100)}%` },
        })),
      ];
    }),
  });

  const groups = new Map();
  for (const { lv, p } of foes) {
    if (p.wave || p.catch) continue;
    const key = `${lv}|${p.phase || ''}|${p.type}`;
    if (!groups.has(key)) groups.set(key, { lv, phase: p.phase || null, type: p.type, n: 0 });
    groups.get(key).n++;
  }
  out.push({
    id: 'counts', name: '各地的敌人', about: '每个地方、白天还是夜里、哪种敌人有几个。加的放在同种敌人旁边的空地上；减的先去掉最后放的。守城的波次和能捉的小东西不在这里。',
    cols: [{ k: 'where', name: '地方' }, { k: 'when', name: '什么时候' }, { k: 'type', name: '敌人' }, { k: 'n', name: '几个' }],
    rows: [...groups.values()].map((x) => ({
      id: `${x.lv}|${x.phase || ''}|${x.type}`,
      cells: { where: L(x.lv), when: x.phase ? PHASE[x.phase] : '一直在', type: kindNow(camp, x.type).name, n: num(x.n, 0, 30, 1, { op: 'count', level: x.lv, phase: x.phase, type: x.type }, 'n') },
    })),
  });
  return out;
}

/** The key a hand change is kept under in a draft: the same cell set twice is one change. */
export const draftKey = (ch, f) => JSON.stringify([ch, f]);
