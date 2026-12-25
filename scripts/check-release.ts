// Offline inspection of the shipped evidence. This cannot attest a new tunnel.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { verify, verifySignature, format } from '../core/index.ts'
import { completeRoute } from '../app/route.ts'
import { fixtures } from '../network/public.ts'

const read = (file: string) => readFileSync(file, 'utf8')
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')
const data = JSON.parse(read('reports/acceptance.json'))
const browser = JSON.parse(read('reports/live-acceptance.json'))
const independent = data.independent.at(-1)
assert.equal(independent.fixture, 'D')
assert.ok(independent.passed && independent.saved && independent.reopened && independent.reuseHeld)
assert.equal(independent.errors + independent.invalid + independent.external, 0)
assert.equal(independent.posts, independent.tries.length)
assert.equal(independent.checks.length, 2)
for (const item of independent.checks) {
  assert.ok(completeRoute(item.route))
  assert.equal(Number(item.inclusion), data.fixtures.D.inclusion)
  assert.equal(item.total, '461.574883449883449884')
}
assert.equal(sha('package-lock.json'), data.lockSha256)
assert.deepEqual(data.browser, browser)
assert.equal(browser.passed, true)
assert.ok(
  browser.completed && browser.proposalLinked && browser.reopened && browser.reuseHeld && browser.canceled,
)
assert.equal(browser.posts, browser.launches)
assert.equal(browser.posts, browser.tries.length)
assert.equal(browser.errors + browser.unexpected + browser.external, 0)
assert.equal(browser.measured.pending, true)
assert.ok(browser.measured.atDispatch.dispatches > 0)
assert.equal(browser.measured.atDispatch.protectedTCP + browser.measured.job.protectedTCP, 0)
assert.deepEqual(
  browser.downloads.map((d: { exceptions: number }) => d.exceptions),
  [1, 2, 0, 0],
)
for (const { route } of browser.downloads) assert.ok(completeRoute(route))
for (const [file, digest] of Object.entries(browser.build)) {
  assert.match(file, /^(index\.html|assets\/[\w-]+\.(js|css))$/)
  assert.equal(sha('dist/' + file), digest, 'Build mismatch for ' + file)
}
assert.equal(sha('release/Closeout.html'), data.standaloneSha256)
const archive = read('fixtures/A.json').trim()
if (process.argv[2]) {
  const prompt = read(process.argv[2]).replaceAll('\r\n', '\n')
  const body = prompt.split('BEGIN_CLOSEOUT_FIXTURE_JSON')[1]?.split('END_CLOSEOUT_FIXTURE_JSON')[0]
  assert.ok(body && body.trim() === archive.replaceAll('\r\n', '\n'), 'Unexpected archive in the prompt')
}
assert.equal(createHash('sha256').update(archive.replaceAll('\r\n', '\n')).digest('hex'), data.archiveSha256)
const original = JSON.parse(archive)
verify(original, fixtures.A, original.mode)
await verifySignature(original)
for (const [id, hash] of Object.entries(fixtures)) {
  const file = 'fixtures/' + id + '.nym.json'
  assert.equal(sha(file), data.fixtures[id].sha256)
  const evidence = JSON.parse(read(file))
  const payment = verify(evidence, hash, 'live')
  await verifySignature(evidence)
  const proof = data.retrieval.findLast((r: { id: string }) => r.id === id)
  assert.equal(proof.verified, true)
  assert.equal(proof.stats.state, 'shutdown')
  assert.equal(proof.stats.dispatches, proof.calls.length)
  assert.equal(proof.stats.protectedTCP + proof.stats.protectedHTTP + proof.stats.protectedDNS, 0)
  console.log(id, payment.blockNumber, payment.payouts.length, format(payment.total))
}
assert.equal(data.benchmark.complete, true)
assert.equal(data.benchmark.sessions.length, 10)
const pair = data.isolation.attempts.at(-1).pair
assert.ok(pair.sameRequests && pair.decisionsDiffer && pair.equalTotal && pair.workerDigestsMatch)
assert.equal(pair.canaryHits, 0)
for (const row of data.benchmark.mixnet) {
  const samples = data.benchmark.sessions.flatMap((s: { samples: { flow: string; round: string }[] }) =>
    s.samples.filter((v) => v.flow === row.flow && v.round === row.round),
  )
  const ms = samples
    .filter((s: { outcome: string }) => s.outcome === 'ok')
    .map((s: { ms: number }) => s.ms)
    .sort((a: number, b: number) => a - b)
  assert.equal(ms.length, row.success)
  assert.equal(samples.length - ms.length, row.failed)
  if (ms.length) assert.equal((ms[(ms.length - 1) >> 1] + ms[ms.length >> 1]) / 2, row.medianMs)
}
console.log('Release files and recorded evidence agree. Offline check only.')
