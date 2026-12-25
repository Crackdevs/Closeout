import { createServer, type ServerResponse } from 'node:http'
import { fork } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { validHash } from '../network/rpc.ts'

const base = new URL('../dist/', import.meta.url)
const port = 43156
const host = '127.0.0.1:' + port
const origin = 'http://' + host
const session = randomBytes(32).toString('hex')
const types: Record<string, string> = {
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
  json: 'application/json',
  csv: 'text/csv',
  txt: 'text/plain',
}
const policy =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; object-src 'none'"
let busy = false
function run(hash: string, res: ServerResponse) {
  const unavailable = {
    status: 'Unconfirmed',
    message: 'Nym verification ended before fresh evidence arrived. No direct retry was made.',
  }
  res.writeHead(200, { 'Content-Type': 'application/x-ndjson' })
  let proc: ReturnType<typeof fork>
  try {
    proc = fork(fileURLToPath(new URL('job.ts', import.meta.url)), [], { silent: true, execArgv: [] })
  } catch {
    // A failed launch must not reserve the review slot or leak a system error.
    res.end(JSON.stringify(unavailable) + '\n')
    return
  }
  busy = true
  // SDK and dependency messages are never forwarded, even on boot failure.
  proc.stdout?.resume()
  proc.stderr?.resume()
  let done = false
  function end(msg: unknown = unavailable) {
    if (done) return
    done = true
    clearTimeout(timeout)
    busy = false
    if (!res.destroyed) res.end(JSON.stringify(msg) + '\n')
    if (proc.exitCode === null) proc.kill()
  }
  const timeout = setTimeout(() => end(), 330_000)
  res.once('close', () => end())
  proc.once('error', () => end())
  proc.once('exit', () => end())
  proc.on('message', (msg) => {
    if (done) return
    if (msg && typeof msg === 'object' && 'stage' in msg) res.write(JSON.stringify(msg) + '\n')
    else end(msg)
  })
  try {
    proc.send(hash)
  } catch {
    end()
  }
}

export function makeServer() {
  return createServer(
    { maxHeaderSize: 8192, requestTimeout: 12000, headersTimeout: 10000 },
    async (req, res) => {
      const deny = (code: number) => {
        res.writeHead(code)
        res.end()
      }
      res.setHeader('Content-Security-Policy', policy)
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Referrer-Policy', 'no-referrer')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
      res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
      const h = req.headers
      if (
        h.host !== host ||
        (h.origin !== undefined && h.origin !== origin) ||
        (h['sec-fetch-site'] && !['none', 'same-origin'].includes(h['sec-fetch-site']))
      )
        return deny(403)
      const url = req.url ?? ''
      try {
        if (url === '/verify') {
          if (req.method !== 'POST') return deny(405)
          if (h.origin !== origin || h.authorization !== 'Bearer ' + session) return deny(403)
          if (h['content-type'] !== 'application/json' || h['content-encoding']) return deny(415)
          if (h['transfer-encoding'] || !h['content-length'] || Number(h['content-length']) > 128)
            return deny(413)
          let text = ''
          for await (const chunk of req) {
            text += chunk
            if (text.length > 128) return deny(413)
          }
          // Strict grammar also rejects duplicate keys. Never forward the HTTP body.
          const hash =
            /^[\x20\t\r\n]*\{[\x20\t\r\n]*"hash"[\x20\t\r\n]*:[\x20\t\r\n]*"(0x[0-9a-fA-F]{64})"[\x20\t\r\n]*\}[\x20\t\r\n]*$/.exec(
              text,
            )?.[1]
          if (!validHash(hash)) return deny(400)
          if (busy) return deny(409)
          run(hash.toLowerCase(), res)
          return
        }
        if (req.method !== 'GET') return deny(405)
        if (url === '/' || url === '/index.html') {
          const index = await readFile(new URL('index.html', base), 'utf8')
          res.setHeader('Content-Type', 'text/html; charset=utf-8')
          res.end(index.replace('<head>', '<head><meta name="agent-key" content="' + session + '">'))
          return
        }
        if (!/^\/(?:assets\/|examples\/)?[a-zA-Z0-9_-]+\.[a-z0-9]+$/.test(url)) return deny(404)
        const type = types[url.split('.').pop() ?? '']
        if (!type) return deny(404)
        const file = await readFile(new URL(url.slice(1), base))
        res.setHeader('Content-Type', type)
        res.end(file)
      } catch {
        if (!res.headersSent) deny(404)
        else res.destroy()
      }
    },
  )
}

if (import.meta.main) {
  const server = makeServer()
  server.on('error', () => {
    console.error('Closeout could not bind its fixed loopback address. Check port 43156.')
    process.exitCode = 1
  })
  server.listen(port, '127.0.0.1', () => console.log('Closeout • ' + origin + ' • Ctrl+C to stop'))
}
