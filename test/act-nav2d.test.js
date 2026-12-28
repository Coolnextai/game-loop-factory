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
