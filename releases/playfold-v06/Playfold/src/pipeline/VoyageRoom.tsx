import { useMemo, useState } from 'react'
import { Play, Split, Lock, LockOpen, RotateCcw } from 'lucide-react'
import { useWorkshop } from './context.tsx'
import { block } from './line.ts'
import { Btn } from '../components/ui.tsx'
import { Film } from '../tide/Film.tsx'
import { take } from '../tide/pilot.ts'
import { withVoyage, fingerprint } from '../tide/design.ts'
import {
  type Voyage,
  chart,
  currents,
  maneuvers,
  voyageText,
  steerPlan,
  launch,
  helmKey,
} from '../tide/voyage.ts'
import { offersOf, letter, labCompare } from './concepts.ts'
import { challengeRooms, exerciseNames } from './levels.ts'
import './voyageRoom.css'

export function VoyageRoom() {
  const { p, index, pick, play, stage, compare, update, go } = useWorkshop()
  const variants = offersOf(p)
  const selected = variants[index] || variants[0]
  const source = selected.d.voyage!
  const [draft, custom] = useState<Voyage>()
  const [slot, choose] = useState(0)
  const [white, layer] = useState(false)
  const v = draft || source,
    d = withVoyage(p.d, v)
  const entry = { room: challengeRooms[slot] }
  const reel = useMemo(() => take(d, 'keeper', 17, entry), [fingerprint(d), slot])
  const sea = chart(v, slot),
    open = launch(v, slot, 0)
  const locked = p.locks.includes('voyage')
  const changed = fingerprint(d) !== fingerprint(p.d)
  const pair = labCompare(p, index)
  return (
    <div className="pv-voyage">
      <div className="pv-head">
        <h2>双船航行</h2>
        <span>操舵 → 收集灯火 → 带着收益进入冒险</span>
        <button className="pf-link" onClick={() => go('fun')}>
          安排盲测
        </button>
      </div>
      <div className="pv-options">
        {variants.map((opt, i) => (
          <button
            key={opt.id}
            aria-pressed={index === i}
            onClick={() => {
              pick(i)
              custom(undefined)
            }}
          >
            <b>{letter(i)}</b>
            <span>
              <strong>{opt.name}</strong>
              <small>{voyageText(opt.d.voyage!)}</small>
            </span>
          </button>
        ))}
      </div>
      <div className="pv-content">
        <section>
          <div className="pv-row">
            {exerciseNames.map((n, i) => (
              <button key={n} aria-pressed={slot === i} onClick={() => choose(i)}>
                {n}
              </button>
            ))}
            <button aria-pressed={white} onClick={() => layer(!white)}>
              {white ? '切回实机' : '查看白模'}
            </button>
          </div>
          <Film reel={reel} frame={2} width={1280} options={{ box: white, hud: true }} label="双航路线" />
          <div className="pv-row">
            <Btn
              kind="primary"
              onClick={() =>
                play({ d, entry, title: currents[v.motion], white, hands: true, rehearsal: true })
              }
              icon={<Play />}
            >
              试玩航线
            </Btn>
            <Btn
              onClick={() =>
                play({ d, entry, title: currents[v.motion], white, demo: 'keeper', rehearsal: true })
              }
            >
              演示
            </Btn>
            {pair && (
              <button className="pf-link" onClick={() => compare(pair)}>
                <Split />
                平行试玩
              </button>
            )}
          </div>
        </section>
        <section className="pv-limits">
          <strong>
            {currents[v.motion]} · {sea.cells.length} 步
          </strong>
          <p>
            同时控制两艘船，避开红礁，点亮 {sea.goal} 盏灯。方向键转向，J 直行，K {maneuvers[v.special]}。L
            撤回上一步。
          </p>
          <p>金灯更多，带走星砂。青灯更多或平局，恢复心火并获得护幕。</p>
          <details>
            <summary>查看 {sea.solutions.length} 条可行航线中的两种解法</summary>
            {[true, false].map(gold => (
              <p key={String(gold)}>
                {gold ? '星砂' : '护幕'}　{[...steerPlan(open, gold).keys].map(helmKey).join('　')}
              </p>
            ))}
            <small>解法来自按键枚举，玩家偏好需另行盲测。</small>
          </details>
          {p.q.mode === 'pro' && (
            <>
              <label>
                变轨技能
                <select
                  aria-label="变轨技能"
                  value={v.special}
                  disabled={locked || !!p.job}
                  onChange={e => custom({ ...v, special: e.target.value as Voyage['special'] })}
                >
                  {Object.entries(maneuvers).map(([id, name]) => (
                    <option value={id} key={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="pv-row">
                <button
                  className="pf-link"
                  disabled={locked || !!p.job}
                  onClick={() => custom({ ...v, seed: (v.seed + 303) % 4294967292 })}
                >
                  <RotateCcw />
                  重排航道
                </button>
                <button
                  className="pf-link"
                  disabled={!!p.job}
                  onClick={() => update(x => block(x, 'voyage'))}
                >
                  {locked ? <Lock /> : <LockOpen />}
                  {locked ? '解锁规则' : '锁定规则'}
                </button>
              </div>
            </>
          )}
          <Btn kind="primary" disabled={!!p.job || locked || !changed} onClick={() => stage(d)}>
            {locked ? '规则已锁定' : changed ? '应用到主线' : '当前主线'}
          </Btn>
        </section>
      </div>
    </div>
  )
}
