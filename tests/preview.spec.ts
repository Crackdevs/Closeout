import { expect, test } from '@playwright/test'
import { readFileSync } from 'node:fs'

const approved = readFileSync('public/examples/approved.csv', 'utf8').replaceAll('\r\n', '\n')

test('example approval preview toggles locally without interrupting direct edits', async ({ page }) => {
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
  await click('Start local review')
  const csv = page.locator('#csv')
  const table = page.getByRole('table', { name: 'Approved recipients' })
  await click('Load example A')
  await expect(table.locator('tbody tr')).toHaveCount(4)
  await expect(table.getByRole('row', { name: /P001/ })).toContainText('120.00')
  await expect(csv).toBeHidden()
  await expect(csv).toHaveValue(approved)
  await click('Edit CSV')
  await expect(csv).toBeFocused()
  await csv.fill(approved.replace('120\n', '120.000000000000000001\n'))
  await expect(csv).toBeVisible()
  await expect(table).toHaveCount(0)
  await click('Preview')
  await expect(table).toContainText('120.000000000000000001')
  await expect(page.locator('.list-summary')).toContainText('380.000000000000000001 USDT')
  await click('Edit CSV')
  await click('Load example A')
  await expect(table).toBeVisible()
  await expect(page.locator('.list-summary')).toContainText('380.00 USDT')
})

test('a large uploaded approval ledger stays within the mobile screen and invalid files stay editable', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Start local review' }).click()
  const upload = page.locator('input[accept=".csv"]')
  const lines = Array.from({ length: 500 }, (_, i) =>
    [
      i === 0 ? 'R'.repeat(64) : 'P' + (i + 1),
      '0x' + (i + 1).toString(16).padStart(40, '0'),
      '0.000000000000000001',
    ].join(','),
  )
  await upload.setInputFiles({
    name: 'approvals.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(['reference,recipient,amount', ...lines].join('\n')),
  })
  const table = page.getByRole('table', { name: 'Approved recipients' })
  await expect(table.locator('tbody tr')).toHaveCount(500)
  await expect(page.locator('.list-summary')).toContainText('500 recipients')
  await expect(page.locator('.list-summary')).toContainText('0.0000000000000005 USDT')
  await table.locator('tbody tr').last().scrollIntoViewIfNeeded()
  await expect(table.locator('tbody tr').last()).toContainText('P500')
  expect(
    await page
      .locator('.approval-preview')
      .evaluate((el) => el.scrollHeight > el.clientHeight && el.scrollWidth <= el.clientWidth),
  ).toBe(true)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await upload.setInputFiles('public/examples/invalid.csv')
  await expect(page.locator('#csv')).toBeEditable()
  await expect(page.locator('#csv')).toBeVisible()
  await expect(table).toHaveCount(0)
  await expect(page.locator('.list-summary')).toHaveCount(0)
})
