import { readFile } from 'node:fs/promises'
import { compare, format, parseCSV, ReviewError, verify, verifySignature } from '../core/index.ts'

try {
  const [path, csv] = process.argv.slice(2)
  const input = JSON.parse(await readFile(path ?? 'fixtures/A.json', 'utf8'))
  const evidence = input?.evidence ?? input
  const payment = verify(evidence, evidence?.txData?.hash, evidence?.mode)
  await verifySignature(evidence)
  console.log('Recorded evidence · offline replay only · no fresh finality or network claim')
  console.log('Transaction', payment.hash, 'at BSC block', payment.blockNumber)
  console.log('Recovered payer', payment.from, '· nonce', payment.nonce)
  console.log(
    'Funded',
    format(payment.funded),
    '· paid',
    format(payment.total),
    '· difference',
    format(payment.funded - payment.total),
  )
  console.log('Approval indexes excluded', payment.approvalIndexes.join(', ') || 'none')
  for (const item of payment.payouts) console.log('Log', item.logIndex, item.recipient, format(item.amount))
  if (csv || !path) {
    const rows = compare(
      parseCSV(await readFile(csv ?? 'public/examples/approved.csv', 'utf8')),
      payment.payouts,
    )
    console.log('Local comparison only · no event claimed')
    for (const [index, row] of rows.entries()) console.log('Approval line', index + 2, row.outcome)
    if (rows.some((row) => row.outcome !== 'match'))
      throw new ReviewError('Hold for review', 'The expected payment and the transfers differ.')
  }
} catch (e) {
  if (e instanceof ReviewError) console.error(e.status, '·', e.message)
  else console.error('Unconfirmed · check the local JSON and CSV files.')
  process.exitCode = 1
}
