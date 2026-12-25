import { channel } from 'node:diagnostics_channel'
import { Socket } from 'node:net'

// No message bodies, names or addresses leave this isolate.
const names = [
  'threads',
  'setupSockets',
  'activeSockets',
  'topologyTCP',
  'gatewayTCP',
  'otherTCP',
  'protectedTCP',
  'protectedDNS',
  'udp',
  'undiciRequests',
  'httpRequests',
  'blocked',
  'protectedHTTP',
  'loopbackSockets',
  'lookups',
  'active',
  'dispatches',
] as const
type Key = (typeof names)[number]
export function counters() {
  return new SharedArrayBuffer(Int32Array.BYTES_PER_ELEMENT * names.length)
}

export function observe(memory: SharedArrayBuffer, enforce: boolean | 'isolated') {
  const counts = new Int32Array(memory)
  const inc = (key: Key) => Atomics.add(counts, names.indexOf(key), 1)
  const read = (key: Key) => Atomics.load(counts, names.indexOf(key))
  const protectedHost = (name: string) =>
    /^(bsc-dataseed\.bnbchain\.org|api\.ipify\.org|checkip\.amazonaws\.com)\.?$/i.test(name)
  const topology = (name: string) => name === 'validator.nymtech.net'
  const local = (name: string) => ['127.0.0.1', 'localhost', '::1'].includes(name)
  const gates = new Set<string>()
  inc('threads')
  channel('net.client.socket').subscribe((message) => {
    const { socket } = message as { socket: Socket }
    inc(read('active') ? 'activeSockets' : 'setupSockets')
    let host = ''
    socket.once('lookup', (_err, _address, _family, name: string) => {
      host = String(name)
      inc('lookups')
      if (protectedHost(host)) inc('protectedDNS')
    })
    socket.once('connectionAttempt', (ip: string, port: number) => {
      const name = host || ip
      if (local(name)) inc('loopbackSockets')
      else if (protectedHost(name)) inc('protectedTCP')
      else if (topology(name) && port === 443) inc('topologyTCP')
      else if (gates.has(`${name}:${port}`)) inc('gatewayTCP')
      else inc('otherTCP')
    })
  })
  channel('udp.socket').subscribe(() => inc('udp'))
  channel('undici:request:create').subscribe((message) => {
    inc('undiciRequests')
    try {
      const { request } = message as { request: { origin: string } }
      if (protectedHost(new URL(request.origin).hostname)) inc('protectedHTTP')
    } catch {
      /* anonymized counter only */
    }
  })
  channel('http.client.request.start').subscribe((message) => {
    inc('httpRequests')
    const { request } = message as { request: { host?: string } }
    if (protectedHost(request.host || '')) inc('protectedHTTP')
  })
  if (enforce) {
    // Installed only in disposable SDK workers and the job process. The channel
    // above records attempted connections independently of these API checks.
    const deny = (): never => {
      inc('blocked')
      throw new Error('Direct route denied')
    }
    globalThis.fetch = new Proxy(globalThis.fetch, {
      apply(target, self, args) {
        const url = new URL(args[0] instanceof Request ? args[0].url : String(args[0]))
        if (enforce === 'isolated' || url.protocol !== 'https:' || url.port || !topology(url.hostname)) deny()
        return Reflect.apply(target, self, args)
      },
    })
    globalThis.WebSocket = new Proxy(globalThis.WebSocket, {
      construct(target, args) {
        const url = new URL(String(args[0]))
        if (
          enforce === 'isolated' ||
          url.protocol !== 'wss:' ||
          protectedHost(url.hostname) ||
          local(url.hostname) ||
          (read('active') && !gates.has(`${url.hostname}:${url.port || '443'}`))
        )
          deny()
        gates.add(`${url.hostname}:${url.port || '443'}`)
        return Reflect.construct(target, args)
      },
    })
    Socket.prototype.connect = new Proxy(Socket.prototype.connect, {
      apply(target, self, args) {
        const options = Array.isArray(args[0]) ? args[0][0] : args[0]
        const host = String(options?.host || options?.hostname || args[1] || '')
        const port = Number(options?.port || options)
        if (enforce === 'isolated' || (!(topology(host) && port === 443) && !gates.has(`${host}:${port}`)))
          deny()
        return Reflect.apply(target, self, args)
      },
    })
  }
  return { inc, snapshot: () => snapshot(memory) }
}
export function snapshot(memory: SharedArrayBuffer) {
  const values = new Int32Array(memory)
  return Object.fromEntries(names.map((k, i) => [k, Atomics.load(values, i)])) as Record<Key, number>
}

// Check the worker's observations as late as shutdown. A clean SDK response
// alone does not attest to the rest of the network activity in this thread.
export function cleanRoute(s: ReturnType<typeof snapshot>) {
  return (
    s.threads === 1 &&
    s.topologyTCP > 0 &&
    s.gatewayTCP > 0 &&
    s.blocked === 0 &&
    s.protectedTCP === 0 &&
    s.protectedHTTP === 0 &&
    s.protectedDNS === 0 &&
    s.otherTCP === 0 &&
    s.loopbackSockets === 0 &&
    s.udp === 0
  )
}
