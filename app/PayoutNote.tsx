// Layered, offset ellipses form a fixed guilloché plate, independent of the review outcome.
// It is an ornament on the payment statement, never a proof of authenticity.
import { memo } from 'react'
import { money } from './common.tsx'

function rings(count: number, rx: number, ry: number, offset: number, span = 180) {
  return Array.from({ length: count }, (_, i) => {
    const angle = (span * i) / count
    return <ellipse key={angle} cx={offset} cy="0" rx={rx} ry={ry} transform={`rotate(${angle})`} />
  })
}

const emblem = (
  <path d="M12 0 19 7 16.5 9.5 12 5 7.5 9.5 5 7ZM2.5 9.5 5 12l-2.5 2.5L0 12ZM12 9l3 3-3 3-3-3ZM21.5 9.5 24 12l-2.5 2.5L19 12ZM5 17l2.5-2.5L12 19l4.5-4.5L19 17l-7 7Z" />
)
export function NetworkSeal() {
  return (
    <svg aria-hidden="true" viewBox="-66 -66 132 132" fill="none" stroke="currentColor" strokeWidth="1">
      {rings(19, 60, 33, 0)}
      <circle r="63" strokeWidth=".7" />
      <circle r="28" />
      <g fill="currentColor" stroke="none" transform="translate(-18 -18) scale(1.5)">
        {emblem}
      </g>
    </svg>
  )
}
const Plate = memo(function Plate() {
  return (
    <>
      <svg
        aria-hidden="true"
        viewBox="0 0 480 234"
        preserveAspectRatio="none"
        className="crosshatch"
        fill="none"
      >
        <g stroke="#a8dcac" strokeWidth=".52" opacity=".25">
          {Array.from({ length: 42 }, (_, i) => {
            const d = `M-10 ${197 + i * 1.18} C 100 ${144 + i * 2.7},160 ${295 - i * 1.78},321 ${161 + i * 1.45} S455 ${146 - i * 3},520 ${36 + i * 2.7}`
            return <path key={d} d={d} />
          })}
        </g>
        <g stroke="#e9d7a2" strokeWidth=".48" opacity=".54">
          {Array.from({ length: 9 }, (_, i) => {
            const d = `M-10 ${253 - i * 1.75} C112 ${155 + i * 1.9},186 ${318 - i * 5.4},333 ${120 + i * 2.9} S400 ${12 + i * 3.7},490 ${-12 + i * 3.4}`
            return <path key={d} d={d} />
          })}
        </g>
      </svg>
      <svg aria-hidden="true" className="plate" viewBox="-128 -128 256 256" fill="none">
        <g strokeWidth=".6">
          <g stroke="#a7ddbb" opacity=".67">
            {rings(93, 124, 47, 0)}
          </g>
          <g stroke="#9ed6b5" opacity=".67">
            {rings(64, 57, 31, 50, 360)}
          </g>
          <g stroke="#f2e7aa" opacity=".66">
            {rings(60, 38, 20, 45, 360)}
          </g>
          <g stroke="#d4e7be">
            <circle r="57" fill="#123f32" strokeWidth=".8" />
            <circle r="54" />
            <g opacity=".86">{rings(56, 9, 15, 44, 360)}</g>
            <circle r="36" fill="#123f32" />
            <circle r="33.5" />
          </g>
          <circle r="91" stroke="#f0dea6" strokeWidth=".85" />
          <circle r="94" stroke="#d8e2b2" strokeDasharray=".55 2.5" strokeWidth="2.5" />
          <circle r="65" stroke="#eddeae" strokeWidth=".9" />
          <g fill="#f4e6b5" transform="translate(-22 -22) scale(1.833)">
            {emblem}
          </g>
        </g>
      </svg>
    </>
  )
})
export function PayoutNote({ amount, count }: { amount: bigint; count: number }) {
  const value = money(amount)
  return (
    <div className={'note' + (value.length > 6 ? ' long' : '')}>
      <Plate />
      <i className="engraved-frame" aria-hidden="true">
        {['tl', 'bl', 'tr', 'br'].map((position) => (
          <svg
            aria-hidden="true"
            key={position}
            className={position}
            viewBox="0 0 23 23"
            fill="none"
            stroke="currentColor"
          >
            <path d="M.5 23V12.5Q12.5 12.5 12.5 .5H23 M3.5 23V16Q16 16 16 3.5H23" />
            <path fill="currentColor" d="M1 1H8Q8 8 1 8Z" stroke="none" />
          </svg>
        ))}
      </i>
      <div className="note-top">
        Total paid<span> in USDT</span>
      </div>
      <div className="amount">
        <strong>{value}</strong> <span>USDT</span>
      </div>
      <div className="note-foot">
        BNB Smart Chain<span aria-hidden="true">·</span>
        {count} {count === 1 ? 'transfer' : 'transfers'}
      </div>
    </div>
  )
}
