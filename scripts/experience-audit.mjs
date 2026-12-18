// Offline qualification of a real work. The usual first draft does not run
// these extra strategies. Run with --help for the bounded counterfactuals.
import fs from 'node:fs';
import path from 'node:path';
import { digest, runtimeId, receipt } from './review-receipt.mjs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import R from '@dimforge/rapier3d-compat';
import { parseWork } from '../platform/src/works.js';
import { apply } from '../src/act/remake.js';
import { firstMap } from '../src/act/first-layout.js';
import { withParts } from '../src/act/parts.js';
import { reviewExperience } from '../src/act/experience.js';
import { meet, retryEncounter } from '../src/act/first-journey.js';
import { proveNights } from '../src/act/hold.js';

export function recording(id) {
  if (!/^[a-z][a-z0-9-]*$/.test(id)) throw new Error('无效的记录名');
  const source = new URL('../docs/data/acceptance/' + id + '.json', import.meta.url);
  const { build, wish, answer, edits, sha256, beforeRetry, checks } = JSON.parse(fs.readFileSync(source, 'utf8'));
  const game = { camp: firstMap(answer), dungeons: {} };
  const version = (game, i, wish, before) => {
    const fingerprint = digest(game);
    if (fingerprint !== sha256[i]) throw new Error(id + ' 第 ' + i + ' 次修改与原试玩文件不符。请核对转换和修改记录。');
    return { build, game, version: i, fingerprint, wish, before, checks };
  };
  const before = beforeRetry && { start: { gold: beforeRetry.startGold }, line: { guard: beforeRetry.guard } };
  const rows = [version(game, 0, wish, before)];
  for (const [i, edit] of edits.entries()) {
    const from = rows.at(-1).game;
    const r = apply(from.camp.name, from, edit.changes);
    if (r.why) throw new Error(r.why);
    rows.push(version(r.game, i + 1, edit.wish, from.camp));
  }
  return rows;
}

// One strategy, in post order. With a partner the first tower is exchanged
// for a post, the recruitment reward applies and the hero stands where they
// caught it. Training and no-training use the same catch and post.
function stationary(camp, mode, nights) {
  const posts = piecesOf(camp, 'post');
  const tower = camp.line.builds[0];
  const first = camp.pieces.find((p) => p.pet);
  const bring = mode !== 'towers';
  const strategy = {
    fight: false,
    tree: (camp.grow?.tree || []).map((n) => n.id),
    prepare({ sc, partners, line, night }) {
      if (!bring) return;
      if (night === 1) meet(sc, partners, { first: first.id });
      if (!line.station(first.id, posts[0].id)) throw new Error('这条路线没能让伙伴驻守，缺少对照。');
    },
    plan: () => posts.slice(Number(bring)).map((p) => ({ post: p.id, what: tower.id })),
    spend({ line, gold, partners, planned, night }) {
      const cost = tower.upgrades?.[0]?.cost;
      for (const b of line.readout().put) if (!b.lv && gold() >= cost) line.upgrade(b.id);
      if (mode !== 'trained' || !planned) return;
      const pet = partners.readout().roster[0];
      if (pet.training < night && gold() >= camp.pets.cost) partners.train(pet.id);
    },
  };
  const rows = proveNights(R, camp, { nights, strategy, tries: 1, secs: 120 });
  return rows.map(({ night, held, timedOut, guard, put, tree, gold, pets }) => {
    const p = pets?.roster[0];
    const pet = p && { id: p.id, name: p.name, post: p.post, hits: p.hits, xp: p.xp, lv: p.lv, training: p.training,
      learned: p.learned, hpMax: p.hpMax, damage: +p.dmg.toFixed(2) };
    return { night, held, timedOut, guard: +guard.toFixed(2), put, tree, start: gold.start, spent: gold.spent, left: gold.left, pet };
  });
}

const piecesOf = (s, k) => s.pieces.filter((p) => p.kind === k);
export function auditVersion(row, { nights = 0, expected = row.checks || [] } = {}) {
  const { game, fingerprint = digest(game), version, before, build } = row;
  const camp = withParts(game.camp);
  const evidence = {};
  const limits = [];
  if (camp.plays?.includes('pets')) {
    try {
      evidence.journey = retryEncounter(R, camp);
      if (!evidence.journey?.caught) limits.push('按已知位置的路线未收下伙伴。');
    } catch (e) { limits.push('野外试跑未完成，' + e.message); }
  }
  if (nights && camp.plays?.includes('td')) {
    if (!piecesOf(camp, 'post').length || !camp.line?.builds?.length || camp.grow?.next)
      limits.push('固定阵位、单图对照不适用于这份作品。');
    else {
      for (const mode of camp.plays.includes('pets') ? ['towers', 'baseline', 'trained'] : ['towers']) {
        try {
          const rows = stationary(camp, mode, nights);
          if (rows.some((r) => r.timedOut || !r.put)) limits.push(mode + ' 超时或未建成塔，不能推断难度。');
          else evidence[mode] = rows;
        } catch (e) { limits.push(mode + ' ' + e.message); }
      }
    }
  }
  const review = reviewExperience(camp, evidence, { expected, before: before && withParts(before) });
  if (digest(game) !== fingerprint) throw new Error('试玩改变了作品原始数据');
  return { title: row.name || camp.title, build, version, fingerprint, nights, expected, review, limits, evidence };
}

const labels = { gap: '缺口', risk: '风险', unknown: '待测', observed: '事实' };
export function formatAudit(r) {
  return [
    [r.title, r.version == null ? '导入版' : ['首版', '追改一', '追改二'][r.version], r.fingerprint.slice(0, 12)].join(' · '),
    ...r.review.changes.map((x) => '  变动 ' + x),
    ...r.review.items.map((e) => '  ' + labels[e.status] + ' · ' + e.name + '（' + e.basis + '）' + e.fact + '\n    试玩时看 ' + e.ask),
    ...r.limits.map((x) => '  未覆盖 ' + x),
    '  未判定趣味或本人认可。试跑知道坐标，固定阵位策略只代表这些操作。',
  ].join('\n');
}

async function main() {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: {
    fixture: { type: 'string' }, version: { type: 'string' }, nights: { type: 'string', default: '0' },
    expect: { type: 'string' }, save: { type: 'string' }, help: { type: 'boolean' },
  } });
  if (values.help) {
    console.log('node scripts/experience-audit.mjs [作品.glf.json | --fixture field|arena|hills] [--version 0|1|2] [--nights 0..10] [--expect explore,inventory] [--save 新文件.json]\n默认重放 field 三版。不联网。夜数为零时只核对作品和野外经历。');
    return;
  }
  const nights = Number(values.nights);
  if (!Number.isInteger(nights) || nights < 0 || nights > 10) throw new Error('夜数应为 0 到 10 的整数');
  if (positionals.length > 1 || (positionals.length && (values.fixture || values.version != null))) throw new Error('选择一个导出文件或一组记录');
  let rows;
  if (positionals.length) {
    const file = parseWork(fs.readFileSync(positionals[0], 'utf8'));
    if (file.why) throw new Error(file.why);
    rows = [file];
  } else {
    rows = recording(values.fixture || 'field').filter((row) => values.version == null || String(row.version) === values.version);
    if (!rows.length) throw new Error('这份记录没有该版本');
  }
  const expected = [...new Set([...(rows[0].checks || []), ...(values.expect?.split(',') || [])])];
  await R.init();
  const results = []; const runtime = runtimeId();
  for (const row of rows) {
    const r = receipt(runtime, auditVersion(row, { nights, expected }));
    results.push(r);
    console.log(formatAudit(r));
  }
  if (values.save) fs.writeFileSync(values.save, JSON.stringify({ nights, expected, results }, null, 2) + '\n', { flag: 'wx' });
  if (results.some((r) => r.limits.length || (values.expect && r.review.items.some((e) =>
    expected.includes(e.id) && ['gap', 'unknown'].includes(e.status))))) process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
