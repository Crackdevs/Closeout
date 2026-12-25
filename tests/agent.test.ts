import assert from 'node:assert/strict'
import child from 'node:child_process'
import { EventEmitter, once } from 'node:events'
import fs from 'node:fs/promises'
import { request, type OutgoingHttpHeaders } from 'node:http'
import { syncBuiltinESMExports } from 'node:module'
import test, { type TestContext } from 'node:test'
import { makeServer } from '../agent/server.ts'
import { fixtures } from '../network/public.ts'

const Host = '127.0.0.1:43156'
const Origin = `http://${Host}`
const body = JSON.stringify({ hash: fixtures.A })

// Keep the real HTTP parser, routes and checks. No SDK, subprocess or build is
// required. Each Node test file runs in its own process.
async function local(t: TestContext) {
  const worker = new EventEmitter()
  const messages: unknown[] = []
  let kills = 0
  const fork = t.mock.method(child, 'fork', () =>
    Object.assign(worker, {
      exitCode: null,
      send: (data: unknown) => {
        messages.push(data)
        worker.emit('sent')
      },
      kill: () => {
        kills++
        worker.emit('killed')
      },
    }),
  )
  t.mock.method(fs, 'readFile', async (url: URL) => {
    if (url.pathname.endsWith('/dist/index.html'))
      return '<!doctype html><html><head></head><body></body></html>'
    if (url.pathname.endsWith('/dist/examples/approved.csv')) return 'reference,recipient,amount'
    throw Error('Missing static asset')
  })
  syncBuiltinESMExports()
  const agent = makeServer()
  t.after(() => {
    agent.closeAllConnections()
    agent.close()
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
  agent.listen(0, '127.0.0.1')
  await once(agent, 'listening')
  const address = agent.address()
  assert.ok(address && typeof address !== 'string')
  const port = address.port
  function start(path: string, method = 'GET', headers: OutgoingHttpHeaders = {}, payload?: string) {
    const req = request({
      host: '127.0.0.1',
      port,
      path,
      method,
      agent: false,
      headers: { Host, ...headers },
    })
    const result = once(req, 'response').then(async ([res]) => {
      let text = ''
      for await (const part of res) text += part.toString()
      return { status: res.statusCode, headers: res.headers, text }
    })
    req.end(payload)
    return { req, result }
  }
  const call = (...args: Parameters<typeof start>) => start(...args).result
  const home = await call('/')
  const key = /name="agent-key" content="([a-f0-9]{64})"/.exec(home.text)?.[1]
  assert.ok(key)
  const headers = { Origin, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
  return { call, start, home, headers, fork, messages, worker, kills: () => kills }
}

test('loopback agent validates Host, Origin and fetch context and serves local assets only', async (t) => {
  const { call, home, fork } = await local(t)
  assert.equal(home.status, 200)
  assert.equal(home.headers['cache-control'], 'no-store')
  assert.equal(home.headers['referrer-policy'], 'no-referrer')
  assert.equal(home.headers['x-content-type-options'], 'nosniff')
  assert.equal(home.headers['cross-origin-resource-policy'], 'same-origin')
  assert.equal(home.headers['cross-origin-opener-policy'], 'same-origin')
  assert.equal(home.headers['access-control-allow-origin'], undefined)
  for (const clause of [
    "default-src 'none'",
    "frame-ancestors 'none'",
    "connect-src 'self'",
    "form-action 'none'",
  ]) {
    assert.ok(home.headers['content-security-policy'].split('; ').includes(clause))
  }
  assert.equal((await call('/index.html', 'GET', { 'Sec-Fetch-Site': 'none' })).text, home.text)
  for (const hdr of [
    { Host: 'localhost:43156' },
    { Host: 'wrong.invalid' },
    { Origin: 'null' },
    { Origin: 'https://other.invalid' },
    { 'Sec-Fetch-Site': 'cross-site' },
    { 'Sec-Fetch-Site': 'same-site' },
  ]) {
    assert.equal((await call('/', 'GET', hdr)).status, 403)
  }
  for (const url of [
    '/../package.json',
    '/examples/../package.json',
    '/assets/%2e%2e/index.html',
    '/index.html?debug=true',
    '/agent/job.ts',
    '//index.html',
    '/verify?hash=no',
    '/api',
    '/index.ts',
  ]) {
    assert.equal((await call(url)).status, 404)
  }
  const asset = await call('/examples/approved.csv')
  assert.equal(asset.status, 200)
  assert.match(asset.headers['content-type'], /text\/csv/)
  assert.doesNotMatch(asset.text, /agent-key/)
  assert.equal((await call('/', 'POST')).status, 405)
  assert.equal(fork.mock.callCount(), 0)
})

test('verification rejects invalid authentication, methods, framing and extra fields before starting any job', async (t) => {
  const { call, headers, fork } = await local(t)
  for (const method of ['GET', 'OPTIONS', 'PUT', 'DELETE'])
    assert.equal((await call('/verify', method, headers)).status, 405)
  const post = (h: OutgoingHttpHeaders, text = body) => call('/verify', 'POST', h, text)
  assert.equal((await post({})).status, 403)
  assert.equal((await post({ Authorization: headers.Authorization })).status, 403)
  for (const overrides of [
    { Host: '127.0.0.1:1' },
    { Origin: 'null' },
    { Authorization: 'Bearer invalid' },
    { 'Sec-Fetch-Site': 'cross-site' },
  ]) {
    assert.equal((await post({ ...headers, ...overrides })).status, 403)
  }
  for (const overrides of [
    { 'Content-Type': 'text/plain' },
    { 'Content-Type': 'application/json;charset=UTF-8' },
    { 'Content-Encoding': 'gzip' },
  ]) {
    assert.equal((await post({ ...headers, ...overrides })).status, 415)
  }
  assert.equal((await post(headers, ' '.repeat(129))).status, 413)
  assert.equal((await post({ ...headers, 'Transfer-Encoding': 'chunked' })).status, 413)
  for (const wrong of [
    '{}',
    '{',
    '42',
    '[]',
    'null',
    `\u00a0${body}`,
    body.replace(':', ':\v'),
    `${body}\f`,
    `[${body}]`,
    body.replace('hash', 'hAsh'),
    body.replace('0x', '0X'),
    body.replace('0x', '0xFF'),
    body.replace('0x', '0xz'),
    body.replace('{', '{"hash":"x",'),
    body.replace('}', ',"amount":12}'),
    body.replace('}', ',"url":"https://example.invalid/"}'),
  ]) {
    const res = await post(headers, wrong)
    assert.equal(res.status, 400)
    assert.equal(res.text, '')
  }
  assert.equal(fork.mock.callCount(), 0)
})

test('a valid request passes only the normalized hash, serializes stage events and rejects a concurrent job', async (t) => {
  const { call, worker, messages, fork, headers, kills } = await local(t)
  const sent = once(worker, 'sent')
  const pending = call(
    '/verify',
    'POST',
    headers,
    body.replace(fixtures.A, `0x${fixtures.A.slice(2).toUpperCase()}`),
  )
  await sent
  assert.deepEqual(messages, [fixtures.A])
  assert.equal((await call('/verify', 'POST', headers, body)).status, 409)
  worker.emit('message', { stage: 'Connecting to Nym' })
  worker.emit('exit', 1)
  const r = await pending
  assert.equal(r.status, 200)
  assert.match(r.headers['content-type'], /ndjson/)
  const events = r.text
    .trim()
    .split('\n')
    .map((row) => JSON.parse(row))
  assert.deepEqual(events[0], { stage: 'Connecting to Nym' })
  assert.equal(events[1].status, 'Unconfirmed')
  assert.doesNotMatch(r.text, /0x[a-fA-F0-9]{64}|Bearer/)
  assert.equal(fork.mock.callCount(), 1)
  assert.equal(kills(), 1)
})

test('disconnecting the browser closes the pending job', async (t) => {
  const { start, worker, kills, headers } = await local(t)
  const sent = once(worker, 'sent')
  const { req, result } = start('/verify', 'POST', headers, body)
  await sent
  const stopped = once(worker, 'killed')
  req.destroy(new Error('Reviewer canceled'))
  await assert.rejects(result, /Reviewer canceled/)
  await stopped
  assert.equal(kills(), 1)
})

test('failed launch or IPC handoff returns Unconfirmed and frees the slot for an explicit retry', async (t) => {
  const { call, headers, messages, fork, worker, kills } = await local(t)
  const post = () => call('/verify', 'POST', headers, body)
  const failed = async () => {
    const response = await post()
    assert.equal(response.status, 200)
    assert.match(response.headers['content-type'], /ndjson/)
    assert.equal(JSON.parse(response.text).status, 'Unconfirmed')
    assert.doesNotMatch(response.text, /private detail|0x[a-fA-F0-9]{64}|Bearer/)
  }
  const failure = (): never => {
    throw Error('private detail')
  }
  fork.mock.mockImplementationOnce(failure)
  await failed()
  assert.equal(fork.mock.callCount(), 1)
  assert.equal(messages.length, 0)
  worker.once('sent', failure)
  await failed()
  assert.equal(kills(), 1)
  assert.equal(fork.mock.callCount(), 2)
  const sent = once(worker, 'sent')
  const next = post()
  await sent
  worker.emit('message', { status: 'Unsupported', message: 'Outside scope' })
  assert.equal(JSON.parse((await next).text).status, 'Unsupported')
  assert.equal(fork.mock.callCount(), 3)
  assert.deepEqual(messages, [fixtures.A, fixtures.A])
})
