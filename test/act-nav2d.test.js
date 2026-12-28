import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createNav2D} from '../src/act/nav2d.js';

// Walk every returned segment in original units, without calling the
// implementation's own clearance test as the oracle.
function walk(from, to, points, obstacles, radius) {
  assert.ok(points?.length > 1);
  assert.deepEqual(points.at(-1), to);
  for (const next of points) {
    const n = Math.ceil(Math.hypot(next.x - from.x, next.y - from.y) / radius * 25);
    for (let j = 0; j <= n; j++) {
      const t = n ? j / n : 0;
      const x = from.x + (next.x - from.x) * t, y = from.y + (next.y - from.y) * t;
      for (const o of obstacles) assert.ok(Math.hypot(o.x - x, o.y - y) >= o.r + radius - 1e-8);
    }
    from = next;
  }
}

test('平面绕障可换单位和坐标原点，终点精确，途中没有切过障碍', () => {
  for (const k of [.01, 1, 1000]) {
    const point = (x, y) => ({x: (x - 50000) * k, y: (y + 60000) * k});
    const a = point(1, 5), b = point(9, 5), o = {...point(5, 5), r: k};
    const {x,y} = point(0, 0);
    const nav = createNav2D({bounds:[x,y,x+10*k,y+10*k], radius:.4*k, obstacles:[o]});
    try {
      assert.deepEqual(nav.path(a, a), []);
      assert.equal(nav.clear(a, b), false);
      walk(a, b, nav.path(a,b), [o], .4*k);
      assert.equal(nav.path(a, o), null);
      assert.equal(nav.path(point(.1, 2), b), null);
      nav.put(0, {...point(5, 8), r:k});
      assert.deepEqual(nav.path(a, b), [b]);
    } finally { nav.dispose(); }
  }
});

test('已生成的地图能改位、堵死、重开，同一键替换后不留下旧障碍', () => {
  const a = {x:1,y:5}, b = {x:9,y:5};
  const o = {x:5,y:5,r:1};
  const nav = createNav2D({bounds:[0,0,10,10],radius:.4,obstacles:new Map([['a',o]])});
  try {
    const route = nav.path(a,b);
    walk(a, b, route, [o], .4);
    const other = {...route[0],r:.6};
    nav.put('a', other);
    nav.put('b', o);
    walk(a, b, nav.path(a,b), [other,o], .4);
    assert.ok(nav.remove('a'));
    nav.put('a', {x:5,y:1.5,r:1.7});
    nav.put('c', {x:5,y:8.5,r:1.7});
    assert.equal(nav.path(a,b), null);
    assert.ok(nav.remove('a'));
    assert.ok(nav.remove('c'));
    walk(a, b, nav.path(a,b), [o], .4);
    assert.ok(nav.remove('b'));
    assert.equal(nav.remove('b'), false);
    assert.deepEqual(nav.path(a,b), [b]);
  } finally { nav.dispose(); }
  nav.dispose();
  assert.throws(()=>nav.path(a,b), /释放/);
});

test('平面寻路拒绝无效输入，不把堵住的终点换成附近位置', () => {
  const bounds = [0,0,10,10];
  for (const radius of [-1,0,Infinity,5]) assert.throws(()=>createNav2D({bounds,radius}));
  const nav = createNav2D({bounds, radius:.35});
  try {
    const a = {x:1,y:1}, b = {x:9,y:9};
    nav.put('x',{...b,r:.1});
    assert.throws(()=>nav.put('x',{...b,r:-1}));
    assert.equal(nav.path(a,b),null);
    assert.equal(nav.path(b,a),null);
    assert.equal(nav.path(a,{x:3,y:NaN}),null);
    assert.equal(nav.clear(a,{x:10,y:5}),false);
    assert.equal(nav.clear(a,{x:0,y:3}),false);
  } finally { nav.dispose(); }
});

test('靠近被占用的中心，正面被挡时绕行，终点仍需进入指定范围', () => {
  for (const scale of [.01, 1, 1000]) {
    const p = (x,y) => ({x:(x-50000)*scale,y:(y+60000)*scale});
    const {x,y}=p(0,0), start=p(1,5), center=p(8,5);
    const radius=.25*scale, range=2*scale;
    const target={...center,r:scale}, block={...p(6,5),r:.7*scale};
    const nav=createNav2D({bounds:[x,y,x+10*scale,y+10*scale],radius,obstacles:[target,block]});
    try {
      assert.equal(nav.path(start,center),null);
      assert.equal(nav.path(start,p(6,5)),null);
      const route=nav.pathWithin(start,center,range), last=route?.at(-1);
      assert.ok(last && Math.hypot(last.x-center.x,last.y-center.y)<=range);
      walk(start,last,route,[target,block],radius);
      assert.deepEqual(nav.pathWithin(last,center,range),[]);
      assert.equal(nav.pathWithin(start,center,scale),null);
      assert.equal(nav.pathWithin(center,start,range),null);
      assert.ok(nav.remove(1));
      const direct=nav.pathWithin(start,center,range);
      assert.equal(direct.length,1);
      assert.ok(Math.hypot(direct[0].x-center.x,direct[0].y-center.y)<range);
      assert.equal(nav.path(start,center),null);
      nav.put(0,{...p(4,2),r:scale});
      assert.deepEqual(nav.pathWithin(start,center,0),[center]);
    } finally { nav.dispose(); }
  }
});

test('互动范围不能让角色穿墙，允许刚好相切，不允许超距、无效范围或已释放的地图', () => {
  const a={x:1,y:5}, b={x:8,y:5};
  const nav=createNav2D({bounds:[0,0,10,10],radius:.25,obstacles:[{...b,r:1}]});
  try {
    const contact=nav.pathWithin(a,b,1.25)?.at(-1);
    assert.deepEqual(contact,{x:6.75,y:5});
    assert.equal(nav.pathWithin(a,b,1.249999),null);
    assert.equal(nav.pathWithin(a,{x:NaN,y:5},2),null);
    for (const r of [Infinity,-1,NaN]) assert.throws(()=>nav.pathWithin(a,b,r),/范围/);
    for (const y of [1,3,5,7,9]) nav.put('wall'+y,{x:4,y,r:1});
    assert.equal(nav.pathWithin(a,b,2),null);
    assert.equal(nav.pathWithin(a,b,0),null);
    for (const y of [3,5,7]) nav.remove('wall'+y);
    assert.ok(nav.pathWithin(a,b,2)?.length);
  } finally { nav.dispose(); }
  assert.throws(()=>nav.pathWithin(a,b,2),/释放/);
});

test('从一个物体边缘到另一个物体边缘，转角简化后也不能切进圆内', () => {
  const left={x:9,y:33,r:2.5}, right={x:81,y:33,r:2.5};
  const obstacles=[left,{x:45,y:33,r:4.5},right,{x:33,y:45,r:1},{x:57,y:45,r:1}];
  const nav=createNav2D({bounds:[0,0,90,66],radius:1,obstacles});
  try {
    let from={x:5.4,y:33};
    for (const goal of [right,left]) {
      const path = nav.pathWithin(from,goal,3.75);
      const end=path?.at(-1);
      assert.ok(end && Math.hypot(end.x-goal.x,end.y-goal.y) < 3.75);
      assert.notDeepEqual(path[0],from);
      walk(from,end,path,obstacles,1);
      from=end;
    }
  } finally { nav.dispose(); }
});
