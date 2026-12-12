// The dungeon-spec generator's words (docs/14 section 17, docs/15 row D, docs/19: roguelike dungeons): the prompt that asks a model
// for a dungeon spec (dungeon.js), the schema of its answer, the prompt that sends the problems back,
// and the judge that checks, solves and builds a spec. Shared by scripts/act-spec-trial.mjs (Node) and
// the platform's 生成 page (platform/, in the browser), so both ask the same way.
import { LIMITS as L, CARD_KEYS, checkDungeon, solveDungeon, buildDungeon } from './dungeon.js';
import { CARDS } from './mods/cards.js';

const cardKeys = (part) => Object.entries(CARD_KEYS[part]).map(([k, r]) => (Array.isArray(r) ? `${k}（+0 到 +${r[1]}，或 x1 到 x3）` : r === 'up' ? `${k}（x1 到 x3）` : `${k}（只能变小：x0.3 到 x1）`)).join('、');

/**
 * The system prompt; examples: hand-written dungeon specs (levels/dungeon-1.json, a puzzle one;
 * levels/rogue-1.json, a roguelike one), or one spec.
 */
export const specSystem = (examples) => `你为一个白模动作冒险游戏设计一座小地牢，做成**肉鸽地牢**：一间间打过去，清完一间拿一张卡变强，尽头是首领。玩家说一句愿望，你把它变成一份地牢说明（JSON）。游戏只有白色方块，没有素材，所以愿望里的主题要靠房间名字、房间的排列、机关、敌人、卡的名字和石碑上的字来表达。

## 地牢说明的格式

- 房间放在格子上，一格 12 米见方。room.at = [gx, gz] 是格子坐标（整数），room.size = [宽, 深]（格数，默认 [1, 1]），room.floor 是地面高度（米，默认 0）。房间不能重叠。
- room.items：{ "kind": "key", "id", "name" }（钥匙）、{ "kind": "switch", "id", "name" }（一根柱子，砍一下就开）、{ "kind": "checkpoint" }（存档点）、{ "kind": "sign", "name", "text" }（石碑，走近就读，用来讲故事或提示）。id 全局唯一。
- 可选（按愿望用不用）：
  - { "kind": "hook" }：钩索，整座地牢最多一个，拿到后什么都能钩。配合 via "hook" 用。
  - { "kind": "person", "name", "say": ["一句", "一句"], "give"?: { "kind": "key", "id", "name" } 或 { "kind": "hook" } }：会说话的人，说完最后一句把东西给玩家（等于钥匙或钩索放在他的房间）。
- room.foes：敌人类型的列表：dummy（木桩，不还手）、brute（莽汉，慢而重）、skirmisher（游击，快，绕着打）、archer（射手，远处放箭）、boss（首领，又大又耐打，半血发怒）。每个房间最多 3 个；boss 整座地牢最多一个。终点房间里有敌人时，要把它们都打倒才算通关。
- room.reward："card"：这间放一个选卡台，房间里的敌人都倒下才亮，亮了能三选一拿一张卡（只能拿一次）。没有敌人的奖励房一进来就能拿。
- links：两个房间之间的连接。两个房间必须共用一面墙（格子相邻），墙上开一个 4 米宽的口。同一面墙（同一格的边）上只能有一条连接。via 是口上有什么：
  - open：什么都没有。两边地面一样高。
  - key：钥匙门，"key" 写钥匙的 id。一样高。钥匙必须在不经过这扇门就能走到的地方。
  - switch：开关门，"switch" 写开关的 id。一样高。
  - plate：压板门。a 房间里放一个箱子和一块压板，把箱子推上压板门就开。一样高。
  - breakable：一面要砍碎的墙。一样高。
  - gap：a 房间靠这个口的一侧有一道沟，"width" 米宽（1 到 ${L.gap}），要跑起来跳过去。一样高。
  - ledge：一道台，高差 0 到 ${L.climb} 米（不含 0）。往上能爬，往下能跳。
  - crateLedge：一道更高的台，高差大于 ${L.climb}、不超过 ${L.crateClimb} 米。低的房间里放一个箱子，推到台下垫脚才爬得上去。
  - drop：只能往下跳，高差大于 ${L.climb} 米。跳下去就回不来，注意别让玩家卡死。
  - hook（要有钩索）：一样高时，a 房间靠这个口的一侧有一道 ${L.jump} 到 ${L.hookGap - 0.3} 米宽的深沟（"width"），跳不过去，要钩对面；a 房间朝这个口的方向要 2 格深。高差大于 ${L.climb}、不超过 ${L.hookUp} 米时，钩住高处的边拉上去。钩索必须在不经过这道口就能拿到的地方。
- start、goal：起点和终点房间的 id。
- cards：这座地牢自己的卡，2 到 4 张，名字和效果贴合愿望，会排在底座的卡前面先出。每张 { "id", "name", "text"（一句话说它干什么）, "move"?: {…}, "fight"?: {…} }。卡只能让主角变强，改法写 "x1.5"（乘）或 "+1"（加）：
  - move 能改：${cardKeys('move')}。
  - fight 能改：${cardKeys('fight')}。
  - 参考：底座的卡有 ${CARDS.map((c) => `${c.name}（${c.text}）`).join('、')}。

## 要求

- 6 到 10 个房间。从起点出发每个房间都走得到，终点一定走得到，不能有走进去就再也到不了终点的情况。
- 肉鸽：至少 3 个房间有敌人，至少 2 个奖励房（reward: "card"），终点房间放首领（boss），写 2 到 4 张自己的卡。
- 至少用 3 种不同的 via，至少一道锁（key、switch、plate、breakable、crateLedge 或 hook）。
- 钩索和会说话的人按愿望可用可不用：愿望里有攀爬、飞跃、高处，可以给钩索；有人物、交易、托付，可以放一个人。
- 每一道锁（key、switch、plate、breakable、crateLedge）都必须挡在去终点的路上：不经过它就到不了终点。不要留能绕过锁的近路。
- 房间名字（中文，两三个字）和地牢名字要贴合愿望。
- expressed：愿望里的东西你用什么表达了（一条一句）。unexpressed：愿望里你想表达、但这个格式做不出来的东西（比如会动的地形、天气、昼夜、商店、新的敌人或招式），一条一句，写清缺什么。不要编造格式里没有的字段。

## 例子

${(Array.isArray(examples) ? examples : [examples]).map(({ about, ...e }) => JSON.stringify(e)).join('\n\n')}`;

const ROOM = {
  type: 'object', required: ['id', 'name', 'at'],
  properties: {
    id: { type: 'string' }, name: { type: 'string' }, at: { type: 'array', items: { type: 'integer' } },
    size: { type: 'array', items: { type: 'integer' } }, floor: { type: 'number' },
    items: {
      type: 'array',
      items: {
        type: 'object', required: ['kind'],
        properties: {
          kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' },
          say: { type: 'array', items: { type: 'string' } }, give: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' } } },
        },
      },
    },
    foes: { type: 'array', items: { type: 'string' } },
    reward: { type: 'string' },
  },
};
const CHANGES = { type: 'object', additionalProperties: { type: 'string' } };
const CARD = {
  type: 'object', required: ['id', 'name', 'text'],
  properties: { id: { type: 'string' }, name: { type: 'string' }, text: { type: 'string' }, move: CHANGES, fight: CHANGES },
};
const LINK = {
  type: 'object', required: ['a', 'b', 'via'],
  properties: { a: { type: 'string' }, b: { type: 'string' }, via: { type: 'string' }, key: { type: 'string' }, switch: { type: 'string' }, width: { type: 'number' } },
};
export const SPEC_SCHEMA = {
  type: 'object', required: ['dungeon', 'expressed', 'unexpressed'],
  properties: {
    dungeon: {
      type: 'object', required: ['id', 'name', 'start', 'goal', 'rooms', 'links'],
      properties: { id: { type: 'string' }, name: { type: 'string' }, start: { type: 'string' }, goal: { type: 'string' }, rooms: { type: 'array', items: ROOM }, links: { type: 'array', items: LINK }, cards: { type: 'array', items: CARD } },
    },
    expressed: { type: 'array', items: { type: 'string' } },
    unexpressed: { type: 'array', items: { type: 'string' } },
  },
};

/** The first ask for a wish; the dungeon gets the id given, and its keys and switches ids that start with it. */
export const firstPrompt = (wish, id) => `愿望：${wish}\n\n地牢的 id 用 "${id}"，钥匙、开关、卡的 id 用 "${id}-" 开头。`;

/** The ask again: the last answer and the problems the judge found in it. */
export const fixPrompt = (wish, data, problems) => `愿望：${wish}\n\n你上次写的地牢说明：\n${JSON.stringify(data)}\n\n检查发现这些问题：\n${problems.map((p) => `- ${p}`).join('\n')}\n\n改好这些问题，其他地方尽量不动，整份重新给出（同样的 JSON 格式）。`;

/** Problems of a spec, as the checker and solver say them; and the plan. */
export function judgeSpec(spec) {
  const c = checkDungeon(spec);
  if (c.problems.length) return { problems: c.problems, stage: 'check' };
  const s = solveDungeon(spec);
  if (!s.ok) return { problems: s.problems, stage: 'solve', plan: s.plan };
  const names = { key: 'key door', switch: 'switch door', plate: 'plate door', breakable: 'breakable wall', crateLedge: 'crate ledge', hook: 'hook pit or wall' };
  if (s.bypassed.length) {
    return {
      problems: s.bypassed.map((b) => `link ${b.link + 1} (${b.a} - ${b.b}): the ${names[b.via]} can be bypassed: the goal is reached without going through it. Every lock must be on the way to the goal: move it, or close the other way`),
      stage: 'bypassed', plan: s.plan,
    };
  }
  try { buildDungeon(spec); } catch (e) { return { problems: [e.message], stage: 'build' }; }
  return { problems: [], stage: 'ok', plan: s.plan, states: s.states };
}

