import {
  releaseManifest as manifest,
  qualityBench,
  domains,
  labels as benchLabels,
  verdicts,
} from './bench/report.ts'
import { edition, productionReport, productionText, representative, standard } from './production.ts'
import { assessLanes, coreName, coreReason, experienceGoal } from './prototype.ts'
import { customVisual, assetExt, assetsFor, bytesOf } from '../tide/media.ts'
import { discoveryNote } from './bench/discoveryNote.ts'
import { weaveText } from '../tide/weave.ts'
import { currents, voyageText, chart, voyageStudy, voyageOptions } from '../tide/voyage.ts'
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
function productionPlan(p: Line) {
  const r = productionReport(p)
  const target = standard(r.book)
  const prep = !!p.deliveries.box
  const bench = edition(p) ? qualityBench(p) : undefined
  const score = (v?: boolean) => (v === true ? '通过' : v === false ? '返工' : '待验证')
  const cost = (n?: number) => (n === undefined ? '未填写' : '¥' + n)
  return [
    '## 01 玩法原型',
    '',
    '乐趣假设　' + experienceGoal(p).hypothesis,
    '',
    ...(prep
      ? assessLanes(p).map(
          lane =>
            '- ' +
            lane.code +
            ' · ' +
            lane.name +
            '　白模通路复现 ' +
            lane.proven.filter(Boolean).length +
            '/' +
            lane.proven.length +
            '，' +
            lane.kind +
            ' ' +
            lane.passed +
            '/' +
            lane.total +
            '，' +
            lane.note,
        )
      : ['白模尚未交付。']),
    '',
    '脚本用于定位卡点，不能推断真人喜好。当前版本已核验盲测 ' + r.human + ' 份。',
    '',
    (p.deliveries.mix ? '主线　' : '拟选　') + coreName(p) + '。' + coreReason(p),
    '',
    '玩法进化　' + (p.deliveries.refine?.text || '等待分支验证。'),
    '',
    ...(p.rounds.some(x => x.discovery)
      ? [
          '### 玩法创造与同图复验',
          '',
          ...p.rounds
            .filter(x => x.discovery)
            .flatMap(x => [discoveryNote(p, x).replaceAll('\n', '\n\n'), '']),
        ]
      : []),
    '## 02 垂直切片',
    '',
    '代表关卡　' + representative(p.d, r.book).name + '。重点检查引导、选择与终幕衔接。',
    '',
    '独立试玩　每份至少 ' +
      target.sample +
      ' 人，独立完成 ≥ ' +
      target.independent +
      '%，愿意继续 ≥ ' +
      target.again +
      '%。',
    '',
    '目标设备　' +
      (target.device || '待指定') +
      '。最低 ' +
      target.fps +
      ' FPS，加载 ≤ ' +
      target.load +
      ' 秒，峰值内存 ≤ ' +
      target.memory +
      ' MB。',
    '',
    '视听与交互　' + (r.book.note || '以目标品质和反馈清晰度逐项验收。'),
    '',
    '| 版本 | 可玩性 | 表现力 | 工程质量 | 单件成本 |',
    '| --- | --- | --- | --- | --- |',
    ...[r.original, r.repeat].map(
      (row, i) =>
        '| ' +
        (i ? '复做' : '首作') +
        ' | ' +
        [score(row.play), score(row.visual), score(row.engine), cost(row.amount)].join(' | ') +
        ' |',
    ),
    '',
    ...(bench
      ? [
          '### Game Quality Bench · ' + bench.protocol,
          '',
          ver(bench.baseline.version) +
            ' → ' +
            ver(bench.current.version) +
            '　' +
            bench.stageDecision +
            '。固定回归使用同组 6 个场景和 7 种策略。',
          '',
          '| 项目 | 结论 | 证据 | 来源 |',
          '| --- | --- | --- | --- |',
          ...domains.map(key => {
            const row = bench.findings[key]
            return '| ' + [benchLabels[key], verdicts[row.state], row.summary, row.source].join(' | ') + ' |'
          }),
          '',
          ...bench.pair.notices.map(text => '- ' + text),
          ...bench.missing.map(text => '- ' + text),
          '',
          '脚本用于定位风险。真人意愿、目标设备与成本以当前切片的实际记录为准。',
          '',
        ]
      : []),
    '## 03 正式生产',
    '',
    '单件上限 ' + cost(target.budget) + '，一次性投入 ' + cost(r.book.setup) + '。' + productionText(p),
    '',
  ]
}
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
          ...productionPlan(p),
          '### 原始需求',
          '',
          q.brief,
          '',
          o.source === 'local'
            ? '立项由本地规则编排。生成素材的来源见下方清单。'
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
    ...(d.voyage
      ? [
          '## ' + currents[d.voyage.motion],
          '',
          voyageText(d.voyage) + '。方向键转向，J 直行，K 变轨，L 撤回，空格重置。',
          ...(d.voyage.weave ? [weaveText(d.voyage.weave)] : []),
          ...[0, 1, 2].map(
            i =>
              '- 航段 ' +
              (i + 1) +
              '　目标 ' +
              chart(d.voyage!, i).goal +
              ' 盏灯，' +
              chart(d.voyage!, i).solutions.length +
              ' 条通路。',
          ),
          '',
        ]
      : []),
    ...(d.episode
      ? [
          '## ' + d.episode.title,
          '',
          d.episode.npc + '　' + d.episode.ask,
          ...(d.episode.sequel ? ['- 借出后　' + d.episode.returned, '- 保留后　' + d.episode.alone] : []),
          '- 回赠　' + d.episode.thanks,
          '- 独行　' + d.episode.kept,
          '',
        ]
      : []),
    ...(d.materials
      ? [
          '## 生成素材',
          '',
          ...(p.media || [])
            .filter(x => Object.values(d.materials!).includes(x.id))
            .map(x => '- ' + x.model + '　' + x.id),
          '',
        ]
      : []),
    ...(!gameOnly && o.links?.length
      ? [
          '## 自定义制作连线',
          '',
          ...o.links.map(
            l => '- ' + list.find(x => x.id === l.from)?.name + ' → ' + list.find(x => x.id === l.to)?.name,
          ),
          '',
        ]
      : []),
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
      customVisual(d.materials)
        ? '自定义素材需要实机检查。视觉指标沿用内置素材的标定。脚本通关不能证明更好玩。'
        : '通关、路线与提示辨识来自规则脚本、固定实机镜头及背景采样，不能证明会更好玩。',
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
        prototype: assessLanes(p),
        field: p.field,
        slice: manifest(p),
        versions: p.versions,
        rounds: p.rounds,
        reviews: p.reviews,
        replications: p.replications,
        unverified: p.unverified,
        ...(p.d.voyage
          ? {
              voyage: p.d.voyage,
              routes: voyageOptions(p.d.voyage).map(v => ({
                name: currents[v.motion],
                rule: v,
                checks: voyageStudy(v),
              })),
              ...(!p.air && !p.lab && labPair(p) ? { preference: judge(pairReviews(p, labPair(p)!)) } : {}),
            }
          : {}),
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
  const custom = assetsFor(d)
  files['game.json'] = strToU8(
    raw({ title, d, ...(custom.length ? { custom: custom.map(({ data: _, ...meta }) => meta) } : {}) }),
  )
  for (const f of custom) files['assets/' + f.id + assetExt[f.kind]] = bytesOf(f.data)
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

export function exportSlice(p: Line) {
  text(p.q.title + '-切片验收.json', raw(manifest(p)), 'application/json')
}
export async function exportBatch(p: Line) {
  if (!productionReport(p).issued) throw Error('请先完成切片验收。')
  const report = manifest(p),
    { js, media } = await gather()
  const files: Record<string, Uint8Array> = { 'production.json': strToU8(raw(report)) }
  const designs = [p.d, report.replica!.d, ...(report.recent || []).map(x => x.d)]
  for (const [i, d] of designs.entries()) {
    const name = ['01-首作', '02-复做', '03-新单元', '04-新单元'][i]
    files[name + '.html'] = strToU8(packHtml(js, p.q.title + ' · ' + name, d, media))
    files[name + '.json'] = strToU8(raw({ d, proof: routeProof(d), key: fingerprint(d) }))
  }
  text(p.q.title + '-本地生产批次.zip', new Uint8Array(zipSync(files, { level: 3 })), 'application/zip')
}
