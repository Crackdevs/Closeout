import { parentPort, workerData } from 'node:worker_threads'
import { createHash } from 'node:crypto'
import { observe } from './observer.ts'
import { RPC, ECHO, allowed } from './transport.ts'

const observer = observe(workerData.memory, true)
const sdk = await import('@nymproject/mix-fetch')
const parent = parentPort
if (!parent) throw new Error('Worker required')
let closed = false
async function ready() {
  const s = observer.snapshot()
  if (
    closed ||
    (await sdk.getTunnelState()).state !== 'ready' ||
    s.blocked ||
    s.protectedTCP ||
    s.protectedHTTP ||
    s.protectedDNS ||
    s.otherTCP ||
    s.udp ||
    !s.gatewayTCP ||
    !s.topologyTCP
  ) {
    throw new Error('Route not confirmed')
  }
}
parent.on('message', async ({ id, op, method, params }) => {
  let fault = 'Nym route unavailable'
  const reply = (value: unknown) => parent.postMessage({ id, value })
  try {
    if (op === 'setup') {
      fault = 'Nym setup failed'
      await sdk.setupMixTunnel({ forceTls: true, debug: false })
      fault = 'Nym startup route unconfirmed'
      await ready()
      observer.inc('active')
      reply(true)
      return
    }
    if (op === 'close') {
      closed = true
      await sdk.disconnectMixTunnel()
      reply(true)
      return
    }
    await ready()
    const echo = op === 'echo' && workerData.diagnostic
    if (!echo && (op !== 'rpc' || !allowed(method, params))) throw new Error()
    const bodySent = JSON.stringify({ jsonrpc: '2.0', method, params, id })
    const responsePromise = sdk.mixFetch(echo ? ECHO : RPC, {
      redirect: 'error',
      ...(echo
        ? {}
        : {
            method: 'POST',
            headers: { 'content-type': 'application/json', accept: 'application/json' },
            body: bodySent,
          }),
    })
    observer.inc('dispatches')
    if (workerData.collectDigests && !echo) {
      const wire = JSON.parse(bodySent)
      const digest = createHash('sha256')
        .update(JSON.stringify({ method: wire.method, params: wire.params }))
        .digest('hex')
      parent.postMessage({ id, digest })
    }
    const response = await responsePromise
    if (!response.ok || response.redirected) {
      fault = 'Endpoint response unavailable'
      throw new Error()
    }
    const body = await response.text()
    await ready()
    if (echo) {
      reply(body.trim())
      return
    }
    fault = 'Invalid RPC envelope'
    if (body.length > 4 * 1024 * 1024) throw new Error()
    const data = JSON.parse(body)
    if (data?.jsonrpc !== '2.0' || data.id !== id || 'error' in data === 'result' in data) throw new Error()
    if ('error' in data) {
      if (!Number.isSafeInteger(data.error?.code)) throw new Error()
      parent.postMessage({ id, code: data.error.code, fault: 'RPC error' })
      return
    }
    reply(data.result)
  } catch {
    parent.postMessage({ id, fault })
  }
})
