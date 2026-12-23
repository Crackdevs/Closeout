import { Report } from './Report.tsx'
import { useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Check,
  ChevronRight,
  CircleAlert,
  Download,
  FileText,
  LockKeyhole,
  RotateCcw,
  ArrowLeftRight,
  UserRoundPen,
  ShieldCheck,
} from 'lucide-react'
import { exportCSV, type Row, type Payment, TOKEN, DISPERSE } from '../core/index.ts'
import { Drawer, CopyValue, short, money, download } from './common.tsx'
import type { Live } from './api.ts'
import archive from '../fixtures/A.json'

const phrases = {
  match: 'Matched',
  wallet: 'Wrong wallet',
  missing: 'Missing',
  unexpected: 'Unexpected',
  amount: 'Wrong amount',
}
export function Wallet({ value, other }: { value?: string; other?: string }) {
  if (!value) return <span>—</span>
  return (
    <div className="codebox">
      <code>
        {[...value].map((letter, i) =>
          other && other[i] !== letter ? <mark key={value.slice(0, i + 1)}>{letter}</mark> : letter,
        )}
      </code>
      <CopyValue value={value} />
    </div>
  )
}
function RowDetails({ row: r, pre }: { row: Row; pre: boolean }) {
  const changes =
    r.expected && r.actual
      ? [...r.expected].map((c, i) => (r.actual?.[i] === c ? 0 : i - 1)).filter(Boolean)
      : []
  return (
    <>
      <p className={r.outcome === 'match' ? 'green' : 'amber'}>
        {phrases[r.outcome]} {r.logIndex !== undefined && ' · Transfer log ' + r.logIndex}
      </p>
      <h3>Expected wallet</h3>
      <Wallet value={r.expected} other={r.actual} />
      <p>{money(r.expectedAmount)} USDT</p>
      <h3>{pre ? 'Proposed' : 'Paid'} wallet</h3>
      <Wallet value={r.actual} other={r.expected} />
      <p>{money(r.actualAmount)} USDT</p>
      {changes.length > 0 && (
        <p>
          Hex digits {changes.join(', ')} differ, counting from 1 after 0x. The expected wallet is missing.
          The other wallet was absent from the approval list.
        </p>
      )}
      {r.actualAmount !== undefined && r.expectedAmount !== undefined && (
        <>
          <h3>Amount difference</h3>
          <p>{money(r.actualAmount - r.expectedAmount)} USDT</p>
          <p>In base units</p>
          <code>{(r.actualAmount - r.expectedAmount).toString()}</code>
        </>
      )}
    </>
  )
}
export function Recipients({
  rows,
  pre = false,
  recorded = false,
}: {
  rows: Row[]
  pre?: boolean
  recorded?: boolean
}) {
  const [active, setActive] = useState<Row>()
  const total = rows.reduce((s, r) => s + (r.actualAmount ?? 0n), 0n)
  const expected = rows.reduce((s, r) => s + (r.expectedAmount ?? 0n), 0n)
  const matches = rows.filter((r) => r.outcome === 'match').length
  const sorted = [...rows].sort((a, b) => Number(a.outcome === 'match') - Number(b.outcome === 'match'))
  const actual = pre ? 'Proposed' : 'Paid'
  return (
    <section className="panel roster" aria-label="Recipient comparison">
      <div className="section-head">
        <h2>
          Recipient check <span className="count">{rows.length}</span>
        </h2>
        <button
          type="button"
          className="text export"
          onClick={() =>
            download(recorded ? 'illustrative-review.csv' : 'private-review.csv', exportCSV(rows))
          }
        >
          <Download /> Export CSV
        </button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Ref.</th>
            <th>Expected wallet</th>
            <th>{actual} wallet</th>
            <th>Expected</th>
            <th>{actual}</th>
            <th>Outcome</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => (
            <tr
              key={(r.reference || 'extra') + r.actual}
              className={r.outcome === 'match' ? '' : 'exception'}
            >
              <td>
                <button
                  className="rowhit"
                  type="button"
                  onClick={() => setActive(r)}
                  aria-label={'Inspect ' + (r.reference || r.actual) + ' full addresses and amounts'}
                >
                  {r.reference || '—'}
                </button>
              </td>
              <td data-label="Expected">
                <code>{short(r.expected)}</code>
              </td>
              <td data-label={actual}>
                <code>{short(r.actual)}</code>
              </td>
              <td>{money(r.expectedAmount)}</td>
              <td>{money(r.actualAmount)}</td>
              <td>
                <span className="outcome">
                  {r.outcome === 'match' ? <Check /> : <CircleAlert />}
                  {phrases[r.outcome]}
                </span>
                <ChevronRight className="chev" />
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              Total <span>USDT</span>
            </td>
            <td>{money(expected)}</td>
            <td>{money(total)}</td>
            <td>
              {matches} of {rows.length} matched
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="hint">
        <LockKeyhole />
        {recorded
          ? 'Illustrative approval list. Changes stay on this device.'
          : 'Comparison stays in this browser. Keep exported files private.'}
      </div>
      {active && (
        <Drawer title={'Recipient ' + (active.reference || 'details')} close={() => setActive(undefined)}>
          <RowDetails pre={pre} row={active} />
        </Drawer>
      )}
    </section>
  )
}
export function Verdict({
  title,
  description,
  tone = 'good',
  children,
}: {
  title: string
  description: ReactNode
  tone?: 'good' | 'hold' | 'pending'
  children?: ReactNode
}) {
  return (
    <div className={'verdict ' + tone} role="status">
      <span className="seal">
        {tone === 'good' ? <Check /> : tone === 'hold' ? <AlertTriangle /> : <CircleAlert />}
      </span>
      <div>
        <h2>{title}</h2>
        <div className="details">{description}</div>
      </div>
      {children}
    </div>
  )
}
function NetworkIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17">
      <path
        fill="#d79f08"
        d="M12 0 19 7 16.5 9.5 12 5 7.5 9.5 5 7ZM2.5 9.5 5 12l-2.5 2.5L0 12ZM12 9l3 3-3 3-3-3ZM21.5 9.5 24 12l-2.5 2.5L19 12ZM5 17l2.5-2.5L12 19l4.5-4.5L19 17l-7 7Z"
      />
    </svg>
  )
}
function Evidence({ p, live }: { p: Payment; live?: Live }) {
  const [show, set] = useState(false)
  const [report, setReport] = useState(false)
  const raw = live?.evidence ?? archive
  return (
    <aside className="side">
      <section className="panel proof">
        <h2>Payment evidence</h2>
        <dl>
          <div>
            <dt>Network</dt>
            <dd>
              <NetworkIcon />
              BNB Smart Chain
            </dd>
          </div>
          <div>
            <dt>Transaction</dt>
            <dd>
              <code>{short(p.hash)}</code>
              <CopyValue name="transaction hash" value={p.hash} />
            </dd>
          </div>
          <div>
            <dt>Block</dt>
            <dd>{BigInt(p.blockNumber).toLocaleString('en-US')}</dd>
          </div>
          <div>
            <dt>Chain status</dt>
            <dd className="green">
              <Check />
              Successful
            </dd>
          </div>
          <div>
            <dt>Proposal</dt>
            <dd>{live ? 'See local check' : 'Unverified'}</dd>
          </div>
          <div>
            <dt>Source</dt>
            <dd>{live ? 'Nym mixnet' : 'Recorded example'}</dd>
          </div>
        </dl>
        <button className="full" type="button" onClick={() => set(true)}>
          <FileText />
          View evidence
          <ArrowRight />
        </button>
        <button className="text report-link" type="button" onClick={() => setReport(true)}>
          <ShieldCheck />
          Nym routing report
          <ChevronRight />
        </button>
        {report && (
          <Drawer title="Nym routing report" close={() => setReport(false)}>
            <Report />
          </Drawer>
        )}
      </section>
      <section className="explain">
        <h3>
          Why {money(p.total).replace(/\.00$/, '')} and not {money(p.total + p.funded).replace(/\.00$/, '')}?
        </h3>
        <p>
          The first {money(p.funded).replace(/\.00$/, '')} USDT funded Disperse. Only the {p.payouts.length}{' '}
          outgoing transfers paid recipients. Adding both legs counts the same tokens twice.
        </p>
        <p>The Approval event updated an allowance. No tokens moved.</p>
      </section>
      {show && (
        <Drawer title="Payment evidence" close={() => set(false)}>
          <p>
            {live
              ? 'Live read via Nym. Finality relies on the selected RPC provider.'
              : 'Recorded example · Inclusion and finality were recorded at capture. No live network request was made.'}
          </p>
          <h3>Transaction hash</h3>
          <Wallet value={p.hash} />
          <h3>Payer</h3>
          <Wallet value={p.from} />
          <h3>Disperse · disperseToken</h3>
          <Wallet value={DISPERSE} />
          <h3>USDT contract · 18 decimals</h3>
          <Wallet value={TOKEN} />
          <h3>Block {p.blockNumber} · chain 56</h3>
          <Wallet value={p.blockHash} />
          <p>
            Finalized head {p.finalizedNumber} at {live ? 'verification' : 'capture'}. The transaction was
            included in its canonical block.
          </p>
          <h3>Receipt events</h3>
          <ul className="loglist">
            <li>
              #{p.fundingIndex} · Funding <b>{money(p.funded)}</b>
            </li>
            {p.approvalIndexes.map((i) => (
              <li key={i}>
                #{i} · Approval <b>Excluded</b>
              </li>
            ))}
            {p.payouts.map((r) => (
              <li key={r.logIndex}>
                #{r.logIndex} · {short(r.recipient)} <b>{money(r.amount)}</b>
              </li>
            ))}
          </ul>
          <h3>Route proof</h3>
          {live ? (
            <>
              <p>
                Nym setup took {live.route.setupMs} ms. The agent observed {live.route.observer.protectedTCP}{' '}
                direct RPC socket attempts. This observer has limited visibility.
              </p>
              <pre>{JSON.stringify(live.route, null, 2)}</pre>
            </>
          ) : (
            <p>No live route proof for this recording. Use the local agent for a fresh check.</p>
          )}
          <details>
            <summary>Raw transaction and logs</summary>
            <pre>{JSON.stringify(raw, null, 2)}</pre>
          </details>
          <button
            className="primary"
            type="button"
            onClick={() =>
              download(
                live ? 'nym-evidence.json' : 'recorded-evidence.json',
                JSON.stringify(live ? { evidence: live.evidence, route: live.route } : raw, null, 2),
              )
            }
          >
            <Download />
            Download evidence
          </button>
        </Drawer>
      )}
    </aside>
  )
}
type Situation = 'approved' | 'changed' | 'swapped'
export function Statement({
  p,
  rows,
  scenario,
  change,
  live,
  decision,
}: {
  p: Payment
  rows: Row[]
  scenario?: Situation
  change?: (scenario: Situation) => void
  live?: Live
  decision?: ReactNode
}) {
  const changed = scenario === 'changed'
  const hold = changed || scenario === 'swapped'
  return (
    <div className="workspace">
      <div className="primary-col">
        <section className="panel statement">
          {decision ?? (
            <Verdict
              tone={hold ? 'hold' : 'good'}
              title={hold ? 'Hold for review' : 'Finalized and reconciled'}
              description={
                changed
                  ? 'P002’s approved wallet is missing. An unlisted wallet received 50 USDT.'
                  : hold
                    ? 'P001 and P002 received different amounts from the revised list.'
                    : 'All 4 wallets and amounts match the illustrative approval list.'
              }
            />
          )}
          <div className="metrics">
            {[
              ['Funded', p.funded],
              ['Paid to recipients', p.total],
              ['Difference', p.funded - p.total],
            ].map(([label, amount]) => (
              <div key={String(label)}>
                <span title={label === 'Difference' ? 'Funded minus paid to recipients' : undefined}>
                  {String(label)}
                </span>
                <strong>
                  {money(amount as bigint)} <small>USDT</small>
                </strong>
              </div>
            ))}
          </div>
          {change && (
            <div className="editbar">
              <button type="button" aria-pressed={changed} onClick={() => change('changed')}>
                <UserRoundPen /> Change one recipient
              </button>
              <button type="button" aria-pressed={scenario === 'swapped'} onClick={() => change('swapped')}>
                <ArrowLeftRight /> Swap two amounts
              </button>
              <button
                type="button"
                className="text reset"
                disabled={!hold}
                onClick={() => change('approved')}
              >
                <RotateCcw /> Restore list
              </button>
              {hold && <p>Synthetic list change · The public payment is unchanged.</p>}
            </div>
          )}
        </section>
        <Recipients key={scenario} rows={rows} recorded={!!scenario} />
      </div>
      <Evidence p={p} live={live} />
    </div>
  )
}
export function Privacy({ open }: { open: () => void }) {
  return (
    <footer>
      <span>
        <ShieldCheck />
        Read-only · No wallet connection
      </span>
      <button type="button" className="text" onClick={open}>
        Privacy &amp; review guide <ChevronRight />
      </button>
    </footer>
  )
}
