import { expect, test, type Page } from '@playwright/test'

/**
 * 実走行GPS記録のユーザー目線シナリオ。
 * 位置情報はモックし、記録→保存→リロード後も残る→ゴースト選択までを検証する。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

async function openMenuItem(page: Page, name: 'セッション一覧') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

test('GPS記録を開始して移動し停止するとセッションが保存され、リロード後も残る', async ({
  page,
  context,
}) => {
  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()
  await expect(page.getByText('GPS記録中です')).toBeVisible()

  // 約110mずつ移動して記録点を増やす（5m未満の間引きに掛からない距離）
  for (const latitude of [35.32843, 35.32943, 35.33043]) {
    await page.waitForTimeout(400)
    await context.setGeolocation({ latitude, longitude: 139.34871 })
  }
  await page.waitForTimeout(600)

  await page.getByRole('button', { name: '記録停止' }).click()
  await expect(page.getByText(/セッションを保存しました/)).toBeVisible()

  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await expect(drawer.getByText('実走行', { exact: true })).toBeVisible()
  await expect(drawer.getByText('サンプル').first()).toBeVisible()
  await page.getByRole('button', { name: '閉じる' }).click()

  // リロードしても保持され、ゴーストに選択できる
  await page.reload()
  await openMenuItem(page, 'セッション一覧')
  await expect(drawer.getByText('実走行', { exact: true })).toBeVisible()

  const recordedItem = drawer.locator('li', { hasText: '実走行' }).first()
  await recordedItem.getByRole('button', { name: 'ゴースト（比較相手）に設定' }).click()
  await page.getByRole('button', { name: '閉じる' }).click()
  // 目的地未設定なので日時ベースの自動名（例: 12/27朝）がゴースト名になる
  await expect(
    page.getByText(/^ゴースト：\d+\/\d+(朝|昼|午後|夕方|夜|深夜)$/),
  ).toBeVisible()

  // 再生できる
  await page.getByRole('button', { name: '10x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()
  await expect(page.getByRole('button', { name: /一時停止/ })).toBeVisible()
})

test('セッションJSONをインポートすると一覧に表示される', async ({ page }) => {
  const session = {
    id: 'imported-1',
    name: 'インポートした走行',
    shortName: 'インポートした走行',
    source: 'recorded',
    createdAt: '2026-12-26T00:00:00.000Z',
    totalDurationSec: 120,
    totalDistanceM: 1500,
    points: [
      { lat: 35.32743, lng: 139.34871, elapsedSeconds: 0 },
      { lat: 35.33171, lng: 139.40625, elapsedSeconds: 120 },
    ],
  }

  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await drawer.getByLabel('JSONをインポート').setInputFiles({
    name: 'session.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(session)),
  })

  await expect(drawer.getByText('インポートした走行')).toBeVisible()
  await expect(page.getByText(/インポートしました/)).toBeVisible()
})
