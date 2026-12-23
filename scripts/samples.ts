import { mkdir, writeFile } from 'node:fs/promises'
import { format, parseCSV, proposal, verify, verifySignature } from '../core/index.ts'
import fixture from '../fixtures/A.json' with { type: 'json' }

const folder = new URL('../public/examples/', import.meta.url)
const payment = verify(fixture, fixture.txData.hash, 'archived')
await verifySignature(fixture)
const { chainId, from, to, nonce, value, input: data } = fixture.txData
const envelope = `${JSON.stringify({ chainId, from, to, nonce, value, data }, null, 2)}\n`
if (proposal(envelope, from).binding !== payment.binding) throw Error('Proposal reconstruction failed')
const original = payment.payouts.map(({ recipient, amount }, i) => [
  `P${String(i + 1).padStart(3, '0')}`,
  recipient,
  format(amount),
])
const changed = structuredClone(original)
changed[1][1] = '0xd0ef2d3dc491cc143e72a4195fef5bec30a58e67'
const swapped = structuredClone(original)
swapped[0][2] = original[1][2]
swapped[1][2] = original[0][2]
const invalid = structuredClone(original)
invalid[2][2] = '1.9e2'
await mkdir(folder, { recursive: true })
for (const [key, rows] of Object.entries({ approved: original, changed, swapped, invalid })) {
  const csv = `reference,recipient,amount\n${rows.map((row) => row.join(',')).join('\n')}\n`
  if (key !== 'invalid') parseCSV(csv)
  await writeFile(new URL(`${key}.csv`, folder), csv)
}
await writeFile(new URL('proposal.json', folder), envelope)
console.log('Created four illustrative CSVs and a reconstructed proposal from recorded A.')
