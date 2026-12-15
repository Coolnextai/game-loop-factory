// Follow the same in-canvas routes a creator uses in a draft or a saved project.
export async function expandCanvas(page) {
  await page.locator('.pf-board, .gw-dashboard, .pf-focus').first().waitFor()
  if (await page.locator('.pf-focus').count()) await page.locator('.pf-canvas-back').first().click()
  if (await page.locator('.gw-dashboard').count()) {
    await page.locator('.gw-screen canvas[data-frame]').first().waitFor()
    await page.locator('.gw-graph').click()
  }
  await page.locator('.pf-board').first().waitFor()
}
export async function openNode(page, name) {
  const click = s => page.locator(s).first().click()
  await expandCanvas(page)
  if (await page.locator('.pm-inspector').count()) await click('.pm-back')
  if (name === '创作台') return
  const plan = await page.locator('.pf-board[data-stage=plan]').count()
  const target = plan
    ? {
        玩法实验室: '.pm-open-lab',
        平行试玩: '.pm-trial .pf-title button:first-child',
        乐趣评审: '.pm-loop-end .pf-link',
        'RSI 进化': '.pm-loop .pf-title button:first-child',
      }
    : {
        玩法实验室: '.pf-rule-open',
        平行试玩: '.pf-trial-card .pf-title button:first-child',
        乐趣评审: '.pf-review-link',
        'RSI 进化': '.pf-iteration .pf-title button:first-child',
        版本: '.pf-history-link',
        内容制作: '.pf-art-card .pf-title button:first-child',
        玩法设计: '.pf-design-card .pf-title button:first-child',
      }
  if (!target[name]) throw Error('Unknown canvas destination ' + name)
  await click(target[name])
  if (target[name].includes('.pf-title')) {
    await page.locator('.qe-panel select[aria-label="选择模型"]').waitFor()
    await click('.qe-detail')
  }
}
