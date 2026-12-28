// What is carried and worn, and what each way to fight asks for. Materials are what the camp runs on: ore, fruit, a
// writ to hire with, a tonic. A plan can call them something else (kits/index.js words); the ids stay.
/** What a camp trades in, and the first blade. */
export function goods(s) {
  s.items=[
    {id:'amber',name:'琥珀晶',kind:'material',stack:99,value:4,text:'3 枚可替代一次防御升级的金币。晶矿、雪岭或击退夜袭获得。'},
    {id:'berry',name:'星莓',kind:'material',stack:99,value:3,text:'2 枚可在宠物背包强体或磨牙。草坡、林地或夜袭获得。'},
    {id:'ranger',name:'林卫雇佣令',kind:'material',stack:8,value:19,text:'每张可在空塔位派一名长弓林卫，另付 1 金。'},
    {id:'tonic',name:'松蜜药剂',kind:'consumable',value:5,stack:9,use:[{heal:8}],text:'立即恢复 8 点生命。'},
    {id:'camp-blade',name:'营地佩剑',kind:'gear',slot:'weapon',value:4,fight:{weapon:'blade'}},
    {id:'axe',name:'赤铜弯刀',kind:'gear',slot:'weapon',value:26,fight:{weapon:'cutlass',dmgMul:'x1.35'}},
    {id:'vest',name:'猎手软甲',kind:'gear',slot:'body',value:21,fight:{hpMax:'+8'}},
    {id:'seal',name:'锐锋坠饰',kind:'gear',slot:'charm',value:17,fight:{dmgMul:'x1.2'}},
  ];
}
export function emblems(s) {
  const emblems={berry:'berries',amber:'crystal',ranger:'writ',tonic:'honey'};
  for(const item of s.items) if(Object.hasOwn(emblems,item.id)) item.emblem=emblems[item.id];
}
/** What the fallen leave. kinds: the raid's own. */
export function spoils(s, kinds=['kind5','kind6']) {
  s.loot=[{id:'embers',entries:[{w:2,item:'amber',n:1},{w:1,item:'berry',n:1}]}];
  s.foeLoot={...Object.fromEntries(kinds.map(k=>[k,'embers'])),shell:'embers',monarch:'king'};
  s.loot.push({id:'king',entries:[{w:1,item:'amber',n:4}]});
}

/** Bow, spear, two shields, a staff. */
export function weapons(s) {
  s.items.push({id:'field-bow',name:'猎弓',kind:'gear',slot:'weapon',value:0,
    fight:{weapon:'bow'},text:'双手。先瞄准，按住攻击拉弓，松手射出。拉满更快更疼，箭会往下掉，远处抬高一点。同行伙伴追击目标。'});
  s.items.push({id:'long-spear',name:'营地长枪',kind:'gear',slot:'weapon',value:24,fight:{weapon:'spear',dmgMul:'x1.2'},
    text:'双手，拿着它不能举盾。够得远，直着捅。按住攻击再松手是收招，远处的敌人会把枪掷过去，记得捡回来。'});
  // The other hand (combat.js SHIELDS): of use with a weapon of one hand only.
  s.items.push({id:'wood-shield',name:'木盾',kind:'gear',slot:'off',value:10,fight:{shield:'wood'},
    text:'配单手武器。举起来能挡正面的刀和箭。换上双手武器时自己背到背上。'},
    {id:'iron-shield',name:'铁边盾',kind:'gear',slot:'off',value:26,fight:{shield:'iron',hpMax:'+3'},look:{tint:['#4b6472','#d8b24a']},
    text:'护住的面更宽，挡一下只费三分之一体力，举着走得慢些。'});
  s.items.push({id:'staff',name:'星木法杖',kind:'gear',slot:'weapon',value:28,
    fight:{weapon:'staff'},text:'双手。不用瞄准，按攻击就放，自己找正前方的敌人。20 米内，每发耗体力，不用卷轴。落点会波及旁边的敌人。按“元素”换。'});
  (s.start.bag ||= []).push({item:'field-bow',n:1,restore:true});
}

/** What a level of the hero is worth, and the blade fought with two buttons. */
export function hero(s) {
  // Durable camp improvements and personal experience have separate owners.
  s.grow ||= {hero:{}};
  delete s.grow.boons;
  s.progression=s.progression.filter(p=>p!=='boons');
  Object.assign(s.grow.hero,{persistent:true,xp:[12,32,62,102,152,212],share:.5,
    per:{fight:{hpMax:'+3',dmgMul:'x1.06'}},learn:[
      {at:3,name:'长途奔袭',about:'体力上限 +15',fight:{staminaMax:'+15'}},
      {at:5,name:'久战',about:'生命上限 +10',fight:{hpMax:'+10'}}
    ]});
  // The blade is fought with two buttons (src/act/chains.js TURN), and all of it is known from the start: a level makes the
  // hero harder to bring down, playing well comes from the hand. The bag still shows the map.
  s.turns=true;s.chains=true;s.joins=true;
  s.grow.chains={start:0,each:1,ids:[]};
}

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
  s.line?.camp?.grants?.unshift({ name: '新武器、盾和四套装备', about: '星木法杖 · 营地长枪 · 木盾 · 铁边盾 · 夜行 · 游侠 · 秘法 · 驯兽', once: true,
    items: ['staff', 'long-spear', 'wood-shield', 'iron-shield', ...s.items.filter((d) => d.set).map((d) => d.id)].map((item) => ({ item, n: 1 })) });
}
