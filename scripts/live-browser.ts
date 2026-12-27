import { chromium } from '@playwright/test'
import child from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { randomBytes, createHash } from 'node:crypto'
import { once } from 'node:events'
import { syncBuiltinESMExports } from 'node:module'
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { setTimeout as sleep } from 'node:timers/promises'
import assert from 'node:assert/strict'
import { makeServer } from '../agent/server.ts'
import { fixtures } from '../network/public.ts'
import { verify, verifySignature } from '../core/index.ts'
import type { snapshot } from '../network/observer.ts'

const full = process.argv.includes('--full')
const canary = 'P' + randomBytes(5).toString('hex')
const downloads: {
  scenario: string
  exceptions: number
  route: unknown
  inclusion: unknown
  finalized: unknown
}[] = []
let proposalLinked = false,
  reuseHeld = false,
  canceled = false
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
const tries: { scenario: string; ms: number; faultInjected: boolean; verdict: string }[] = []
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
const report = new URL(
  full ? '../reports/live-acceptance.json' : '../reports/browser-live.json',
  import.meta.url,
)
let route: unknown,
  downloadVerified = false,
  completed = false,
  reopened = false,
  passed = false
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, acceptDownloads: true })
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
  const heading = (name: string) => page.getByRole('heading', { name, exact: true })
  const shot = async (name: string) => {
    if (!full) return
    const folder = new URL('../test-results/live/', import.meta.url)
    mkdirSync(folder, { recursive: true })
    await page.screenshot({
      path: fileURLToPath(new URL(name + '.png', folder)),
      fullPage: true,
      animations: 'disabled',
    })
  }
  if (full) {
    await button('Change one recipient').click()
    await button(/^Inspect P002/).click()
    await page.getByText('Wrong wallet', { exact: true }).last().waitFor()
    await button('Close panel').click()
    await button('Restore list').click()
    await button('Swap two amounts').click()
    assert.equal(await page.locator('.roster tr.exception').count(), 2)
    await button('View evidence').click()
    assert.match(await page.getByRole('dialog').innerText(), /760.00/)
    await button('Close panel').click()
    assert.equal(posts, 0)
  }
  await button('Start local review').click()
  if (full) {
    await button('Before signing').click()
    await button('Load example A').click()
    await button('Compare locally').click()
    await heading('Matches proposal').waitFor()
    await shot('proposal')
    await button('Save for payment review').click()
    await page.getByText(/Proposal linked/).waitFor()
    assert.equal(await page.locator('#hash').inputValue(), '')
    assert.equal(posts, 0)
    proposalLinked = true
  }
  await button('Load example A').click()
  const cases = full
    ? (['changed', 'swapped', 'approved', 'reuse', 'cancel'] as const)
    : (['approved'] as const)
  for (const scenario of cases) {
    const exceptions = scenario === 'changed' ? 1 : scenario === 'swapped' ? 2 : 0
    if (scenario === 'reuse' || scenario === 'cancel') {
      await button('New review').click()
      await button('Load example A').click()
    }
    if (full && scenario !== 'cancel' && scenario !== 'reuse') {
      const csv = readFileSync(new URL('../public/examples/' + scenario + '.csv', import.meta.url), 'utf8')
      await page.locator('input[type=file]').setInputFiles({
        name: 'sample.csv',
        mimeType: 'text/csv',
        buffer: Buffer.from(csv.replace('P001', canary)),
      })
      await page.locator('.list-summary').waitFor()
      await page.getByText(canary, { exact: true }).first().waitFor()
    }
    if (scenario === 'swapped') await page.setViewportSize({ width: 390, height: 844 })
    if (scenario === 'approved') await page.setViewportSize({ width: 1280, height: 900 })
    let finished = false
    for (let attempt = 0; attempt < 6 && !finished; attempt++) {
      const began = performance.now()
      const injectThisTime = interrupt
      console.log(scenario, injectThisTime ? 'Interrupt pending Nym read' : 'Read public A through Nym')
      const before = posts
      await button(/Verify through Nym|Retry through Nym/).click()
      await page.getByText('Connecting to Nym', { exact: true }).waitFor()
      if (scenario === 'cancel') {
        await page.getByText('Reading transaction', { exact: true }).waitFor({ timeout: 115000 })
        await button('Cancel').click()
      }
      const title = page.getByRole('heading', {
        name: /Unconfirmed|Finalized and reconciled|Hold for review|Unsupported/,
      })
      await title.waitFor({ timeout: 345000 })
      const verdict = await title.innerText()
      tries.push({
        scenario,
        ms: Math.round(performance.now() - began),
        faultInjected: injectThisTime && !!measured,
        verdict,
      })
      console.log(verdict)
      assert.equal(posts, before + 1)
      assert.equal(launches, posts)
      if (verdict === 'Unconfirmed') {
        assert.equal(await button('Complete review').count(), 0)
        if (injectThisTime && measured) {
          assert.equal(measured.pending, true)
          assert.equal(measured.atDispatch.dispatches, 1)
          for (const obs of [measured.atDispatch, measured.job]) {
            assert.equal(
              obs.protectedHTTP + obs.protectedTCP + obs.protectedDNS + obs.blocked + obs.otherTCP + obs.udp,
              0,
            )
          }
          interrupt = false
          await shot('interrupted')
        }
        if (scenario === 'cancel') {
          assert.match(await page.getByRole('status').innerText(), /canceled/)
          finished = canceled = true
        }
        await sleep(headed ? 5000 : 1000)
        assert.equal(posts, before + 1)
        assert.equal(launches, posts)
        continue
      }
      assert.equal(interrupt, false)
      assert.notEqual(scenario, 'cancel')
      assert.equal(verdict, scenario === 'approved' ? 'Finalized and reconciled' : 'Hold for review')
      const status = await page.getByRole('status').innerText()
      if (full && scenario !== 'reuse') assert.match(status, /Proposal matched/)
      if (scenario === 'reuse') assert.match(status, /already belong/)
      assert.equal(await page.locator('.roster tr.exception').count(), exceptions)
      if (scenario !== 'approved') assert.equal(await button('Complete review').count(), 0)
      await shot(scenario)
      await button('View evidence').click()
      const promise = page.waitForEvent('download')
      await button('Download evidence').click()
      const file = await promise
      assert.equal(file.suggestedFilename(), 'nym-evidence.json')
      const raw = readFileSync(await file.path(), 'utf8')
      assert(!raw.includes(canary))
      const result = JSON.parse(raw)
      assert.deepEqual(Object.keys(result).sort(), ['evidence', 'route'])
      const payment = verify(result.evidence, fixtures.A, 'live')
      await verifySignature(result.evidence)
      assert.equal(payment.total, 380n * 10n ** 18n)
      assert.equal(payment.payouts.length, 4)
      const proof = result.route
      assert.equal(proof.observer.dispatches, proof.calls.length)
      assert.equal(proof.jobObserver.setupSockets, 0)
      for (const obs of [proof.observer, proof.jobObserver]) {
        assert.equal(
          obs.protectedHTTP + obs.protectedTCP + obs.protectedDNS + obs.blocked + obs.otherTCP + obs.udp,
          0,
        )
      }
      downloads.push({
        scenario,
        exceptions,
        route: proof,
        inclusion: payment.blockNumber,
        finalized: payment.finalizedNumber,
      })
      await file.delete()
      await button('Close panel').click()
      finished = true
      if (scenario === 'changed' || scenario === 'swapped') {
        await button('Edit inputs').click()
        assert.equal(await heading('Hold for review').count(), 0)
        continue
      }
      if (scenario === 'reuse') {
        await button('View history').click()
        await page.locator('button.record').first().click()
        await heading('Saved review').waitFor()
        reuseHeld = true
        continue
      }
      route = proof
      downloadVerified = true
      if (headed) await sleep(4000)
      await button('Complete review').click()
      await heading('Saved review').waitFor()
      completed = true
      const saved = await page.locator('.eyebrow').innerText()
      await page.reload()
      // A cold layout on a fresh browser process can finish after the document load event.
      await button('Start local review').waitFor()
      await button('Start local review').click()
      await button('Local history').click()
      await page.locator('button.record').first().click()
      await heading('Saved review').waitFor()
      await heading('Finalized and reconciled').waitFor()
      assert.equal(await page.locator('.eyebrow').innerText(), saved)
      reopened = true
      await shot('reopened')
    }
    assert.ok(finished, 'No confirmed test outcome for ' + scenario)
  }
  if (full) assert.ok(proposalLinked && reuseHeld && canceled && downloads.length === 4)
  assert.ok(measured && completed && downloadVerified && reopened)
  assert.equal(external + unexpected + errors, 0)
  assert.equal(launches, posts)
  assert.equal(posts, tries.length)
  passed = true
} finally {
  const result = {
    started,
    finished: new Date().toISOString(),
    command: 'node scripts/live-browser.ts' + (full ? ' --full' : '') + (headed ? ' --headed' : ''),
    ...(full
      ? {
          proposalLinked,
          reuseHeld,
          canceled,
          downloads,
          build: Object.fromEntries(
            [
              'index.html',
              ...readdirSync('dist/assets')
                .filter((n) => /\.(css|js)$/.test(n))
                .map((n) => 'assets/' + n),
            ].map((n) => [
              n,
              createHash('sha256')
                .update(readFileSync('dist/' + n))
                .digest('hex'),
            ]),
          ),
        }
      : {}),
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
