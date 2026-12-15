import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { key, verify } from '../src/core/spec.ts'
import { replay, stateHash } from '../src/core/play.ts'
import { validateCampaign } from '../src/runtime/campaign.ts'
import { assetIds, assetPath } from '../src/runtime/art.ts'

const json = path => JSON.parse(readFileSync(path, 'utf8'))
const sha = path => createHash('sha256').update(readFileSync(path)).digest('hex')
const m = json('manifest.json')
const { spec, campaign } = json('game.json')
if (campaign) {
  validateCampaign(campaign)
  assert.deepEqual(campaign.episodes[0].spec, spec)
  assert.equal(m.chapters.length, campaign.episodes.length)
}
verify(spec)
assert.equal(key(spec), m.spec, '玩法规格已改变')
assert.equal(sha('game.json'), m.gameSHA256, 'game.json 已改变')
assert.equal(sha('index.html'), m.htmlSHA256, '独立游戏文件与交付时不同')
const ids = campaign
  ? [...new Set([...campaign.episodes.flatMap(ep => assetIds(ep.spec)), 'odyssey'])]
  : assetIds(spec)
assert.equal(m.assets.length, ids.length)
for (const id of ids) {
  const asset = m.assets.find(a => a.path === 'assets/' + assetPath(id))
  assert(asset, '缺少必要的素材')
  assert.equal(sha(asset.path), asset.sha256, asset.path + ' 已改变')
}
for (const [i, rules] of (campaign?.episodes.map(ep => ep.spec) || [spec]).entries()) {
  const path = i === 0 ? 'replay.json' : 'replay-' + (i + 1) + '.json'
  assert.equal(sha(path), m.replaySHA256[i], path + ' 的回放文件与交付时不同')
  const record = json(path)
  if (campaign) {
    assert.equal(m.chapters[i].spec, key(rules))
    assert.equal(m.chapters[i].path, path)
    assert.equal(m.chapters[i].terminal, record.finalStateHash)
  }
  assert.equal(record.engine, m.engine)
  assert(Array.isArray(record.inputs) && record.inputs.length <= 18000)
  const game = replay(rules, record.inputs, record.inputs.length, record.seed)
  assert.equal(stateHash(game.state), record.finalStateHash, '对局结果与交付记录不一致')
}
console.log('游戏规则、素材、HTML 及回放终态校验通过。')
