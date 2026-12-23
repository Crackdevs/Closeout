import Papa from 'papaparse'
import { formatUnits } from 'viem'
import { checkSize, COUNT, MAX, requireThat, wallet, type Approved, type Pair, type Row } from './common.ts'

export function format(amount: bigint): string {
  return formatUnits(amount, 18)
}

export function parseCSV(text: string): Approved[] {
  checkSize(text, 'CSV')
  // One optional final line terminator. Blank records elsewhere are errors.
  const source = text.replace(/\r\n/g, '\n').replace(/\n$/, '')
  // Check raw text before parsing. Papa permits whitespace between a closing
  // quote and delimiter, where an invisible character could otherwise vanish.
  const hidden = source.search(/[^!-~\n]/)
  if (hidden >= 0) {
    const row = source.slice(0, hidden).split('\n').length
    requireThat(
      false,
      `Row ${row} contains spaces, hidden or non-ASCII characters. Use UTF-8 without BOM and LF or CRLF lines.`,
    )
  }
  const { data, errors } = Papa.parse<string[]>(source, {
    delimiter: ',',
    newline: '\n',
    skipEmptyLines: false,
  })
  const issue = errors[0]
  if (issue) requireThat(false, `Row ${(issue.row ?? 0) + 1} has invalid CSV quoting. Check double quotes.`)
  requireThat(
    JSON.stringify(data.shift()) === '["reference","recipient","amount"]',
    'Row 1 must read reference,recipient,amount in that order.',
  )
  requireThat(data.length > 0 && data.length <= COUNT, 'Use between 1 and 500 approval rows.')
  const refs = new Set<string>()
  const recipients = new Set<string>()
  let total = 0n
  return data.map((fields, i) => {
    const row = `Row ${i + 2} `
    requireThat(fields.length === 3, `${row}must have three fields. Remove blank lines and extra commas.`)
    const [reference, destination, raw] = fields as [string, string, string]
    requireThat(
      /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(reference),
      `${row}needs an alphanumeric reference of 1–64 characters. Dots, hyphens and underscores are allowed after the first character.`,
    )
    requireThat(!refs.has(reference.toUpperCase()), `${row}repeats a reference. Use a unique reference.`)
    refs.add(reference.toUpperCase())
    const recipient = wallet(destination, `${row}recipient`)
    requireThat(
      !recipients.has(recipient),
      `${row}repeats a recipient. Request a single approved line per wallet.`,
    )
    recipients.add(recipient)
    requireThat(
      /^(?:0|[1-9]\d{0,59})(?:\.\d{1,18})?$/.test(raw),
      `${row}needs a positive decimal with up to 18 fractional digits. Remove signs, spaces, exponents and leading zeros.`,
    )
    const [whole, fraction = ''] = raw.split('.')
    const amount = BigInt(whole + fraction.padEnd(18, '0'))
    total += amount
    requireThat(
      amount > 0n && total <= MAX,
      `${row}must be positive and keep the total within uint256 base units.`,
    )
    return { reference, recipient, amount }
  })
}

// Keep exact wallet matches first. Pair one missing and one unexpected wallet
// for presentation only. Many-to-many discrepancies have no implied assignment.
export function compare(approved: Approved[], payouts: (Pair & { logIndex?: number })[]): Row[] {
  const byWallet = new Map(payouts.map((p) => [p.recipient, p]))
  const known = new Set(approved.map((a) => a.recipient))
  requireThat(
    byWallet.size === payouts.length && known.size === approved.length,
    'Each wallet must occur only once per list.',
  )
  const extra = payouts.filter((p) => !known.has(p.recipient))
  const substitution = extra.length === 1 && approved.length === payouts.length ? extra.pop() : undefined
  const rows: Row[] = approved.map(({ reference, recipient: expected, amount: expectedAmount }) => {
    const found = byWallet.get(expected) ?? substitution
    const base = { reference, expected, expectedAmount }
    if (!found) return { ...base, outcome: 'missing' }
    const { recipient: actual, amount: actualAmount, logIndex } = found
    return {
      ...base,
      actual,
      actualAmount,
      ...(logIndex === undefined ? {} : { logIndex }),
      outcome: expected !== actual ? 'wallet' : expectedAmount === actualAmount ? 'match' : 'amount',
    }
  })
  for (const { recipient: actual, amount: actualAmount, logIndex } of extra) {
    rows.push({
      reference: '',
      actual,
      actualAmount,
      ...(logIndex === undefined ? {} : { logIndex }),
      outcome: 'unexpected',
    })
  }
  return rows
}

export function exportCSV(rows: Row[]): string {
  return Papa.unparse(
    {
      fields: [
        'reference',
        'expected_wallet',
        'actual_wallet',
        'expected_tokens',
        'actual_tokens',
        'log_index',
        'outcome',
      ],
      data: rows.map((r) => [
        r.reference,
        r.expected ?? '',
        r.actual ?? '',
        r.expectedAmount === undefined ? '' : format(r.expectedAmount),
        r.actualAmount === undefined ? '' : format(r.actualAmount),
        r.logIndex?.toString() ?? '',
        r.outcome,
      ]),
    },
    { escapeFormulae: /^\s*[=+@-]|^[\t\r\n]/, quotes: true },
  )
}
