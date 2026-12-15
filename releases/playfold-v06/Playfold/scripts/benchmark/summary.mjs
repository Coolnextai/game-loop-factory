// The workshop ships only study-level aggregates. The per-project evidence
// remains in scripts/benchmark/results for independent replay.
import { readFileSync, writeFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const summary = {}
for (const [key, file] of Object.entries({
  growth: 'growth',
  retry: 'retry',
  rescue: 'recovery',
  transfer: 'transfer',
  multiple: 'continuity',
  feedback: 'feedback',
})) {
  const source = new URL('results/' + file + '-75.json', import.meta.url)
  const { result, rows } = JSON.parse(readFileSync(source))
  assert.equal(rows.length, result.total)
  for (const [name, row] of Object.entries(result)) {
    if (!row?.boards) continue
    assert.equal(
      row.forks,
      rows.reduce((n, x) => n + x[name].forks, 0),
    )
  }
  if (key === 'multiple') {
    const guarded = {}
    // Post-hoc sensitivity analysis only. Do not change a shipped verdict
    // using held-out study outcomes. Include every seed in both denominators.
    for (const name of ['original', 'random', 'guided', 'cover']) {
      for (const k of [
        'states',
        'distinctForks',
        'deep',
        'oldWins',
        'full',
        'tasks',
        'lostOne',
        'gained',
        'executions',
      ]) {
        const sum = rows.reduce((n, x) => n + x[name][k], 0)
        assert.equal(result[name][k], sum, name + ' / ' + k)
      }
      guarded[name] = rows.reduce(
        (n, x) => n + (x[name].failures.length ? x.original : x[name]).distinctForks,
        0,
      )
    }
    assert.equal(guarded.guided, 7245)
    assert.equal(guarded.random, 7003)
    console.log(
      '合并取舍，外测超限组按四键原版重计',
      guarded,
      '默认比随机择优多',
      guarded.guided - guarded.random,
    )
  }
  if (key === 'feedback') {
    assert.equal(result.targets, rows.filter(x => x.target).length)
    for (const k of ['generic', 'focused']) {
      assert.equal(result[k].solved, rows.filter(x => x[k].solved).length)
      assert.equal(
        result[k].distinctForks,
        rows.reduce((n, x) => n + x[k].distinctForks, 0),
      )
    }
    assert.equal(result.focused.solved - result.generic.solved, result.added - result.lost)
  }
  summary[key] = result
}
const target = new URL('../../src/pipeline/bench/continuity75.json', import.meta.url)
const encoded = JSON.stringify(summary, null, 2) + '\n'
if (process.argv.includes('--write')) writeFileSync(target, encoded)
else assert.equal(encoded, readFileSync(target, 'utf8'), '跨图实验与创作台结果不同')
console.log('synthesis summaries verified', Object.keys(summary))
