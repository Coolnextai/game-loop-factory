// Four ways to play, each with two pieces to earn by playing that way. No giver and no hand-in: what is done counts by
// itself (quests.js: auto), the piece goes into the bag, and both worn together add the set's own.
export function sets(s) {
  s.wardrobe = true; // each kit's coat shows as its set, and the bag lets the looks be picked apart from it (attire.js)
  const kit = (id, name, n, way, body, charm) => {
    const set = { id, name, n: 2, ...way };
    for (const [slot, p] of [['body', body], ['charm', charm]]) {
      s.items.push({ id: p.id, name: p.name, kind: 'gear', slot, value: 24, fight: p.fight, ...(p.move ? { move: p.move } : {}), set,
        look: { tint: n } });
      (s.quests ||= []).push({ id: 'set-' + p.id, name: p.name, set: id, auto: true, text: p.task,
        goal: { count: p.count, n: p.n }, reward: [{ give: p.id }] });
    }
  };
  kit('night', '夜行套', ['#3c3566', '#8f7bd8'], { fight: { stealth: 'x0.6', dmgMul: 'x1.15' } },
    { id: 'night-cloak', name: '夜行斗篷', fight: { hpMax: '+5' }, move: { crouchSpeed: 'x1.3' }, task: '从背后偷袭', count: 'feat:backstab', n: 2 },
    { id: 'night-bell', name: '无声铃', fight: { ambush: 'x1.5' }, task: '从背后偷袭', count: 'feat:backstab', n: 5 });
  kit('archer', '游侠套', ['#2d6a4c', '#d8b24a'], { fight: { rangedMul: 'x1.2' }, move: { run: 'x1.06' } },
    { id: 'archer-cape', name: '游侠披肩', fight: { hpMax: '+5', rangedMul: 'x1.1' }, task: '用弓打倒敌人', count: 'feat:shot', n: 5 },
    { id: 'archer-eye', name: '鹰眼坠', fight: { rangedMul: 'x1.15' }, task: '元素箭打中克制的敌人', count: 'feat:counter-bow', n: 8 });
  kit('mage', '秘法套', ['#5b3a8c', '#7fe6ff'], { fight: { elementMul: 'x1.25', castCost: 'x0.65' } },
    { id: 'star-robe', name: '星纹长袍', fight: { hpMax: '+4', staminaMax: '+30' }, task: '法杖打中克制的敌人', count: 'feat:counter-staff', n: 6 },
    { id: 'star-ring', name: '四象环', fight: { elementMul: 'x1.2' }, task: '法杖点着油、冻住水或引雷过水', count: 'feat:react', n: 3 });
  kit('tamer', '驯兽套', ['#8a4b2c', '#ffb25c'], { fight: { petMul: 'x1.25', patrols: '+1' } },
    { id: 'tamer-coat', name: '驯兽皮甲', fight: { hpMax: '+7' }, task: '收服伙伴', count: 'caught', n: 2 },
    { id: 'tamer-whistle', name: '兽牙哨', fight: { petMul: 'x1.2' }, task: '伙伴打倒敌人', count: 'feat:pet', n: 6 });
  // The test menu hands them over at once (playtest.js), beside the scrolls and the materials.
  s.line.camp.grants.unshift({ name: '新武器、盾和四套装备', about: '星木法杖 · 营地长枪 · 木盾 · 铁边盾 · 夜行 · 游侠 · 秘法 · 驯兽', once: true,
    items: ['staff', 'long-spear', 'wood-shield', 'iron-shield', ...s.items.filter((d) => d.set).map((d) => d.id)].map((item) => ({ item, n: 1 })) });
}
