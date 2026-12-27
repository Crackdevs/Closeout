// Offline inspection of the shipped evidence. This cannot attest a new tunnel.
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { parseArgs } from 'node:util'
import assert from 'node:assert/strict'
import { verify, verifySignature, format } from '../core/index.ts'
import { completeRoute } from '../app/route.ts'
import { fixtures } from '../network/public.ts'

const read = (file: string) => readFileSync(file, 'utf8')
const sha = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')
// Select a matched pair of reports from another run without overwriting the archive.
const { values, positionals } = parseArgs({
  options: { reports: { type: 'string', default: 'reports' } },
  allowPositionals: true,
})
assert.ok(positionals.length <= 1, 'Usage: node scripts/check-release.ts [--reports DIR] [prompt.txt]')
const data = JSON.parse(read(join(values.reports, 'acceptance.json')))
const browser = JSON.parse(read(join(values.reports, 'live-acceptance.json')))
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
// The two-OS observations are immutable. Check the later published UI against
// its own manifest and pin the original evidence and verification code as well.
const currentPath = join(values.reports, 'public-build.json')
if (existsSync(currentPath)) {
  const current = JSON.parse(read(currentPath))
  assert.equal(current.acceptanceSha256, sha(join(values.reports, 'acceptance.json')))
  assert.deepEqual(data.build, browser.build)
  for (const [file, digest] of Object.entries(data.source)) {
    if (/^(agent|core|network)\/[\w-]+\.ts$/.test(file)) assert.equal(sha(file), digest, file)
  }
  const files = readdirSync('dist', { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).replaceAll('\\', '/').slice('dist/'.length))
  assert.deepEqual(Object.keys(current.files).sort(), files.sort())
  for (const file of files) assert.equal(sha(join('dist', file)), current.files[file], file)
  assert.equal(sha('release/Closeout.html'), current.standaloneSha256)
} else {
  for (const [file, digest] of Object.entries(browser.build)) {
    assert.match(file, /^(index\.html|assets\/[\w-]+\.(js|css))$/)
    assert.equal(sha('dist/' + file), digest, 'Build mismatch for ' + file)
  }
  assert.equal(sha('release/Closeout.html'), data.standaloneSha256)
}
const archive = read('fixtures/A.json').trim()
if (positionals[0]) {
  const prompt = read(positionals[0]).replaceAll('\r\n', '\n')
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
// A release with two environments must tie both browser observations to
// the distributed assets. A separate VM can share the host network.
if (data.schemaVersion === 2) {
  const other = data.comparison.windowsBrowser
  assert.equal(data.benchmark.environment.platform, 'linux')
  assert.equal(data.comparison.windowsBenchmark.environment.platform, 'win32')
  assert.equal(data.validation.platform, 'linux')
  assert.equal(data.validation.release, data.benchmark.environment.release)
  assert.equal(data.validation.node, browser.node)
  assert.ok(other.passed && other.completed && other.reopened && other.canceled && other.reuseHeld)
  assert.deepEqual(other.build, browser.build)
  assert.equal(other.unexpected + other.external + other.errors, 0)
  assert.equal(other.posts, other.launches)
  assert.equal(other.posts, other.tries.length)
  assert.equal(other.measured.pending, true)
  assert.equal(other.downloads.length, 4)
  for (const { route } of other.downloads) assert.ok(completeRoute(route))
  for (const sample of [data.benchmark, data.comparison.windowsBenchmark]) {
    assert.equal(sample.complete, true)
    assert.equal(sample.sessions.length, 10)
    assert.equal(new Set(sample.sessions.map((r: { index: number }) => r.index)).size, 10)
    assert.equal(sample.publicTransaction, fixtures.A)
    assert.ok(sample.direct.validEcho)
    assert.equal(sample.faults.startup.outcome, 'timeout')
    assert.equal(sample.faults.timeout.outcome, 'timeout')
    for (const s of sample.sessions) {
      const o = s.stats
      assert.equal(o.blocked + o.protectedTCP + o.protectedHTTP + o.protectedDNS + o.otherTCP + o.udp, 0)
      if (s.setup === 'ready') {
        assert.equal(o.state, 'shutdown')
        assert.equal(s.postShutdown, 'Nym route closed')
        assert.ok(o.threads === 1 && o.topologyTCP > 0 && o.gatewayTCP > 0)
      }
      if (s.echo === 'valid') assert.ok(s.differs && s.listedExit)
    }
  }
  assert.ok(data.controls.server.requests >= 2 && data.controls.server.connections === 1)
  assert.equal(data.controls.worker.refusals, 3)
  assert.ok(data.isolation.passed)
  assert.ok(data.job.some((r: { ok: boolean }) => r.ok))
  assert.ok(
    data.osObserver.some(
      (r: { status: number; ports: Record<string, number> }) =>
        r.status === 0 && r.ports['443'] > 0 && r.ports['9001'] > 0,
    ),
  )
  assert.ok(
    data.validation.checks.some(
      (r: { command: string; status: number; passed: number }) =>
        r.command.startsWith('npm test') && r.status === 0 && r.passed > 0,
    ),
  )
  assert.ok(
    data.validation.checks.some(
      (r: { command: string; status: number; passed: number }) =>
        r.command.startsWith('npm run e2e') && r.status === 0 && r.passed > 0,
    ),
  )
}
console.log('Release files and recorded evidence agree. Offline check only.')
