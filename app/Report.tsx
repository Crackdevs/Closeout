import { useLayoutEffect, useRef, useState } from 'react'
import { Download } from 'lucide-react'
import data from '../reports/routing.json'
import controls from '../reports/controls.json'
import isolation from '../reports/isolation.json'
import { download } from './common.tsx'
import './report.css'

type Session = (typeof data.sessions)[number]
type Outcome = 'Passed' | 'Failed' | 'Not run'
const platforms: Record<string, string> = { win32: 'Windows', linux: 'Linux', darwin: 'macOS' }
const recordedPlatform = platforms[data.environment.platform] ?? data.environment.platform
const names: Record<string, string> = {
  transaction: 'Transaction',
  receipt: 'Receipt',
  inclusionAndFinality: 'Inclusion & finality',
}
const twoDigits = (value: number) => String(value).padStart(2, '0')
const milliseconds = (value?: number | null) => (value == null ? '—' : value.toLocaleString('en-US'))
const date = new Date(data.started).toLocaleDateString('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
})

function pass(session: Session, round: string): Outcome {
  const reads = session.samples.filter((s) => s.round === round)
  if (!reads.length) return 'Not run'
  return reads.length === Object.keys(names).length && reads.every((s) => s.outcome === 'ok')
    ? 'Passed'
    : 'Failed'
}

const stages: { title: string; outcome: (session: Session) => Outcome }[] = [
  { title: 'Tunnel', outcome: (s) => (s.setup === 'ready' ? 'Passed' : 'Failed') },
  { title: 'First pass', outcome: (s) => pass(s, 'first') },
  { title: 'Repeat', outcome: (s) => pass(s, 'repeat') },
  {
    title: 'Exit check',
    outcome: (s) =>
      s.echo === 'not run'
        ? 'Not run'
        : s.echo === 'valid' && s.differs && s.listedExit
          ? 'Passed'
          : 'Failed',
  },
]

function issue(s: Session) {
  if (s.setup !== 'ready') return 'Tunnel setup failed'
  const failed = s.samples.find((sample) => sample.outcome !== 'ok')
  if (failed) return `${names[failed.flow]} ${failed.outcome === 'timeout' ? 'timed out' : 'failed'}`
  return 'Exit unverified'
}

// Keep a single semantic table at every size. Narrow drawers split the
// sessions into groups so each trace has at least 44px of touch width.
function SessionRecord() {
  const frame = useRef<HTMLElement>(null)
  const [columns, setColumns] = useState(data.sessions.length)
  const [hovered, setHovered] = useState<number>()
  const [selected, select] = useState<number>()
  useLayoutEffect(() => {
    const element = frame.current
    if (!element) return
    const measure = () => {
      const width = element.clientWidth
      // The enclosing native dialog may still be closed on the first layout.
      if (!width) return
      const available = Math.max(1, Math.floor((width - 62) / 44))
      const singleRow = available >= data.sessions.length
      setColumns(singleRow ? data.sessions.length : Math.min(5, available))
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  const compact = columns < data.sessions.length
  const groups = Array.from({ length: Math.ceil(data.sessions.length / columns) }, (_, i) =>
    data.sessions.slice(i * columns, (i + 1) * columns),
  )
  const traced = selected ?? hovered
  const active = data.sessions.find((s) => s.index === selected)
  const toggle = (index: number) => select((current) => (current === index ? undefined : index))
  const heading = (group: Session[]) => (
    <tr className="nr-session-head">
      <th scope="col">Session</th>
      {group.map((s) => (
        <th scope="col" data-session={s.index} id={'nr-session-' + s.index} key={s.index}>
          <button
            type="button"
            className="nr-trace"
            aria-label={'Trace session ' + twoDigits(s.index)}
            aria-pressed={selected === s.index}
            onClick={() => toggle(s.index)}
          >
            {twoDigits(s.index)}
          </button>
        </th>
      ))}
    </tr>
  )
  const incomplete = data.sessions.filter((s) => !stages.every((stage) => stage.outcome(s) === 'Passed'))
  return (
    <section ref={frame}>
      <div className="nr-date">
        <span>Recorded benchmark</span>
        <time dateTime={data.started}>{date} UTC</time>
      </div>
      <h3 className="nr-result">
        {data.sessions.length - incomplete.length} of {data.sessions.length} sessions completed
      </h3>
      <p className="nr-overview">
        {data.setup.success} tunnels opened. Median setup took{' '}
        <span>{(data.setup.medianMs / 1000).toFixed(2)} seconds.</span>
      </p>
      <p className="nr-scope">
        We checked one public payment through Nym on one device. This recording can’t verify your current
        route.
      </p>
      <table
        className={compact ? 'nr-stages nr-touch' : 'nr-stages'}
        aria-label="Nym benchmark outcomes by session"
        onPointerOver={(event) => {
          if (event.pointerType === 'touch') return
          const cell =
            event.target instanceof Element ? event.target.closest<HTMLElement>('[data-session]') : null
          setHovered(cell ? Number(cell.dataset.session) : undefined)
        }}
        onPointerLeave={() => setHovered(undefined)}
      >
        <colgroup>
          <col />
          {groups[0].map((s) => (
            <col key={s.index} className={!compact && traced === s.index ? 'traced' : undefined} />
          ))}
        </colgroup>
        <thead>{heading(groups[0])}</thead>
        {groups.map((group, batch) => (
          <tbody key={group[0].index}>
            {batch > 0 && heading(group)}
            {stages.map((stage, i) => (
              <tr key={stage.title}>
                <th scope="row" id={`nr-stage-${batch}-${i}`}>
                  {stage.title}
                </th>
                {group.map((s) => {
                  const outcome = stage.outcome(s)
                  const join = i > 0 && stages[i - 1].outcome(s) === 'Passed' && outcome !== 'Not run'
                  return (
                    <td
                      key={s.index}
                      data-session={s.index}
                      headers={`nr-session-${s.index} nr-stage-${batch}-${i}`}
                      data-selected={compact && traced === s.index ? 'true' : undefined}
                      className={join ? 'nr-link' : undefined}
                    >
                      <span className="sr">{outcome}</span>
                      <span aria-hidden="true" className="nr-mark" data-outcome={outcome} />
                    </td>
                  )
                })}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
      <div className="nr-caption">
        <p className="nr-timing" role="status">
          {active ? (
            <>
              <strong>Session {twoDigits(active.index)}</strong> ·{' '}
              {active.setup === 'ready' ? 'Opened in' : 'Setup failed after'}{' '}
              {milliseconds(active.stats.setupMs)} ms
            </>
          ) : (
            'Select a session to see its setup time.'
          )}
        </p>
        <div className="nr-key" aria-hidden="true">
          {['Passed', 'Failed', 'Not run'].map((label) => (
            <span key={label}>
              <span className="nr-mark" data-outcome={label} />
              {label}
            </span>
          ))}
        </div>
      </div>
      {incomplete.length > 0 && (
        <ul className="nr-exceptions" aria-label="Incomplete sessions">
          {incomplete.map((s) => (
            <li
              key={s.index}
              className={traced === s.index ? 'traced' : undefined}
              onPointerEnter={(event) => {
                if (event.pointerType !== 'touch') setHovered(s.index)
              }}
              onPointerLeave={() => setHovered(undefined)}
            >
              <button type="button" aria-pressed={selected === s.index} onClick={() => toggle(s.index)}>
                <span>
                  <span className="sr">Session </span>
                  {twoDigits(s.index)}
                </span>
                {issue(s)}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function RequestTimes() {
  const direct = data.direct.summary
  const successes = (rows: typeof data.mixnet) => rows.reduce((sum, row) => sum + row.success, 0)
  const failures = (rows: typeof data.mixnet) => rows.reduce((sum, row) => sum + row.failed, 0)
  const count = (rows: typeof data.mixnet) => `${successes(rows)} of ${successes(rows) + failures(rows)}`
  return (
    <section className="nr-section">
      <div className="nr-heading">
        <h3>Median request times</h3>
        <span>Milliseconds</span>
      </div>
      <table className="nr-times" aria-label="Median times for successful checks in milliseconds">
        <thead>
          <tr>
            <th scope="col">Check</th>
            <th scope="col">Pass</th>
            <th scope="col">Nym</th>
            <th scope="col">Direct</th>
          </tr>
        </thead>
        {Object.entries(names).map(([flow, name]) => (
          <tbody key={flow}>
            {['first', 'repeat'].map((round) => {
              const find = (row: (typeof data.mixnet)[number]) => row.flow === flow && row.round === round
              return (
                <tr key={round}>
                  {round === 'first' && (
                    <th scope="rowgroup" rowSpan={2}>
                      {name}
                    </th>
                  )}
                  <th scope="row">{round === 'first' ? 'First' : 'Repeat'}</th>
                  <td>{milliseconds(data.mixnet.find(find)?.medianMs)}</td>
                  <td>{milliseconds(direct.find(find)?.medianMs)}</td>
                </tr>
              )
            })}
          </tbody>
        ))}
      </table>
      <p className="nr-note">
        {count(data.mixnet)} Nym checks and {count(direct)} separate direct checks succeeded. Medians use
        successful checks only. Counts exclude skipped checks.
      </p>
    </section>
  )
}

export function Report() {
  const echoes = data.sessions.filter((s) => s.echo === 'valid')
  const exits = echoes.filter((s) => s.listedExit && s.differs)
  const stopped = data.sessions.filter((s) => s.loss === 'Nym worker stopped')
  const hits = data.sessions.reduce((n, s) => n + s.stats.protectedTCP, 0)
  return (
    <article className="nym-report">
      <SessionRecord />
      <section className="nr-section">
        <h3>Privacy checks</h3>
        <dl className="nr-findings">
          <div>
            <dt>Exit address</dt>
            <dd>
              In {exits.length} of {echoes.length} completed checks, the IP differed from the direct
              connection and matched Nym’s exit directory.
            </dd>
          </div>
          <div>
            <dt>Route loss</dt>
            <dd>
              {stopped.length} pending reads failed when we cut the tunnel. The socket observer recorded{' '}
              {hits} direct RPC connection attempts during protected tests.
            </dd>
          </div>
          <div>
            <dt>Approval list</dt>
            <dd>
              {isolation.passed
                ? 'Changing one wallet changed the local decision. Both lists produced identical RPC calls with no test labels.'
                : 'The isolation test has no passing result in this report.'}
            </dd>
          </div>
        </dl>
      </section>
      <RequestTimes />
      <details className="nr-method fold">
        <summary>How the tests ran</summary>
        <p>
          We scheduled two passes per session for public payment {data.fixture}. Each pass reads the
          transaction and receipt, then checks block inclusion and finality. The first transaction read
          includes connection setup to the provider.
        </p>
        <p>
          Only the separate benchmark process made direct RPC requests. The app has no direct fallback. We
          also stopped the Nym worker while requests were pending to check that they failed.
        </p>
        <p>
          We compared the source IP seen by {data.echo} on each route. An exit match supports the result for
          that request. It cannot identify the exit for every RPC. The socket observer can miss native and
          operating system traffic.
        </p>
        <dl>
          <div>
            <dt>Environment</dt>
            <dd>
              {recordedPlatform} · {data.environment.arch}
            </dd>
          </div>
          <div>
            <dt>Node.js</dt>
            <dd>{data.environment.node}</dd>
          </div>
          <div>
            <dt>Nym mix-fetch</dt>
            <dd>{data.environment.sdk}</dd>
          </div>
          <div>
            <dt>RPC provider</dt>
            <dd>{data.endpoint}</dd>
          </div>
        </dl>
      </details>
      <p className="nr-note">
        Nym’s directory and entry connections are direct. The RPC provider sees the public query and its
        timing.
      </p>
      <div className="nr-download">
        <button
          type="button"
          className="primary"
          onClick={() =>
            download(
              'closeout-routing.json',
              JSON.stringify({ benchmark: data, controls, isolation }, null, 2),
            )
          }
        >
          <Download aria-hidden="true" />
          Download report JSON
        </button>
        <span>IP addresses redacted</span>
      </div>
    </article>
  )
}
