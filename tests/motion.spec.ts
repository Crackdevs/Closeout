import { expect, test, type Page } from '@playwright/test'

const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name })
async function ready(page: Page) {
  await page.goto('/')
  await page.locator('.choices').waitFor()
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.allSettled(document.getAnimations().map((a) => a.finished))
  })
}

async function aligned(page: Page, selector: string) {
  await expect
    .poll(() =>
      page.locator(selector).evaluate((group) => {
        const active = group.querySelector('[aria-pressed="true"]')?.getBoundingClientRect()
        const marker = group.querySelector('.selection')?.getBoundingClientRect()
        if (!active || !marker) return false
        return Math.abs(marker.left - active.left) < 1 && Math.abs(marker.right - active.right) < 1
      }),
    )
    .toBe(true)
}

test('rapid example switches keep the payment and controls fixed and select the last list', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await ready(page)
  for (const width of [1280, 900, 768, 620, 390, 320]) {
    await page.setViewportSize({ width, height: 820 })
    await aligned(page, '.choices')
    const measurements = await page.evaluate(async () => {
      const choices = document.querySelectorAll<HTMLButtonElement>('.choices button')
      const values = []
      for (const i of [0, 1, 2, 1, 0, 2]) {
        choices[i].click()
        await Promise.resolve()
        const text = document.querySelectorAll('.verdict h2, .verdict .details, .roster tbody')
        values.push({
          opacity: Array.from(text, (el) => getComputedStyle(el).opacity),
          fixed: Array.from(choices, (e) => [e.offsetWidth, e.offsetLeft, e.getBoundingClientRect().y]),
          exceptions: document.querySelectorAll('.roster tr.exception').length,
          amount: document.querySelector('.note strong')?.textContent,
        })
      }
      return values
    })
    expect(measurements.map((m) => m.exceptions)).toEqual([0, 1, 2, 1, 0, 2])
    for (const sample of measurements) {
      expect(sample.opacity).toEqual(['1', '1', '1'])
      expect(sample.amount).toEqual('380.00')
      expect(sample.fixed).toEqual(measurements[0].fixed)
    }
    await aligned(page, '.choices')
  }
  await button(page, /^Exceptions/).click()
  await aligned(page, '.filters')
  await button(page, 'Start local review').click()
  await button(page, 'Before signing').click()
  await aligned(page, '.switch')
})

test('switching review modes never crossfades the label through its background', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await ready(page)
  const changes = await page.evaluate(async () => {
    const results = []
    for (const selector of ['.top > .primary', '.top > .back']) {
      const control = document.querySelector<HTMLButtonElement>(selector)
      if (!control) throw Error('Missing review control')
      control.focus()
      control.click()
      await Promise.resolve()
      results.push({
        next: control.getAttribute('aria-label'),
        focused: document.activeElement === control,
        colorChanges: control.getAnimations().filter(
          (a) => a instanceof CSSTransition && ['color', 'background-color'].includes(a.transitionProperty),
        ).length,
      })
    }
    return results
  })
  expect(changes).toEqual([
    { next: 'Recorded example', focused: true, colorChanges: 0 },
    { next: 'Start local review', focused: true, colorChanges: 0 },
  ])
})

test('an interrupted panel closes cleanly and keeps the backdrop click off the ledger', async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 })
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await ready(page)
  const trigger = button(page, /Inspect P001/)
  await trigger.focus()
  const opening = await trigger.evaluate(async (el: HTMLButtonElement) => {
    el.click()
    await Promise.resolve()
    const panel = document.querySelector('dialog')
    if (!panel) return []
    const transitions = panel.getAnimations().filter((a) => a instanceof CSSTransition)
    for (const a of transitions) {
      a.pause()
      a.currentTime = Number(a.effect?.getTiming().duration) * 0.4
    }
    return transitions.map((a) => a.transitionProperty)
  })
  expect(opening).toContain('translate')
  const panel = page.getByRole('dialog')
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
  await expect(trigger).toBeFocused()
  await button(page, 'View evidence').click()
  await expect(panel.getByText('Transaction and contracts')).toBeVisible()
  const row = await trigger.boundingBox()
  if (!row) throw new Error('Missing recipient hit area')
  await page.mouse.click(row.x + 65, row.y + row.height / 2)
  await expect(panel).toHaveCount(0)
  await expect(button(page, 'View evidence')).toBeFocused()
})

test('recipient steps reset the sheet scroll and restore keyboard focus at the last row', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 520 })
  await ready(page)
  await button(page, 'Swap two amounts').click()
  await button(page, /^Exceptions/).click()
  const trigger = button(page, /Inspect P001/)
  await trigger.click()
  const panel = page.getByRole('dialog')
  await panel.getByText('Amounts in base units').click()
  await expect(panel.getByText('70000000000000000000', { exact: true })).toBeVisible()
  await panel.evaluate((d) => {
    d.scrollTop = d.scrollHeight
  })
  await page.keyboard.press('ArrowRight')
  await expect(panel).toHaveAccessibleName('Recipient P002')
  await expect.poll(() => panel.evaluate((d) => d.scrollTop)).toBe(0)
  await expect(button(page, 'Previous recipient')).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(panel).toHaveAccessibleName('Recipient P001')
  await expect(button(page, 'Next recipient')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(trigger).toBeFocused()
})

test('copy feedback follows the clipboard result and routing highlights link failures to sessions', async ({
  page,
}) => {
  // Keep the system clipboard untouched. Exercise the resolve and reject paths separately.
  await page.addInitScript(() => {
    let permitted = true
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        async writeText() {
          if (!permitted) throw new Error('Access denied')
          permitted = false
        },
      },
    })
  })
  await ready(page)
  const copy = page.locator('.proof .copy')
  await copy.click()
  await expect(copy).toHaveAccessibleName('Copied')
  await copy.click()
  await expect(copy).toHaveAccessibleName('Select and copy manually')
  await expect(copy.locator('.copied')).toHaveCount(0)
  await button(page, 'Nym routing report').click()
  const session = page.locator('th[scope="col"]').filter({ hasText: /^06$/ })
  await session.hover()
  await expect(page.locator('.nr-exceptions li.traced')).toContainText('06')
  await page.getByText('Session', { exact: true }).first().hover()
  await expect(page.locator('.nr-stages col.traced')).toHaveCount(0)
})

test('reduced motion removes transitions, including menu handoff and pending verification', async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.setViewportSize({ width: 360, height: 780 })
  await page.addInitScript(() => {
    for (const name of ['animationstart', 'transitionrun']) {
      document.addEventListener(name, () =>
        document.documentElement.setAttribute('data-observed-motion', name),
      )
    }
  })
  await ready(page)
  await button(page, 'Change one recipient').click()
  await button(page, /Inspect P002/).click()
  await page.keyboard.press('ArrowRight')
  await page.getByText('Amounts in base units').click()
  await page.keyboard.press('Escape')
  await button(page, 'Open navigation').click()
  await button(page, 'Local history').click()
  await expect(page.getByRole('dialog')).toHaveCount(1)
  await page.keyboard.press('Escape')
  await expect(button(page, 'Open navigation')).toBeFocused()
  await button(page, 'Load example A').click()
  // Hold the request locally to inspect the busy state without a network lookup.
  let release = () => {}
  const pending = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/verify', async (route) => {
    await pending
    await route.abort()
  })
  try {
    await button(page, 'Verify through Nym').click()
    await expect(page.locator('.progress')).toBeVisible()
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0)
    await button(page, 'Cancel').click()
    await expect(page.getByRole('status')).toContainText('Unconfirmed')
    await expect(page.locator('html')).not.toHaveAttribute('data-observed-motion', /.+/)
  } finally {
    release()
  }
})
