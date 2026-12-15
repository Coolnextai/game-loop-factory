import { useRef, useState } from 'react'
import { Download, FileInput, Users } from 'lucide-react'
import { Btn, message } from '../components/ui.tsx'
import { axes, axisList } from '../tide/design.ts'
import { isReturnTrial, summarizeRatings, type TestPair } from '../tide/survey.ts'
import { pairReviews, playerDirection, verified, encountered, observedChange } from './enjoy.ts'
import { shareComparison } from './release.ts'
import { acceptSurvey } from './line.ts'
import { useWorkshop } from './context.tsx'
import { useStudio } from '../studio.tsx'
import { ver } from '../canvas/flow.ts'

export function Survey({
  pair,
  name,
  base,
  other,
}: {
  pair: TestPair
  name: string
  base: string
  other: string
}) {
  const { p, update } = useWorkshop()
  const { toast } = useStudio()
  const [busy, work] = useState(false),
    [error, set] = useState('')
  const uploader = useRef<HTMLInputElement>(null)
  const all = pairReviews(p, pair)
  const data = all.filter(encountered)
  const unseen = all.filter(r => !observedChange(r)).length
  const unnoticed = all.length - data.length - unseen
  async function share() {
    work(true)
    set('')
    try {
      await shareComparison(pair, name)
    } catch (e) {
      set(message(e))
    } finally {
      work(false)
    }
  }
  async function read(files: File[]) {
    work(true)
    set('')
    try {
      if (files.length > 100 || files.some(f => !f.size || f.size > 92000))
        throw Error('每次最多选择 100 份答卷，每份不超过 92 KB。')
      const parsed = await Promise.all(files.map(async f => JSON.parse(await f.text())))
      if (update(x => acceptSurvey(x, pair, parsed))) toast('已核对答卷。重复的按键记录会自动跳过。')
    } catch (e) {
      set(message(e))
    } finally {
      work(false)
    }
  }
  return (
    <details className="pf-survey">
      <summary>
        <Users />
        双版盲测{' '}
        <small>
          {all.length ? '已收 ' + all.length + ' 份 · 计入 ' + data.length + ' 份' : '导出试玩与回收答卷'}
        </small>
      </summary>
      <p>
        把 {base} 和{other}
        打成一个离线文件。试玩者以随机顺序操作两版，下载答卷后自行交给你。文件含两版游戏和对白，不包含项目记录。
      </p>
      {isReturnTrial(pair) && (
        <p>
          本次比较再战。两版各自跑完同一路线的首局。试玩者从加护相同的下一局开始，救下阿璃并走另一岸，进入首领战后才可交卷。
        </p>
      )}
      <div className="pf-survey-actions">
        <Btn disabled={busy} onClick={share} icon={<Download />}>
          导出双版盲测
        </Btn>
        <Btn disabled={busy || !!p.job} onClick={() => uploader.current?.click()} icon={<FileInput />}>
          导入答卷
        </Btn>
        <input
          aria-label="盲测答卷"
          ref={uploader}
          type="file"
          accept=".json"
          multiple
          hidden
          onChange={e => {
            const list = Array.from(e.target.files || [])
            if (list.length) void read(list)
            e.target.value = ''
          }}
        />
      </div>
      {error && <p className="pf-fault">{error}</p>}
      {unseen > 0 && (
        <p className="pf-unseen">
          {unseen}{' '}
          份单列。同一组按键换到另一版回放，至少一局还没有触发可观察的变化。可让试玩者多过一段，或把改动提前到第一关。
        </p>
      )}
      {unnoticed > 0 && <p>{unnoticed} 份单列。回放出现了变化，但玩家表示没感觉到区别。</p>}
      {data.length > 0 && (
        <div className="pf-votes">
          <div>
            <b>偏好票数</b>
            <b>{base}</b>
            <b>{other}</b>
            <b>接近</b>
            <b>跳过</b>
          </div>
          {([undefined, ...axisList] as const).map(k => {
            const { left, right, tie, missing } = summarizeRatings(data, k)
            return (
              <div key={k || 'overall'}>
                <span>{k ? axes[k] : '再玩偏好'}</span>
                <b>{left}</b>
                <b>{right}</b>
                <b>{tie}</b>
                <b>{missing}</b>
              </div>
            )
          })}
        </div>
      )}
      <p>
        导入会逐帧复放、核对版本和去重，只保存选择与进度摘要。答卷数不代表独立人数。单项明确选择至少 4
        份且落后至少 2 票，才会建议优先复验。
      </p>
    </details>
  )
}
export function Signal() {
  const { p } = useWorkshop()
  const detail = playerDirection(verified(p), p.d)
  if (!detail.seen) return null
  return (
    <div className="pf-pane pf-signal">
      <Users />
      <div>
        <b>
          {ver(p.versions[0]?.no || 0)} 有 {detail.seen} 份双版盲测反馈
        </b>
        <p>
          {detail.weak ? '下轮可优先检查' + axes[detail.weak] + '。' : '目前没有支持更少的维度。'}
          {detail.rejected.length ? '将跳过 ' + detail.rejected.length + ' 个多项偏好一致落后的旧方案。' : ''}
          具体票数见对应的原版与候选。
        </p>
      </div>
    </div>
  )
}
