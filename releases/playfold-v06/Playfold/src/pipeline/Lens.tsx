import { customVisual } from '../tide/media.ts'
import { mediaRevision, watchMedia } from '../tide/media.ts'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { ScanEye, ArrowUpRight, RefreshCw } from 'lucide-react'
import { type Design, chapterNames, options } from '../tide/design.ts'
import { useAtlas } from '../tide/Film.tsx'
import type { Take } from '../tide/pilot.ts'
import { measureReel, type PixelCheck } from './measure.ts'
import { useWorkshop } from './context.tsx'

export function Lens({
  reel,
  onLocate,
  set,
}: {
  reel: Take
  onLocate: (i: number) => void
  set: (p: Partial<Design>) => void
}) {
  const { p } = useWorkshop()
  const { a } = useAtlas()
  const media = useSyncExternalStore(watchMedia, mediaRevision)
  const [report, show] = useState<PixelCheck[]>()
  const [label, progress] = useState('等待场景')
  useEffect(() => {
    if (!a) return
    show(undefined)
    const task = new AbortController()
    measureReel(reel, a, task.signal, (i, n) => progress('读取实机帧 ' + i + ' / ' + n))
      .then(r => {
        if (!task.signal.aborted) show(r)
      })
      .catch(() => {
        if (!task.signal.aborted) progress('合成帧不可读，请检查本机资源。')
      })
    return () => task.abort()
  }, [reel, a, media])
  const current = report?.find(x => x.key === reel.d.signal)
  const worst = current?.shots[0]
  return (
    <section className="pf-lens">
      <div className="pf-subhead">
        <b>
          <ScanEye />
          实机预警复检
        </b>
        <span>{current?.shots.length ? current.shots.length + ' 帧 · 960 × 540' : label}</span>
      </div>
      {current && worst ? (
        <>
          <p>同一输入、同一时刻，逐点比对显示与隐去预警轮廓的两张实机画面。下方可试用不同方案。</p>
          <div className="pf-readings">
            {report!.map(x => (
              <button
                key={x.key}
                aria-pressed={x === current}
                disabled={!!p.job || p.locks.includes('signal')}
                onClick={() => set({ signal: x.key })}
              >
                <span>{options.signal[x.key]}</span>
                <i>
                  <em style={{ width: x.percent + '%' }} />
                </i>
                <b>{x.percent}%</b>
              </button>
            ))}
          </div>
          <button className="pf-link" onClick={() => onLocate(worst.time)}>
            定位最低一帧 · {worst.i === 4 && reel.game.port ? '星落港' : chapterNames[worst.i]}　
            {(worst.time / 60).toFixed(2)} 秒<ArrowUpRight />
          </button>
          <p>
            该帧有 {worst.hit} / {worst.n} 个截面达到 3 倍亮度对比，{worst.blocked} 个截面几乎没有变化。
          </p>
          <details>
            <summary>怎样解读结果</summary>
            <p>
              每关每类预警首次出现后的第 8 和 39 帧，对圆环或横线各检查 48
              个截面。略过出屏和已经消失的提示。高分表示更多截面与隐去轮廓的画面有足够差异。
            </p>
            <p>
              这里逐帧复检当前轨迹。
              {customVisual(reel.d.materials)
                ? '自定义素材使用当前渲染结果，固定镜头不参与视觉选版。'
                : '自动选版按主角、场景与敌人匹配固定实机镜头。'}
              手感与审美留给真人试玩判断。
            </p>
          </details>
        </>
      ) : (
        <p>
          {current ? (
            '当前轨迹没有可比较的预警帧。'
          ) : (
            <>
              <RefreshCw className="spin" /> {label}
            </>
          )}
        </p>
      )}
    </section>
  )
}
