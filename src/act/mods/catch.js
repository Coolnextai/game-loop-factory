// Gameplay: creatures to catch (样板关 SP.19, docs/22 §4 layer 3: "加个捉精灵"). A foe with catch: <item id>
// is a creature: its kind has critter: true (combat.js: it never fights, it runs from the hero, and worn
// down it is never killed but stands dazed for a few seconds). Dazed, F next to it catches it: it is gone
// and the item is in the bag (a bounty can ask for it: goal { has }); asleep counts as dazed. A creature
// that comes to its senses runs again.
//   level: foes [{ kind: 'foe', type: <a kind with critter: true>, catch: <item id>, ... }]
//   events: { type: 'caught', id, item, text }, { type: 'loose', id, text } (F on one still on its feet),
//           { type: 'full', id, item, text } (the bag full: it stays)
export const CATCH = { reach: 1.9 };
const hyp = (x, z) => Math.sqrt(x * x + z * z);

export function createCatch({ level, hero, combat, world, react }) {
  if (!combat || !world) throw new Error('catching needs the fight and the world');
  const ids = new Map(level.foes.filter((f) => f.catch).map((f) => [f.id, f.catch]));
  const bag = world.bag;
  for (const item of new Set(ids.values())) if (!bag.def(item)) throw new Error(`a creature to catch is the item ${item}, which the game has no definition for`);
  const events = [];
  const caught = new Set();
  let partners,attempt;
  const rule=f=>f?.pet && level.pets?.capture?.tiers[level.pets.kinds[f.type].tier];
  // Render and judge the same simulation sample. The first press only
  // attaches the line. Each successful press starts a fresh pass.
  function meter(){
    if(!attempt)return null;
    const {f,elapsed,hits}=attempt, t=rule(f);
    const x=1-Math.abs(1-(elapsed*2/t.period)%2);
    const mid=hits%2 ? .39 : .65, left=mid-t.width/2;
    return {id:f.id,name:f.name,quality:t.name,x,left,width:t.width,hits,need:t.hits,
      ok:x>=left && x<=left+t.width,seconds:Math.max(0,f.dazed||0)};
  }
  const live = () => combat.foes.filter((f) => (ids.has(f.id) || f.pet) && !caught.has(f.id)
    && !f.gone && !f.dormant && (!react || react.has(f, 'catchable')));
  const near = () => {
    // Both the prompt and the action stop during the fall and respawn.
    if (combat.hero?.hp <= 0) return null;
    let best = null; let d0 = CATCH.reach;
    for (const f of live()) {
      if (f.obscured) continue;
      const d = hyp(f.ch.feet[0] - hero.feet[0], f.ch.feet[2] - hero.feet[2]);
      if (d >= CATCH.reach || Math.abs(f.ch.feet[1] - hero.feet[1]) >= 2) continue;
      if(rule(f) && !combat.clearLine(combat.hero,f))continue;
      if(f===attempt?.f)return {f,d};
      const timed = f.dazed > 0, urgent = best?.dazed > 0;
      if (timed !== urgent ? timed : d < d0) { d0 = d; best = f; }
    }
    return best ? { f: best, d: d0 } : null;
  };
  const name = (f) => f.pet ? f.name : bag.def(ids.get(f.id)).name;
  return {
    events,meter,
    get binding(){return !!attempt;},
    join(mods) { partners = mods.find((m) => m.recruit); },
    step(dt, intent) {
      events.length = 0;
      if(attempt){
        const f=attempt.f;
        if(!(f.asleep || f.dazed>0) || near()?.f!==f){
          attempt=null;
          if(f.dazed>0)events.push({type:'loose',id:f.id,text:'离得太远，靠近后重新收服'});
          return;
        }
        if(!intent.talkPressed)attempt.elapsed+=dt;
      }
      if (!intent.talkPressed) return;
      const n = near(); if (!n) return;
      const f = n.f;
      if (!(f.dazed > 0) && !f.asleep) {
        const text = rule(f) ? name(f)+' · '+rule(f).name+' · 打晕后靠近，在亮区按准 '+rule(f).hits+' 次' : f.pet ? `${name(f)} · 打晕后 ${f.def.dazed || 5} 秒内靠近捉住` : `${name(f)}还精神着，先打晕它`;
        events.push({ type: 'loose', id: f.id, text }); return;
      }
      const t=rule(f);
      if(t){
        const crowded=!attempt && partners?.full?.();
        if(crowded){events.push({type:'cannot',id:f.id,text:crowded});return;}
        if(!attempt){attempt={f,elapsed:0,hits:0};return;}
        if(!meter().ok){
          attempt=null;
          // Wake with the same health as a natural escape. Never let a
          // miss turn into a lethal blow or a free capture on the next tap.
          f.dazed=0;f.asleep=false;f.aware=true;f.escapedBind=true;
          f.hp=Math.min(f.hpMax,f.wakeHp||f.hpMax);f.wakeHp=0;
          events.push({type:'loose',id:f.id,text:'没按准，'+name(f)+'挣脱了'});
          return;
        }
        attempt.elapsed=0;
        if(++attempt.hits<t.hits)return;
      }
      const item = ids.get(f.id);
      if (f.pet) {
        const completed=attempt?.hits;
        attempt=null;
        if (!partners?.recruit(f,completed)) { events.push({ type: 'cannot', id: f.id, text: '这只伙伴没能入队' }); return; }
      } else if (!bag.give(item, 1, { id: f.id })) { events.push({ type: 'full', id: f.id, item, text: '背包满了，装不下' }); return; }
      caught.add(f.id);
      f.gone = true; f.ch.collider.setEnabled(false);
      if (combat.lock === f) combat.lock = null;
      const result = f.pet ? { id: f.id, partner: f.type } : { id: f.id, item };
      world.emit('caught', result);
      events.push({ type: 'caught', ...result, text: f.pet ? partners.welcome?.(f.id) || `${name(f)}入队了` : `捉住了${name(f)}` });
    },
    candidate() { return near()?.f?.id; },
    // During the short capture window a nearby chest must not steal the key.
    // An active tool still owns it, and a sleeping animal can wait.
    reach() { const n = near(); return n ? (n.f.dazed > 0 ? 0 : n.d) : Infinity; },
    spot() { const n = near(); return n ? { at: n.f.ch.feet, name: name(n.f), actor: n.f.id, timed: n.f.dazed > 0, capture:meter(), h: n.f.ch.T.height } : null; },
    act() {
      const f = near()?.f;
      if (!f) return null;
      if(rule(f) && (f.asleep||f.dazed>0))return attempt?'收紧':'开始收服';
      return f.pet && !f.asleep && !(f.dazed > 0) ? '怎么捉' : '捉住';
    },
    reset() { caught.clear();attempt=null; },
    readout() { return { caught: [...caught], left: live().map((f) => ({ id: f.id, dazed: f.dazed > 0 })) }; },
    text() { const l = live(); return l.length ? `还有 ${l.length} 只可以捉` : ''; },
  };
}

export const MOD = {
  id: 'catch', name: '捉精灵',
  // the part it is in a game (parts.js, SU.18): which group, where it is looked at, and, off, the game without it
  // where it hangs on a game's skeleton (design.js HANG, SC.14): which loop, which line, which sorts of resource it moves, the moment's verbs
  hang: { loop: 'moment', verbs: ['fight'], moves: ['goods'], choice: '打晕了捉活的，还是直接打倒', cost: '要追上它、下手要轻', answer: '它们会跑，挨了打会逃' },
  part: { group: 'play', stage: 'try', show: { keys: ['attack', 'use'], onMap: (s) => s.pieces?.some((p) => p.catch || p.pet), mine: (p) => !!(p.catch || p.pet),
    fields: (s) => s.pets ? { pets: s.pets } : {} }, about: '打晕或趁睡着按 F 捉。悬赏猎物进背包，能入队的进伙伴名册' },
  off: (spec) => ({ ...spec, pieces: (spec.pieces || []).filter((p) => !(p.kind === 'foe' && (p.catch || p.pet))) }),
  uses: (level) => level.foes.some((f) => f.catch || f.pet), create: (ctx) => createCatch(ctx),
};
