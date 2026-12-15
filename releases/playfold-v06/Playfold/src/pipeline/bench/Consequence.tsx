import { useMemo, useState } from 'react'
import { ArrowLeft, Pause, Play } from 'lucide-react'
import { Film, useTransport } from '../../tide/Film.tsx'
import type { Design } from '../../tide/design.ts'
import { replay, type Take } from '../../tide/pilot.ts'
import { tickRate } from '../../tide/world.ts'
import { switchKeys, type SwitchRow, type Switch, type Reward } from './choice.ts'
import { helmEntry, type Scenario } from './inventionProof.ts'

function Doors({
  a,
  b,
  test,
  row,
  seed,
}: {
  a: Design
  b: Design
  test: Scenario
  row: SwitchRow
  seed: number
}) {
  const reels = useMemo(
    () =>
      [a, b].map((d, i) => {
        const cast = test.dust.includes('F')
        const side: Reward = cast === !!i ? 'dust' : 'shield'
        const entry = helmEntry(test)
        const trace = switchKeys(test[side], row.hold)
        const take: Take = { entry, d, seed, trace, style: 'keeper', game: replay(d, seed, trace, entry) }
        return { side, take }
      }),
    [a, b, row, seed, test],
  )
  const end = reels[0].take.trace.length
  const time = useTransport(end, end, 1.5)
  return (
    <>
      <div className="gqa-pair gqa-doors">
        {reels.map(({ side, take }) => {
          const result = row[side]
          return (
            <div key={side}>
              <Film
                reel={take}
                frame={time.t}
                width={768}
                options={{ compact: true, hud: false }}
                label={side === 'dust' ? '星砂开门回放' : '护幕开门回放'}
              />
              <div className="gqa-path">
                <b>{side === 'dust' ? '星砂' : '护幕'}</b>
                <span>{result.dust} 星砂</span>
                <strong data-pass={result.opened}>
                  {result.opened ? (result.extended ? '续时开门' : '已开门') : '未开门'}
                </strong>
              </div>
            </div>
          )
        })}
      </div>
      <div className="gqa-scrub">
        <button
          onClick={() => time.toggle(!time.play)}
          aria-label={time.play ? '暂停后续回放' : '回放开门过程'}
        >
          {time.play ? <Pause /> : <Play />}
          {time.play ? '暂停' : '回放'}
        </button>
        <input
          aria-label="后续关卡进度"
          type="range"
          min={0}
          max={end}
          value={time.t}
          onChange={e => time.seek(+e.target.value)}
        />
        <span>{(time.t / tickRate).toFixed(1)} s</span>
      </div>
    </>
  )
}
export function Consequence({
  a,
  b,
  test,
  proof,
  back,
}: {
  a: Design
  b: Design
  test: Scenario
  proof: Switch
  back: () => void
}) {
  const [index, choose] = useState(1)
  const row = proof.rows[index]
  return (
    <section className="gqa-parallel" aria-label="验证下一关">
      <div className="gqa-row">
        <button onClick={back}>
          <ArrowLeft />
          返回航线
        </button>
        <b>首印后停多久？</b>
        <div className="gqa-waits" role="group" aria-label="等待时间">
          {proof.rows.map((item, i) => (
            <button aria-pressed={index === i} key={i} onClick={() => choose(i)}>
              {item.hold ? item.hold / tickRate + ' 秒' : '不停'}
            </button>
          ))}
        </div>
      </div>
      <Doors key={index} a={a} b={b} test={test} row={row} seed={proof.seed} />
      <div className="gqa-note" role="status">
        {row.winner === 'shield'
          ? '两条航线到港后使用相同按键。护幕让首印延长 2 秒，这次只有它能开门。'
          : row.winner === 'dust'
            ? '两边都能开门，星砂路线能多带 ' + (row.dust.dust - row.shield.dust) + ' 点星砂。'
            : row.winner === 'neither'
              ? '这次停得太久，护幕续时也无法开门。'
              : '两边的开门结果相同。'}
      </div>
    </section>
  )
}
