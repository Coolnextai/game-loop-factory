// The camp as a place to build: squares of three metres. What works stands in a
// square, what keeps out stands on the lines between them, so a camp is laid out
// in rows whatever order it was bought in. From the outside in: things to slow a
// raid, the wall with its gate, the yard, the fire. The camp grows a little by
// itself, far less than a walk outside brings home.
import {cargo} from '../src/act/kits/elements.js';
import {benches} from '../src/act/kits/workshops.js';
import {CELL,FRAME,ramparts} from '../src/act/kits/ramparts.js';


export function camp(s) {
  const line=s.line, plan=line.camp;
  Object.assign(plan,{cell:CELL,frame:FRAME});
  ramparts(s);
  benches(s);
  s.field.cargo=cargo();
  // No trunk stands in the outer line.
  for(const [id,x,z] of [['area-0-2',-6.4,-15.6],['area-0-5',-15.2,-7.4]]){
    const tree=s.pieces.find(p=>p.id===id);
    if(tree)Object.assign(tree,{at:[x,tree.at[1],z]});
  }
  // Raiders make for the gate. Axes go for whatever stands nearest.
  s.waves.watch.chapters[0].brief='先守北关，再守西峡，最后两路齐攻 · 拉道木墙留个门，塔放墙后';
  s.waves.watch.chapters[1].brief='断桥与林哨 · 墙外铺陷阱，弩塔守门，伏击破门斧手';
  return s;
}
