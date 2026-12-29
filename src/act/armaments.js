// A level owns its equipment and its named sets of moves. The only link between
// them is strikes[weaponId]. Keep both the inventory and the source clips intact.
import { armed, RUNGS } from './chains.js';
import { WEAPONS } from './weapons.js';
import { looksOf } from './looks.js';
import { strikeSpec, strikeImpact } from './strikes.js';

const triple = p => Array.isArray(p) && p.length === 3 && p.every(Number.isFinite);
const contains = (parts, p) => parts.some(({at,size}) =>
  p.every((v,i) => Math.abs(v - at[i]) <= size[i]/2 + 1e-5));

// Clip the entire contact segment against the union of the visible parts.
// Endpoints alone could span an empty gap between two disconnected pieces.
function covered(parts, [a,b]) {
  const spans=[];
  for (const {at,size} of parts) {
    let low=0, high=1;
    for (let k=0;k<3;k++) {
      const d=b[k]-a[k], c=at[k]-a[k], half=size[k]/2+1e-5;
      if (!d) {
        if (Math.abs(c)>half) { high=-1; break; }
        continue;
      }
      low=Math.max(low,c/d-half/Math.abs(d));
      high=Math.min(high,c/d+half/Math.abs(d));
    }
    if(low<=high) spans.push([low,high]);
  }
  let end=0;
  for (const [lo,hi] of spans.sort((x,y)=>x[0]-y[0])) {
    if(lo>end) return false;
    end=Math.max(end,hi);
    if(end>=1) return true;
  }
  return false;
}

export function heldShape({ id, name, armament: shape }) {
  const { parts, grip2 = 0, edge, radius } = shape;
  if (!Array.isArray(parts) || !parts.length || parts.some(p => !triple(p?.at) ||
      !triple(p.size) || p.size.some(v => v <= 0))) throw Error(id + ' 的装备几何无效');
  if (!Number.isFinite(grip2) || !contains(parts,[0,0,0]) || !contains(parts,[0,grip2,0]))
    throw Error(id + ' 的握点必须落在实物上');
  if (!Array.isArray(edge) || edge.length !== 2 || !edge.every(triple) || !covered(parts,edge)
      || !Number.isFinite(radius) || radius < 0) throw Error(id + ' 的接触段或半径无效');
  // Store a drawn item over its centre when put away, independent of grip position.
  const lo = Math.min(...parts.map(p => p.at[1]-p.size[1]/2));
  const hi = Math.max(...parts.map(p => p.at[1]+p.size[1]/2));
  const lie = shape.lie ?? { turn:[0,Math.PI], at:[0,(hi+lo)/2+.38,0] };
  return { id, name, socket:'hand', sheath:'back', lie, parts, grip2, edge, radius };
}

// A named set is complete. Missing slots never silently fall through to a
// stock animation. Plain per-weapon patches keep their original semantics.
function actionMap(look, set) {
  if (!set?.a1) throw Error(look.name + ' 缺少起手动作 a1');
  const moves = {};
  for (const [slot, action] of Object.entries(set)) {
    if (!/^(?:[ah][1-4]|run|roll|guard|open|air)$/.test(slot)) throw Error('未知出手位置 ' + slot);
    if (!action.motion?.take || !action.timing || !action.contact?.from)
      throw Error(slot + ' 需要动作片段、出手时长和实际接触点');
    const base = { name:action.name || slot, dmg:0, knock:0, poise:0, lunge:0,
      air:slot==='air', chain:null, swing:action.motion.swing };
    moves[slot] = strikeImpact(strikeSpec(base, action),action.impact);
  }
  for (let i=2;i<=RUNGS;i++) if (moves['a'+i] && !moves['a'+(i-1)]) throw Error('连击缺少 a'+(i-1));
  const reach = Math.max(...look.parts.map(p => Math.hypot(...p.at)+Math.hypot(...p.size)/2));
  const w = armed({ name:look.name, hands:look.grip2 ? 2 : 1, planted:true, moves, reach, arc:0 });
  w.combo = w.combo.filter(Boolean);
  return w;
}

export function bindArmaments({items = [], looks, actionSets, strikes}) {
  const custom = items.filter(i => i.armament);
  const source = looksOf(looks);
  if (!custom.length && !actionSets && !Object.values(strikes ?? {}).some(s=>typeof s==='string'))
    return {weapons:WEAPONS, looks:source, strikes};
  const worn = {...source}, weapons = {...WEAPONS}, bound = {...strikes};
  for (const item of custom) {
    const { id } = item;
    if (!id || id in worn || id in weapons || item.kind !== 'gear' || item.slot !== 'weapon')
      throw Error('自定义武器需要唯一的物品编号 ' + id);
    worn[id] = heldShape(item);
  }
  for (const id of new Set([...custom.map(i => i.id), ...Object.keys(bound)])) {
    const ref = bound[id];
    if (typeof ref !== 'string' && Object.hasOwn(WEAPONS,id)) continue;
    if (worn[id]?.socket !== 'hand') throw Error('找不到手持装备 ' + id);
    if (typeof ref === 'string' && !Object.hasOwn(actionSets ?? {},ref)) throw Error('找不到动作集 ' + ref);
    const set = typeof ref === 'string' ? actionSets[ref] : ref;
    worn[id] = {...worn[id], boundMoves:true};
    weapons[id] = actionMap(worn[id],set);
    bound[id] = set;
  }
  return {weapons, looks:worn, strikes:bound};
}
