// World units are metres and seconds. Aim once, then fly freely. No target
// reference survives the release. This also lets a crossing body intercept.
export function shotVelocity(origin, point, speed, gravity = 0, motion = null) {
  let x, y, z, time = 0;
  // Solve |d + g t² / 2|² = v² t² for the early (low) arc. Use the
  // rationalized root at short distances. Beyond reach aim at maximum range.
  for (let i = 0; i < (motion ? 4 : 1); i++) {
    x = point[0] - origin[0] + (motion?.[0] || 0) * time;
    y = point[1] - origin[1];
    z = point[2] - origin[2] + (motion?.[2] || 0) * time;
    const d2 = x*x + y*y + z*z;
    if (d2 < 1e-10) return [0, 0, speed];
    const b = speed*speed - gravity*y, disc = b*b - gravity*gravity*d2;
    if (disc < 0 || b <= 0) {
      const tilt = Math.PI/4 + Math.atan2(y, Math.hypot(x,z))/2;
      const h = speed * Math.cos(tilt) / (Math.hypot(x,z) || 1);
      return [x*h, speed*Math.sin(tilt), z*h];
    }
    time = Math.sqrt(2*d2 / (b + Math.sqrt(disc)));
  }
  return [x/time, y/time + gravity*time/2, z/time];
}

// Both the pivot and the offset are whitebox data. Rotate the socket to
// the lead angle before committing to a trajectory. A foe inside the
// barrel still lies in front of the tip.
export function swivelOrigin(base, socket, target, speed, grav) {
  const [side,y,length]=socket;
  const c=target.ch, [x,h,z]=c.feet;
  const end=[x,h+(c.T.hover || 0)+c.T.height*.6,z];
  const reach=Math.min(length, Math.max(0, Math.hypot(x-base[0],z-base[2])-.25));
  let angle=Math.atan2(x-base[0],z-base[2]);
  const pivot=[base[0],base[1]+y,base[2]];
  const offset=()=>[pivot[0]+reach*Math.sin(angle)+side*Math.cos(angle),pivot[1],
    pivot[2]+reach*Math.cos(angle)-side*Math.sin(angle)];
  for(let i=0;i<2;i++) {
    const v=shotVelocity(offset(),end,speed,grav,c.vel);
    angle=Math.atan2(v[0],v[2]);
  }
  return {origin:offset(),pivot};
}

// Entry fraction on a finite segment, including the two end caps. Infinity
// means no contact. Intersect horizontal and vertical intervals separately.
export function contact(pos, delta, base, radius, height) {
  const x = pos[0]-base[0], y = pos[1]-base[1], z = pos[2]-base[2];
  const [dx,dy,dz] = delta;
  const a = dx*dx + dz*dz, b = x*dx + z*dz, c = x*x + z*z - radius*radius;
  let lo = 0, hi = 1;
  if (a < 1e-12) {
    if (c > 0) return Infinity;
  } else {
    const disc = b*b - a*c;
    if (disc < 0) return Infinity;
    const d = Math.sqrt(disc);
    lo = Math.max(lo, (-b-d)/a);
    hi = Math.min(hi, (-b+d)/a);
    if (hi < lo) return Infinity;
  }
  if (Math.abs(dy) < 1e-10) {
    if (y < 0 || y > height) return Infinity;
  } else {
    const p = -y/dy, q = (height-y)/dy;
    lo = Math.max(lo, Math.min(p,q));
    hi = Math.min(hi, Math.max(p,q));
  }
  return hi >= lo ? lo : Infinity;
}

// A low, directional obstacle. Clip the segment in its local frame so
// arrows over the top pass even when aimed along the face of the wall.
export function spanContact(p, d, o) {
  const c=Math.cos(o.yaw || 0), s=Math.sin(o.yaw || 0), x=p[0]-o.at[0], z=p[2]-o.at[2];
  const pos=[x*c-z*s,p[1]-o.at[1]-o.height/2,x*s+z*c];
  const ray=[d[0]*c-d[2]*s,d[1],d[0]*s+d[2]*c];
  const half=[o.span[0]/2,o.height/2,o.span[1]/2];
  let lo=0, hi=1;
  for(let i=0;i<3;i++){
    if(Math.abs(ray[i])<1e-10){if(Math.abs(pos[i])>half[i])return Infinity; continue;}
    const a=(-half[i]-pos[i])/ray[i], b=(half[i]-pos[i])/ray[i];
    lo=Math.max(lo,Math.min(a,b));hi=Math.min(hi,Math.max(a,b));
    if(hi<lo)return Infinity;
  }
  return lo;
}

// Exact displacement for constant gravity. Sweep the tip across short
// chords (under 4 mm sag at g=28) and resolve ONLY the first contact.
export function advance(ar, dt, ray, targets, fighters, valid, land) {
  const g = ar.spec.grav || 0;
  while (dt > 1e-9 && !ar.done && ar.stuck < 0) {
    const h = Math.min(dt, 1/30);
    dt -= h;
    const v = ar.vel, p = ar.pos;
    const d = [v[0]*h, (v[1]-g*h/2)*h, v[2]*h];
    const len = Math.hypot(...d);
    if (!len) return;
    const wall = ray(p, [d[0]/len,d[1]/len,d[2]/len], len, ar.from.ch?.collider);
    let t = wall ? wall.dist/len : Infinity, object, victim;
    for (const o of targets) {
      if (o.id === ar.from.id || o.active === false) continue;
      const k = o.span ? spanContact(p,d,o) : contact(p,d,o.at,o.radius,o.height);
      if (k < t) { t = k; object = o; }
    }
    // Most of a large map is nowhere near this flight segment. Only
    // reject bodies outside its swept extent, including fast straight shots.
    const x0=p[0]+Math.min(0,d[0]), x1=p[0]+Math.max(0,d[0]);
    const z0=p[2]+Math.min(0,d[2]), z1=p[2]+Math.max(0,d[2]);
    for (const f of fighters) {
      if (f.dormant || f.gone) continue;
      const q=f.ch.feet, r=f.ch.T.radius+.08;
      if(q[0]<x0-r || q[0]>x1+r || q[2]<z0-r || q[2]>z1+r) continue;
      // where it is seen: the air under one that flies is air
      const up=f.ch.T.hover, k = contact(p,d,up?[q[0],q[1]+up,q[2]]:q,r,f.ch.T.height);
      if (k < t && valid(f,ar)) { t = k; victim = f; }
    }
    const step = Math.min(1,t);
    ar.pos = [p[0]+d[0]*step,p[1]+d[1]*step,p[2]+d[2]*step];
    v[1] -= g*h*step;
    if (victim) {
      const result = land(ar,victim,p);
      if (result === 'dodge') {
        (ar.passed ??= new Set()).add(victim);
        dt += h*(1-step);
      } else ar.done = true;
    } else if (t <= 1) {
      ar.stuck = 0;
      object?.hit?.(ar);
      ar.onSolid?.(object || wall);
    }
  }
}
