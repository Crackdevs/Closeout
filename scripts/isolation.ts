import { createHash, randomBytes } from 'node:crypto'
import { mkdir, writeFile } from 'node:fs/promises'
import { arch, platform, release } from 'node:os'
import { compare, DISPERSE, format, parseCSV, TOKEN, verify, verifySignature } from '../core/index.ts'
import archive from '../fixtures/A.json' with { type: 'json' }
import pkg from '../package.json' with { type: 'json' }
import { counters, observe } from '../network/observer.ts'
import { retrieve, type RPC } from '../network/rpc.ts'
import { startWorker } from '../network/transport.ts'

const { hash, blockNumber, from } = archive.txData
const normalize = (method: string, params: unknown[]) => JSON.stringify({ method, params })
const digest = (body: string) => createHash('sha256').update(body).digest('hex')
const allowed = new Set([
  normalize('eth_chainId', []),
  normalize('eth_getTransactionDataAndReceipt', [hash]),
  normalize('eth_getTransactionByHash', [hash]),
  normalize('eth_getTransactionReceipt', [hash]),
  normalize('eth_getBlockByNumber', [blockNumber, false]),
  normalize('eth_getBlockByNumber', ['finalized', false]),
  ...[from, DISPERSE, TOKEN].map((address) => normalize('eth_getCode', [address, 'latest'])),
  normalize('eth_call', [{ to: TOKEN, data: '0x313ce567' }, 'latest']),
])

// This is a stricter test-only boundary. No roster, labels or callbacks go to the SDK worker.
export function instrument(rpc: RPC, forbidden: string[]) {
  const sent: string[] = []
  const methods: string[] = []
  const checked: RPC = async (method, params) => {
    const body = normalize(method, params)
    if (forbidden.some((s) => body.includes(s))) throw Error('Canary detected before dispatch')
    if (!allowed.has(body)) throw Error('Unexpected public test request')
    sent.push(body)
    methods.push(method)
    return rpc(method, params)
  }
  return { sent, methods, checked }
}

type Probe = { rpc: RPC; digests: () => string[] }
const equal = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])

export async function isolationPair(probe: Probe) {
  const control = verify(archive, hash, 'archived')
  await verifySignature(archive)
  const labels = control.payouts.map(() => randomBytes(18).toString('hex'))
  const replacement = `0x${randomBytes(20).toString('hex')}`
  const markers = [...labels, replacement.slice(2), 'reference,recipient,amount']
  const rosters = [false, true].map((changed) =>
    parseCSV(
      [
        'reference,recipient,amount',
        ...control.payouts.map((p, i) =>
          [labels[i], changed && i === 1 ? replacement : p.recipient, format(p.amount)].join(','),
        ),
      ].join('\n'),
    ),
  )
  if (!rosters.every((rows) => rows.reduce((sum, row) => sum + row.amount, 0n) === control.total))
    throw Error('Invalid controls')

  const traces: string[][] = []
  const heads: string[] = []
  const results = []
  for (const roster of rosters) {
    const tap = instrument(probe.rpc, markers)
    const offset = probe.digests().length
    const start = performance.now()
    const evidence = await retrieve(hash, tap.checked, () => {})
    const readMs = Math.round(performance.now() - start)
    const payment = verify(evidence, hash, 'live')
    await verifySignature(evidence)
    const rows = compare(roster, payment.payouts)
    const affected = rows.filter((row) => row.outcome !== 'match')
    const digests = probe.digests().slice(offset)
    if (!equal(tap.sent.map(digest), digests) || ![8, 10].includes(digests.length))
      throw Error('SDK dispatch mismatch')
    traces.push(tap.sent)
    heads.push(payment.finalizedNumber)
    results.push({
      readMs,
      methods: tap.methods,
      dispatches: digests.length,
      decision: affected.length ? 'hold' : 'match',
      differences: affected.map((row) => row.outcome),
    })
  }
  const report = {
    results,
    equalTotal: true,
    finalizedHeightChanged: heads[0] !== heads[1],
    sameRequests: equal(traces[0], traces[1]),
    workerDigestsMatch: true,
    decisionsDiffer: results[0].decision === 'match' && results[1].differences.join(',') === 'wallet',
    canaryHits: 0,
  }
  if (markers.some((m) => JSON.stringify(report).includes(m))) throw Error('Private data in diagnostic')
  if (!report.sameRequests || !report.decisionsDiffer) throw Error('Isolation check failed')
  return report
}

async function run() {
  if (process.argv.length !== 2) throw Error('No arguments accepted. This check only reads public fixture A.')
  const started = new Date().toISOString()
  const observer = observe(counters(), false)
  const attempts = []
  let passed = false
  for (let n = 0; n < 3 && !passed; n++) {
    const start = performance.now()
    let phase = 'setup'
    let pair: Awaited<ReturnType<typeof isolationPair>> | undefined
    let worker: Awaited<ReturnType<typeof startWorker>> | undefined
    let stats: ReturnType<Awaited<ReturnType<typeof startWorker>>['stats']> | undefined
    try {
      worker = await startWorker(true)
      phase = 'reading and comparing'
      pair = await isolationPair(worker)
      phase = 'shutdown'
      await worker.close()
      stats = worker.stats()
      const total = pair.results.reduce((sum, row) => sum + row.dispatches, 0)
      if (
        stats.dispatches !== total ||
        stats.requests !== total ||
        stats.protectedTCP ||
        stats.protectedDNS ||
        stats.protectedHTTP ||
        stats.otherTCP ||
        stats.blocked ||
        stats.udp ||
        stats.state !== 'shutdown'
      )
        throw Error('Unexpected activity')
      phase = 'complete'
      passed = true
    } catch {
      if (worker) await worker.close().catch(() => {})
      stats = worker?.stats()
    }
    attempts.push({ ms: Math.round(performance.now() - start), phase, stats, pair })
    console.log('Public A / Nym', n, passed ? 'passed' : 'incomplete', phase)
    if (phase === 'shutdown') break
  }
  const main = observer.snapshot()
  passed =
    passed &&
    main.setupSockets === 0 &&
    main.activeSockets === 0 &&
    main.udp === 0 &&
    main.undiciRequests === 0 &&
    main.httpRequests === 0
  const report = {
    started,
    finished: new Date().toISOString(),
    command: 'node scripts/isolation.ts',
    fixture: 'A',
    route: 'Nym only',
    platform: platform(),
    arch: arch(),
    release: release(),
    node: process.version,
    sdk: pkg.dependencies['@nymproject/mix-fetch'],
    passed,
    attempts,
    main,
  }
  await mkdir(new URL('../reports/', import.meta.url), { recursive: true })
  await writeFile(
    new URL('../reports/isolation.json', import.meta.url),
    `${JSON.stringify(report, null, 2)}\n`,
  )
  if (!passed) process.exitCode = 1
}

if (import.meta.main) await run()
