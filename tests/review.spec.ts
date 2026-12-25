import { replayRoute } from './replay.ts'
import { expect, test, type Page, type BrowserContext } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'
import { readFileSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import Papa from 'papaparse'
import captured from '../fixtures/A.nym.json' with { type: 'json' }
import matching from '../fixtures/A.json' with { type: 'json' }

const host = 'http://127.0.0.1:43157'
const btn = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
const heading = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const file = (name: string) => readFileSync('public/examples/' + name, 'utf8')
async function local(page: Page) {
  await page.goto('/')
  await btn(page, 'Start local review').click()
  await btn(page, 'Load example A').click()
}
async function stub(context: BrowserContext) {
  // Isolated browser fixtures. Refreshing the *test clock field* only exercises UI/IDB.
  // No synthetic sample is exported or added to routing measurements.
  const posts: string[] = []
  await context.route('**/verify', async (route) => {
    const req = route.request()
    const body = req.postData() ?? ''
    posts.push(body)
    expect(JSON.parse(body)).toEqual({ hash: matching.txData.hash })
    const evidence = structuredClone(captured)
    evidence.finalizedHead.timestamp = '0x' + Math.floor(Date.now() / 1000).toString(16)
    const result = {
      evidence,
      route: replayRoute(),
    }
    await route.fulfill({
      status: 200,
      contentType: 'application/x-ndjson',
      body: JSON.stringify(result) + '\n',
    })
  })
  return posts
}
for (const width of [1440, 1280, 1024, 768, 390, 360, 640, 320]) {
  test('recorded layout, keyboard and address details at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 850 })
    await page.emulateMedia({ reducedMotion: 'reduce' })
    const loads: string[] = []
    page.on('request', (r) => loads.push(r.url()))
    await page.goto(host)
    await page.evaluate(() => document.fonts.ready)
    await expect(heading(page, 'Finalized and reconciled')).toBeVisible()
    expect(loads.every((url) => url.startsWith(host + '/'))).toBeTruthy()
    loads.length = 0
    await expect(
      page.getByText('The payment succeeded. Did the right people get paid?', { exact: true }),
    ).toBeVisible()
    const funding = page.locator('.funding b')
    const totals = ['380.00 USDT', '380.00 USDT', '0.00 USDT']
    await expect(funding).toHaveText(totals)
    const change = btn(page, 'Change one recipient')
    await change.focus()
    await page.keyboard.press('Enter')
    await expect(heading(page, 'Hold for review')).toBeVisible()
    await expect(page.locator('tr.exception')).toHaveCount(1)
    await expect(funding).toHaveText(totals)
    const row = btn(page, /Inspect P002/)
    await row.focus()
    await expect(row).toBeFocused()
    expect(await row.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid')
    await page.keyboard.press('Enter')
    await expect(page.getByRole('dialog')).toContainText('4, 25')
    expect(await page.locator('mark').count()).toBe(4)
    expect(await page.locator('dialog').evaluate((d) => d.scrollWidth <= d.clientWidth)).toBeTruthy()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await btn(page, 'Restore list').click()
    await btn(page, 'Swap two amounts').click()
    await expect(page.locator('tr.exception')).toHaveCount(2)
    await expect(funding).toHaveText(totals)
    await expect(page.locator('tfoot')).toContainText('380.00')
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy()
    expect(
      await page
        .locator('button:visible')
        .evaluateAll((list) =>
          list.filter((el) => el.getBoundingClientRect().height < 44).map((el) => el.textContent),
        ),
    ).toEqual([])
    await btn(page, 'View evidence').click()
    await expect(page.getByRole('dialog')).toContainText('Approval')
    await page.keyboard.press('Escape')
    expect(loads).toEqual([])
  })
}
for (const width of [1280, 360]) {
  test('recipient filters, full wallet search and unfiltered export at ' + width, async ({ page }) => {
    await page.setViewportSize({ width, height: 820 })
    await page.goto(host)
    const search = page.getByRole('searchbox')
    const recipients = btn(page, /^Inspect P00[1-4]/)
    await expect(search).toBeVisible()
    await btn(page, 'Change one recipient').click()
    await expect(recipients).toHaveCount(4)
    await btn(page, /^Exceptions/).click()
    await expect(recipients).toHaveCount(1)
    await expect(btn(page, /^Inspect P002/)).toBeVisible()
    await search.fill('P001')
    await expect(recipients).toHaveCount(0)
    await expect(page.getByText('No recipients found')).toBeVisible()
    await btn(page, 'Clear filters').click()
    await expect(search).toHaveValue('')
    await expect(recipients).toHaveCount(4)

    const approved = Papa.parse<{ reference: string; recipient: string }>(file('approved.csv'), {
      header: true,
      skipEmptyLines: true,
    }).data
    const wallet = approved.find((entry) => entry.reference === 'P001')?.recipient
    if (!wallet) throw Error('P001 is missing from the bundled example')
    for (const query of [wallet.toUpperCase(), wallet.slice(10, 28).toUpperCase()]) {
      await search.fill(query)
      await expect(recipients).toHaveCount(1)
      await expect(btn(page, /^Inspect P001/)).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
    }
    const download = page.waitForEvent('download')
    await btn(page, 'Export CSV').click()
    const csv = readFileSync(await (await download).path(), 'utf8')
    const exported = Papa.parse<{ reference: string; expected_wallet: string; outcome: string }>(csv, {
      header: true,
      skipEmptyLines: true,
    })
    expect(exported.errors).toEqual([])
    expect(exported.data.map((row) => row.reference).sort()).toEqual(['P001', 'P002', 'P003', 'P004'])
    expect(exported.data.find((row) => row.reference === 'P004')?.expected_wallet).toBe(
      approved.find((entry) => entry.reference === 'P004')?.recipient,
    )
    expect(exported.data.find((row) => row.reference === 'P002')?.outcome).toBe('wallet')
  })
}
test('mobile navigation opens and dismisses the Nym report without overflow', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 })
  await page.goto(host)
  await btn(page, 'Open navigation').click()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
  await btn(page, 'Nym routing report').click()
  const report = page.getByRole('dialog', { name: 'Nym routing report' })
  await expect(report).toBeVisible()
  await expect(report.getByRole('button', { name: 'Download report JSON' })).toBeVisible()
  expect(await report.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
  await page.keyboard.press('Escape')
  await expect(report).toBeHidden()
  await expect(btn(page, 'Open navigation')).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true)
})
test('single HTML works offline, including evidence, report and guide', async ({ browser }) => {
  const context = await browser.newContext({ offline: true })
  const page = await context.newPage()
  const loads: string[] = []
  page.on('request', (r) => loads.push(r.url()))
  await page.goto(pathToFileURL('release/Closeout.html').href)
  await btn(page, 'Change one recipient').click({ timeout: 5000 })
  await expect(page.getByRole('status')).toContainText('missing')
  await btn(page, 'Nym routing report').click()
  const downloading = page.waitForEvent('download')
  await btn(page, 'Download report JSON').click()
  const report = JSON.parse(readFileSync(await (await downloading).path(), 'utf8'))
  expect(report.benchmark.complete).toBe(true)
  await page.keyboard.press('Escape')
  await btn(page, 'How to run live').click()
  await expect(page.getByRole('dialog')).toContainText('npm start')
  await page.keyboard.press('Escape')
  await btn(page, 'View evidence').click()
  const ev = page.waitForEvent('download')
  await btn(page, 'Download evidence').click()
  expect(JSON.parse(readFileSync(await (await ev).path(), 'utf8'))).toEqual(matching)
  expect(loads.length).toBe(1)
  await context.close()
})
test('WCAG A/AA automated checks on recorded, exception, drawer and local views', async ({ page }) => {
  const check = async () => {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze()
    expect(
      r.violations.map((v) => [v.id, v.nodes.slice(0, 3).map((n) => [n.target, n.failureSummary])]),
    ).toEqual([])
  }
  await page.goto('/')
  await check()
  await btn(page, 'Swap two amounts').click()
  await check()
  await btn(page, /Inspect P002/).click()
  await check()
  await page.keyboard.press('Escape')
  await btn(page, 'Start local review').click()
  await check()
})
test('pre-sign remains local, malformed input clears result, edited nonce held', async ({
  page,
  context,
}) => {
  const posts = await stub(context)
  await local(page)
  await btn(page, 'Before signing').click()
  await btn(page, 'Load example A').click()
  await btn(page, 'Compare locally').click()
  await expect(heading(page, 'Matches proposal')).toBeVisible()
  await page.locator('#json').fill('bad')
  await expect(heading(page, 'Matches proposal')).toHaveCount(0)
  await btn(page, 'Compare locally').click()
  await expect(heading(page, 'Hold for review')).toBeVisible()
  await btn(page, 'Load example A').click()
  await page.locator('#json').fill(file('proposal.json').replace('0x3ce', '0x3cf'))
  await btn(page, 'Compare locally').click()
  await btn(page, 'Save for payment review').click()
  await expect(page.getByText(/Proposal linked/)).toBeVisible()
  expect(posts).toHaveLength(0)
  await btn(page, 'Load example A').click()
  await btn(page, 'Verify through Nym').click()
  await expect(page.getByRole('status')).toContainText('differs')
  await expect(btn(page, 'Complete review')).toHaveCount(0)
  expect(posts).toHaveLength(1)
})
test('CSV validation, exact one-unit difference, public export excludes private inputs', async ({
  page,
  context,
}) => {
  const posts = await stub(context)
  await local(page)
  await page.locator('input[type=file]').setInputFiles('public/examples/invalid.csv')
  await expect(page.locator('#csv')).toHaveValue(/1.9e2/)
  await btn(page, 'Verify through Nym').click()
  await expect(page.getByRole('status')).toContainText('Row 4')
  expect(posts).toHaveLength(0)
  await page
    .locator('#csv')
    .fill(
      file('approved.csv').replace('P001', 'PrivateTestOnly').replace('120\n', '120.000000000000000001\n'),
    )
  await btn(page, 'Verify through Nym').click()
  await expect(heading(page, 'Hold for review')).toBeVisible()
  await expect(page.locator('tr.exception')).toContainText('120.000000000000000001')
  await btn(page, 'View evidence').click()
  const download = page.waitForEvent('download')
  await btn(page, 'Download evidence').click()
  const text = readFileSync(await (await download).path(), 'utf8')
  expect(text).not.toContain('PrivateTestOnly')
  expect(Object.keys(JSON.parse(text))).toEqual(['evidence', 'route'])
  await page.keyboard.press('Escape')
  await btn(page, 'Edit inputs').click()
  await btn(page, 'Edit CSV').click()
  await page.locator('#csv').fill(file('approved.csv'))
  await btn(page, 'Verify through Nym').click()
  await expect(heading(page, 'Finalized and reconciled')).toBeVisible()
  expect(posts[0]).toEqual(posts[1])
})
test('simultaneous tabs, only one claim, original reopens, new review held', async ({ page, context }) => {
  await stub(context)
  const second = await context.newPage()
  await Promise.all(
    [page, second].map(async (tab) => {
      await local(tab)
      await btn(tab, 'Verify through Nym').click()
      await expect(btn(tab, 'Complete review')).toBeVisible()
    }),
  )
  await Promise.all([page, second].map((tab) => btn(tab, 'Complete review').click()))
  await expect
    .poll(async () =>
      Promise.all([page, second].map((tab) => tab.locator('h1').innerText())).then((x) => x.sort()),
    )
    .toEqual(['Review a payment', 'Saved review'])
  const loser = (await heading(page, 'Saved review').count()) ? second : page
  await expect(heading(loser, 'Hold for review')).toBeVisible()
  await local(page)
  await btn(page, 'Verify through Nym').click()
  await expect(page.getByRole('status')).toContainText('already belong')
  await page.reload()
  await btn(page, 'Start local review').click()
  await btn(page, 'Local history').click()
  await expect(page.locator('button.record')).toHaveCount(1)
  await page.locator('button.record').click()
  await expect(heading(page, 'Saved review')).toBeVisible()
  await page.reload()
  await expect(page.getByText('4 of 4 matched')).toBeVisible()
})
test('unavailable storage prevents a live success', async ({ page, context }) => {
  await stub(context)
  await page.addInitScript(() =>
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw Error('disabled')
      },
    }),
  )
  await local(page)
  await btn(page, 'Verify through Nym').click()
  await expect(heading(page, 'Unconfirmed')).toBeVisible()
  await expect(btn(page, 'Complete review')).toHaveCount(0)
})
test('cancel and route loss yield Unconfirmed, no stale result or direct browser fallback', async ({
  page,
}) => {
  let sent = 0
  const external: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:43156/')) external.push(r.url())
  })
  await page.route('**/verify', async (route) => {
    if (++sent === 1) await new Promise((r) => setTimeout(r, 800))
    await route.abort('failed')
  })
  await local(page)
  await btn(page, 'Verify through Nym').click()
  await expect(page.getByText('Connecting to Nym')).toBeVisible()
  await btn(page, 'Cancel').click()
  await expect(heading(page, 'Unconfirmed')).toBeVisible()
  await btn(page, 'Retry through Nym').click()
  await expect(page.getByRole('status')).toContainText('interrupted')
  await expect(btn(page, 'Complete review')).toHaveCount(0)
  expect(external).toEqual([])
  expect(sent).toBe(2)
})

test('recipient controls follow the selected exceptions only', async ({ page }) => {
  await page.goto(host)
  await btn(page, 'Swap two amounts').click()
  await btn(page, /^Exceptions/).click()
  await btn(page, /Inspect P001/).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('Recipient 1 of 2')
  await expect(btn(page, 'Previous recipient')).toBeDisabled()
  await btn(page, 'Next recipient').click()
  await expect(dialog).toContainText('Recipient P002')
  await expect(dialog).toContainText('Recipient 2 of 2')
  await expect(btn(page, 'Next recipient')).toBeDisabled()
  await btn(page, 'Previous recipient').click()
  await expect(dialog).toContainText('Recipient P001')
  await page.keyboard.press('Escape')
  await expect(btn(page, /Inspect P001/)).toBeFocused()
})
test('local approval preview counts exact units before a lookup and clears on invalid input', async ({
  page,
}) => {
  await page.setViewportSize({ width: 360, height: 740 })
  let posts = 0
  page.on('request', (r) => {
    if (r.method() === 'POST') posts++
  })
  await local(page)
  const summary = page.locator('.list-summary')
  await expect(summary).toContainText('4 recipients')
  await expect(summary).toContainText('380.00 USDT')
  expect(
    await page
      .locator('#hash')
      .evaluate((el) => el.scrollWidth <= el.clientWidth && el.scrollHeight <= el.clientHeight + 1),
  ).toBe(true)
  await btn(page, 'Edit CSV').click()
  await page.locator('#csv').fill(file('approved.csv').replace('120\n', '120.000000000000000001\n'))
  await expect(summary).toContainText('380.000000000000000001 USDT')
  await page.locator('#csv').fill(file('invalid.csv'))
  await expect(summary).toHaveCount(0)
  await btn(page, 'Verify through Nym').click()
  await expect(page.getByRole('status')).toBeInViewport()
  expect(posts).toBe(0)
})

test('statement keyboard controls, approval exceptions and exact details', async ({ page }) => {
  await page.goto(host)
  await expect(page.locator('.ref time')).toHaveAttribute(
    'datetime',
    new Date(Number(matching.txData.blockTimestamp) * 1000).toISOString(),
  )
  await page.keyboard.press('Control+/')
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await search.fill('P003')
  await expect(btn(page, /^Inspect P/)).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(search).toHaveValue('')
  await btn(page, 'Swap two amounts').click()
  await expect(page.locator('.delta')).toHaveText(['+70.00', '-70.00'])
  await btn(page, /^Exceptions/).click()
  await btn(page, /Inspect P001/).click()
  await page.keyboard.press('ArrowRight')
  const panel = page.getByRole('dialog')
  await expect(panel).toContainText('Recipient P002')
  await panel.getByText('Amounts in base units').click()
  await expect(panel).toContainText('-70000000000000000000')
  await page.keyboard.press('ArrowLeft')
  await expect(panel).toContainText('Recipient P001')
  await page.keyboard.press('Escape')
  await expect(btn(page, /Inspect P001/)).toBeFocused()
})

test('local input problems highlight the offending row or hash before a request', async ({
  page,
  context,
}) => {
  const posts = await stub(context)
  await local(page)
  await btn(page, 'Edit CSV').click()
  const csv = page.locator('#csv')
  await csv.fill(file('invalid.csv'))
  await btn(page, 'Verify through Nym').click()
  await btn(page, 'Edit approval list').click()
  await expect(csv).toBeFocused()
  expect(
    await csv.evaluate((e: HTMLTextAreaElement) => e.value.slice(e.selectionStart, e.selectionEnd)),
  ).toContain('1.9e2')
  await csv.fill(file('approved.csv'))
  await page.locator('#hash').fill('0xabc')
  await btn(page, 'Verify through Nym').click()
  await btn(page, 'Edit transaction hash').click()
  await expect(page.locator('#hash')).toBeFocused()
  expect(posts).toEqual([])
})

test('narrow menus, the recorded report and receipt explain the data', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 })
  await page.goto(host)
  await btn(page, 'Open navigation').click()
  const panel = page.getByRole('dialog')
  expect(await panel.evaluate((e) => e.clientHeight < innerHeight / 2)).toBe(true)
  await btn(page, 'Nym routing report').click()
  const trace = panel.getByRole('table', { name: 'Nym benchmark outcomes by session' })
  await expect(trace).toBeVisible()
  await expect(trace.getByRole('cell', { name: 'Failed', exact: true })).toHaveCount(2)
  await page.keyboard.press('Escape')
  await expect(btn(page, 'Open navigation')).toBeFocused()
  await btn(page, 'View evidence').click()
  await expect(panel).toContainText('760.00 USDT')
  await panel.getByText('Transaction and contracts').click()
  await expect(panel.getByText(matching.txData.hash, { exact: true })).toBeVisible()
  expect(await panel.evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true)
})

test('canceling a history deletion retains the saved practice review', async ({ page, context }) => {
  await stub(context)
  await local(page)
  await btn(page, 'Verify through Nym').click()
  await btn(page, 'Complete review').click()
  await expect(heading(page, 'Saved review')).toBeVisible()
  const id = await page.locator('.eyebrow').innerText()
  await btn(page, 'Local history').click()
  await btn(page, 'Delete practice history').click()
  await expect(btn(page, 'Keep history')).toBeFocused()
  await btn(page, 'Keep history').click()
  await expect(btn(page, 'Delete permanently')).toHaveCount(0)
  await page.locator('.record').click()
  await expect(page.locator('.eyebrow')).toHaveText(id)
})

test('changing a sample list leaves all public evidence unchanged', async ({ page }) => {
  await page.goto(host)
  await btn(page, 'Sample list').waitFor()
  await page.evaluate(() => document.fonts.ready)
  const observed: string[] = []
  page.on('request', (r) => observed.push(r.method()))
  for (const choice of ['Sample list', 'Change one recipient', 'Swap two amounts', 'Restore list']) {
    await btn(page, choice).click()
    await btn(page, 'View evidence').click()
    const download = page.waitForEvent('download')
    await btn(page, 'Download evidence').click()
    const file = await download
    expect(file.suggestedFilename()).toBe('recorded-evidence.json')
    expect(JSON.parse(readFileSync(await file.path(), 'utf8'))).toEqual(matching)
    await file.delete()
    await btn(page, 'Close panel').click()
  }
  expect(observed).toEqual([])
})
