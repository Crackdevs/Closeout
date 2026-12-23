import { useState, type ReactNode } from 'react'
import {
  AlertTriangle,
  CircleCheck,
  Search,
  ChevronRight,
  ChevronLeft,
  CircleAlert,
  Download,
  FileText,
  LockKeyhole,
  RotateCcw,
  ArrowLeftRight,
  UserRoundPen,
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

// Local, deterministic cues for scanning the two columns. Only compare() decides equality.
function Identicon({ value }: { value: string }) {
  let seed = 2166136261
  for (const char of value.toLowerCase()) seed = Math.imul(seed ^ char.charCodeAt(0), 16777619)
  const colors = [
    ['#5868ab', '#e8edff'],
    ['#7664c9', '#e8e3ff'],
    ['#418b7b', '#def6ed'],
    ['#4076be', '#d8eaff'],
    ['#8d68b4', '#efe2fd'],
    ['#bd7036', '#ffe9d4'],
    ['#328879', '#d7f4eb'],
  ]
  const [ink, paper] = colors[(seed >>> 0) % colors.length]
  // Six facets around the centre repeat the angles in the Closeout mark.
  const facets = [
    'M12 12V1l9.53 5.5Z',
    'M12 12l9.53-5.5v11Z',
    'M12 12l9.53 5.5L12 23Z',
    'M12 12v11l-9.53-5.5Z',
    'M12 12l-9.53 5.5v-11Z',
    'M12 12 2.47 6.5 12 1Z',
  ]
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="ident">
      <path d="M12 1l9.53 5.5v11L12 23l-9.53-5.5v-11Z" fill={paper} />
      {facets.map((path, i) => (
        <path key={path} d={path} fill={ink} opacity={0.1 + ((seed >>> (i * 4)) & 7) / 8} />
      ))}
      <path d="M12 6.5l4.76 2.75v5.5L12 17.5l-4.76-2.75v-5.5Z" fill={seed & 1 ? paper : ink} opacity=".8" />
    </svg>
  )
}
function Address({ value, other }: { value?: string; other?: string }) {
  if (!value) return <>—</>
  return (
    <span className="address">
      <Identicon value={value} />
      <code>
        {[...short(value)].map((c, i) => {
          const pos = i < 6 ? i : value.length - 11 + i
          return i !== 6 && other && other[pos] !== c ? <strong key={value.slice(0, pos + 1)}>{c}</strong> : c
        })}
      </code>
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
              placeholder="Search ref or wallet"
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
                <Address value={r.expected} other={r.actual} />
              </td>
              <td data-label={actual}>
                <Address value={r.actual} other={r.expected} />
              </td>
              <td className={r.outcome === 'amount' ? 'diff' : ''}>{money(r.expectedAmount)}</td>
              <td className={r.outcome === 'amount' ? 'diff' : ''}>{money(r.actualAmount)}</td>
              <td>
                <span className="outcome">
                  {r.outcome === 'match' ? <CircleCheck /> : <CircleAlert />}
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
            <td data-label="Expected">{money(expected)}</td>
            <td data-label={actual}>{money(total)}</td>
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
        {tone === 'good' ? <CircleCheck /> : tone === 'hold' ? <AlertTriangle /> : <CircleAlert />}
      </span>
      <div>
        <h2>{title}</h2>
        <div className="details">{description}</div>
      </div>
      {children}
    </div>
  )
}
export function NetworkIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width="17" height="17">
      <path
        fill="#f5bd21"
        d="M12 0 19 7 16.5 9.5 12 5 7.5 9.5 5 7ZM2.5 9.5 5 12l-2.5 2.5L0 12ZM12 9l3 3-3 3-3-3ZM21.5 9.5 24 12l-2.5 2.5L19 12ZM5 17l2.5-2.5L12 19l4.5-4.5L19 17l-7 7Z"
      />
    </svg>
  )
}

function Evidence({ p, live }: { p: Payment; live?: Live }) {
  const [show, set] = useState(false)
  const raw = live?.evidence ?? archive
  return (
    <div className="proof">
      <dl>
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
          <dt>Proposal</dt>
          <dd>{live ? 'See local check' : 'Unverified'}</dd>
        </div>
      </dl>
      <button className="text evidence" type="button" onClick={() => set(true)}>
        <FileText />
        View evidence
        <ChevronRight />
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
function Token() {
  return (
    <svg className="token" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="16" cy="16" r="16" fill="#229e80" />
      <path
        d="M7.5 7.8h17v4H18v3c5.6.2 9.25 1.1 9.25 2.4 0 1.25-3.65 2.2-9.25 2.4v6.1h-4v-6.1c-5.6-.2-9.25-1.15-9.25-2.4 0-1.3 3.65-2.2 9.25-2.4v-3H7.5zm6.5 7.6c-4.65.15-8.1.85-8.1 1.65 0 .9 4.52 1.72 10.1 1.72s10.1-.82 10.1-1.72c0-.8-3.45-1.5-8.1-1.65v2.3h-4z"
        fill="white"
        fillRule="evenodd"
      />
    </svg>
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
        <div className={scenario ? 'summary example' : 'summary'}>
          {scenario && (
            <h1>
              The payment succeeded. <span>Did the right people get paid?</span>
            </h1>
          )}
          <div className="amount">
            <Token />
            <strong>{money(p.total)}</strong> <span>USDT</span>
          </div>
          {decision ?? (
            <Verdict
              tone={hold ? 'hold' : 'good'}
              title={hold ? 'Hold for review' : 'Finalized and reconciled'}
              description={
                changed
                  ? 'P002’s wallet is missing. An unlisted wallet received 50 USDT.'
                  : hold
                    ? 'P001 and P002 received each other’s amounts.'
                    : 'All 4 wallets and amounts match the example list.'
              }
            />
          )}
          <div className="flow">
            <span>
              Funded <b>{money(p.funded)}</b>
            </span>
            <span>
              Paid <b>{money(p.total)}</b>
            </span>
            <span>
              Difference <b>{money(p.funded - p.total)} USDT</b>
            </span>
          </div>
        </div>
        <Evidence p={p} live={live} />
      </section>
      {change && (
        <section className="editbar" aria-label="Test the approval list">
          <div className="test-label">
            <h2>Test the approval list</h2>
            <span>{hold ? 'Payment unchanged · List edited' : 'Only the example list changes'}</span>
          </div>
          <div className="changes">
            <button type="button" aria-pressed={changed} onClick={() => change('changed')}>
              <UserRoundPen />
              Change one recipient
            </button>
            <button type="button" aria-pressed={scenario === 'swapped'} onClick={() => change('swapped')}>
              <ArrowLeftRight />
              Swap two amounts
            </button>
          </div>
          <button type="button" className="text reset" disabled={!hold} onClick={() => change('approved')}>
            <RotateCcw />
            Restore list
          </button>
        </section>
      )}
      <Recipients key={scenario} rows={rows} recorded={!!scenario} />
    </>
  )
}
