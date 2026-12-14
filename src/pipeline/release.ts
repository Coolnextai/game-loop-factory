import { zipSync, unzipSync, strToU8 } from 'fflate'
import { download } from '../delivery.ts'
import { type Line, head } from './line.ts'
import { graph, roomsFor } from './plan.ts'
import { assignments, placement } from './assignments.ts'
import { ver } from '../canvas/flow.ts'
import { portable } from './check.ts'
import { routeProof } from './evidence.ts'
import { images, graphic } from '../tide/art.ts'
import { type TestPair, checkPair } from '../tide/survey.ts'
import { packHtml } from '../tide/package.ts'
import {
  axes,
  allFields,
  fields,
  titleOf,
  playbooks,
  fingerprint,
  species,
  splitRoad,
  doubleShore,
  roomVerb,
  smithOn,
  options,
  requestText,
} from '../tide/design.ts'
import { windText, windID } from '../tide/wind.ts'
import { flightStudy } from '../tide/aerobatics.ts'
import { describe, goalText, codeOf, signature } from '../tide/sigil.ts'
import { coverage, investigate, stress } from './trial.ts'
import { judge, pairReviews } from './enjoy.ts'
import { labPair } from './producer.ts'
import { hash, take, nextTake, approaches, type Approach } from '../tide/pilot.ts'
export const formats = {
  game: '独立游戏 HTML',
  kit: '游戏工程 ZIP',
  project: '制作项目 JSON',
  document: '设计文档 Markdown',
  data: '进化证据 JSON',
}
export type Format = keyof typeof formats
const raw = (d: unknown) => JSON.stringify(d, null, 2)
const text = (name: string, file: BlobPart, type: string) => download(name, new Blob([file], { type }))
const get = async (path: string) => {
  const r = await fetch('./' + path)
  if (!r.ok) throw Error('没有找到导出素材，请重新构建。')
  return r
}
const data = async (url: string) => {
  if (url.startsWith('data:image/webp;base64,')) return url
  const response = await fetch(url)
  if (!response.ok) throw Error('素材未加载。')
  const blob = await response.blob()
  return new Promise<string>((ok, bad) => {
    const reader = new FileReader()
    reader.onload = () => ok(String(reader.result))
    reader.onerror = () => bad(Error('素材读取失败。'))
    reader.readAsDataURL(blob)
  })
}
const decode = (value: string) => Uint8Array.from(atob(value), ch => ch.charCodeAt(0))
export function planText(p: Line, d = p.d, gameOnly = false) {
  const { q, order: o } = p
  const list = graph(o)
  const info = assignments(p, d)
  const s = [
    '# ' + q.title,
    '',
    '## 项目定位',
    '',
    o.audience + '。' + o.goal,
    '',
    ...(gameOnly
      ? []
      : [
          '原始需求',
          '',
          q.brief,
          '',
          o.source === 'local'
            ? '本地规则编排，未调用外部模型。'
            : '通过模型生成结构化立项，由本地规则构建与复验。',
          '',
          ...o.unmet.map(x => '- 待补充　' + x),
          '立项时　' + info.starting,
          '',
          info.title + '　' + info.current,
          '',
          ...info.rows
            .filter(r => r.changed)
            .flatMap(r => [
              playbooks[r.v].name +
                '　' +
                r.label +
                (r.evidence ? '　·　第 ' + r.evidence.round + ' 轮合入 ' + r.evidence.version : ''),
              '',
            ]),
        ]),
    ...(d.wind
      ? [
          '## 空中动作　' + d.wind.name + '　' + codeOf(windID(d.wind)),
          '',
          '蓄风后起跳，在空中消耗一次蓄能。按顺序穿过风环，落地前完成。三段试炼在序章、中段和终幕，发力动作可在所有横版关使用。',
          '',
          ...windText(d.wind.law).map(x => '- ' + x),
          '',
          '左右键跑动，空格起跳或空中发力。风环中按 J 查看航迹、L 重置。连续失误后可按 K 引航通过，不得奖励。',
          '',
          ...(!gameOnly
            ? [
                '三段发力提早或延后最多 9 帧的 18 次复验中，通过 ' +
                  flightStudy(d.wind).risk +
                  ' 次。删掉连招后，有 ' +
                  flightStudy(d.wind).link +
                  ' 条原航线失效。',
                '',
              ]
            : []),
        ]
      : []),
    ...(d.sigil
      ? [
          '## 原创玩法　' + d.sigil.name + '　' + codeOf(signature(d.sigil)),
          '',
          '进入序章、中段和首领战前各完成一次星台。每一步推进规则，短路径能额外得到星砂。',
          '左右移动，L 撤回，空格重置。每次行动按以下顺序计算。',
          '',
          ...describe(d.sigil.logic).map(v => '- ' + v),
          '',
          ...d.sigil.rooms.map(
            (a, i) => '第 ' + (i + 1) + ' 段　' + goalText(d.sigil!.logic, a) + '。限 ' + a.limit + ' 步。',
          ),
          '',
          ...(!gameOnly
            ? [
                '逐条拿掉规则后失效的原解数　' +
                  coverage(d.sigil).join('、') +
                  '。解法变化不代表玩家更喜欢。',
                '',
              ]
            : []),
        ]
      : []),
    '## 玩法组合',
    '',
    ...o.rank.flatMap(k => [
      '### ' + playbooks[k].name + ' · ' + placement(d, k),
      '',
      o.hypotheses[k] || '',
      '',
      playbooks[k].rule,
      playbooks[k].why,
      '',
    ]),
    '## 关卡与角色',
    '',
    ...roomsFor(d).map(
      s =>
        '- ' +
        s.name +
        '　' +
        s.kind +
        '　' +
        playbooks[s.v].name +
        '　' +
        species[s.enemy].name +
        '　' +
        s.goal,
    ),
    '',
    ...(splitRoad(d)
      ? [
          '',
          '### 渡口选路',
          '',
          '回音栈道使用' +
            playbooks[roomVerb(d, 4)].name +
            '，提供终幕护幕。星落港使用' +
            playbooks[roomVerb(d, 4, true)].name +
            '，可通过高台多获两份星砂。两路分别验收。',
          '',
        ]
      : []),
    ...(doubleShore(d)
      ? [
          '### 双岸来信',
          '',
          '通关后选择一种加护，继承原来的渡口路线。再战时救下阿璃，走另一岸后可接信。接信后替换首领战首段玩法，放弃归还名字的削弱效果。送达并通关后开放跨局结局。留信仍可按原来的路线通关。',
          '',
        ]
      : []),
    '### ' + d.lines.sender + '的来信',
    '',
    d.lines.ask,
    '',
    d.lines.reason,
    '',
    d.lines.farewell,
    '',
    ...(smithOn(d)
      ? ['### 铸铃师朱弦', '', d.lines.smith, '', options.cycle[d.cycle] + '。' + requestText(d) + '。', '']
      : []),
    '## 已选规则',
    '',
    ...allFields.map(k => '- ' + fields[k] + '　' + titleOf(d, k)),
  ]
  if (!gameOnly)
    s.push(
      '',
      '## 制作分派',
      '',
      ...list.map(x => '- ' + x.name + '　' + x.owner + '　' + (p.deliveries[x.id]?.text || '未交付')),
      '',
      '## 进化记录',
      '',
      ...p.rounds
        .slice()
        .reverse()
        .map(
          r =>
            '- 第 ' +
            r.no +
            ' 轮 · ' +
            axes[r.focus] +
            ' · ' +
            r.tests +
            ' 次测试　' +
            r.reason +
            (r.accepted ? '　' + ver(r.accepted) : '　待定'),
        ),
      '',
      '通关、路线与提示辨识来自规则脚本、固定实机镜头及背景采样，不能证明会更好玩。',
    )
  return s.join('\n') + '\n'
}
async function gather() {
  const js = window.__TIDE_PLAYER__ || (await (await get('tide.js')).text())
  const media = Object.fromEntries(
    await Promise.all(images.map(async id => [id, await data(graphic(id))] as const)),
  )
  return { js, media }
}
export async function shareComparison(pair: TestPair, name: string) {
  checkPair(pair)
  const { js, media } = await gather()
  const html = packHtml(js, '两版试玩', pair.a, media, pair.b)
  text(name + '-双版盲测.html', html, 'text/html;charset=utf-8')
}
export async function release(p: Line, kind: Format) {
  const title = p.q.title
  if (kind === 'document') return text(title + '-设计文档.md', planText(p), 'text/markdown;charset=utf-8')
  if (kind === 'project') return text(title + '.playfold.json', raw(portable(p)), 'application/json')
  if (kind === 'data')
    return text(
      title + '-进化证据.json',
      raw({
        source: p.order.source,
        versions: p.versions,
        rounds: p.rounds,
        reviews: p.reviews,
        replications: p.replications,
        unverified: p.unverified,
        ...(p.air
          ? {
              air: p.air,
              experiments: p.air.options.map(o => ({ name: o.name, checks: flightStudy(o) })),
              preference: labPair(p) ? judge(pairReviews(p, labPair(p)!)) : undefined,
            }
          : {}),
        ...(p.lab
          ? {
              lab: p.lab,
              experiments: p.lab.options.map(o => ({
                name: o.name,
                checks: investigate(o),
                holdout: stress(o.logic, true),
              })),
              preference: labPair(p) ? judge(pairReviews(p, labPair(p)!)) : undefined,
            }
          : {}),
      }),
      'application/json',
    )
  const v = head(p)
  if (!v) throw Error('尚未合成实机版本。')
  const d = v.d
  const proof = routeProof(d)
  if (!proof.ok) throw Error('主版未通过白模复验，请检查关卡。')
  const { js, media } = await gather()
  const html = packHtml(js, title, d, media)
  const stem = title + '-' + ver(v.no)
  if (kind === 'game') return text(stem + '.html', html, 'text/html;charset=utf-8')
  const pack = window.__TIDE_PACK__
    ? decode(window.__TIDE_PACK__)
    : new Uint8Array(await (await get('tide.zip')).arrayBuffer())
  const files = unzipSync(pack)
  const replays = []
  for (const actor of ['keeper', 'trader', 'artist', 'saver'] as Approach[]) {
    for (const seed of [17, 59]) {
      const r = take(d, actor, seed)
      if (r.game.screen !== 'won') continue
      replays.push({ actor: approaches[actor], seed, trace: r.trace, hash: hash(r.game) })
      const again = nextTake(r)
      if (again?.game.screen === 'won')
        replays.push({
          actor: approaches[actor] + ' · 再战',
          previous: replays.length - 1,
          seed: again.seed,
          entry: again.entry,
          trace: again.trace,
          hash: hash(again.game),
        })
      break
    }
  }
  if (!replays.length) throw Error('没有完整回放。')
  files['game.json'] = strToU8(raw({ title, d }))
  files['replays.json'] = strToU8(raw(replays))
  files['design.md'] = strToU8(planText(p, d, true))
  files['index.html'] = strToU8(html)
  for (const [name, src] of Object.entries(media))
    files['assets/' + name + '.webp'] = decode(src.split(',')[1])
  const sha = await crypto.subtle.digest('SHA-256', new Uint8Array(files['index.html']))
  const htmlSHA256 = Array.from(new Uint8Array(sha), b => b.toString(16).padStart(2, '0')).join('')
  files['manifest.json'] = strToU8(
    raw({ version: v.no, format: 'playfold-tide-5', title, proof, htmlSHA256, design: fingerprint(d) }),
  )
  return text(
    stem + '-源码.zip',
    new Uint8Array(zipSync(files, { level: 5, mtime: new Date(2020, 0, 1) })),
    'application/zip',
  )
}
