import { useEffect, useRef, useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  Check,
  Search,
  RotateCcw,
  ChevronRight,
  ChevronLeft,
  CircleAlert,
  Download,
  ArrowUpRight,
} from 'lucide-react'
import { Selection } from './Selection.tsx'
import { PayoutNote } from './PayoutNote.tsx'
import { exportCSV, type Row, type Payment, TOKEN, DISPERSE } from '../core/index.ts'
import { Drawer, CopyValue, short, money, download } from './common.tsx'
import type { Live } from './api.ts'
import archive from '../fixtures/A.json'

const recordedAt = new Date(Number(archive.txData.blockTimestamp) * 1000)
const recordedDate = recordedAt.toLocaleDateString('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})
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
function RowDetails({ row: r, pre, direction }: { row: Row; pre: boolean; direction: number }) {
  const changes =
    r.expected && r.actual
      ? [...r.expected].map((c, i) => (r.actual?.[i] === c ? 0 : i - 1)).filter(Boolean)
      : []
  const difference =
    r.actualAmount !== undefined && r.expectedAmount !== undefined
      ? r.actualAmount - r.expectedAmount
      : undefined
  const actual = pre ? 'Proposed' : 'Paid'
  const matched = r.outcome === 'match'
  return (
    <div className="inspection" data-step={direction}>
      <div className={'finding ' + (matched ? 'clear' : 'flag')}>
        <h3>
          {matched ? <Check /> : <CircleAlert />}
          {phrases[r.outcome]}
        </h3>
        <p>
          {r.outcome === 'match' && 'The wallet and amount match the approval.'}
          {r.outcome === 'wallet' &&
            'The approved wallet is missing. The same amount appears against an unlisted wallet.'}
          {r.outcome === 'amount' && difference !== undefined && (
            <>
              {actual} amount is <strong>{money(difference < 0n ? -difference : difference)} USDT</strong>{' '}
              {difference < 0n ? 'below' : 'above'} the approval.
            </>
          )}
          {r.outcome === 'missing' && 'No transfer matches this approved wallet.'}
          {r.outcome === 'unexpected' && 'The wallet is absent from the approval list.'}
        </p>
      </div>
      <div className="wallet-pair">
        <div className="entry">
          <h4>Approved wallet</h4>
          {r.expectedAmount !== undefined && (
            <strong>
              {money(r.expectedAmount)} <span>USDT</span>
            </strong>
          )}
          {r.expected ? <Wallet value={r.expected} other={r.actual} /> : <p>No approval on file</p>}
        </div>
        <div className="entry">
          <h4>{actual} wallet</h4>
          {r.actualAmount !== undefined && (
            <strong>
              {money(r.actualAmount)} <span>USDT</span>
            </strong>
          )}
          {r.actual ? <Wallet value={r.actual} other={r.expected} /> : <p>No matching transfer</p>}
        </div>
      </div>
      {changes.length > 0 && (
        <div className="char-diff">
          <b>
            {changes.length === 1 ? 'Wallet digit' : 'Wallet digits'} {changes.join(', ')}{' '}
            {changes.length === 1 ? 'differs' : 'differ'}.
          </b>
          <span>
            Count from 1 after <code>0x</code>.
          </span>
        </div>
      )}
      <dl className="ledger-data">
        {r.logIndex !== undefined && (
          <>
            <dt>Transfer log</dt>
            <dd>#{r.logIndex}</dd>
          </>
        )}
        {difference !== undefined && (
          <>
            <dt>Amount difference</dt>
            <dd className={difference === 0n ? '' : 'amber'}>
              {difference > 0n ? '+' : ''}
              {money(difference)} USDT
            </dd>
          </>
        )}
      </dl>
      <details className="fold">
        <summary>Amounts in base units</summary>
        <dl className="ledger-data">
          <dt>Approved</dt>
          <dd>
            <code>{r.expectedAmount?.toString() ?? '—'}</code>
          </dd>
          <dt>{actual}</dt>
          <dd>
            <code>{r.actualAmount?.toString() ?? '—'}</code>
          </dd>
          {difference !== undefined && (
            <>
              <dt>Difference</dt>
              <dd>
                <code>{difference.toString()}</code>
              </dd>
            </>
          )}
        </dl>
        <p>1 USDT equals 10¹⁸ base units on BNB Smart Chain.</p>
      </details>
    </div>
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
  const input = useRef<HTMLInputElement>(null)
  const [active, setActive] = useState<Row>()
  const [direction, setDirection] = useState(0)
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
  useEffect(() => {
    const shortcut = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.altKey ||
        !(e.ctrlKey || e.metaKey) ||
        e.defaultPrevented ||
        document.querySelector('dialog[open]')
      )
        return
      if (
        e.target instanceof HTMLElement &&
        (e.target.closest('textarea,input,select') || e.target.isContentEditable)
      )
        return
      e.preventDefault()
      input.current?.focus()
    }
    document.addEventListener('keydown', shortcut)
    return () => document.removeEventListener('keydown', shortcut)
  }, [])
  const step = (direction: number) => {
    const row = sorted[index + direction]
    if (row) {
      setDirection(direction)
      setActive(row)
    }
  }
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
          <Selection index={onlyIssues ? 1 : 0} />
        </fieldset>
        <div className="actions">
          <label className="search">
            <Search />
            <input
              ref={input}
              type="search"
              aria-keyshortcuts="Control+/ Meta+/"
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  e.preventDefault()
                  setSearch('')
                }
              }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              aria-label="Search reference or wallet"
              placeholder="Find wallet or reference"
            />
            {!search && <kbd>Ctrl /</kbd>}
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
        <tbody data-filter={onlyIssues ? 'exceptions' : 'all'}>
          {sorted.map((r) => (
            <tr
              key={(r.reference || 'extra') + r.actual}
              className={r.outcome === 'match' ? '' : 'exception'}
            >
              <td>
                <button
                  className="rowhit"
                  type="button"
                  onClick={() => {
                    setDirection(0)
                    setActive(r)
                  }}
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
                <div>
                  <strong>{query ? 'No recipients found' : 'No exceptions'}</strong>
                  <p>
                    {query
                      ? onlyIssues
                        ? 'No exceptions match your search. Try the full list.'
                        : 'Try a reference or part of a wallet address.'
                      : 'Every wallet and amount matches the approval list.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="text"
                  onClick={() => {
                    setOnlyIssues(false)
                    setSearch('')
                  }}
                >
                  {query ? 'Clear filters' : 'Show all recipients'}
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
          ? 'The approval list is reconstructed. Changing it only affects this example.'
          : 'Comparison stays in this browser. Keep exported files private.'}
      </div>
      {active && (
        <Drawer
          kind="recipient"
          onStep={step}
          stepIndex={index}
          title={'Recipient ' + (active.reference || 'details')}
          close={() => setActive(undefined)}
        >
          <div className="stepper">
            <span aria-live="polite">
              Recipient {index + 1} of {sorted.length}
            </span>
            <button
              type="button"
              aria-label="Previous recipient"
              disabled={index <= 0}
              onClick={() => step(-1)}
            >
              <ChevronLeft />
            </button>
            <button
              type="button"
              aria-label="Next recipient"
              disabled={index < 0 || index === sorted.length - 1}
              onClick={() => step(1)}
            >
              <ChevronRight />
            </button>
          </div>
          <RowDetails key={index} pre={pre} row={active} direction={direction} />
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
      <span className="seal" key={tone}>
        {tone === 'good' ? <Check /> : tone === 'hold' ? <AlertTriangle /> : <CircleAlert />}
      </span>
      <div>
        <h2 key={title}>{title}</h2>
        <div className="details" key={typeof description === 'string' ? description : title}>
          {description}
        </div>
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
        <Drawer title="Payment evidence" kind="evidence" close={() => set(false)}>
          <div className="evidence-sheet">
            <div className="receipt-head">
              <div>
                <h3>{live ? 'Nym verification' : 'Recorded example'}</h3>
                <p>BNB Smart Chain · Mainnet</p>
              </div>
              <button
                className="primary"
                type="button"
                aria-label="Download evidence"
                onClick={() =>
                  download(
                    live ? 'nym-evidence.json' : 'recorded-evidence.json',
                    JSON.stringify(live ? { evidence: live.evidence, route: live.route } : raw, null, 2),
                  )
                }
              >
                <Download /> Download
              </button>
            </div>
            <p>
              {live
                ? 'The transaction succeeded. Finality relies on the selected RPC provider. See the statement for the proposal check.'
                : 'The transaction was final at capture. This example makes no live request. The original proposal is unknown.'}
            </p>
            <h3>Where the funds went</h3>
            <p>
              Disperse received {money(p.funded)} USDT and paid it out in {p.payouts.length} transfers.
              Counting the funding transfer again would double the payout to {money(p.total + p.funded)} USDT.
            </p>
            <ol className="loglist" aria-label="Receipt events">
              <li className="log-label">
                <span>Log</span>
                <span>Event</span>
                <span>USDT</span>
              </li>
              <li className="log-funding">
                <code>{p.fundingIndex}</code>
                <span>Disperse funding</span>
                <span>{money(p.funded)}</span>
              </li>
              {p.approvalIndexes.map((i) => (
                <li key={i}>
                  <code>{i}</code>
                  <span>Approval</span>
                  <span>Excluded</span>
                </li>
              ))}
              {p.payouts.map((r) => (
                <li key={r.logIndex} className="log-payment">
                  <code>{r.logIndex}</code>
                  <code>{short(r.recipient)}</code>
                  <b>{money(r.amount)}</b>
                </li>
              ))}
              <li className="log-sum">
                <strong>Total paid</strong>
                <strong>{money(p.total)}</strong>
              </li>
            </ol>
            {!!p.approvalIndexes.length && (
              <p className="caption">The Approval event updated an allowance. No funds moved.</p>
            )}
            <details className="fold">
              <summary>Transaction and contracts</summary>
              <h4>Transaction hash</h4>
              <Wallet value={p.hash} />
              <h4>Payer</h4>
              <Wallet value={p.from} />
              <h4>Disperse · disperseToken</h4>
              <Wallet value={DISPERSE} />
              <h4>USDT contract · 18 decimals</h4>
              <Wallet value={TOKEN} />
            </details>
            <details className="fold">
              <summary>Block and finality</summary>
              <dl className="ledger-data">
                <dt>Chain ID</dt>
                <dd>56</dd>
                <dt>Block</dt>
                <dd>{p.blockNumber}</dd>
                <dt>Finalized head</dt>
                <dd>{p.finalizedNumber}</dd>
              </dl>
              <h4>Canonical block hash</h4>
              <Wallet value={p.blockHash} />
              <p>
                The provider reported this transaction in the canonical block at{' '}
                {live ? 'verification' : 'capture'}.
              </p>
            </details>
            <details className="fold">
              <summary>Route proof</summary>
              {live ? (
                <>
                  <p>
                    Nym setup took {live.route.setupMs} ms. The agent observed{' '}
                    {live.route.observer.protectedTCP} direct RPC socket attempts. This observer has limited
                    visibility.
                  </p>
                  <pre>{JSON.stringify(live.route, null, 2)}</pre>
                </>
              ) : (
                <p>No live route proof for this recording. Use the local agent for a fresh check.</p>
              )}
            </details>
            <details className="fold">
              <summary>Raw transaction and logs</summary>
              <pre>{JSON.stringify(raw, null, 2)}</pre>
            </details>
          </div>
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
              <time dateTime={recordedAt.toISOString()} title="Transaction date in UTC">
                {recordedDate}
              </time>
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
                    : 'Each of the four approved wallets received the exact amount listed.'
              }
            />
          )}
          <div className="funding">
            <span>
              Funded <b>{money(p.funded)} USDT</b>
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
          <div className="list-name">
            The payment succeeded. <em>Did the right people get paid?</em>
          </div>
          <div className="choices">
            <button type="button" aria-pressed={!hold} onClick={() => change('approved')}>
              {hold && <RotateCcw />}
              {hold ? 'Restore list' : 'Original list'}
            </button>
            <button type="button" aria-pressed={changed} onClick={() => change('changed')}>
              Change one recipient
            </button>
            <button type="button" aria-pressed={scenario === 'swapped'} onClick={() => change('swapped')}>
              Swap two amounts
            </button>
            <Selection index={changed ? 1 : hold ? 2 : 0} />
          </div>
        </section>
      )}
      <Recipients key={scenario} rows={rows} recorded={!!scenario} />
    </>
  )
}
