import type { Approved } from '../core/index.ts'
import { money } from './common.tsx'
import './preview.css'

export function ApprovalPreview({ rows }: { rows: Approved[] }) {
  return (
    <div className="approval-preview">
      <table aria-label="Approved recipients">
        <thead>
          <tr>
            <th scope="col">Ref.</th>
            <th scope="col">Wallet</th>
            <th scope="col">USDT</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ reference, recipient, amount }) => (
            <tr key={reference}>
              <th scope="row">{reference}</th>
              <td>
                <code title={recipient}>
                  <span className="sr">{recipient}</span>
                  <span aria-hidden="true">
                    {recipient.slice(0, 6)}
                    <span className="approval-extra">{recipient.slice(6, 10)}</span>…
                    <span className="approval-extra">{recipient.slice(-8, -4)}</span>
                    {recipient.slice(-4)}
                  </span>
                </code>
              </td>
              <td>{money(amount)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
