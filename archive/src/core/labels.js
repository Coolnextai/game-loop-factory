// Words for people. Chinese names for goals, metrics and parameters, and
// plain-language verdicts, for the CLI and the HTML report. Presentation only:
// nothing here takes part in a decision, and the canonical records (English
// reasons in iterations.jsonl, metric ids) stay as they are.

const TIER = { reference: '熟练玩家', weak: '普通玩家', idle: '挂机玩家' };
const TIER_METRIC = {
  winRate: '胜率',
  deathRate: '死亡率',
  timeoutRate: '超时率',
  timeUsedRatio: '用时占时限',
  hpLostMean: '每局掉血',
  collectedMean: '每局收集数',
  pressureShare: '被追时间占比',
  enemyActiveShare: '敌人行动时间占比',
  invulnShare: '无敌时间占比',
  chaseStartsMean: '每局被追次数',
};
const FIXED = {
  'structure.allReachable': '地图全部可达',
  'structure.tourTimeRatio': '跑完全图用时占时限',
  'stability.crashes': '崩溃局数',
  'stability.noTermination': '不结束的局数',
  'stability.referenceStuckRuns': '熟练玩家卡住的局数',
  'stability.selfTestsFailed': '自检失败数',
  'perf.msPerTickP95': '每帧逻辑耗时 p95（毫秒）',
};

// "## 体验目标" in brief.md: "1. **熟练玩家几乎总能得手**：..." -> { 1: '熟练玩家几乎总能得手' }
export function goalLabels(brief = '') {
  const out = {};
  const section = brief.split(/\n## /).find((s) => s.startsWith('体验目标')) || '';
  for (const line of section.split('\n')) {
    const m = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (!m) continue;
    const bold = m[2].match(/\*\*(.+?)\*\*/);
    out[Number(m[1])] = (bold ? bold[1] : m[2].split(/[：:]/)[0]).trim();
  }
  return out;
}

export function metricLabel(metric, rule = {}) {
  if (rule.label) return rule.label;
  if (FIXED[metric]) return FIXED[metric];
  const [tier, name] = metric.split('.');
  if (TIER[tier] && TIER_METRIC[name]) return `${TIER[tier]}${TIER_METRIC[name]}`;
  return metric;
}

export function targetLabel(t, goals = {}) {
  return goals[t.goal] || metricLabel(t.metric, t);
}

export function paramLabel(name, schema) {
  return schema?.params?.[name]?.label || name;
}

export function band(t) {
  if (t.min !== undefined && t.max !== undefined) return `${t.min}~${t.max}`;
  if (t.min !== undefined) return `≥ ${t.min}`;
  if (t.max !== undefined) return `≤ ${t.max}`;
  if (t.equals !== undefined) return `= ${t.equals}`;
  return '';
}

const fmt = (v) => (typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : String(v));

// One round of a loop (an iterations.jsonl record) in plain words.
export function verdictText(rec, { schema, evalConfig } = {}) {
  if (rec.error) return `没有候选：${rec.error}`;
  const d = rec.decision;
  if (!d) return '';
  const dev = evalConfig?.seeds?.dev;
  const seeds = d.seedCount ?? d.seeds;
  const more = seeds && dev && seeds > dev ? `（加测到 ${seeds} 个种子后）` : d.stage === 2 ? '（加测到两倍局数后）' : '';
  if (d.guardrailFailures?.length) {
    const broken = (rec.guardrailsBroken || []).map((g) => `${metricLabel(g.metric, ruleOf(evalConfig, g.metric))} ${fmt(g.value)}`);
    return `拒绝：越过体验底线${more}，${broken.length ? broken.join('，') : d.guardrailFailures.map((m) => metricLabel(m, ruleOf(evalConfig, m))).join('，')}`;
  }
  if (/self-check failed/.test(d.reason || '')) return `拒绝：构建没通过自检（${d.reason.replace(/^self-check failed:\s*/, '')}）`;
  const before = fmt(rec.lossBefore);
  const after = rec.lossAfter === undefined ? '?' : fmt(rec.lossAfter);
  const sure = d.pImprove === undefined ? '' : `，有 ${Math.round(d.pImprove * 100)}% 的把握更好`;
  if (d.accept) return `接受${more}：差距 ${before} → ${after}${sure}${rec.version ? `，成为 v${rec.version}` : ''}`;
  if (!(d.improvement > 0)) {
    // the dev-seed numbers can look better while the pooled seeds say otherwise
    if (more && typeof rec.lossAfter === 'number' && rec.lossAfter < rec.lossBefore && typeof d.improvement === 'number') {
      const pooled = d.improvement === 0 ? '合并后差距没变' : `合并后差距反而多了 ${fmt(-d.improvement)}`;
      return `拒绝：开发种子上差距 ${before} → ${after}，但${more.slice(1, -1)}没有变好（${pooled}）`;
    }
    return `拒绝：没有变好${more}（差距 ${before} → ${after}）`;
  }
  const bar = d.confidence ?? (evalConfig?.judge ? (d.stage === 2 ? (evalConfig.judge.extension?.confidence ?? evalConfig.judge.confidence) : evalConfig.judge.confidence) : null);
  const need = bar ? Math.round(bar * 100) : null;
  if (d.stopped === 'futility') return `拒绝：看起来不会更好，先停${more}（${Math.round(d.pImprove * 100)}% 把握更好，接受要 ${need}%）`;
  const tooSmall = evalConfig?.judge && d.improvement < evalConfig.judge.minImprovement;
  if (tooSmall) return `拒绝：改进太小${more}（差距只少了 ${fmt(d.improvement)}）`;
  return `拒绝：可能更好，但把握不够${more}（${Math.round(d.pImprove * 100)}%${need ? `，要 ${need}%` : ''}）`;
}

function ruleOf(evalConfig, metric) {
  return (evalConfig?.guardrails || []).find((g) => g.metric === metric) || {};
}

// Seconds for a value in ticks ("24" -> 0.8 at 30 ticks/s), else null.
export function tickSeconds(name, value, schema, tickRate) {
  const unit = schema?.params?.[name]?.unit || '';
  if (!tickRate || !/^ticks\b/.test(unit) || typeof value !== 'number') return null;
  return Math.round((value / tickRate) * 100) / 100;
}

export function valueText(name, value, schema, tickRate) {
  const s = tickSeconds(name, value, schema, tickRate);
  return s === null ? String(value) : `${value}（${s} 秒）`;
}

export function changesText(changes, schema, tickRate) {
  if (!changes || !Object.keys(changes).length) return '（无改动）';
  return Object.entries(changes).map(([k, v]) => `${paramLabel(k, schema)} → ${valueText(k, v, schema, tickRate)}`).join('，');
}

const STOP = [
  [/^all targets met/, '全部目标达成'],
  [/^targets met within judge resolution/, '目标已达成（剩下的差距小于判定能分辨的程度）'],
  [/^iteration limit reached/, '到了轮数上限'],
  [/^time limit reached/, '到了时间上限'],
  [/^stopped by user/, '被人停下'],
  [/^improver has nothing left to try/, '改进器没有可试的了'],
  [/^improver failed 3 times/, '改进器连续出错 3 次'],
  [/^budget/, '预算用完'],
];

export function stopText(reason = '') {
  for (const [re, text] of STOP) if (re.test(reason)) return text;
  return reason;
}

// Pad to a display width: CJK and full-width characters take two columns.
export function padW(s, width) {
  s = String(s);
  let w = 0;
  for (const ch of s) w += /[ᄀ-ᅟ⺀-꓏가-힣豈-﫿︰-﹏＀-｠￠-￦]/.test(ch) ? 2 : 1;
  return s + ' '.repeat(Math.max(0, width - w));
}
