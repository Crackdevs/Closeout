// Opt-in. Use only the fixed public D and an isolated temporary profile.
// This list demonstrates comparison only. It cannot establish actual approval.
import { chromium } from '@playwright/test'
import { randomBytes } from 'node:crypto'
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync } from 'node:fs'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'
import { fixtures } from '../network/public.ts'
import { verify, verifySignature, format } from '../core/index.ts'
import { completeRoute } from '../app/route.ts'

const start = new Date().toISOString()
const origin = 'http://127.0.0.1:43156'
const example = JSON.parse(readFileSync('fixtures/D.nym.json', 'utf8'))
const payment = verify(example, fixtures.D, 'live')
await verifySignature(example)
const label = 'D' + randomBytes(5).toString('hex')
const csv = [
  'reference,recipient,amount',
  ...payment.payouts.toReversed().map((p, i) => [label + i, p.recipient, format(p.amount)].join(',')),
].join('\n')
mkdirSync('test-results', { recursive: true })
const profile = mkdtempSync(resolve('test-results', 'd-'))
const tries: { ms: number; pass: number; result: string }[] = []
const checks: unknown[] = []
let review = '',
  posts = 0,
  invalid = 0,
  external = 0,
  errors = 0,
  reopened = false,
  saved = false,
  reuseHeld = false,
  passed = false
try {
  for (const pass of [1, 2]) {
    const context = await chromium.launchPersistentContext(profile, {
      channel: process.platform === 'win32' ? 'chrome' : undefined,
      headless: true,
      viewport: { width: 1280, height: 900 },
    })
    try {
      const page = context.pages()[0]
      page.on('pageerror', () => errors++)
      page.on('request', (r) => {
        if (new URL(r.url()).origin !== origin) external++
        if (r.method() === 'POST') {
          posts++
          if (r.url() !== origin + '/verify' || r.postData() !== JSON.stringify({ hash: fixtures.D }))
            invalid++
        }
      })
      const button = (name: string | RegExp) => page.getByRole('button', { name, exact: true })
      const heading = (name: string) => page.getByRole('heading', { name, exact: true })
      await page.goto(origin)
      await button('Start local review').waitFor()
      await button('Start local review').click()
      if (pass === 2) {
        await button('Local history').click()
        await heading('Payment reviews').waitFor()
        assert.equal(await heading('Practice · Example A').count(), 0)
        await page.locator('button.record').click()
        await heading('Saved review').waitFor()
        assert.equal(await page.locator('.eyebrow').innerText(), review)
        reopened = true
        await button('New review').click()
      }
      await page.locator('#hash').fill(fixtures.D)
      await page
        .locator('input[type=file]')
        .setInputFiles({ name: 'illustration.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) })
      await page.locator('.list-summary').waitFor()
      assert.equal(posts, tries.length)
      for (let retry = 0; retry < 3; retry++) {
        const at = performance.now()
        await button(/Verify through Nym|Retry through Nym/).click()
        const verdict = page.getByRole('heading', {
          name: /Finalized and reconciled|Unconfirmed|Hold for review|Unsupported/,
        })
        await verdict.waitFor({ timeout: 345000 })
        const result = await verdict.innerText()
        tries.push({ pass, ms: Math.round(performance.now() - at), result })
        console.log(pass, result)
        assert.equal(posts, tries.length)
        if (result === 'Unconfirmed') {
          assert.equal(await button('Complete review').count(), 0)
          if (retry === 2) throw Error('Public D unavailable')
          continue
        }
        assert.equal(result, pass === 1 ? 'Finalized and reconciled' : 'Hold for review')
        const status = await page.getByRole('status').innerText()
        assert.ok(/Proposal unverified/.test(status))
        assert.equal(await page.locator('tr.exception').count(), 0)
        if (pass === 2) {
          assert.ok(/already belong/.test(status))
          assert.equal(await button('Complete review').count(), 0)
          reuseHeld = true
        }
        await button('View evidence').click()
        const waiting = page.waitForEvent('download')
        await button('Download evidence').click()
        const file = await waiting
        const raw = readFileSync(await file.path(), 'utf8')
        assert.ok(!raw.includes(label))
        const { evidence, route } = JSON.parse(raw)
        assert.ok(completeRoute(route))
        const fresh = verify(evidence, fixtures.D, 'live')
        await verifySignature(evidence)
        assert.equal(fresh.total, payment.total)
        assert.deepEqual(fresh.payouts, payment.payouts)
        checks.push({
          pass,
          inclusion: fresh.blockNumber,
          finalized: fresh.finalizedNumber,
          total: format(fresh.total),
          count: fresh.payouts.length,
          route,
        })
        await file.delete()
        await button('Close panel').click()
        if (pass === 1) {
          await button('Complete review').click()
          await heading('Saved review').waitFor()
          review = await page.locator('.eyebrow').innerText()
          saved = true
        }
        break
      }
    } finally {
      await context.close()
    }
  }
  assert.ok(saved && reopened && reuseHeld && checks.length === 2)
  assert.equal(invalid + errors + external, 0)
  passed = true
} finally {
  const report = {
    start,
    finished: new Date().toISOString(),
    command: 'node scripts/live-independent.ts',
    fixture: 'D',
    node: process.version,
    input:
      'Reversed synthetic list derived locally from public D. No proposal. Temporary ordinary payment ledger in a separate browser profile.',
    saved,
    reopened,
    reuseHeld,
    tries,
    checks,
    posts,
    invalid,
    errors,
    external,
    passed,
  }
  mkdirSync('reports', { recursive: true })
  writeFileSync('reports/independent.ndjson', JSON.stringify(report) + '\n', { flag: 'a' })
}
