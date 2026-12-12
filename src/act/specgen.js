// The dungeon-spec generator's words (docs/14 section 17, docs/15 row D): the prompt that asks a model
// for a dungeon spec (dungeon.js), the schema of its answer, the prompt that sends the problems back,
// and the judge that checks, solves and builds a spec. Shared by scripts/act-spec-trial.mjs (Node) and
// the platform's 生成 page (platform/, in the browser), so both ask the same way.
import { LIMITS as L, checkDungeon, solveDungeon, buildDungeon } from './dungeon.js';

/** The system prompt; example is a hand-written dungeon spec (levels/dungeon-1.json). */
export const specSystem = (example) => `你为一个白模动作冒险游戏设计一座小地牢。玩家说一句愿望，你把它变成一份地牢说明（JSON）。游戏只有白色方块，没有素材，所以愿望里的主题要靠房间名字、房间的排列、机关和敌人来表达。

## 地牢说明的格式

- 房间放在格子上，一格 12 米见方。room.at = [gx, gz] 是格子坐标（整数），room.size = [宽, 深]（格数，默认 [1, 1]），room.floor 是地面高度（米，默认 0）。房间不能重叠。
- room.items：{ "kind": "key", "id", "name" }（钥匙）、{ "kind": "switch", "id", "name" }（一根柱子，砍一下就开）、{ "kind": "checkpoint" }（存档点）。id 全局唯一。
- room.foes：敌人类型的列表：dummy（木桩，不还手）、brute（莽汉，慢而重）、skirmisher（游击，快，绕着打）、archer（射手，远处放箭）。每个房间最多 3 个。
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
- start、goal：起点和终点房间的 id。

## 要求

- 6 到 10 个房间。从起点出发每个房间都走得到，终点一定走得到，不能有走进去就再也到不了终点的情况。
- 至少用 4 种不同的 via，至少一把钥匙或一个开关，至少两个房间有敌人。
- 每一道锁（key、switch、plate、breakable、crateLedge）都必须挡在去终点的路上：不经过它就到不了终点。不要留能绕过锁的近路。
- 房间名字（中文，两三个字）和地牢名字要贴合愿望。
- expressed：愿望里的东西你用什么表达了（一条一句）。unexpressed：愿望里你想表达、但这个格式做不出来的东西（比如会动的地形、天气、昼夜、能交谈的人物、新的工具或能力），一条一句，写清缺什么。不要编造格式里没有的字段。

## 例子

${JSON.stringify(example)}`;

const ROOM = {
  type: 'object', required: ['id', 'name', 'at'],
  properties: {
    id: { type: 'string' }, name: { type: 'string' }, at: { type: 'array', items: { type: 'integer' } },
    size: { type: 'array', items: { type: 'integer' } }, floor: { type: 'number' },
    items: { type: 'array', items: { type: 'object', required: ['kind'], properties: { kind: { type: 'string' }, id: { type: 'string' }, name: { type: 'string' } } } },
    foes: { type: 'array', items: { type: 'string' } },
  },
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
      properties: { id: { type: 'string' }, name: { type: 'string' }, start: { type: 'string' }, goal: { type: 'string' }, rooms: { type: 'array', items: ROOM }, links: { type: 'array', items: LINK } },
    },
    expressed: { type: 'array', items: { type: 'string' } },
    unexpressed: { type: 'array', items: { type: 'string' } },
  },
};

/** The first ask for a wish; the dungeon gets the id given, and its keys and switches ids that start with it. */
export const firstPrompt = (wish, id) => `愿望：${wish}\n\n地牢的 id 用 "${id}"，钥匙、开关的 id 用 "${id}-" 开头。`;

/** The ask again: the last answer and the problems the judge found in it. */
export const fixPrompt = (wish, data, problems) => `愿望：${wish}\n\n你上次写的地牢说明：\n${JSON.stringify(data)}\n\n检查发现这些问题：\n${problems.map((p) => `- ${p}`).join('\n')}\n\n改好这些问题，其他地方尽量不动，整份重新给出（同样的 JSON 格式）。`;

/** Problems of a spec, as the checker and solver say them; and the plan. */
export function judgeSpec(spec) {
  const c = checkDungeon(spec);
  if (c.problems.length) return { problems: c.problems, stage: 'check' };
  const s = solveDungeon(spec);
  if (!s.ok) return { problems: s.problems, stage: 'solve', plan: s.plan };
  const names = { key: 'key door', switch: 'switch door', plate: 'plate door', breakable: 'breakable wall', crateLedge: 'crate ledge' };
  if (s.bypassed.length) {
    return {
      problems: s.bypassed.map((b) => `link ${b.link + 1} (${b.a} - ${b.b}): the ${names[b.via]} can be bypassed: the goal is reached without going through it. Every lock must be on the way to the goal: move it, or close the other way`),
      stage: 'bypassed', plan: s.plan,
    };
  }
  try { buildDungeon(spec); } catch (e) { return { problems: [e.message], stage: 'build' }; }
  return { problems: [], stage: 'ok', plan: s.plan, states: s.states };
}

