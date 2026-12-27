import { AxeBuilder } from '@axe-core/playwright'
import { expect, test } from '@playwright/test'

test.use({ reducedMotion: 'reduce' })

test('Setup and practice have separate entry points in the standalone review', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 720 })
  await page.goto('http://127.0.0.1:43157/')
  const setup = page.getByRole('button', { name: 'How to run live' })
  await setup.click()
  const panel = page.getByRole('dialog')
  await expect(panel).toHaveAccessibleName('Run a live review')
  await expect(panel.getByRole('link', { name: 'Download the ZIP from GitHub' })).toHaveAttribute(
    'href',
    'https://github.com/Crackdevs/Closeout/archive/refs/heads/main.zip',
  )
  await expect(panel).toContainText('npm ci')
  await expect(panel).toContainText('npm start')
  await expect(panel).toContainText('127.0.0.1:43156')
  await page.keyboard.press('Escape')
  await expect(setup).toBeFocused()
  await page.getByRole('button', { name: 'Review guide' }).click()
  await expect(panel).toContainText('P002')
  await expect(panel.getByRole('button', { name: /Sample approvals/ })).toBeVisible()
  await expect(panel).not.toContainText('npm ci')
})

test('Clipboard denial offers the complete hash and leaves focus with the reviewer', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 })
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {
      value: {
        writeText: async () => {
          throw new Error('Denied')
        },
      },
    })
  })
  await page.goto('/')
  const copy = page.locator('.proof .copy')
  await copy.click()
  const field = page.getByLabel('Copy the full transaction hash')
  await expect(field).toHaveValue(/^0x[0-9a-f]{64}$/i)
  await expect(field).toBeFocused()
  expect(await field.evaluate((el: HTMLTextAreaElement) => el.selectionEnd - el.selectionStart)).toEqual(66)
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320)
  await field.press('Escape')
  await expect(field).toHaveCount(0)
  await expect(copy).toBeFocused()
})

test('Search and exception filters distinguish the visible rows from the full export', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Swap two amounts' }).click()
  await page.getByRole('button', { name: /^Exceptions/ }).click()
  const status = page.locator('.filter-result')
  await expect(status).toContainText('2 of 4 shown')
  await expect(status).toContainText('CSV includes the full list')
  await page.getByRole('button', { name: /^All recipients/ }).click()
  await page.getByRole('searchbox').fill('P002')
  await expect(status).toContainText('1 of 4 shown')
  await page.getByRole('searchbox').fill('')
  await expect(status).toHaveCount(0)
})

test('The recorded session trace works by keyboard and releases the pinned session', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Nym routing report' }).click()
  const trace = page.getByRole('button', { name: 'Trace session 09' })
  await expect(trace).toBeVisible()
  const box = await trace.boundingBox()
  expect(box?.width).toBeGreaterThanOrEqual(44)
  expect(box?.height).toBeGreaterThanOrEqual(44)
  await trace.focus()
  await trace.press('Enter')
  await expect(trace).toHaveAttribute('aria-pressed', 'true')
  await expect(page.locator('.nr-timing')).toContainText('Setup failed after')
  await trace.press('Space')
  await expect(trace).toHaveAttribute('aria-pressed', 'false')
  await expect(page.locator('.nr-timing')).toContainText('Select a session')
})

test('The proposal form repairs errors in order and clears an old hash when linked', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  const action = (name: string) => page.getByRole('button', { name, exact: true })
  await page.goto('/')
  await action('Start local review').click()
  await action('Load example A').click()
  await expect(page.locator('#hash')).toHaveValue(/^0x[a-f0-9]{64}$/i)
  await action('Before signing').click()
  await page.locator('#payer').fill('')
  await action('Compare locally').click()
  await action('Edit expected payer').click()
  await expect(page.locator('#payer')).toBeFocused()
  await action('Load example A').click()
  await page.locator('#json').fill('{')
  await action('Compare locally').click()
  await action('Edit unsigned proposal').click()
  await expect(page.locator('#json')).toBeFocused()
  await action('Load example A').click()
  await action('Compare locally').click()
  await action('Save for payment review').click()
  await expect(page.getByText(/Proposal linked/)).toBeVisible()
  await expect(page.locator('#hash')).toHaveValue('')
})

test('Setup and guide are readable in a narrow browser with accessible controls', async ({ page }) => {
  // Each panel runs a full accessibility analysis, including the document behind it.
  test.setTimeout(90000)
  await page.setViewportSize({ width: 320, height: 620 })
  await page.goto('http://127.0.0.1:43157/')
  for (const label of ['How to run live', 'Review guide']) {
    if (label === 'Review guide') await page.getByRole('button', { name: 'Open navigation' }).click()
    await page.getByRole('button', { name: label }).click()
    const panel = page.getByRole('dialog')
    await expect(panel).toBeVisible()
    await expect(panel).toHaveAccessibleName(label === 'Review guide' ? label : 'Run a live review')
    expect(
      await panel.locator('.drawer-body').evaluate((el) => el.scrollWidth - el.clientWidth),
    ).toBeLessThanOrEqual(1)
    const result = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze()
    expect(result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([])
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
  }
})
