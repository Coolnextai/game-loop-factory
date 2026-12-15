// Additional module contracts for studio-browser. All providers use loopback fixtures.
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, join, dirname } from 'node:path'
import { pathToFileURL } from 'node:url'
import { strFromU8, unzipSync } from 'fflate'
import { waveInfo } from '../src/tide/wave.ts'
import { assetExt } from '../src/tide/media.ts'
import { readClip } from '../src/tide/clips.ts'
import { choreography, particles } from '../src/pipeline/choreograph.ts'
import { score, soundEffect } from '../src/pipeline/compose.ts'
import { fingerprint } from '../src/tide/design.ts'
import { importLine } from '../src/pipeline/check.ts'
export function fixtureFile(kind, prompt) {
  if (kind === 'music') return score(prompt, 712, false)
  if (kind === 'voice') return soundEffect('长余音', 18, true)
  if (kind === 'sfx') return soundEffect(prompt, 11, true)
  return new TextEncoder().encode(
    JSON.stringify(kind === 'motion' ? choreography(prompt, true, 81) : particles(prompt, false, 55)),
  )
}
function traceAudio() {
  const starts = (window.__notes = [])
  const start = AudioBufferSourceNode.prototype.start
  const stop = AudioBufferSourceNode.prototype.stop
  AudioBufferSourceNode.prototype.start = function (...args) {
    starts.push({
      type: 'start',
      loop: this.loop,
      duration: this.buffer?.duration,
      rate: this.buffer?.sampleRate,
    })
    return start.apply(this, args)
  }
  AudioBufferSourceNode.prototype.stop = function (...args) {
    starts.push({ type: 'stop', loop: this.loop })
    return stop.apply(this, args)
  }
}
export async function exerciseModules({
  page,
  browser,
  engine,
  base,
  latest,
  waitFor,
  done,
  calls,
  mockKey,
  shot,
  file,
  send,
  out,
}) {
  const one = s => page.locator(s).first()
  const click = s => one(s).click()
  const show = s => one(s).waitFor()
  const panel = k => show('.qe-panel[data-module=' + k + ']')
  const kind = k => one('.qe-kind select').selectOption(k)
  const pick = id => one('#quick-model').selectOption(id)
  const write = prompt => one('.qe-input textarea').fill(prompt)
  const generate = async () => {
    await click('.qe-submit')
    await show('.qe-toggle')
  }
  const close = () => click('[aria-label="关闭节点编辑"]')
  const choose = async k => {
    await click('.pc-tabs button:nth-of-type(2)')
    await click('.pc-flow [data-port=' + k + ']')
    await panel(k)
  }
  const apply = async (k, n) => {
    await click('.qe-submit')
    await one('.qe-panel').waitFor({ state: 'detached' })
    return done(x => x.q.mode === 'auto' && x.d.materials?.[k] && x.versions.length > n)
  }
  const before = (await latest())?.id
  const recorded = calls.length
  await page.addInitScript(traceAudio)
  await page.goto(base + '/?showcase=voyage&surface=game')
  await show('.gw-screen canvas[data-frame]')
  const measured = await one('.gw-view').boundingBox()
  await click('.pc-tabs button:nth-of-type(1)')
  for (const [selector, k, action] of [
    ['[data-pin=lead]', 'producer', '编辑制作人指令'],
    ['[data-lane=A]', 'mix', '编辑玩法'],
    ['[data-lane=A]', 'box', '调整白模'],
    ['[data-pin=probes]', 'trial', '策略模型'],
    ['.pc-roles [data-port=scene]', 'scene'],
    ['.pc-subtools [data-port=cast]', 'cast'],
    ['.pc-subtools [data-port=enemies]', 'enemies'],
    ['.pc-roles [data-task=code]', 'code'],
    ['.pc-roles [data-task=hud]', 'hud'],
    ['[data-pin=build]', 'build'],
    ['[data-pin=polish]', 'rsi'],
  ]) {
    if (k === 'scene') await click('.pc-tabs button:nth-of-type(2)')
    await click(selector)
    if (action) await click('.pc-sheet button:has-text("' + action + '")')
    await panel(k)
    assert.equal(await one('.pf-focus').count(), 0)
    assert((await page.locator('#quick-model option').count()) >= 2, k)
    assert((await one('.qe-input textarea').getAttribute('placeholder')).length > 0, k)
    assert.equal((await one('.gw-view').boundingBox()).width, measured.width)
  }
  await kind('narrative')
  await write('委托人叫桃宜，委托改成「我会在灯下等你。」')
  await generate()
  await show('.qe-excerpt:has-text("我会在灯下等你")')
  await click('.qe-secondary')
  await close()
  await choose('motion')
  await pick('float')
  await write('转向 19 帧，侧倾 31 度，落地缓冲 6 帧')
  await choose('music')
  await choose('motion')
  assert.equal(await one('#quick-model').inputValue(), 'float')
  assert((await one('.qe-input textarea').inputValue()).includes('31 度'))
  await one('.qe-input textarea').press('Control+Enter')
  await show('.qe-toggle')
  await click('.qe-toggle')
  await show('.qe-toggle[aria-pressed=true]')
  await click('.qe-toggle')
  await click('.qc-actor')
  await show('canvas[aria-label="角色动作预览"]')
  await shot('quick-motion')
  const [motionFile] = await Promise.all([
    page.waitForEvent('download'),
    click('[aria-label="下载动作文件"]'),
  ])
  const clip = readClip('motion', readFileSync(await motionFile.path()))
  assert.equal(clip.turn, 19)
  assert.equal(clip.land, 6)
  assert.equal((await latest())?.id, before)
  const a = await apply('motion', 0)
  assert.notEqual(a.id, before)
  const total = a.rounds.length
  await choose('fx')
  await pick('silk')
  await write('长拖尾、青色流光，粒子少一点')
  await generate()
  const b = await apply('fx', a.versions.length)
  assert.equal(b.d.materials.motion, a.d.materials.motion)
  assert.deepEqual(b.deliveries.box, a.deliveries.box)
  await choose('music')
  await pick('pulse')
  await write('清亮紧张，120 BPM，电子鼓与琴弦')
  await generate()
  await click('[aria-label="试听配乐"]')
  await page.waitForFunction(() => document.querySelector('.qc-audio audio')?.currentTime > 0.03)
  await one('[aria-label="配乐进度"]').fill('3')
  assert((await one('.qc-audio audio').evaluate(el => el.currentTime)) >= 2.9)
  await click('[aria-label="暂停配乐"]')
  const [musicFile] = await Promise.all([page.waitForEvent('download'), click('[aria-label="下载配乐文件"]')])
  assert.equal(waveInfo(readFileSync(await musicFile.path()), 'music').duration, 8)
  await shot('quick-music')
  const c = await apply('music', b.versions.length)
  assert.deepEqual(c.deliveries.visual, b.deliveries.visual)
  await choose('sfx')
  await pick('chime')
  await write('每次操舵或拾取时有一声短促清脆的铃声')
  await generate()
  await click('[aria-label="试听音效"]')
  const d = await apply('sfx', c.versions.length)
  assert.equal(d.rounds.length, total)
  assert.equal(calls.length, recorded)
  await page.reload()
  await show('.gw-iterate')
  const latestState = await latest()
  assert.equal(fingerprint(d.d), fingerprint(latestState.d))
  assert.equal(Object.keys(latestState.d.materials).length, 6)
  await shot('quick-main')
  await choose('music')
  assert.equal(await one('#quick-model').inputValue(), 'pulse', 'Show the current local model after a reload')
  await choose('motion')
  assert.equal(await one('#quick-model').inputValue(), 'float')
  await choose('sfx')
  await one('.qe-status input[type=file]').setInputFiles({
    name: 'wrong.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from('broken'),
  })
  await show('.qe-error')
  assert.equal(fingerprint((await latest()).d), fingerprint(d.d))
  await one('.qe-status input[type=file]').setInputFiles({
    name: 'source.wav',
    mimeType: 'audio/wav',
    buffer: Buffer.from(soundEffect('风声', 32, false)),
  })
  await show('.qe-toggle')
  await show('.qe-panel:has-text("导入预览")')
  await click('.qe-secondary')
  await kind('voice')
  await panel('voice')
  await show('.qe-voice:has-text("首句对白")')
  await pick('sprite')
  await write('语速快一些')
  await generate()
  await click('[aria-label="试听对白配音"]')
  await page.waitForFunction(() => document.querySelector('.qc-audio audio')?.currentTime > 0.01)
  await click('.qe-secondary')
  await pick('custom-voice')
  await write('明亮，语速稍慢')
  await generate()
  assert.equal(calls.at(-1).script, d.d.episode.ask)
  assert.equal(calls.at(-1).format, 'wav')
  await click('.qe-secondary')
  const osVoice = await one('#quick-model option[value=system-tingting]').count()
  await pick(osVoice ? 'system-tingting' : 'bard')
  await write('从容地念出第一句对白')
  await generate()
  await shot('quick-voice')
  const voiced = await apply('voice', d.versions.length)
  assert(voiced.d.materials.voice)
  assert.deepEqual(voiced.deliveries.box, d.deliveries.box)
  await click('.gw-playbar .btn')
  await show('.td-inline')
  await click('.td-inline [aria-label=开启声音]')
  await page.waitForFunction(() => window.__notes.some(n => n.type === 'start' && n.loop && n.duration === 8))
  await page.keyboard.press('j')
  await page.waitForFunction(() => window.__notes.some(n => n.type === 'start' && !n.loop))
  await click('.td-inline [aria-label=暂停试玩]')
  await page.waitForFunction(() => window.__notes.some(n => n.type === 'stop' && n.loop))
  await click('.td-inline [aria-label=关闭试玩]')
  console.log('inline audition, PCM, pause and four isolated rebuilds passed')

  await click('.pf-export')
  const htmlFile = await file('独立游戏 HTML', 'clips-game.html')
  const zipFile = await file('游戏工程 ZIP', 'clips-kit.zip')
  const projectFile = await file('制作项目 JSON', 'clips-project.playfold.json')
  await page.keyboard.press('Escape')
  const html = readFileSync(htmlFile, 'utf8')
  const kit = unzipSync(readFileSync(zipFile))
  assert.equal(strFromU8(kit['index.html']), html)
  const project = importLine(JSON.parse(readFileSync(projectFile)))
  assert.equal(fingerprint(project.d), fingerprint(voiced.d))
  assert(!html.includes(mockKey))
  const exported = JSON.parse(strFromU8(kit['game.json']))
  assert.equal(exported.custom.length, 7)
  const target = join(out, 'clips-kit')
  for (const file of exported.custom) {
    const bytes = kit['assets/' + file.id + assetExt[file.kind]]
    const asset = project.media.find(f => f.id === file.id)
    assert.deepEqual(Buffer.from(bytes), Buffer.from(asset.data, 'base64'))
    assert(html.includes(asset.data))
  }
  for (const [name, bytes] of Object.entries(kit)) {
    const path = resolve(target, name)
    assert(path.startsWith(target + '/') || path.startsWith(target + String.fromCharCode(92)))
    mkdirSync(dirname(path), { recursive: true })
    writeFileSync(path, bytes)
  }
  const offline = await browser.newPage({ locale: 'zh-CN' })
  const unexpected = []
  offline.on('pageerror', e => unexpected.push(e.message))
  await offline.route(/^https?:/, r => {
    unexpected.push(r.request().url())
    return r.abort()
  })
  await offline.addInitScript(traceAudio)
  await offline.goto(pathToFileURL(htmlFile).href)
  await offline.getByRole('button', { name: '开始试玩', exact: true }).click()
  await offline.locator('[aria-label=开启声音]').first().click()
  await offline.waitForFunction(() =>
    window.__notes.some(n => n.type === 'start' && n.loop && n.duration === 8),
  )
  await offline.keyboard.press('j')
  await offline.waitForFunction(() => window.__notes.some(n => n.type === 'start' && !n.loop))
  await shot('quick-game', offline)
  const spoken = waveInfo(
    Buffer.from(project.media.find(f => f.id === voiced.d.materials.voice).data, 'base64'),
    'voice',
  )
  await offline.reload()
  await offline.getByRole('button', { name: '看演示', exact: true }).click()
  await offline.locator('[aria-label=开启声音]').first().click()
  await offline.waitForFunction(
    duration =>
      window.__notes.some(n => n.type === 'start' && !n.loop && Math.abs(n.duration - duration) < 0.001),
    spoken.duration,
    { timeout: 20000 },
  )
  await offline.locator('.td-choice p').waitFor()
  await shot('quick-speaker', offline)
  await offline.close()
  assert.deepEqual(unexpected, [])
  console.log('all seven files in the game kit, offline HTML and project verified')

  for (const k of ['motion', 'fx', 'music', 'sfx']) {
    await choose(k)
    await pick('custom-' + k)
    await write(k === 'music' ? '换一段每分钟 116 拍的音乐' : '重新设计，' + k + '低沉一些')
    const start = calls.length
    await generate()
    assert.equal(calls.length, start + 1)
    const last = calls.at(-1)
    assert.equal(last.key, 'Bearer ' + mockKey)
    assert.equal(last.kind, k)
    assert.equal(last.format, ['music', 'sfx'].includes(k) ? 'wav' : 'json')
    await click('.qe-secondary')
    await close()
  }
  await choose('music')
  await pick('custom-music')
  await write('cancel-test 105 BPM')
  await click('.qe-submit')
  await show('.qe-secondary:has-text("取消")')
  await click('.qe-secondary')
  await page.waitForTimeout(1470)
  assert.equal(await one('.qe-toggle').count(), 0)
  await close()
  assert.equal(fingerprint((await latest()).d), fingerprint(voiced.d))
  await send('生成一段空灵的星夜音乐，80 BPM，只看预览')
  await panel('music')
  await show('.qe-toggle')
  assert.equal(fingerprint((await latest()).d), fingerprint(voiced.d))
  await send('采用预览素材')
  await one('.qe-panel').waitFor({ state: 'detached', timeout: 8000 })
  const changed = await done(x => x.d.materials?.music && x.d.materials.music !== d.d.materials.music)
  assert.equal(changed.rounds.length, d.rounds.length)
  await choose('music')
  await click('[aria-label=恢复内置配乐]')
  const restored = await done(x => !x.d.materials.music)
  assert.equal(restored.d.materials.motion, a.d.materials.motion)
  await click('.pc-tabs button:nth-of-type(1)')
  await click('[data-lane=A]')
  await click('.pc-sheet button:has-text("编辑玩法")')
  await pick('wind')
  await generate()
  await show('.qe-film')
  await click('.qe-submit')
  const wind = await done(x => x.d.wind && x.versions.length > restored.versions.length)
  assert(wind.air.options.length > 1 && wind.deliveries.box.proof.ok)
  assert.deepEqual(wind.d.materials, restored.d.materials)
  await shot('quick-reinvent')
  await send('专业模式')
  await click('.gw-switch[aria-label=编辑连线]')
  await click('[data-work=sound] .pw-node')
  await panel('music')
  await kind('sfx')
  await pick('rush')
  await write('深长的风声')
  await generate()
  await click('.qe-submit')
  const pro = await waitFor(x => x.d.materials.sfx !== wind.d.materials.sfx, 'pro preview')
  assert(!pro.job && !pro.deliveries.build && pro.deliveries.box)
  await page.goto(base + '/?showcase=voyage&surface=game&edit=motion')
  await panel('motion')
  for (const [width, height] of [
    [1512, 920],
    [1280, 720],
    [1024, 800],
    [390, 844],
    [320, 667],
  ]) {
    await page.setViewportSize({ width, height })
    await page.waitForTimeout(150)
    for (const id of ['.qe-submit', '.qe-head', '#quick-model', '.qe-input textarea']) {
      const el = one(id)
      if (id === 'textarea' || id.endsWith('textarea')) await el.scrollIntoViewIfNeeded()
      const box = await el.boundingBox()
      assert(
        box &&
          box.x >= -1 &&
          box.x + box.width <= width + 1 &&
          box.y >= -1 &&
          box.y + box.height <= height + 1,
        id + ' ' + width + ' ' + JSON.stringify(box),
      )
    }
    await shot('quick-' + width)
  }
  await one('textarea[aria-label=修改描述]').press('Escape')
  await one('.qe-panel').waitFor({ state: 'detached' })
  // Confirm once during planning. Commissioning must reuse the exact asset, even with a paid default.
  await page.setViewportSize({ width: 1512, height: 920 })
  await page.goto(base + '/?create=tide')
  await show('.pc-roles [data-port=motion]')
  await click('.pr-config')
  await click('.mb-settings details summary')
  await one('[aria-label="动作默认来源"]').selectOption('custom-motion')
  await click('.modal-foot .primary')
  await one('.pr-editor textarea').fill(
    '做一个《小岛对照》双船闯关游戏，有摆渡人剧情支线，右船重复左船上一步，优化一轮。',
  )
  await show('.pc-lanes')
  await click('.pc-roles [data-port=motion]')
  await panel('motion')
  await pick('custom-motion')
  await write('转向 20 帧，侧倾 22 度')
  const estimates = calls.length
  await generate()
  assert.equal(calls.length, estimates + 1)
  const [commissionedClip] = await Promise.all([
    page.waitForEvent('download'),
    click('[aria-label="下载动作文件"]'),
  ])
  const motionID = commissionedClip.suggestedFilename().replace(/\.motion\.json$/, '')
  await click('.qe-submit')
  await one('.qe-panel').waitFor({ state: 'detached' })
  assert(!(await one('.pr-editor textarea').inputValue()).includes('。。'))
  await show('.pr-hint:has-text("动作已就绪")')
  await click('.pr-send')
  const prepared = await done(x => x.q.title === '小岛对照' && x.d.materials?.motion === motionID)
  assert.equal(calls.length, estimates + 1)
  assert.equal(prepared.media.filter(x => x.kind === 'motion').length, 1)
  console.log(
    engine.name(),
    'model gateway, cancel, producer preview, restore, new rules, pro module, mobile, pre-production reuse passed',
  )
}
