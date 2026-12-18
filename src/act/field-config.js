// A single, centred, walkable terrain. Changing its extent keeps distances
// between placed things unchanged. Moving a habitat is a separate decision.
import { CATCH } from './mods/catch.js';

export const FIELD = { min: 24, max: 240, edge: 1 };
const entries = (ctx) => Object.entries(ctx.levels).flatMap(([lv, spec]) => {
  const land = (spec.pieces || []).filter((p) => p.kind === 'terrain');
  const [t] = land;
  if (land.length !== 1 || t.at?.[0] || t.at?.[2] || !spec.spawnGround || !spec.spawn) return [];
  // A sea floor has its own coastline, water and landing places. Moving the
  // edge of that mesh would not create walkable land.
  if (t.base < 0 || !t.size?.every((n) => n >= FIELD.min && n <= FIELD.max)) return [];
  return [{ id: lv, lv, obj: t, spec, name: ctx.label(lv) }];
});
export function onLand(size, [x, z]) {
  return Math.abs(x) <= size[0] / 2 - FIELD.edge && Math.abs(z) <= size[1] / 2 - FIELD.edge;
}
function recheck(e, ctx) {
  const { lv, spec } = e;
  for (const p of spec.pieces) if (p.pet || p.catch) ctx.added.critters.push({ lv, id: p.id });
  if (spec.waves) ctx.added.waves.push(lv);
}
// A neutral start on a single field normally faces north. If the
// north edge is nearer than the midline, look back into the field.
// Do not aim at a hidden encounter or change authored camera angles.
export function fieldHeading(level) {
  const view = level.views.start;
  if (!view || level.spawnYaw || view.yaw || view.camYaw != null || view.pitch != null || view.dist != null ||
      level.terrains.length !== 1 || !level.spawn.every((v, i) => v === view.at[i])) return null;
  const [land] = level.terrains;
  const [x, , z] = level.spawn;
  // A nearby companion can be the intended first interaction.
  if (level.foes.some((f) => f.pet && Math.hypot(f.at[0] - x, f.at[2] - z) <= CATCH.reach)) return null;
  const north = land.z0 + (land.nz - 1) * land.cell;
  if (land.base < 0 || north - z >= z - land.at[2]) return null;
  return Math.atan2(land.at[0] - x, land.at[2] - z);
}

export const FIELD_CONFIG = {
  id: 'field', name: '地形与出发点', store: { entries },
  about: '单位米。北是 +z，东是 -x。改变边界不移动地物，另改 wild 的 x 和 z 决定需要走多远。缩小前注意各处仍要在地图内。',
  note({ obj, spec }) {
    const hills = (obj.features || []).filter((f) => f.type === 'plateau').slice(0, 24);
    const routes = spec.line?.lanes || [];
    return [hills.length && '高地中心、宽长、高 ' + hills.map((h) => `[${h.at}] [${h.size}] ${h.h}`).join('，'),
      routes.length && '路点 ' + routes.map((r) => r.name + ' ' + JSON.stringify(r.path)).join('，')].filter(Boolean).join('。');
  },
  fields: [
    ...['width', 'depth'].map((k, i) => ({ k, name: i ? '南北长度' : '东西宽度', type: 'number', int: true, min: FIELD.min, max: FIELD.max, unit: ' 米',
      get: (e) => e.obj.size[i], set(e, v, ctx) { e.obj.size[i] = v; recheck(e, ctx); } })),
    ...['startX', 'startZ'].map((k, i) => ({ k, name: i ? '出发点 Z' : '出发点 X', type: 'number', min: -FIELD.max / 2, max: FIELD.max / 2, unit: ' 米',
      get: (e) => e.spec.spawn[i * 2], set(e, v, ctx) {
        e.spec.spawn[i * 2] = v;
        if (e.spec.views?.start) e.spec.views.start.at = [...e.spec.spawn];
        recheck(e, ctx);
      } })),
  ],
  // Validate the completed set of edits. Order must not decide whether a
  // resize and a move can be made together.
  check(ctx) {
    const bad = [];
    for (const { lv, obj, name } of entries(ctx)) {
      const spec = ctx.activeSpec(lv);
      const inBounds = (at, label) => {
        if (!onLand(obj.size, at)) bad.push(name + '的' + label + '超出地形，请移到界内，离边缘至少 ' + FIELD.edge + ' 米');
      };
      inBounds([spec.spawn[0], spec.spawn[2]], '出发点');
      for (const p of spec.pieces) if ((p.pet || p.kind === 'post' || p.kind === 'spawner') && p.at) inBounds([p.at[0], p.at[2]], p.name || p.id);
      if (spec.line?.guard?.at) inBounds(spec.line.guard.at, '守点');
      for (const l of spec.line?.lanes || []) for (const a of l.path || []) inBounds(a, l.name || l.id);
    }
    return bad;
  },
};
