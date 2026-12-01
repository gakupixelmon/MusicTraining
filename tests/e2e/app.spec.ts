import { expect, test } from '@playwright/test'

test('onboarding is saved locally and does not repeat after reload', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'あなたのことを教えてください' })).toBeVisible()
  await page.getByRole('button', { name: /学びを始める/ }).click()
  await expect(page.getByRole('heading', { name: /少しずつ、つくれることを増やす/ })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: /今日の学習を始める/ })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'あなたのことを教えてください' })).toHaveCount(0)
})

test('the PWA shell can reload while offline after its first visit', async ({ page, context }) => {
  await page.goto('/')
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) => navigator.serviceWorker.addEventListener('controllerchange', () => resolve(), { once: true }))
    }
  })
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'あなたのことを教えてください' })).toBeVisible()
})

test('composer notation loads and chords can be placed independently of melody notes', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: /学びを始める/ }).click()
  await page.getByRole('button', { name: /作曲する/ }).click()
  await expect(page.getByRole('heading', { name: 'アイデアを、音にしてみる。' })).toBeVisible()
  await expect(page.locator('.notation-preview svg')).toBeVisible()
  await page.getByRole('button', { name: '小節 2、位置 1', exact: true }).click()
  await page.getByRole('button', { name: 'G V' }).click()
  await expect(page.getByRole('button', { name: '小節 2、位置 1、G', exact: true })).toHaveClass(/has-chord/)
})
