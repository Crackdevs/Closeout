import { Download } from 'lucide-react'
import data from '../reports/routing.json'
import controls from '../reports/controls.json'
import isolation from '../reports/isolation.json'
import { download } from './common.tsx'
const names: Record<string, string> = {
  transaction: 'Transaction',
  receipt: 'Receipt',
  inclusionAndFinality: 'Inclusion & finality',
}
export function Report() {
  const echoes = data.sessions.filter((s) => s.echo === 'valid')
  const exits = echoes.filter((s) => s.listedExit && s.differs)
  const stopped = data.sessions.filter((s) => s.loss === 'Nym worker stopped')
  const hits = data.sessions.reduce((n, s) => n + s.stats.protectedTCP, 0)
  return (
    <>
      <p>
        Recorded benchmark · {data.started.slice(0, 10)} UTC
        <br />
        Windows · Node {data.environment.node} · Nym mix-fetch {data.environment.sdk}
      </p>
      <h3>Did the route change?</h3>
      <p>
        {data.setup.success} of {data.sessions.length} tunnels opened. Median setup took{' '}
        {(data.setup.medianMs / 1000).toFixed(2)} seconds. Of {echoes.length} completed echo checks,{' '}
        {exits.length} returned a different IP from the direct request and matched the public Nym exit list.
        Addresses were redacted.
      </p>
      <h3>What happened on failure?</h3>
      <p>
        {stopped.length} interrupted requests rejected after the network worker stopped. The protected socket
        observer recorded {hits} direct RPC connections. It cannot see every OS or native request.
      </p>
      <h3>Did the list leave this device?</h3>
      <p>
        {isolation.passed
          ? 'Two local lists produced different decisions with identical RPC calls. The worker found no test labels in the requests.'
          : 'The isolation test has no passing result in this report.'}
      </p>
      <h3>Median request times</h3>
      <p>
        Successful flows for public example A in milliseconds. The direct control ran separately. No direct
        control runs from this app.
      </p>
      <div className="timing">
        <b>Flow</b>
        <b>Nym</b>
        <b>Direct</b>
      </div>
      {data.mixnet.map((r, i) => (
        <div key={r.flow + r.round} className="timing">
          <span>
            {names[r.flow]} · {r.round}
          </span>
          <span>{r.medianMs ?? '—'}</span>
          <span>{data.direct.summary[i]?.medianMs ?? '—'}</span>
        </div>
      ))}
      <p>
        Failed setups · {data.setup.failed}
        <br />
        Failed flows · {data.mixnet.reduce((n, r) => n + r.failed, 0)} via Nym and{' '}
        {data.direct.summary.reduce((n, r) => n + r.failed, 0)} direct. Unattempted flows are excluded.
      </p>
      <p>
        The provider sees the public query and timing. Nym directory and entry connections are direct. This
        benchmark describes one environment and cannot certify a current route.
      </p>
      <button
        type="button"
        className="primary"
        onClick={() =>
          download('closeout-routing.json', JSON.stringify({ benchmark: data, controls, isolation }, null, 2))
        }
      >
        <Download />
        Download report JSON
      </button>
    </>
  )
}
