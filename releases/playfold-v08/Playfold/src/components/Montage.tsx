import { useMemo, useState } from 'react'
import { ArrowUp, ArrowDown, Play, Download, Route, Check, Save } from 'lucide-react'
import { type CompareRequest, useStudio } from '../studio.tsx'
import { type Revision, act, refName } from '../core/project.ts'
import { assemble } from '../core/campaign.ts'
import { witness } from '../core/route.ts'
import { pitch } from '../core/branches.ts'
import { clock } from '../core/replay.ts'
import { goal } from '../core/spec.ts'
import { deliver } from '../delivery.ts'
import { SceneStill } from './Workbench.tsx'
import { Modal, Btn, IconBtn, Note, message } from './ui.tsx'

export function Montage({
  versions,
  close,
  back,
}: {
  versions: Revision[]
  close: () => void
  back: CompareRequest
}) {
  const { p, patch, w, toast, startVoyage } = useStudio()
  const [order, setOrder] = useState(versions)
  const [confirm, confirming] = useState(false)
  const [loading, wait] = useState(false)
  const [error, warn] = useState('')
  const plan = useMemo(() => assemble(p, order), [p, order])
  const proof = useMemo(() => order.map(x => witness(x.spec).proof), [order])
  const move = (i: number, dir: number) => {
    const next = [...order]
    next.splice(i + dir, 0, ...next.splice(i, 1))
    setOrder(next)
    confirming(false)
  }
  const download = async () => {
    wait(true)
    warn('')
    try {
      await deliver('journey', { ...p, plan }, order[0], w.library)
      toast('已导出 ' + order.length + ' 章远征，项目编排保持不变。')
    } catch (e) {
      warn(message(e))
    } finally {
      wait(false)
    }
  }
  const commit = () => {
    if (p.plan && !confirm) {
      confirming(true)
      return
    }
    try {
      patch(x => ({
        ...x,
        plan,
        events: [act('从平行试玩编排远征', order.map(refName).join(' → '), order[0].id), ...x.events].slice(
          0,
          5000,
        ),
      }))
      close()
      toast('已保存编排。可在「AI 游戏设计师 → 章节」中编辑剧情、关卡与结局。')
    } catch (e) {
      warn(message(e))
    }
  }
  const valid = proof.every(Boolean)
  return (
    <Modal
      width={645}
      title="串成多章远征"
      icon={<Route />}
      dismiss={close}
      description="按顺序串联各版的实际地图。章节之间可选择装备，航行日志会影响结局。"
      footer={
        <div className="arrange-actions">
          <Btn disabled={loading} icon={<Save />} onClick={commit}>
            {confirm ? '确认替换' : '保存编排'}
          </Btn>
          <Btn loading={loading} disabled={!valid} icon={<Download />} onClick={download}>
            导出远征
          </Btn>
          <Btn
            kind="primary"
            disabled={loading}
            icon={<Play />}
            onClick={() => startVoyage(false, plan, back)}
          >
            连贯试玩
          </Btn>
        </div>
      }
    >
      <div className="assembly">
        {order.map((v, i) => {
          const t = proof[i]
          return (
            <div key={v.id} className="arrange-row">
              <div>
                <SceneStill s={v.spec} />
                <span>{String(i + 1).padStart(2, '0')}</span>
              </div>
              <div>
                <b>
                  {refName(v)}　{pitch(v.spec).verb} ·{' '}
                  {v.source === '自动进化' ? pitch(v.spec).title : v.title}
                </b>
                <p>{goal(v.spec)}</p>
                <small>
                  {t ? (
                    <>
                      <Check />
                      脚本通关 · {clock(v.spec, t.frames, true)}
                    </>
                  ) : (
                    '尚无脚本通关记录'
                  )}
                </small>
              </div>
              <div>
                <IconBtn
                  label={'第' + (i + 1) + '章前移'}
                  disabled={!i || loading}
                  onClick={() => move(i, -1)}
                >
                  <ArrowUp />
                </IconBtn>
                <IconBtn
                  label={'第' + (i + 1) + '章后移'}
                  disabled={i === order.length - 1 || loading}
                  onClick={() => move(i, 1)}
                >
                  <ArrowDown />
                </IconBtn>
              </div>
            </div>
          )
        })}
        <p className="help">连贯试玩和导出都沿用上方顺序，不改动项目。保存后，章节会固定到这些具体版本。</p>
        {!valid && <Note warn>有章节尚未完成脚本通关，建议先连贯试玩，再到章节编辑器调整。</Note>}
        {confirm && (
          <Note warn>
            已有 {p.plan?.stages.length} 章编排。确认后将替换其顺序、标题和简报，保留结局与所有游戏版本。
          </Note>
        )}
        {error && <Note warn>{error}</Note>}
      </div>
    </Modal>
  )
}
