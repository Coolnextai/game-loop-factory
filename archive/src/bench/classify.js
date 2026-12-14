// What kind of problem sent an answer back (docs/13 sections 1 and 3). Each
// class says where its cause should move to, so the bench can rank the work:
// the engine (the model does not write it), a fill-in (the format does not let
// it be wrong), an automatic repair, a static check, or nowhere (kept as is).
// The first class whose pattern matches wins; the review stage is always novelty.
export const CLASSES = [
  {
    id: 'provider', label: '模型出错或被打断', fix: '不是平台的问题：输出被截断、没有 key、余额不足、进程中断',
    test: [/^model:/, /^interrupted/, /^stopped$/, /余额|没有可用的模型 key/],
  },
  {
    id: 'change', label: '改一句没改到', fix: '设计说要动的数没动：补丁直接改到；改不到就交付能玩的版本并说明哪点没改到',
    test: [/^the change did not take/],
  },
  {
    id: 'edits', label: '补丁改不上', fix: '对上更多写法（缩进已容忍）；改不上的几处单独再问，不整份重来',
    test: [/^patch: edit \d+/, /^patch: the answer has no edits/],
  },
  {
    id: 'selftest', label: '自测、技巧时刻和规则对不上', fix: '引擎给自测场景工具和骨架；非主线自测不退回',
    test: [/^selftests\b/, /^skill moments\b/, /^browser self-test failed/],
  },
  {
    id: 'layout', label: '世界布局', fix: '世界生成器保证：地点间距、走得通的路、看得见的地标',
    test: [/^wanderer\b/, /^density\b/, /^reach\b/, /^horizon\b/, /^site \S+: \d+ of \d+ placed/, /^links? (carry|\S+ \()/, /sites' counts add up/,
      /^the spawn is under water/, /^world: big and full/, /takes \d+ ms to build/, /objectives? (is )?reachable/,
      /objects; scatter at least/, /ha of land above the water/],
  },
  {
    id: 'fight', label: '打架', fix: '敌人从套件原型里选、数值限定区间；生成点由引擎放在走得到的地方',
    test: [/^fight\b/, /^foes\b/, /fighting inhabitant/, /fight\.(type|hp)/, /foes fight in at least/, /dangerous and fight/, /is hostile: (give it a fight|describe the telegraph)/],
  },
  {
    id: 'xref', label: '前后对不上号、格式不对', fix: '规范化时自动修：未知 id、同名、按键写法、漏掉的地点',
    test: [/unknown (gear|biomes|verbs|principle)/, /names? unknown/, /is missing from the blueprint/, /name both a site and a hand-placed object/,
      /must be lowercase/, /id \(lowercase\) and name are required/, /input must start with the button/, /must list existing verb ids/,
      /verb ids must be unique/, /have the same input/, /needs a world object with id/, /^contract: observe during play: journal must be/,
      /^goal: null, or \{/, /kind must be weapon/, /a weapon's type is/],
  },
  {
    id: 'behavior', label: '规则行为', fix: '套件统一给：受伤后无敌、动作事件、消息限频、开局安全、醒来地点',
    test: [/^no death loop/, /^verbs are used/, /^alive\b/, /^messages\b/, /^start: the first ten seconds/, /^start: a newcomer walks out/, /^goal: (not done|where)/, /^failure:/,
      /^random play does not win/, /^text: keys/, /^perf\b/, /params are set .* but the rules never read/],
  },
  {
    id: 'contract', label: '契约、确定性、崩溃', fix: '引擎接口和静态检查',
    test: [/^contract\b/, /^determinism/, /^parity run/, /^state is plain JSON/, /^random players: no crash/, /hero kit \(contract/, /^hero: the player is the kit/,
      /^movement probe/, /^worker\b/, /^build:/, /^browser: the same inputs/, /^logic\.js has \d+ lines/, /^logic\.js does not parse/],
  },
  {
    id: 'content', label: '设计缺东西', fix: '填空：结构里写死数量和必填项',
    test: [/^have \d/, /^have at least/, /^at least/, /^list at least/, /^follow at least/, /\bsay (how|what|which|where)\b/, /describe its routine/,
      /give its rule with numbers/, /^core\b/, /^events:/, /^finds:/, /^ecology:/, /^gear\b/, /^premise:/, /^reskin:/, /^name at least one combo/,
      /is missing or empty/, /^the interactions must involve/, /^start\b/, /^climb:/, /^movement\./, /no objective list/, /^give these kinds a look/,
      /^event .*: say what happens/, /^verb \S+: name and does are required/, /fight\.hp|fight\.dmg/],
  },
  {
    id: 'novelty', label: '换皮、和别的游戏太像', fix: '设计阶段的评审照样查',
    test: [/too close to/, /^the title .* is taken/],
  },
  { id: 'browser', label: '浏览器', fix: '查浏览器里的报错', test: [/^browser:/] },
  { id: 'other', label: '其他', fix: '归类脚本还不认识：补一条规则', test: [] },
];

const BY_ID = new Map(CLASSES.map((c) => [c.id, c]));
export const classInfo = (id) => BY_ID.get(id) || BY_ID.get('other');

/** The class of one problem line, given the stage it came from. */
export function classify(stage, problem) {
  const s = String(problem || '');
  if (stage === 'review') return 'novelty';
  for (const c of CLASSES) if (c.test.some((r) => r.test(s))) return c.id;
  return 'other';
}

/** The distinct classes of one rejection (a stage's list of problems), in CLASSES order. */
export function classesOf(stage, problems = []) {
  const got = new Set(problems.map((p) => classify(stage, p)));
  return CLASSES.map((c) => c.id).filter((id) => got.has(id));
}
