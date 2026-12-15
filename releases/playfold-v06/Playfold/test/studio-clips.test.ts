import test from 'node:test'
import { chatter } from '../src/pipeline/compose.ts'
import { bindVoice, voiceMatches, voiceLine } from '../src/tide/voice.ts'
import { renderVoice } from '../server/voice.ts'
import assert from 'node:assert/strict'
import { requestContent, publicModels } from '../server/content.ts'
import { choreography, particles } from '../src/pipeline/choreograph.ts'
import { readClip, sailPose, stridePose } from '../src/tide/clips.ts'
import { waveform, waveInfo } from '../src/tide/wave.ts'
import { score, soundEffect, tempo } from '../src/pipeline/compose.ts'
import {
  assetsFor,
  installMedia,
  mediaKinds,
  makeAsset,
  assetExt,
  bytesOf,
  encodeBytes,
  validateMedia,
  motionFor,
  effectFor,
  waveFor,
} from '../src/tide/media.ts'
import { materialChange, pickTool, requestedMedia } from '../src/pipeline/materials.ts'
import { directPatch } from '../src/pipeline/conversation.ts'
import { checkLine, portable, importLine } from '../src/pipeline/check.ts'
import { complete, produce, restore, block, setMode } from '../src/pipeline/line.ts'
import { commissioned, requestFrom } from '../src/pipeline/producer.ts'
import {
  defaultOption,
  nodeCandidate,
  commitCandidate,
  nodeOptions,
  type NodeKey,
} from '../src/pipeline/modulePlan.ts'
import { difference, fingerprint } from '../src/tide/design.ts'
import { take, hash } from '../src/tide/pilot.ts'
import { packHtml } from '../src/tide/package.ts'
import { images } from '../src/tide/art.ts'
const json = (obj: unknown) => new TextEncoder().encode(JSON.stringify(obj))
const text = '明亮的海风，96 BPM'
const song = score(text, 108, false)
const cue = soundEffect('极短的拾取声', 93, true)
const motion = choreography('转向 10 帧，侧倾 22 度，落地缓冲 6 帧', true, 9)
const effect = particles('细长的蓝色拖尾', true, 8)
const files = [
  makeAsset('motion', 'local', encodeBytes(json(motion))),
  makeAsset('fx', 'local', encodeBytes(json(effect))),
  makeAsset('music', 'local', encodeBytes(song)),
  makeAsset('sfx', 'local', encodeBytes(cue)),
]
const { signal } = new AbortController()
const sample = async () =>
  produce({
    ...commissioned({ ...requestFrom('做一个双船云海冒险，右船重复左船上一步'), mode: 'auto', rounds: 1 }),
    studio: true,
  })

test('score is seeded, audible and has a continuous four-bar loop for the full tempo range', () => {
  for (const bpm of [56, 96, 184]) {
    const data = score('小调 ' + bpm + ' BPM', 155, true)
    const { rate, channels, frames, offset, duration } = waveInfo(data, 'music')
    assert.equal(channels, 1)
    assert(Math.abs(duration - 960 / bpm) <= 1 / rate)
    const pcm = new Int16Array(data.buffer, offset, frames)
    assert(Math.sqrt(pcm.reduce((s, x) => s + x * x, 0) / frames) / 32768 > 0.025)
    assert(Math.abs(pcm[frames - 1] - pcm[0]) / 32768 < 0.06)
    assert(pcm.every(x => Math.abs(x) < 30000))
  }
  assert.deepEqual(song, score(text, 108, false))
  assert(!Buffer.from(song).equals(score(text, 108, true)))
  assert(!Buffer.from(song).equals(score('日出', 109, false)))
  assert.equal(waveform(song, 'music', 55).bins.length, 55)
  assert.equal(tempo('每分钟 124 拍', true), 124)
  assert.equal(tempo('BPM 128', false), 128)
  assert.throws(() => tempo('200BPM', true), /56/)
  assert(waveInfo(cue, 'sfx').duration < 0.4)
  assert(!Buffer.from(cue).equals(soundEffect('极短的拾取声', 93, false)))
})
test('reject inconsistent sample declarations, truncated PCM, wrong slot, unsafe or unbounded motion data', () => {
  assert.throws(() => waveInfo(cue, 'music'))
  assert.throws(() => waveInfo(song, 'sfx'))
  for (const at of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const bad = cue.slice()
    bad[at] ^= 11
    assert.throws(() => waveInfo(bad, 'sfx'))
  }
  assert.throws(() => waveInfo(song.subarray(0, -1), 'music'))
  for (const patch of [
    { version: 2 },
    { land: -1 },
    { turn: 4 },
    { stride: [9] },
    { stride: [5, 4, 8, 1, 200000, 4] },
    { code: 'not data' },
  ])
    assert.throws(() => readClip('motion', json({ ...motion, ...patch })))
  for (const patch of [{ period: 0 }, { form: 'unknown' }, { count: 1e8 }, { color: 'red' }, { size: NaN }])
    assert.throws(() => readClip('fx', json({ ...effect, ...patch })))
  assert.throws(() => readClip('fx', new Uint8Array(4100)))
  assert.throws(() => makeAsset('motion', 'x', encodeBytes(json(effect))))
  assert.throws(() => validateMedia([...files, files[0]]))
  assert.throws(() => validateMedia([{ ...files[0], kind: 'fx' }]))
  assert.throws(() => validateMedia([{ ...files[0], data: files[1].data }]))
})
test('action and effect prompts produce separate bounded motion tracks without moving the hit boxes', () => {
  assert.equal(motion.turn, 10)
  assert.equal(motion.bank, 22)
  assert.equal(motion.land, 6)
  assert.equal(effect.form, 'ribbon')
  assert.equal(effect.color, '#439aff')
  assert.deepEqual(readClip('motion', json(motion)), motion)
  assert.deepEqual(readClip('fx', json(effect)), effect)
  assert.equal(sailPose(motion, 0, 10, 1).progress, 1)
  assert(Math.abs(sailPose(motion, 0, 5, 1).tilt - (22 * Math.PI) / 180) < 1e-7)
  assert.equal(stridePose(motion, motion.stride[0]), 1)
  assert.equal(
    stridePose(
      motion,
      motion.stride.reduce((s, x) => s + x),
    ),
    0,
  )
  assert.throws(() => choreography('侧倾90度', false, 5))
})
test('producer routes explicit requests only to their selected slots', () => {
  assert.deepEqual(requestedMedia('生成 2D 场景、3D 道具、转向动作、蓝色拖尾、配乐、音效和配音'), mediaKinds)
  assert.deepEqual(requestedMedia('生成 96 BPM 的背景音乐'), ['music'])
  assert.deepEqual(requestedMedia('生成跑步动作，保持配乐不变'), ['motion'])
  assert.deepEqual(requestedMedia('做一个二次元动作冒险游戏'), [])
  assert.deepEqual(requestedMedia('制作一个音乐游戏'), [])
  assert.deepEqual(requestedMedia('怎么生成冲刺动作？'), [])
  assert.deepEqual(requestedMedia('不要生成背景音乐、角色动作和特效'), [])
  assert.deepEqual(requestedMedia('生成拾取音效，只看预览'), ['sfx'])
  for (const key of mediaKinds) assert.equal(pickTool(key, '').kind, key)
})
test('gateway transport validates kind and format for every timed asset without leaking service credentials', async () => {
  const env = {
    PLAYFOLD_TEST_KEY: 'local-test',
    PLAYFOLD_CONTENT_MODELS: JSON.stringify(
      files.map(({ kind }) => ({
        id: 'custom-' + kind,
        label: 'demo-' + kind,
        kind,
        protocol: 'gateway',
        model: 'demo',
        keyEnv: 'PLAYFOLD_TEST_KEY',
        url: 'https://provider.invalid/fixture',
      })),
    ),
  }
  assert.equal(publicModels(env).length, 4)
  assert(!JSON.stringify(publicModels(env)).includes('local-test'))
  for (const file of files) {
    const input = { id: 'custom-' + file.kind, prompt: 'test' }
    const out = await requestContent(input, signal, env, async (_, init) => {
      const request = JSON.parse(String(init?.body))
      assert.equal(request.kind, file.kind)
      assert.equal(request.format, assetExt[file.kind].split('.').at(-1))
      return Response.json({ base64: file.data })
    })
    assert.equal(out.kind, file.kind)
    assert.equal(out.data, file.data)
    await assert.rejects(
      requestContent(input, signal, env, async () =>
        Response.json({ base64: encodeBytes(json({ unknown: true })) }),
      ),
      /WAV|JSON/,
    )
  }
})

test('applying timed content refreshes only related deliveries, can roll back and survives standalone packaging', async () => {
  const p = await sample()
  const audio = materialChange(p, files.slice(2))
  assert.equal(audio.deliveries.visual, p.deliveries.visual)
  assert.notEqual(audio.deliveries.sound, p.deliveries.sound)
  assert.match(audio.deliveries.sound!.text, /自定义配乐/)
  const second = await produce(audio)
  assert(!second.versions[0].results.eye.referenceOnly)
  assert.equal(second.rounds.length, p.rounds.length)
  assert.equal(second.versions.length, p.versions.length + 1)
  const revised = materialChange(second, files.slice(0, 2))
  assert.equal(revised.deliveries.sound, second.deliveries.sound)
  assert.deepEqual(revised.deliveries.box, p.deliveries.box)
  assert(!revised.deliveries.build)
  const result = await produce(revised)
  checkLine(result, true)
  assert(complete(result))
  assert.equal(result.rounds.length, p.rounds.length)
  assert(result.versions[0].results.eye.referenceOnly)
  assert.match(result.deliveries.visual!.text, /自定义动作/)
  const a = take(p.d),
    b = take(result.d)
  assert.deepEqual(a.trace, b.trace)
  assert.equal(hash(a.game), hash(b.game))
  const copy = importLine(portable(result))
  const refs = copy.d.materials!
  const reverse = { ...copy.d, materials: Object.fromEntries(Object.entries(refs).reverse()) }
  assert.equal(fingerprint(copy.d), fingerprint(reverse))
  assert.deepEqual(difference(copy.d, reverse), [])
  assert.notEqual(fingerprint(copy.d), fingerprint(second.d))
  assert(!directPatch(copy, '恢复内置配乐')?.d.materials?.music)
  assert.equal(directPatch(copy, '恢复内置动作')?.d.materials?.music, refs.music)
  await installMedia(copy.media)
  assert.equal(assetsFor(copy.d).length, 4)
  assert.deepEqual(motionFor(refs), motion)
  assert.deepEqual(effectFor(refs), effect)
  assert.deepEqual(waveFor(refs.music!), song)
  assert.deepEqual(waveFor(refs.sfx!), bytesOf(files[3].data))
  const atlas = Object.fromEntries(images.map(k => [k, 'data:image/webp;base64,' + k]))
  const html = packHtml('', 'demo', copy.d, atlas)
  assert(files.every(f => html.includes(f.data)))
  const after = restore(copy, p.versions[0].no)
  checkLine(after, true)
  assert.equal(after.deliveries.sound!.text, p.deliveries.sound!.text)
  assert.equal(after.d.materials, undefined)
  assert(!packHtml('', 'demo', after.d, atlas).includes(files[2].data))
  assert(!materialChange(setMode(copy, 'pro'), [], 'motion').job)
  assert.throws(() => materialChange(block(p, 'materials'), files))
  await installMedia([])
  assert.equal(waveFor(refs.music!), undefined)
})
test('each design tool proposes scoped changes, refuses stale work and respects explicit locks', async () => {
  const p = await sample()
  const scene = fingerprint(p.d)
  const operations: NodeKey[] = [
    'producer',
    'mix',
    'box',
    'map',
    'cast',
    'narrative',
    'quest',
    'enemies',
    'build',
    'audit',
    'trial',
    'rsi',
    ...p.order.rank,
  ]
  for (const key of operations) {
    let ok = false
    for (const c of [defaultOption(key, p.d), ...nodeOptions(key)]) {
      try {
        const candidate = await nodeCandidate(p, key, c.id, c.hint, signal)
        if (candidate.strategy) {
          assert.equal(candidate.strategy, 'rookie')
          ok = true
          break
        }
        const next = commitCandidate(p, candidate)
        checkLine(next)
        if (key === 'rsi') assert.equal(next.job?.pin, candidate.pin)
        else if (key === 'producer') assert.equal(next.order.goal, candidate.order?.goal)
        else {
          assert.notEqual(fingerprint(next.d), scene)
          assert(next.job?.buildOnly)
          assert.throws(() => commitCandidate({ ...p, id: 'x' }, candidate), /更新/)
        }
        ok = true
        break
      } catch (e) {
        if (!(e as Error).message.includes('一致')) throw e
      }
    }
    assert(ok, key)
  }
  const mode = defaultOption('cast', p.d)
  await assert.rejects(nodeCandidate(block(p, 'hero'), 'cast', mode.id, mode.hint, signal), /锁定/)
  assert.equal(fingerprint(p.d), scene)
  const ctrl = new AbortController()
  ctrl.abort()
  await assert.rejects(nodeCandidate(p, 'mix', 'wind', '生成风环', ctrl.signal))
})
test('switching rule families keeps playable proposals and does not promote unverified overlays', async () => {
  let p = await sample()
  for (const kind of ['wind', 'sigil', 'voyage']) {
    const choice = nodeOptions('mix').find(o => o.id === kind)!
    const proposal = await nodeCandidate(p, 'mix', kind, choice.hint, signal)
    if (kind !== 'voyage') assert(proposal.lab?.options.length)
    const changed = commitCandidate(p, proposal)
    checkLine(changed)
    p = await produce(changed)
    assert(complete(p), p.issue)
    checkLine(p, true)
    assert.equal(!!p.d.wind, kind === 'wind')
    assert.equal(!!p.d.sigil, kind === 'sigil')
    assert.equal(!!p.d.voyage, kind === 'voyage')
  }
})

test('voice binds to the spoken lines, travels as WAV, and goes quiet when a caption changes', async () => {
  const p = await sample()
  const d = { ...p.d, story: 'aid' as const }
  const script = voiceLine(d)!
  const raw = chatter(script.text, '轻快', true)
  const speech = bindVoice(raw, script)
  const changed = { ...script, text: script.text + '！' }
  assert(waveInfo(speech, 'voice').duration > 0)
  assert(voiceMatches(speech, script))
  assert(!voiceMatches(speech, changed))
  assert(!voiceMatches(speech, { ...script, speaker: '青禾' }))
  assert.throws(() => bindVoice(speech, changed))
  assert.throws(() => makeAsset('voice', 'test', encodeBytes(raw)))
  const asset = makeAsset('voice', 'test', encodeBytes(speech))
  assert(validateMedia([asset]).has(asset.id))
  assert.deepEqual(requestedMedia('给 NPC 配音'), ['voice'])
  await assert.rejects(renderVoice('unknown', 'test', 'test', signal))
  await assert.rejects(renderVoice('system-tingting', '[[untrusted]]', 'test', signal))
})
