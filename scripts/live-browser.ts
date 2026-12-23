import { chromium } from '@playwright/test'
import child from 'node:child_process'
import { once } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { makeServer } from '../agent/server.ts'
import { fixtures } from '../network/public.ts'
import { verify, verifySignature } from '../core/index.ts'
import type { snapshot } from '../network/observer.ts'

const headed = process.argv.includes('--headed')
const server = makeServer()
const prefix = 'CLOSEOUT_INTERRUPT '
const base = 'http://127.0.0.1:43156'
type Stats = ReturnType<typeof snapshot>
type Interruption = { afterDispatchMs: number; pending: boolean; atDispatch: Stats; job: Stats }
let measured: Interruption | undefined
let interrupt = true,
  launches = 0,
  posts = 0,
  external = 0,
  unexpected = 0,
  errors = 0
const tries: { ms: number; faultInjected: boolean; verdict: string }[] = []
const original = child.fork
// Add an import to our own disposable job only. The unmodified production
// server handles the exit. Successful reads have no preloader.
child.fork = new Proxy(original, {
  apply(target, self, args) {
    if (!String(args[0]).endsWith('job.ts')) return Reflect.apply(target, self, args)
    launches++
    if (!interrupt) return Reflect.apply(target, self, args)
    args[2] = {
      ...args[2],
      execArgv: ['--import', new URL('../network/diagnose-interrupt.ts', import.meta.url).href],
    }
    const proc = Reflect.apply(target, self, args) as child.ChildProcess
    let buffer = ''
    proc.stdout?.on('data', (chunk) => {
      buffer += chunk.toString()
      const line = buffer
        .split('\n')
        .slice(0, -1)
        .find((x) => x.startsWith(prefix))
      if (line) measured = JSON.parse(line.slice(prefix.length))
    })
    return proc
  },
})
syncBuiltinESMExports()
server.listen(43156, '127.0.0.1')
await once(server, 'listening')
const browser = await chromium.launch({
  channel: process.platform === 'win32' ? 'chrome' : undefined,
  headless: !headed,
})
const started = new Date().toISOString()
const report = new URL('../reports/browser-live.json', import.meta.url)
let route: unknown,
  downloadVerified = false,
  completed = false,
  reopened = false,
  passed = false
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
  page.setDefaultTimeout(10000)
  page.on('pageerror', () => errors++)
  page.on('request', (req) => {
    if (new URL(req.url()).origin !== base) external++
    if (req.method() === 'POST') {
      posts++
      if (req.url() !== `${base}/verify` || req.postData() !== JSON.stringify({ hash: fixtures.A }))
        unexpected++
    }
  })
  const button = (name: string | RegExp) => page.getByRole('button', { name })
  await page.goto(base)
  await button('Start local review').click()
  await button('Load example A').click()
  for (let attempt = 0; attempt < 6 && !completed; attempt++) {
    const began = performance.now()
    const injectThisTime = interrupt
    console.log(injectThisTime ? 'Waiting for a pending Nym read to interrupt' : 'Verifying A through Nym')
    await button(/Verify through Nym|Retry through Nym/).click()
    await page.getByText('Connecting to Nym', { exact: true }).waitFor()
    const title = page.getByRole('heading', {
      name: /Unconfirmed|Finalized and reconciled|Hold for review|Unsupported/,
    })
    await title.waitFor({ timeout: 345000 })
    const verdict = await title.innerText()
    tries.push({
      ms: Math.round(performance.now() - began),
      faultInjected: injectThisTime && !!measured,
      verdict,
    })
    console.log(verdict)
    if (verdict === 'Unconfirmed') {
      assert.equal(await button('Complete review').count(), 0)
      if (injectThisTime && measured) {
        assert.equal(measured.pending, true)
        assert.equal(measured.atDispatch.dispatches, 1)
        for (const obs of [measured.atDispatch, measured.job]) {
          assert.equal(
            obs.protectedHTTP + obs.protectedTCP + obs.protectedDNS + obs.blocked + obs.otherTCP,
            0,
          )
        }
        interrupt = false
      }
      await sleep(headed ? 5000 : 750)
      assert.equal(posts, attempt + 1)
      assert.equal(launches, posts)
      continue
    }
    assert.equal(verdict, 'Finalized and reconciled')
    assert.equal(interrupt, false)
    await button('View evidence').click()
    const promise = page.waitForEvent('download')
    await button('Download evidence').click()
    const file = await promise
    assert.equal(file.suggestedFilename(), 'nym-evidence.json')
    const result = JSON.parse(readFileSync(await file.path(), 'utf8'))
    const payment = verify(result.evidence, fixtures.A, 'live')
    await verifySignature(result.evidence)
    assert.equal(payment.total, 380n * 10n ** 18n)
    assert.equal(payment.payouts.length, 4)
    assert.equal(result.route.observer.protectedTCP, 0)
    assert.equal(result.route.jobObserver.setupSockets, 0)
    route = result.route
    downloadVerified = true
    await file.delete()
    await button('Close panel').click()
    if (headed) await sleep(4000)
    await button('Complete review').click()
    await page.getByRole('heading', { name: 'Saved review' }).waitFor()
    completed = true
    await page.reload()
    await button('Start local review').click()
    await button('Local history').click()
    await page.locator('button.record').first().click()
    await page.getByRole('heading', { name: 'Saved review' }).waitFor()
    await page.getByRole('heading', { name: 'Finalized and reconciled' }).waitFor()
    reopened = true
  }
  assert.ok(measured && completed && downloadVerified && reopened)
  assert.equal(external + unexpected + errors, 0)
  assert.equal(launches, posts)
  assert.equal(posts, tries.length)
  passed = true
} finally {
  const result = {
    started,
    finished: new Date().toISOString(),
    command: 'node scripts/live-browser.ts',
    node: process.version,
    browser: browser.version(),
    headed,
    fixture: 'A',
    tries,
    measured,
    launches,
    posts,
    external,
    unexpected,
    errors,
    route,
    downloadVerified,
    completed,
    reopened,
    passed,
  }
  mkdirSync(new URL('../reports/', import.meta.url), { recursive: true })
  writeFileSync(report, `${JSON.stringify(result, null, 2)}\n`)
  console.log({ passed, external, posts, downloadVerified, completed, reopened })
  await browser.close()
  server.closeAllConnections()
  server.close()
  child.fork = original
  syncBuiltinESMExports()
}
