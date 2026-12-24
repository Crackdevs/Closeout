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
        <g stroke="#75b79d" opacity=".32" strokeWidth=".55">
          {Array.from({ length: 36 }, (_, i) => -10 + i * 2.15).map((y) => (
            <path
              key={y}
              d={`M-20 ${208 + y} C 122 ${145 + y * 1.36}, 252 ${310 - y * 1.32}, 401 ${78 + y} S 510 42 560 25`}
            />
          ))}
        </g>
      </svg>
      <svg aria-hidden="true" className="plate" viewBox="-128 -128 256 256" fill="none">
        <g strokeWidth=".6">
          <g stroke="#9fcdad" opacity=".58">
            {rings(93, 124, 47, 0)}
          </g>
          <g stroke="#9ed6b5" opacity=".67">
            {rings(64, 57, 31, 50, 360)}
          </g>
          <g stroke="#d5e7bd" opacity=".7">
            {rings(60, 38, 20, 45, 360)}
          </g>
          <g stroke="#d4e7be">
            <circle r="57" fill="#123f32" strokeWidth=".8" />
            <circle r="54" />
            <g opacity=".86">{rings(56, 9, 15, 44, 360)}</g>
            <circle r="36" fill="#123f32" />
            <circle r="33.5" />
          </g>
          <g fill="#f4e6b5" transform="translate(-22 -22) scale(1.833)">
            <path d="M12 0 19 7 16.5 9.5 12 5 7.5 9.5 5 7ZM2.5 9.5 5 12l-2.5 2.5L0 12ZM12 9l3 3-3 3-3-3ZM21.5 9.5 24 12l-2.5 2.5L19 12ZM5 17l2.5-2.5L12 19l4.5-4.5L19 17l-7 7Z" />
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
