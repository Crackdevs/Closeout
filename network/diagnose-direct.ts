// Explicit control process. No user input, no configurable URLs and no worker socket pool.
import { isIP } from 'node:net'
import { Worker, parentPort } from 'node:worker_threads'
import { measure } from './diagnose-flows.ts'
import { ECHO, RPC } from './transport.ts'
import { observe, counters } from './observer.ts'

async function baseline() {
  let sequence = 0
  return measure(async (method, params) => {
    const id = ++sequence
    const response = await fetch(RPC, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
      headers: { 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({ jsonrpc: '2.0', id, method, params }),
    })
    if (!response.ok) throw new Error('Endpoint response unavailable')
    const data = await response.json()
    if (data?.jsonrpc !== '2.0' || data.id !== id || !('result' in data) || 'error' in data)
      throw new Error('RPC error')
    return data.result
  })
}
async function echo() {
  const response = await fetch(ECHO, { redirect: 'error', signal: AbortSignal.timeout(15000) })
  const ip = (await response.text()).trim()
  return response.ok && isIP(ip) ? ip : null
}
async function directory() {
  const response = await fetch('https://validator.nymtech.net/api/v1/nym-nodes/described?per_page=1000', {
    redirect: 'error',
    signal: AbortSignal.timeout(20000),
  })
  if (!response.ok) throw new Error()
  const { data, pagination } = await response.json()
  const exits: string[] = []
  for (const { description } of data) {
    if (description?.declared_role?.exit_ipr && description?.ip_packet_router?.address)
      for (const ip of description.host_information.ip_address) if (isIP(ip)) exits.push(ip)
  }
  return { exits, entries: data.length, total: pagination.total }
}
// Only the parent receives the values, over local IPC. Nothing here records them.
if (parentPort) {
  const observer = observe(counters(), false)
  const samples = await baseline()
  parentPort.postMessage({ samples, stats: observer.snapshot() })
}
if (process.send) {
  const observer = observe(counters(), false)
  const runs = []
  const workers = []
  for (let i = 0; i < 10; i++) {
    const worker = new Worker(new URL(import.meta.url), { execArgv: [] })
    const run = await new Promise<{
      samples: Awaited<ReturnType<typeof baseline>>
      stats: ReturnType<typeof observer.snapshot>
    }>((resolve, reject) => {
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', () => reject(new Error('Baseline exited')))
    })
    await worker.terminate()
    workers.push(run.stats)
    runs.push(run.samples)
  }
  const ip = await echo().catch(() => null)
  const nodes = await directory().catch(() => null)
  process.send({ runs, ip, nodes, observed: { main: observer.snapshot(), workers } })
}
