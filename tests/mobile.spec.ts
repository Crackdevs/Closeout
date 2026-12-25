import { expect, test, type Page } from '@playwright/test'
import { AxeBuilder } from '@axe-core/playwright'

test.use({ isMobile: true, hasTouch: true, viewport: { width: 390, height: 844 } })
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.locator('.choices').waitFor()
  await page.evaluate(() => document.fonts.ready)
})

test('phone toolbar opens the real search field, combines filters and restores the full list', async ({
  page,
}) => {
  const search = page.getByRole('searchbox')
  const close = button(page, 'Clear and close search')
  await button(page, 'Change one recipient').tap()
  await expect(close).toBeHidden()
  const bounds = await search.boundingBox()
  expect(bounds?.width).toBeGreaterThanOrEqual(44)
  expect(bounds?.height).toBeGreaterThanOrEqual(44)
  await search.tap()
  await expect(search).toBeFocused()
  await expect(search).toHaveCSS('font-size', '16px')
  await expect(close).toBeVisible()
  expect((await search.boundingBox())?.width).toBeGreaterThan(280)
  await search.fill('p001')
  await search.press('Enter')
  await expect(search).not.toBeFocused()
  await expect(button(page, /^Inspect /)).toHaveCount(1)
  await button(page, /^Exceptions/).tap()
  await expect(page.getByText('No recipients found')).toBeVisible()
  await button(page, 'Clear filters').tap()
  await expect(button(page, /^Inspect /)).toHaveCount(4)
  await expect(close).toBeHidden()
  await search.tap()
  await search.fill('p002')
  await close.tap()
  await expect(search).toHaveValue('')
  await expect(close).toBeHidden()
  await expect(button(page, /^Inspect /)).toHaveCount(4)
})

async function swipe(page: Page, selector: string, dx: number, dy = 0) {
  const box = await page.locator(selector).first().boundingBox()
  if (!box) throw Error('Missing swipe target')
  const client = await page.context().newCDPSession(page)
  try {
    for (let step = 0; step <= 5; step++) {
      const x = box.x + box.width / 2 + dx * (step / 5 - 0.5)
      const y = box.y + box.height / 2 + (dy * step) / 5
      await client.send('Input.dispatchTouchEvent', {
        type: step === 0 ? 'touchStart' : 'touchMove',
        touchPoints: [{ x, y }],
      })
    }
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await client.detach()
  }
}

test('recipient swipes leave addresses alone, follow the filtered order and stop at the ends', async ({
  page,
}) => {
  await button(page, 'Swap two amounts').tap()
  await button(page, /^Exceptions/).tap()
  await button(page, /^Inspect P001/).tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName('Recipient P001')
  await expect(button(page, 'Previous recipient')).toBeDisabled()
  await dialog.evaluate(async (d) => Promise.allSettled(d.getAnimations().map((a) => a.finished)))
  await swipe(page, '.codebox code', -100)
  await expect(dialog).toHaveAccessibleName('Recipient P001')
  await swipe(page, '.finding', -100)
  await expect(dialog).toHaveAccessibleName('Recipient P002')
  await expect(button(page, 'Next recipient')).toBeDisabled()
  await swipe(page, '.finding', -100)
  await expect(dialog).toHaveAccessibleName('Recipient P002')
  await swipe(page, '.finding', 100)
  await expect(dialog).toHaveAccessibleName('Recipient P001')
  await button(page, 'Close panel').tap()
  await expect(dialog).toHaveCount(0)
  await expect(button(page, /^Inspect P001/)).toBeInViewport()
})

test('vertical touch scrolling and text selection leave the recipient unchanged', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 460 })
  await button(page, /^Inspect P001/).tap()
  const dialog = page.getByRole('dialog')
  await dialog.evaluate(async (d) => Promise.allSettled(d.getAnimations().map((a) => a.finished)))
  await page
    .locator('.codebox code')
    .first()
    .evaluate((code) => {
      const selection = window.getSelection()
      const range = document.createRange()
      range.selectNodeContents(code)
      selection?.removeAllRanges()
      selection?.addRange(range)
    })
  await swipe(page, '.finding', -100)
  await expect(dialog).toHaveAccessibleName('Recipient P001')
  await page.evaluate(() => window.getSelection()?.removeAllRanges())
  await swipe(page, '.wallet-pair', 12, -108)
  await expect.poll(() => dialog.evaluate((el) => el.scrollTop)).toBeGreaterThan(15)
  await expect(dialog).toHaveAccessibleName('Recipient P001')
})

test('recipient steps remain reachable when the phone rotates and base units expand', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await button(page, /^Inspect P001/).tap()
  const dialog = page.getByRole('dialog')
  const next = button(page, 'Next recipient')
  const expectDocked = async () => {
    await expect(next).toBeInViewport({ ratio: 1 })
    await expect
      .poll(() => next.evaluate((b) => Math.abs(innerHeight - b.getBoundingClientRect().bottom)))
      .toBeLessThan(12)
  }
  await expectDocked()
  await dialog.getByText('Amounts in base units').tap()
  await expect(dialog.getByText('120000000000000000000').first()).toBeInViewport()
  await expectDocked()
  await page.setViewportSize({ width: 568, height: 320 })
  await expectDocked()
  await next.tap()
  await expect(dialog).toHaveAccessibleName('Recipient P002')
  await expect(dialog.locator('.finding')).toBeInViewport()
  await expect(dialog.locator('.codebox').last()).toBeInViewport({ ratio: 1 })
  expect(
    await dialog.evaluate((d) => {
      const wallets = d.querySelectorAll('.codebox')
      const footer = d.querySelector('.stepper')
      return (
        wallets.length === 2 &&
        footer &&
        wallets[1].getBoundingClientRect().bottom <= footer.getBoundingClientRect().top
      )
    }),
  ).toBe(true)
  await expectDocked()
  await page.setViewportSize({ width: 320, height: 568 })
  await expectDocked()
})

test('long approval references and exact decimals stay separate from the warning at 320px', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await button(page, 'Start local review').tap()
  await button(page, 'Before signing').tap()
  await button(page, 'Load example A').tap()
  await button(page, 'Edit CSV').tap()
  const csv = page.locator('#csv')
  const ref = 'R'.repeat(64)
  const digits = '12345678901234567890.123456789012345678'
  const formatted = '12,345,678,901,234,567,890.123456789012345678'
  await csv.fill((await csv.inputValue()).replace('P001', ref).replace(',120', ',' + digits))
  await button(page, 'Compare locally').tap()
  const row = page.locator('.roster tr.exception').first()
  await expect(row.locator('.outcome')).toHaveText('Wrong amount')
  await expect(row.locator('td').nth(3)).toHaveText(formatted)
  await expect(row.locator('.rowhit')).toHaveText(ref)
  for (const width of [320, 360, 390, 568, 600, 768, 820]) {
    await page.setViewportSize({ width, height: 640 })
    expect(
      await row.evaluate((tr) => {
        const ref = tr.querySelector('button')?.getBoundingClientRect()
        const badge = tr.querySelector('.outcome')?.getBoundingClientRect()
        return ref && badge && ref.top >= badge.bottom && document.documentElement.scrollWidth <= innerWidth
      }),
    ).toBe(true)
  }
  await page.setViewportSize({ width: 320, height: 640 })
  await row.locator('button').tap()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toHaveAccessibleName('Recipient details')
  await expect(dialog.locator('.full-reference code')).toHaveText(ref)
  await expect(dialog.locator('.entry strong').first()).toContainText(formatted)
  await expect(dialog.locator('.drawer-head')).toBeInViewport({ ratio: 1 })
  expect(await dialog.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true)
})

test('a search deep in a long approval list starts at the first result under the toolbar', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await button(page, 'Start local review').tap()
  await button(page, 'Before signing').tap()
  await button(page, 'Load example A').tap()
  await button(page, 'Edit CSV').tap()
  const csv = page.locator('#csv')
  const extra = Array.from(
    { length: 110 },
    (_, i) => 'TEAM' + (i + 1) + ',0x' + (i + 1).toString(16).padStart(40, '0') + ',1',
  )
  await csv.fill([(await csv.inputValue()).trim(), ...extra].join('\n'))
  await button(page, 'Compare locally').tap()
  await expect(button(page, /^Inspect /)).toHaveCount(114)
  await button(page, /^Inspect TEAM80 /).scrollIntoViewIfNeeded()
  const tools = page.locator('.tools')
  await expect(tools).toBeInViewport({ ratio: 1 })
  await page.getByRole('searchbox').tap()
  await page.getByRole('searchbox').fill('TEAM1')
  const first = page.locator('.roster tbody tr').first()
  await expect(first).toBeInViewport({ ratio: 1 })
  const edge = await tools.evaluate((t) => t.getBoundingClientRect().bottom)
  expect(await first.evaluate((row) => row.getBoundingClientRect().top)).toBeGreaterThanOrEqual(edge - 1)
  await expect(button(page, /^Inspect TEAM1 /)).toBeInViewport()
  await button(page, 'Clear and close search').tap()
  await expect(button(page, /^Inspect /)).toHaveCount(114)
  await expect(tools).toBeInViewport({ ratio: 1 })
})

test('mobile accessibility on the comparison, detail panel, local form and routing report', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 640 })
  const check = async () => {
    await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.allSettled(document.getAnimations().map((a) => a.finished))
    })
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])])).toEqual([])
  }
  await button(page, 'Change one recipient').tap()
  await check()
  await button(page, /^Inspect P002/).tap()
  await check()
  await button(page, 'Close panel').tap()
  await button(page, 'Start local review').tap()
  await check()
  await button(page, 'Open navigation').tap()
  await button(page, 'Nym routing report').tap()
  await button(page, 'Trace session 06').tap()
  await check()
})

test('the mobile routing report links session buttons to the recorded failures', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await button(page, 'Open navigation').tap()
  await button(page, 'Nym routing report').tap()
  const trace = button(page, 'Trace session 06')
  await expect(button(page, /^Trace session/)).toHaveCount(10)
  await trace.tap()
  await expect(trace).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.nr-timing')).toContainText('Session 06')
  await expect(page.locator('.nr-exceptions button').first()).toHaveAttribute('aria-pressed', 'true')
  await page.locator('.nr-exceptions button').last().tap()
  await expect(trace).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.nr-timing')).toContainText('Session 09')
  await expect(page.getByRole('cell', { name: 'Failed', exact: true })).toHaveCount(2)
  await button(page, 'Trace session 09').tap()
  await expect(page.locator('.nr-timing')).toContainText('Select a session')
})

test('a partially scrolled block disclosure is reachable by touch in the evidence sheet', async ({
  page,
}) => {
  await button(page, 'View evidence').tap()
  const sheet = page.getByRole('dialog')
  const control = sheet.locator('summary').filter({ hasText: 'Block and finality' })
  await sheet.locator('summary').filter({ hasText: 'Transaction and contracts' }).tap()
  await control.tap()
  const height = sheet.getByText('106884790', { exact: true })
  await expect(height).toBeVisible()
  await sheet.evaluate((d) => {
    d.scrollTop = (d.scrollHeight - d.clientHeight) / 2
  })
  await control.scrollIntoViewIfNeeded()
  await expect(control).toBeInViewport({ ratio: 0.99 })
  await expect
    .poll(() =>
      control.evaluate((el) => {
        const box = el.getBoundingClientRect()
        return (
          box.height >= 44 &&
          el.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2))
        )
      }),
    )
    .toBe(true)
  await control.tap()
  await expect(height).toBeHidden()
  await control.tap()
  await expect(height).toBeVisible()
})
