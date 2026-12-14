import { type Spec, has, toggle, verify } from '../core/spec.ts'

export type Episode = { title: string; text: string; spec: Spec }
export type Campaign = { episodes: Episode[]; ending: string; secret: string }
export type Logbook = { logs: number; seconds: number; damage: number; kit?: string }
export function validateCampaign(c: Campaign) {
  const text = (t: unknown, size: number) => typeof t === 'string' && !!t.trim() && t.length <= size
  if (
    !c ||
    !Array.isArray(c.episodes) ||
    c.episodes.length < 2 ||
    c.episodes.length > 6 ||
    !text(c.ending, 240) ||
    !text(c.secret, 240)
  )
    throw Error('远征需要 2 到 6 章及两段结局。')
  for (const e of c.episodes) {
    if (!e || !text(e.title, 30) || !text(e.text, 240) || e.spec?.kind !== 'space')
      throw Error('章节名称、任务简报或玩法有误。')
    verify(e.spec)
  }
}
export function upgrades(s: Spec) {
  const options: { id: string; name: string; note: string; spec: Spec }[] = []
  if (s.goal < 120)
    options.push({
      id: 'air',
      name: '增压氧罐',
      note: '下一章额外供氧 ' + Math.min(16, 120 - s.goal) + ' 秒。',
      spec: { ...s, goal: Math.min(120, s.goal + 16) },
    })
  if (s.mission !== 'flight' && !has(s, 'jets'))
    options.push({
      id: 'jets',
      name: '双级喷口',
      note: '空中再按一次跳跃，修正落点。',
      spec: toggle(s, 'jets', true),
    })
  if (!has(s, 'shield') && (has(s, 'surge') || has(s, 'flare')))
    options.push({
      id: 'shield',
      name: '折射护盾',
      note: '每次接通中继，抵挡下一次震荡或耀斑。',
      spec: toggle(s, 'shield', true),
    })
  if (s.lives < 5)
    options.push({
      id: 'armor',
      name: '复合装甲',
      note: '下一章增加一格耐久。',
      spec: { ...s, lives: s.lives + 1 },
    })
  if (s.gravity > 70)
    options.push({
      id: 'float',
      name: '浮力翼',
      note: s.mission === 'flight' ? '提高升降响应速度。' : '减轻下一章的重力，延长滞空时间。',
      spec: { ...s, gravity: Math.max(65, s.gravity - 15) },
    })
  if (has(s, 'siphon'))
    options.push({
      id: 'eco',
      name: '重整管线',
      note: '下一章推进时不再消耗氧气。',
      spec: toggle(s, 'siphon', false),
    })
  if (options.length < 2)
    options.push({ id: 'std', name: '标准配置', note: '保留设计师设定，无额外补给。', spec: s })
  return options.slice(0, 3)
}
export function debrief(c: Campaign, rows: Logbook[]) {
  const possible = c.episodes.reduce((sum, x) => sum + (has(x.spec, 'archive') ? x.spec.length : 0), 0)
  const found = rows.reduce((s, x) => s + x.logs, 0)
  const full = possible > 0 && found >= possible
  return {
    possible,
    found,
    full,
    title: full ? '全员归航' : '重返信号圈',
    text: full ? c.secret : c.ending,
    seconds: rows.reduce((s, x) => s + x.seconds, 0),
    damage: rows.reduce((s, x) => s + x.damage, 0),
  }
}
