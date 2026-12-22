import { test, expect, type Page } from '@playwright/test'

/** A pit by owner and number, counted from the owner's left */
const pit = (page: Page, owner: string, n: number) => page.getByRole('button', { name: new RegExp(`^${owner} pit ${n},`) })

async function more(page: Page, item: string) {
  await page.getByRole('button', { name: /^More/ }).click()
  await page.getByRole('menuitem', { name: item }).click()
}

test('the arcade link starts a game at once against the named opponent', async ({ page }) => {
  await page.goto('./?character=bentley')
  await expect(page.getByText('Your turn')).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
  for (let n = 1; n <= 6; n++) await expect(pit(page, 'Your', n)).toHaveAccessibleName(/4 stones/)
})

test('landing in your store gives another turn', async ({ page }) => {
  await page.goto('./?character=bella')
  await pit(page, 'Your', 3).click()
  await expect(pit(page, 'Your', 3)).toHaveAccessibleName(/0 stones/)
  await expect(page.getByText('Extra turn', { exact: true })).toBeVisible()
})

test('the opponent replies, and undo restores the board', async ({ page }) => {
  await page.goto('./?character=bella')
  await pit(page, 'Your', 1).click()
  await expect(page.getByText('Your turn')).toBeVisible({ timeout: 15_000 })
  await page.getByRole('button', { name: /undo/i }).click()
  await expect(pit(page, 'Your', 1)).toHaveAccessibleName(/4 stones/)
})

test('undoing the only move leaves nothing to continue after a reload', async ({ page }) => {
  await page.goto('./?character=bella')
  await pit(page, 'Your', 3).click()
  await expect(page.getByText('Extra turn', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /undo/i }).click()
  await expect(pit(page, 'Your', 3)).toHaveAccessibleName(/4 stones/)
  await page.reload()
  await expect(page.getByText('Your turn')).toBeVisible()
  await expect(page.getByRole('dialog')).toBeHidden()
})

test('a reload offers the game back', async ({ page }) => {
  await page.goto('./?character=bella')
  await pit(page, 'Your', 3).click()
  await expect(page.getByText('Extra turn', { exact: true })).toBeVisible()
  await page.reload()
  await page.getByRole('dialog').getByRole('button', { name: /continue/i }).click()
  await expect(pit(page, 'Your', 3)).toHaveAccessibleName(/0 stones/)
})

test('N asks before it throws a game away', async ({ page }) => {
  await page.goto('./?character=bella')
  await pit(page, 'Your', 3).click()
  await expect(page.getByText('Extra turn', { exact: true })).toBeVisible()
  // Keys wait until the stones have settled
  await expect(pit(page, 'Your', 1)).toHaveAttribute('data-playable', 'true')
  await page.keyboard.press('n')
  await page.getByRole('dialog').getByRole('button', { name: 'Keep playing' }).click()
  await expect(pit(page, 'Your', 3)).toHaveAccessibleName(/0 stones/)
})

test('two players take turns', async ({ page }) => {
  await page.goto('./?character=bella')
  await more(page, 'Two players')
  await pit(page, "Player 1's", 1).click()
  await expect(page.getByText("Player 2's turn")).toBeVisible()
  await pit(page, "Player 2's", 1).click()
  await expect(page.getByText("Player 1's turn")).toBeVisible()
})

test('every More dialog opens and closes', async ({ page }) => {
  await page.goto('./?character=bella')
  for (const item of ['How to play', 'Stats', 'Achievements', 'Game history', 'Settings']) {
    await more(page, item)
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog')).toBeHidden()
  }
})
