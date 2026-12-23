import { mkdirSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { arch, platform, release } from 'node:os'
import { fork } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { fixtureId, measure, median, reason, summarize, type Measurement } from './diagnose-flows.ts'
import { startWorker } from './transport.ts'
import { counters, observe } from './observer.ts'
import pkg from '../package.json' with { type: 'json' }

const started = new Date().toISOString()
const observer = observe(counters(), false)
const report = new URL('../reports/routing.json', import.meta.url)
mkdirSync(new URL('../reports/', import.meta.url), { recursive: true })

type Observation = ReturnType<typeof observer.snapshot>
type Direct = {
  ip: string | null
  nodes: { exits: string[]; entries: number; total: number } | null
  runs: Measurement[][]
  observed: { main: Observation; workers: Observation[] }
}
function direct() {
  return new Promise<Direct>((resolve, reject) => {
    const child = fork(new URL('./diagnose-direct.ts', import.meta.url), [], {
      execArgv: [],
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    })
    child.once('message', (data) => resolve(data as Direct))
    child.once('exit', () => reject(new Error('Control exited')))
    child.once('error', reject)
  })
}
type Worker = Awaited<ReturnType<typeof startWorker>>
type Run = {
  index: number
  started: string
  setup: string
  stats?: ReturnType<Worker['stats']>
  samples: Measurement[]
  echo: string
  differs?: boolean
  listedExit?: boolean
  loss?: string
  postShutdown?: string
  shutdown?: string
}
const addresses = new Map<number, string>()
const sessions: Run[] = []
async function loss(tunnel: Worker) {
  const before = tunnel.stats().dispatches
  let settled = false
  const call = tunnel
    .rpc('eth_getTransactionByHash', [fixtureId])
    .then(() => 'unexpected success', reason)
    .finally(() => {
      settled = true
    })
  for (let i = 0; i < 100 && before === tunnel.stats().dispatches && !settled; i++) await sleep(10)
  await sleep(150)
  if (before === tunnel.stats().dispatches || settled) {
    await call
    return 'could not establish pending SDK call'
  }
  await tunnel.interrupt()
  return await call
}
async function run(index: number) {
  const result: Run = {
    index,
    started: new Date().toISOString(),
    setup: 'pending',
    samples: [],
    echo: 'not run',
  }
  let tunnel: Worker
  try {
    tunnel = await startWorker(true)
    result.setup = 'ready'
  } catch (e) {
    result.setup = reason(e)
    result.stats = (e as { stats?: Run['stats'] }).stats
    return result
  }
  try {
    result.samples = await measure(tunnel.rpc)
    if (tunnel.stats().state === 'ready') {
      try {
        const ip = await tunnel.echo()
        if (isIP(ip)) {
          addresses.set(index, ip)
          result.echo = 'valid'
        } else result.echo = 'invalid'
      } catch (e) {
        result.echo = reason(e)
      }
    }
    if (tunnel.stats().state === 'ready' && index % 2 === 1) result.loss = await loss(tunnel)
  } finally {
    await tunnel.close().then(
      () => {
        result.shutdown = 'closed'
      },
      (e) => {
        result.shutdown = reason(e)
      },
    )
    result.postShutdown = await tunnel.rpc('eth_chainId', []).then(() => 'unexpected success', reason)
    result.stats = tunnel.stats()
  }
  return result
}

let control: Direct | undefined
let faults: unknown
function save(complete: boolean) {
  const ready = sessions.filter((s) => s.setup === 'ready')
  const basic = {
    started,
    updated: new Date().toISOString(),
    complete,
    command: 'node network/diagnose.ts',
    environment: {
      platform: platform(),
      arch: arch(),
      release: release(),
      node: process.version,
      sdk: pkg.dependencies['@nymproject/mix-fetch'],
      secondOS: 'unavailable',
    },
    fixture: 'A',
    publicTransaction: fixtureId,
    endpoint: 'bsc-dataseed.bnbchain.org',
    echo: 'api.ipify.org',
    setupLimitMs: 90000,
    rpcLimitMs: 45000,
    parallelIndependentWorkers: 2,
    setup: {
      success: ready.length,
      failed: sessions.length - ready.length,
      medianMs: median(ready.flatMap((r) => (r.stats ? [r.stats.setupMs] : []))),
    },
    observerMain: observer.snapshot(),
    mixnet: summarize(sessions.flatMap((r) => r.samples)),
    sessions,
    direct: control
      ? {
          summary: summarize(control.runs.flat()),
          runs: control.runs,
          observed: control.observed,
          validEcho: !!control.ip,
          directory: control.nodes
            ? {
                returned: control.nodes.entries,
                total: control.nodes.total,
                exitAddresses: control.nodes.exits.length,
              }
            : null,
        }
      : null,
    faults,
  }
  writeFileSync(report, `${JSON.stringify(basic, null, 2)}\n`)
}
console.log('Opt-in diagnostic • fixed public A only • includes direct BSC, directory and IP echo controls.')
let batch = 0
async function lane() {
  while (batch < 10) {
    const runResult = await run(++batch)
    sessions.push(runResult)
    sessions.sort((a, b) => a.index - b.index)
    console.log(
      runResult.index,
      runResult.setup,
      runResult.samples.map((s) => s.outcome).join(' '),
      runResult.echo,
      runResult.loss,
    )
    save(false)
  }
}
await Promise.all([lane(), lane()])
const startup = await startWorker(true, 45000, 1).then(
  async (t) => {
    await t.close()
    return 'unexpected success'
  },
  (e) => ({ outcome: reason(e), stats: e.stats }),
)
let timeout: unknown
try {
  const t = await startWorker(true, 100)
  const outcome = await t
    .rpc('eth_getTransactionByHash', [fixtureId])
    .then(() => 'unexpected success', reason)
  await t.close()
  timeout = { outcome, stats: t.stats() }
} catch (e) {
  timeout = { setup: reason(e) }
}
faults = { startup, timeout }
save(false)
control = await direct()
for (const row of sessions) {
  const ip = addresses.get(row.index)
  if (!ip) continue
  if (control.ip) row.differs = ip !== control.ip
  if (control.nodes) row.listedExit = control.nodes.exits.includes(ip)
}
addresses.clear()
save(true)
console.log('Saved reports/routing.json. Review any failures and unverified samples before sharing.')
