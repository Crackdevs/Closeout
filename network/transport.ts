import { Worker } from 'node:worker_threads'
import { cleanRoute, counters, snapshot } from './observer.ts'

export const RPC = 'https://bsc-dataseed.bnbchain.org/'
export const ECHO = 'https://api.ipify.org/'
export function allowed(method: string, params: unknown[]): boolean {
  if (!Array.isArray(params)) return false
  const [arg, block] = params
  switch (method) {
    case 'eth_chainId':
      return params.length === 0
    case 'eth_getTransactionDataAndReceipt':
    case 'eth_getTransactionByHash':
    case 'eth_getTransactionReceipt':
      return params.length === 1 && typeof arg === 'string' && /^0x[0-9a-f]{64}$/i.test(arg)
    case 'eth_getBlockByNumber':
      return (
        params.length === 2 &&
        block === false &&
        typeof arg === 'string' &&
        /^(finalized|0x(?:0|[1-9a-f][a-f0-9]{0,15}))$/.test(arg)
      )
    case 'eth_getCode':
      return (
        params.length === 2 && block === 'latest' && typeof arg === 'string' && /^0x[0-9a-f]{40}$/i.test(arg)
      )
    case 'eth_call':
      return (
        params.length === 2 &&
        block === 'latest' &&
        !!arg &&
        typeof arg === 'object' &&
        !Array.isArray(arg) &&
        Object.keys(arg).length === 2 &&
        'to' in arg &&
        'data' in arg &&
        arg.to === '0x55d398326f99059ff775485246999027b3197955' &&
        arg.data === '0x313ce567'
      )
    default:
      return false
  }
}
export type Tunnel = {
  rpc: (method: string, params: unknown[]) => Promise<unknown>
  stats: () => ReturnType<typeof snapshot> & { setupMs: number; requests: number; state: string }
  close: () => Promise<void>
}
type Reply = { id: number; value?: unknown; fault?: string; code?: number; digest?: string }
type Waiting = { resolve: (value: unknown) => void; reject: (e: Error) => void; timer: NodeJS.Timeout }

export async function openTunnel(): Promise<Tunnel> {
  const { rpc, stats, close } = await startWorker(false)
  return { rpc, stats, close }
}

// Optional echo and fault injection are reachable only from the diagnostic CLI.
// Only the regular worker is instantiated by openTunnel.
export async function startWorker(diagnostic: boolean, timeout = 45000, startup = 90000) {
  const [major, minor] = process.versions.node.split('.').map(Number)
  if (major !== 24 || minor < 2) throw new Error('Use Node 24.2 or newer on the 24.x line.')
  const began = performance.now()
  const memory = counters()
  const worker = new Worker(new URL('./transport-worker.ts', import.meta.url), {
    execArgv: [],
    workerData: { memory, diagnostic, collectDigests: diagnostic },
    stdout: true,
    stderr: true,
  })
  // SDK output can contain node identities. Consume it without recording it.
  worker.stdout.resume()
  worker.stderr.resume()
  let state = 'connecting',
    sequence = 0,
    setupMs = 0,
    requests = 0
  const trace: string[] = []
  const waiting = new Map<number, Waiting>()
  const stats = () => ({ ...snapshot(memory), setupMs, requests, state })
  function rejectAll(message: string) {
    for (const entry of waiting.values()) {
      clearTimeout(entry.timer)
      entry.reject(new Error(message))
    }
    waiting.clear()
  }
  function fail(message: string) {
    state = 'failed'
    rejectAll(message)
    void worker.terminate()
  }
  worker.on('error', () => fail('Nym worker unavailable'))
  worker.on('exit', () => {
    if (state !== 'shutdown' && state !== 'closing') state = 'failed'
    rejectAll('Nym worker stopped')
  })
  worker.on('message', ({ id, fault, code, value, digest }: Reply) => {
    if (diagnostic && digest) {
      trace.push(digest)
      return
    }
    const entry = waiting.get(id)
    if (!entry) return
    clearTimeout(entry.timer)
    waiting.delete(id)
    if (fault) {
      entry.reject(Object.assign(new Error(fault), { code }))
      if (code === undefined) fail(fault)
    } else entry.resolve(value)
  })
  function send(op: string, ms: number, options: object = {}) {
    return new Promise<unknown>((resolve, reject) => {
      const id = ++sequence
      const timer = setTimeout(() => fail('Nym timeout'), ms)
      waiting.set(id, { resolve, reject, timer })
      worker.postMessage({ id, op, ...options })
    })
  }
  const close = async () => {
    if (state === 'shutdown' || state === 'closing') return
    const ready = state === 'ready'
    state = 'closing'
    rejectAll('Nym route closed')
    try {
      if (ready) await send('close', 4000)
    } finally {
      await worker.terminate()
      state = 'shutdown'
    }
    if (ready && !cleanRoute(snapshot(memory))) throw Error('Nym route unavailable')
  }
  try {
    await send('setup', startup)
    setupMs = Math.round(performance.now() - began)
    state = 'ready'
  } catch (error) {
    setupMs = Math.round(performance.now() - began)
    await worker.terminate()
    throw Object.assign(new Error(error instanceof Error ? error.message : 'Nym setup failed'), {
      stats: stats(),
    })
  }
  const rpc = async (method: string, params: unknown[]) => {
    if (state !== 'ready') throw new Error('Nym route closed')
    if (!allowed(method, params)) throw new Error('Unsupported RPC')
    requests++
    return send('rpc', timeout, { method, params })
  }
  const echo = async () => {
    if (!diagnostic || state !== 'ready') throw new Error('Diagnostic unavailable')
    return String(await send('echo', timeout))
  }
  const interrupt = async () => {
    if (!diagnostic || state !== 'ready') throw new Error('Diagnostic unavailable')
    // Lose the entire worker, without dispatching a clean close first.
    await worker.terminate()
  }
  return { rpc, stats, close, echo, interrupt, digests: () => [...trace] }
}
