// Run in a disposable browser context. Input values below exercise decision logic only.
import assert from 'node:assert/strict'
import { readFileSync, mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { unzipSync, strFromU8 } from 'fflate'

export async function stagedBrowser(p, out) {
  const one = s => p.locator(s).first(),
    click = s => one(s).click(),
    show = s => one(s).waitFor()
  const dialogue = one('.pc-sheet')
  const press = name => dialogue.getByRole('button', { name, exact: true }).first().click()
  const set = (title, value) => dialogue.getByLabel(title, { exact: true }).fill(String(value))
  const snap = async label => {
    await p.evaluate(() => document.fonts.ready)
    await p.screenshot({ path: out + '/' + label + '.png', animations: 'disabled' })
  }
  const close = async () => {
    await p.keyboard.press('Escape')
    await dialogue.waitFor({ state: 'detached' })
  }
  const save = async () => {
    await press('保存记录')
    await dialogue.waitFor({ state: 'detached' })
  }
  const download = async button => {
    const [d] = await Promise.all([p.waitForEvent('download'), press(button)])
    const data = readFileSync(await d.path())
    await d.delete()
    return data
  }
  try {
    await show('.pc-flow:not(.pc-compact)')
    await p.waitForFunction(() => document.querySelectorAll('.pc-edges path').length >= 16)
    assert.equal(await p.locator('.pc-lane').count(), 3)
    assert.equal(await p.locator('.pc-box').count(), 3)
    assert.equal(await p.locator('.pc-roles [data-port]').count(), 7)
    assert.equal(await p.locator('.pc-quality button[data-state]').count(), 3)
    await snap('two-stages')
    for (const [width, height] of [
      [320, 680],
      [390, 844],
      [768, 1024],
      [1024, 775],
      [1280, 720],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(103)
      assert.deepEqual(
        await p.evaluate(() =>
          [...document.querySelectorAll('.pc-flow,.pc-grid,.pc-roles,.pc-phase,.pc-finish,.pc-bar')]
            .filter(el => el.scrollWidth > el.clientWidth + 2)
            .map(el => el.className),
        ),
        [],
        'graph overflow ' + width,
      )
      assert.equal(await p.locator('.pc-edges path[data-kind=loop]').count(), 2)
      if (width === 390) await snap('stages-mobile')
    }
    await click('.pc-finish button')
    await show('.pc-sheet:has-text("暂缓正式生产")')
    assert.equal(await dialogue.getByText('进入正式生产', { exact: true }).count(), 0)
    const pending = JSON.parse((await download('验收报告')).toString())
    assert(!pending.evidence?.issued && pending.replica.test.ok)
    assert.equal(pending.decision, '待验证')
    assert.equal(pending.bench.protocol, 'playfold-gqb-1')
    assert(!pending.bench.productionReady && pending.bench.blind.returned === 0)
    assert.equal(pending.bench.history.length, 5)
    const added = pending.bench.history[0].discovery
    assert.equal(added.plan.tried, 36)
    assert.equal(added.audit.planning.after.requiresPlanning, 26)
    assert.equal(added.audit.gained, 20)
    assert.equal(added.audit.lost, 0)
    assert.equal(pending.paired.original.before.played, 42)
    assert.deepEqual(pending.paired.repeat.seeds, pending.paired.original.seeds)
    await close()
    await click('[data-pin=probes]')
    assert.equal(await p.locator('.pc-trial').count(), 3)
    await snap('behavior')
    await click('.pc-field-start .pc-link')
    await press('开始独立试玩')
    await show('.pc-sheet canvas[data-frame]')
    await p.keyboard.press('ArrowRight')
    await press('结束本次')
    await press('再来一次')
    await show('.pc-sheet canvas[data-frame]')
    await p.keyboard.press('ArrowLeft')
    await press('结束本次')
    await press('另存项目并记录')
    await dialogue.waitFor({ state: 'detached' })
    const ensureGraph = async () => {
      await show('.pc-flow')
      if (await one('.pc-compact').count()) await click('.gw-graph')
      await show('.pc-flow:not(.pc-compact)')
    }
    await ensureGraph()
    await click('[data-pin=probes]')
    await show('.pc-sheet:has-text("加玩 1 场")')
    await close()
    await click('[data-pin=scope]')
    await dialogue.getByPlaceholder('设备、系统与浏览器').fill('浏览器验收测试')
    await set('最低帧率', '')
    assert.equal(await dialogue.getByLabel('最低帧率').inputValue(), '')
    await set('最低帧率', 30)
    await set('单件预算', 180)
    await set('综合工时单价', 60)
    await save()
    await click('.pc-quality button[data-state]')
    await click('.pc-delta summary')
    assert.equal(await dialogue.locator('.pc-delta button').count(), 2)
    await press('工程质量')
    await press('采样本机')
    await show('.pc-sheet [role=status]:has-text("已填入本机")')
    const frame = Number(await dialogue.getByLabel('P95 帧间隔').inputValue())
    assert(frame > 0 && Number.isFinite(frame))
    for (const kind of ['首作', '复做']) {
      await press(kind)
      for (const [area, fields] of [
        ['可玩性', { 独立试玩: 5, 独立完成: 4, 愿意继续: 3 }],
        ['表现力', {}],
        ['工程质量', { 'P95 帧间隔': 19, 加载耗时: 1, 内存峰值: 100 }],
      ]) {
        await press(area)
        for (const [key, value] of Object.entries(fields)) await set(key, value)
        for (const row of await dialogue.locator('.pc-verdict').all())
          await row.getByRole('button', { name: '通过' }).click()
      }
    }
    await save()
    await click('[data-pin=repeat]')
    await show('.pc-sheet button:has-text("试玩复做版")')
    for (const kind of ['首作', '复做']) {
      await press(kind)
      await set('制作工时', kind === '首作' ? 2 : 1)
      await set('返工', 0)
      await set('模型等费用', 0)
    }
    await set('一次性投入，单独列支', 0)
    await save()
    await click('.pc-finish button')
    await press('进入正式生产')
    await dialogue.waitFor({ state: 'detached' })
    await show('.pc-finish:has-text("已进入本地生产")')
    await show('text=已保存')
    await p.reload()
    await ensureGraph()
    await click('.pc-finish button')
    const zip = unzipSync(await download('下载生产批次'))
    const report = JSON.parse(strFromU8(zip['production.json']))
    assert.equal(report.decision, '本地生产')
    assert.deepEqual(report.costs, { initial: 120, repeat: 60, setup: 0 })
    const titles = Object.keys(zip).filter(x => x.endsWith('.html'))
    assert.equal(titles.length, 4)
    for (const name of titles) {
      assert(strFromU8(zip[name]).includes('window.__TIDE__='))
      assert(JSON.parse(strFromU8(zip[name.replace('.html', '.json')])).proof.ok)
    }
    const temp = mkdtempSync(join(tmpdir(), 'playfold-replica-'))
    const standalone = await p.context().browser().newPage({ locale: 'zh-CN' })
    const errors = []
    try {
      const name = titles.find(x => x.startsWith('02-')),
        file = join(temp, name)
      writeFileSync(file, zip[name])
      standalone.on('pageerror', e => errors.push(e.message))
      standalone.on('request', r => {
        if (/^https?:/.test(r.url())) errors.push('online dependency')
      })
      // WebKit offline mode also disables file navigations. Block and fail
      // every HTTP request while allowing the local HTML itself to open.
      await standalone.route(/^https?:/, r => r.abort())
      await standalone.goto(pathToFileURL(file).toString())
      await standalone.getByRole('button', { name: '开始试玩', exact: true }).click()
      await standalone.locator('.td-player[data-screen=play]').waitFor()
      await standalone.locator('canvas[data-frame]').first().waitFor()
      assert.deepEqual(await standalone.evaluate(() => window.__TIDE__.d), report.replica.d)
      assert.deepEqual(errors, [])
    } finally {
      await standalone.close()
      rmSync(temp, { recursive: true, force: true })
    }
    await close()
    await click('.pc-quality button[data-state]')
    await click('.pc-delta summary')
    await dialogue.locator('.pc-delta button').last().click()
    await show('.td-player[data-mode=demo][data-screen=play]')
    console.log(
      'stages, local observations, frame probe, two-unit review, persistence and production ZIP passed',
    )
  } catch (e) {
    console.error('Stage screen:', (await p.locator('body').innerText()).slice(-471))
    await snap('stages-failure')
    throw e
  } finally {
    await p.close()
  }
}
