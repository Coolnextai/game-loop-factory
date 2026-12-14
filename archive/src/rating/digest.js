// Play digests: what a panel member "watches" when they cannot play. The
// scripted players from the evaluator play the build in the sandbox, and the
// session is written down second by second from the observation contract.
// A digest says what happened in the game; it never shows the designers'
// targets, metrics, guardrails or parameter values.
import { runSandboxed } from '../evaluator/sandbox.js';

// Rating seeds sit in their own range (50M..99M): clear of dev/ext epochs
// (< 100000 per epoch) and of held-out seeds (>= 100M), and they depend on
// the project secret so they are not the same in every project.
export function ratingSeeds(secret, n, offset = 0) {
  const base = (secret >>> 0) % 1000003;
  return Array.from({ length: n }, (_, i) => 50000000 + ((base * 7 + (offset + i + 1) * 7919) % 49000000));
}

export async function playDigests({ candidate, project, plays, offset = 0, sampleEvery }) {
  const seeds = ratingSeeds(project.secret, plays.length, offset);
  const runs = plays.map((p, i) => ({ seed: seeds[i], tier: p.tier }));
  const out = await runSandboxed(
    { kind: 'digest', params: candidate.params, level: candidate.level, runs, sampleEvery },
    { gameDir: candidate.dir, timeoutMs: project.evalConfig.sandbox?.runTimeoutMs ?? 20000 },
  );
  if (!out.ok) throw new Error(`play digest failed: ${out.error}`);
  return out.plays.map((p, i) => ({ ...p, who: plays[i].who || p.tier }));
}

const sec = (tick, rate) => `${(tick / rate).toFixed(1)}s`;

// Text a rater reads. Labels (event names, end reasons) come from rating.json
// so the same formatter serves every template.
export function formatDigest(play, index, labels = {}) {
  const ev = labels.events || {};
  const ends = labels.endReasons || {};
  const collect = labels.collect || '物品';
  const hpWord = labels.hp || '血量';
  const safeWord = labels.invuln || '无敌中';
  const foes = labels.enemies || '敌人';
  const rate = play.tickRate || 30;
  if (play.crash) return `第 ${index + 1} 局 · ${play.who}\n（这一局程序出错，无法回放）`;
  const lines = [`第 ${index + 1} 局 · ${play.who}`];
  const first = play.samples[0];
  lines.push(`限时 ${(play.timeLimitTicks / rate).toFixed(0)} 秒，需要收集 ${first.required} 个${collect}，${hpWord} ${first.maxHp}。`);
  lines.push(`每秒一行：时间 | ${hpWord}（* 表示${safeWord}）| ${collect} | 正在追玩家的${foes} / 能行动的${foes} / ${foes}总数 | 最近的追击者距离（格）| 出口`);
  for (const s of play.samples) {
    lines.push([
      sec(s.tick, rate).padStart(6),
      `${s.hp}/${s.maxHp}${s.invuln ? '*' : ' '}`,
      `${s.collected}/${s.required}`,
      `${s.chasing}/${s.active}/${s.enemies}`,
      s.nearestChaser === null ? '-' : String(s.nearestChaser),
      s.goalOpen ? '开' : '关',
    ].join(' | '));
  }
  const events = play.events.map((e) => `${sec(e.tick, rate)} ${ev[e.event] || e.event}${['hit', 'caught'].includes(e.event) ? `（剩 ${e.hp} ${hpWord}）` : ''}`);
  lines.push(`事件：${events.length ? events.join('；') : '无'}`);
  const result = play.status === 'won' ? '胜利' : play.status === 'lost' ? '失败' : '未结束';
  const hpLost = first.maxHp - play.samples[play.samples.length - 1].hp;
  lines.push(`结局：${result}（${ends[play.endReason] || play.endReason}），用时 ${sec(play.ticks, rate)}，占限时的 ${Math.round((100 * play.ticks) / play.timeLimitTicks)}%，${hpWord}少了 ${hpLost}。`);
  return lines.join('\n');
}
