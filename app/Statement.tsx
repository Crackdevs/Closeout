import { useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Check,
  Search,
  ChevronRight,
  ChevronLeft,
  CircleAlert,
  Download,
  ArrowUpRight,
} from 'lucide-react'
import { PayoutNote } from './PayoutNote.tsx'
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
      <h3>Approved wallet</h3>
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

function Address({ value, other }: { value?: string; other?: string }) {
  if (!value) return <>—</>
  // Retain the same character positions in a pair, and show hidden differences on inspection.
  const abbreviated = value.slice(0, 9) + '…' + value.slice(-6)
  const render = (v: string) =>
    [...v].map((char, i) => {
      const index = i < v.indexOf('…') ? i : value.length - v.length + i
      return char !== '…' && other && other[index] !== char ? (
        <strong key={value.slice(0, index + 1)}>{char}</strong>
      ) : (
        char
      )
    })
  return (
    <code className="address">
      <span className="wide">{render(abbreviated)}</span>
      <span className="narrow">{render(short(value))}</span>
    </code>
  )
}
function Delta({ r }: { r: Row }) {
  if (r.outcome !== 'amount' || r.expectedAmount === undefined || r.actualAmount === undefined) return null
  const n = r.actualAmount - r.expectedAmount
  return (
    <span className="delta">
      {n > 0n ? '+' : ''}
      {money(n)}
    </span>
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
  const [onlyIssues, setOnlyIssues] = useState(false)
  const [search, setSearch] = useState('')
  const query = search.trim().toLowerCase()
  const total = rows.reduce((s, r) => s + (r.actualAmount ?? 0n), 0n)
  const expected = rows.reduce((s, r) => s + (r.expectedAmount ?? 0n), 0n)
  const matches = rows.filter((r) => r.outcome === 'match').length
  const issues = rows.length - matches
  const sorted = rows
    .filter(
      (r) =>
        (!onlyIssues || r.outcome !== 'match') &&
        (!query || [r.reference, r.expected, r.actual].some((s) => s?.toLowerCase().includes(query))),
    )
    .sort((a, b) => Number(a.outcome === 'match') - Number(b.outcome === 'match'))
  const index = active ? sorted.indexOf(active) : -1
  const actual = pre ? 'Proposed' : 'Paid'
  return (
    <section className="roster" aria-label="Recipient comparison">
      <div className="tools">
        <fieldset className="filters" aria-label="Filter recipients">
          <button type="button" aria-pressed={!onlyIssues} onClick={() => setOnlyIssues(false)}>
            All recipients <span>{rows.length}</span>
          </button>
          <button type="button" aria-pressed={onlyIssues} onClick={() => setOnlyIssues(true)}>
            Exceptions <span className={issues ? 'attention' : ''}>{issues}</span>
          </button>
        </fieldset>
        <div className="actions">
          <label className="search">
            <Search />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-label="Search reference or wallet"
              placeholder="Find wallet or reference"
            />
          </label>
          <button
            type="button"
            className="export"
            title="Export all recipients"
            onClick={() =>
              download(recorded ? 'illustrative-review.csv' : 'private-review.csv', exportCSV(rows))
            }
          >
            <Download />
            Export CSV
          </button>
        </div>
      </div>
      <div className="sr" aria-live="polite">
        {sorted.length} recipients shown
      </div>
      <table aria-label="Expected and actual transfers in USDT">
        <thead>
          <tr>
            <th>Ref.</th>
            <th>Approved wallet</th>
            <th>{actual} wallet</th>
            <th>Approved</th>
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
              <td data-label="Approved">
                <Address value={r.expected} other={r.actual} />
              </td>
              <td data-label={actual}>
                <Address value={r.actual} other={r.expected} />
              </td>
              <td className={r.outcome === 'amount' ? 'diff' : ''}>{money(r.expectedAmount)}</td>
              <td className={r.outcome === 'amount' ? 'diff' : ''}>
                {money(r.actualAmount)}
                <Delta r={r} />
              </td>
              <td>
                <span className="outcome">
                  {r.outcome === 'match' ? <Check /> : <CircleAlert />}
                  {phrases[r.outcome]}
                </span>
                <ChevronRight className="chev" />
              </td>
            </tr>
          ))}
          {!sorted.length && (
            <tr className="empty">
              <td colSpan={6}>
                <strong>{query ? 'No recipients found' : 'No exceptions'}</strong>
                <button
                  type="button"
                  className="text"
                  onClick={() => {
                    setOnlyIssues(false)
                    setSearch('')
                  }}
                >
                  Clear filters
                </button>
              </td>
            </tr>
          )}
        </tbody>
        <tfoot>
          <tr>
            <td colSpan={3}>
              {query || onlyIssues ? 'Full list total' : 'Total'} <span>USDT</span>
            </td>
            <td data-label="Approved">{money(expected)}</td>
            <td data-label={actual}>{money(total)}</td>
            <td>
              {matches} of {rows.length} matched
            </td>
          </tr>
        </tfoot>
      </table>
      <div className="hint">
        {recorded
          ? 'This example uses a reconstructed approval list. Changes stay on this device.'
          : 'Comparison stays in this browser. Keep exported files private.'}
      </div>
      {active && (
        <Drawer title={'Recipient ' + (active.reference || 'details')} close={() => setActive(undefined)}>
          <div className="stepper">
            <span aria-live="polite">
              Recipient {index + 1} of {sorted.length}
            </span>
            <button
              type="button"
              aria-label="Previous recipient"
              disabled={index <= 0}
              onClick={() => setActive(sorted[index - 1])}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              aria-label="Next recipient"
              disabled={index < 0 || index === sorted.length - 1}
              onClick={() => setActive(sorted[index + 1])}
            >
              <ChevronRight />
            </button>
          </div>
          <RowDetails key={index} pre={pre} row={active} />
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
function Evidence({ p, live }: { p: Payment; live?: Live }) {
  const [show, set] = useState(false)
  const raw = live?.evidence ?? archive
  return (
    <div className="proof">
      <div className="tx">
        <span>Transaction</span>
        <code>{short(p.hash)}</code>
        <CopyValue name="transaction hash" value={p.hash} />
      </div>
      <button className="text evidence" type="button" onClick={() => set(true)}>
        View evidence <ArrowUpRight />
      </button>
      {show && (
        <Drawer title="Payment evidence" close={() => set(false)}>
          <p>
            {live
              ? 'Live read via Nym. Finality relies on the selected RPC provider.'
              : 'Recorded example · Inclusion and finality were recorded at capture. No live network request was made.'}
          </p>
          <h3>BNB Smart Chain · Mainnet</h3>
          <p>
            Successful transaction ·{' '}
            {live ? 'See the local proposal check in the statement.' : 'Proposal unverified.'}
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
          <h3>
            Why {money(p.total).replace(/\.00$/, '')} and not {money(p.total + p.funded).replace(/\.00$/, '')}
            ?
          </h3>
          <p>
            Disperse received {money(p.funded)} USDT in one funding transfer. Only the {p.payouts.length}{' '}
            outgoing transfers paid recipients. Adding both legs counts the same tokens twice.
          </p>
          {!!p.approvalIndexes.length && <p>The Approval event updated an allowance. No tokens moved.</p>}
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
    </div>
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
    <>
      <section className="statement" aria-label="Payment statement">
        <PayoutNote amount={p.total} count={p.payouts.length} />
        <div className="summary">
          {scenario && (
            <h1 className="ref">
              {' '}
              <span className="compact-mode">Recorded example</span>
              <span className="full-mode">Payment review</span> <span className="serial">CO-0001</span>
            </h1>
          )}
          {decision ?? (
            <Verdict
              tone={hold ? 'hold' : 'good'}
              title={hold ? 'Hold for review' : 'Finalized and reconciled'}
              description={
                changed
                  ? 'P002’s approved wallet is missing. An unlisted wallet received 50 USDT.'
                  : hold
                    ? 'P001 received 70 USDT too much and P002 received 70 USDT too little.'
                    : 'All four wallets and amounts match the approval list.'
              }
            />
          )}
          <div className="funding">
            <span>
              Disperse funding <b>{money(p.funded)}</b>
            </span>
            <span>
              Difference <b>{money(p.funded - p.total)} USDT</b>
            </span>
          </div>
          <Evidence p={p} live={live} />
        </div>
      </section>
      {change && (
        <section className="editbar" aria-label="Example approval list">
          <div className="list-name">The payment succeeded. Did the right people get paid?</div>
          <div className="choices">
            <button type="button" aria-pressed={!hold} onClick={() => change('approved')}>
              {hold ? 'Restore list' : 'Original list'}
            </button>
            <button type="button" aria-pressed={changed} onClick={() => change('changed')}>
              Change one recipient
            </button>
            <button type="button" aria-pressed={scenario === 'swapped'} onClick={() => change('swapped')}>
              Swap two amounts
            </button>
          </div>
        </section>
      )}
      <Recipients key={scenario} rows={rows} recorded={!!scenario} />
    </>
  )
}
