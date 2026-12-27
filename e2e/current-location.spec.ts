import { expect, test } from '@playwright/test'

/**
 * 現在地表示のユーザー目線シナリオ。
 * 取得できたら現在地マーカーが地図中心に表示され、
 * 許可がなければ現在地らしく見せず、取得できない旨とサンプル表示が出る。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test.describe('位置情報が許可されている場合', () => {
  // モックルート（平塚付近）とは全く違う場所を現在地にする
  test.use({
    permissions: ['geolocation'],
    geolocation: { latitude: 35.681236, longitude: 139.767125 },
  })

  test('起動すると現在地マーカーが地図の中心に表示される', async ({ page }) => {
    await page.goto('/')

    await expect(page.getByText('現在地を表示中')).toBeVisible()
    const marker = page.getByTitle('現在地（矢じりの先頭が現在地）')
    await expect(marker).toBeVisible()
    // モックルートはサンプルであることが分かる
    await expect(page.getByText('SAMPLE', { exact: true })).toBeVisible()

    // 現在地マーカーが地図の中心付近にある（中心が現在地に合っている）
    const mapBox = await page.getByLabel('走行ルート地図').boundingBox()
    const markerBox = await marker.boundingBox()
    if (!mapBox || !markerBox) throw new Error('地図または現在地マーカーの位置を取得できません')
    const markerCenterX = markerBox.x + markerBox.width / 2
    const markerCenterY = markerBox.y + markerBox.height / 2
    expect(Math.abs(markerCenterX - (mapBox.x + mapBox.width / 2))).toBeLessThan(60)
    expect(Math.abs(markerCenterY - (mapBox.y + mapBox.height / 2))).toBeLessThan(80)
  })

  test('設定ボタンと現在地ステータスがHUDの下に表示される', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText('現在地を表示中')).toBeVisible()

    for (const viewport of [
      { width: 412, height: 915 },
      { width: 1280, height: 900 },
    ]) {
      await page.setViewportSize(viewport)

      const hud = await page.getByText('経過時間').locator('xpath=../../..').boundingBox()
      const settings = await page.getByRole('button', { name: '設定・メニューを開く' }).boundingBox()
      const status = await page.getByText('現在地を表示中').boundingBox()
      if (!hud || !settings || !status) {
        throw new Error('HUD、設定ボタン、または現在地ステータスの位置を取得できません')
      }

      expect(settings.y).toBeGreaterThanOrEqual(hud.y + hud.height)
      expect(status.y).toBeGreaterThanOrEqual(hud.y + hud.height)
    }
  })

  test('記録中は現在地マーカーが記録軌跡と重ならない', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByTitle('現在地（矢じりの先頭が現在地）')).toBeVisible()

    await page.getByRole('button', { name: '記録開始' }).click()
    await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()
    // 記録中は軌跡側（YOU）だけが表示され、現在地マーカーは隠れる
    await expect(page.getByTitle('現在地（矢じりの先頭が現在地）')).toHaveCount(0)
    await expect(page.getByText('YOU')).toBeVisible()
  })
})

test.describe('位置情報が許可されていない場合', () => {
  test.use({ permissions: [], geolocation: undefined })

  test('現在地を取得できない旨が表示され、サンプルルート表示にフォールバックする', async ({
    page,
  }) => {
    await page.goto('/')

    await expect(page.getByText(/現在地を取得できませんでした/)).toBeVisible({
      timeout: 15_000,
    })
    // 現在地マーカーは出さない（現在地らしく見せない）
    await expect(page.getByTitle('現在地（矢じりの先頭が現在地）')).toHaveCount(0)
    await expect(page.getByText('現在地を表示中')).toHaveCount(0)
    // 従来のモックルート表示で、サンプルであることが分かる
    await expect(page.getByText('SAMPLE', { exact: true })).toBeVisible()
    await expect(page.getByText('YOU')).toBeVisible()
    await expect(page.getByText('GP')).toBeVisible()
  })
})
