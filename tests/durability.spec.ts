import { expect, test, chromium } from '@playwright/test'
import captured from '../fixtures/A.nym.json' with { type: 'json' }
test('browser process restart preserves the original ID and blocks double-counting', async ({
  browserName,
}, info) => {
  test.setTimeout(90000)
  // A deeply nested profile on Windows can exceed Chromium's IndexedDB path limit.
  const path = info.project.outputDir + '/co-' + browserName + '-' + crypto.randomUUID().slice(0, 8)
  const url = 'http://127.0.0.1:43156'
  let id = ''
  for (const initial of [true, false]) {
    const context = await chromium.launchPersistentContext(path, {
      channel: process.platform === 'win32' ? 'chrome' : undefined,
      headless: true,
    })
    try {
      const page = context.pages()[0]
      page.setDefaultTimeout(9000)
      await page.route('**/verify', async (route) => {
        const evidence = structuredClone(captured)
        evidence.finalizedHead.timestamp = '0x' + Math.floor(Date.now() / 1000).toString(16)
        await route.fulfill({
          contentType: 'application/x-ndjson',
          body:
            JSON.stringify({
              evidence,
              route: { observer: { state: 'ready' }, elapsedMs: 7, completedAt: Date.now() },
            }) + '\n',
        })
      })
      await page.goto(url)
      const click = (name: string) => page.getByRole('button', { name }).click()
      await click('Start local review')
      if (!initial) {
        await click('Local history')
        await page.locator('.record').click()
        await expect(page.locator('h1')).toHaveText('Saved review')
        await expect(page.locator('.eyebrow')).toHaveText(id)
        await click('New review')
      }
      await click('Load example A')
      await click('Verify through Nym')
      if (initial) {
        await click('Complete review')
        await expect(page.locator('h1')).toHaveText('Saved review')
        id = await page.locator('.eyebrow').innerText()
      } else {
        await expect(page.getByRole('status')).toContainText('already belong')
        await expect(page.getByRole('button', { name: 'Complete review' })).toHaveCount(0)
      }
    } finally {
      await context.close()
    }
  }
})
test('200% viewport reflow and browser zoom on mobile details', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 640, height: 450 },
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  })
  try {
    const page = await context.newPage()
    await page.goto('http://127.0.0.1:43157/')
    expect(await page.evaluate(() => devicePixelRatio)).toBe(2)
    await page.getByRole('button', { name: 'Change one recipient' }).click()
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true)
    await page.getByRole('button', { name: /Inspect P002/ }).click()
    const client = await context.newCDPSession(page)
    await client.send('Emulation.setPageScaleFactor', { pageScaleFactor: 2 })
    await expect.poll(() => page.evaluate(() => visualViewport?.scale)).toBe(2)
    expect(await page.getByRole('dialog').evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toHaveCount(0)
  } finally {
    await context.close()
  }
})
test('stale finalized timestamp cannot be completed and a new failed read leaves no success', async ({
  page,
}) => {
  let n = 0
  await page.route('**/verify', async (route) => {
    n++
    if (n === 3) return route.abort()
    const evidence = structuredClone(captured)
    evidence.finalizedHead.timestamp =
      '0x' + Math.floor((Date.now() - (n === 1 ? 360000 : 0)) / 1000).toString(16)
    await route.fulfill({
      contentType: 'application/x-ndjson',
      body:
        JSON.stringify({
          evidence,
          route: { observer: { state: 'ready' }, elapsedMs: 7, completedAt: Date.now() },
        }) + '\n',
    })
  })
  await page.goto('/')
  const click = (name: string) => page.getByRole('button', { name }).click()
  await click('Start local review')
  await click('Load example A')
  await click('Verify through Nym')
  await expect(page.getByRole('status')).toContainText('Unconfirmed')
  await click('Retry through Nym')
  await expect(page.getByRole('status')).toContainText('Finalized and reconciled')
  await click('Edit inputs')
  await click('Verify through Nym')
  await expect(page.getByRole('status')).toContainText('Unconfirmed')
  await expect(page.getByText('Finalized and reconciled')).toHaveCount(0)
  await expect(page.getByText('Complete review')).toHaveCount(0)
})
