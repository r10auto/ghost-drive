import { expect, test } from '@playwright/test'

test.describe('PWA（ホーム画面追加・オフライン起動）', () => {
  test('manifest が配信され、ホーム画面追加に必要な内容が揃っている', async ({ page }) => {
    await page.goto('/')

    const manifestHref = await page
      .locator('link[rel="manifest"]')
      .getAttribute('href')
    expect(manifestHref).toBeTruthy()

    const response = await page.request.get(new URL(manifestHref!, page.url()).href)
    expect(response.ok()).toBe(true)
    const manifest = await response.json()
    expect(manifest.name).toBe('Ghost Drive')
    expect(manifest.short_name).toBeTruthy()
    expect(manifest.display).toBe('standalone')
    expect(manifest.theme_color).toBeTruthy()
    expect(manifest.background_color).toBeTruthy()
    expect(manifest.start_url).toBeTruthy()

    const sizes = manifest.icons.map((icon: { sizes: string }) => icon.sizes)
    expect(sizes).toContain('192x192')
    expect(sizes).toContain('512x512')
    expect(
      manifest.icons.some((icon: { purpose?: string }) => icon.purpose === 'maskable'),
    ).toBe(true)

    // アイコンが実際に配信される
    for (const icon of manifest.icons) {
      const iconResponse = await page.request.get(
        new URL(icon.src, response.url()).href,
      )
      expect(iconResponse.ok()).toBe(true)
    }

    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute(
      'content',
      /.+/,
    )
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveCount(1)
  })

  test('service worker が登録され、オフラインでも画面が開く', async ({
    page,
    context,
  }) => {
    await page.goto('/')
    await expect(page.getByRole('button', { name: '記録開始' })).toBeVisible()

    // SW が有効化されるまで待つ
    const scope = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      return registration.scope
    })
    expect(scope).toContain('localhost')

    // SW 制御下でもう一度読み込み、アセットをキャッシュさせる
    await page.reload()
    await expect(page.getByRole('button', { name: '記録開始' })).toBeVisible()
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null)

    // オフライン相当でも app shell が開き、操作ボタンが見える
    // （地図タイルは取得できないが画面自体は壊れない）
    await context.setOffline(true)
    try {
      await page.reload()
      await expect(page).toHaveTitle(/Ghost Drive/)
      await expect(page.getByRole('button', { name: '記録開始' })).toBeVisible()
    } finally {
      await context.setOffline(false)
    }
  })
})
