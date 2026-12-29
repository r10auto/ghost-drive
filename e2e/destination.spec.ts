import { expect, test, type Page } from '@playwright/test'

/**
 * 目的地設定のユーザー目線シナリオ。
 * 設定→保存→リロード保持、ゴースト候補の絞り込み、到達で自動停止、警告表示を検証する。
 */

const MOCK_END = { lat: 35.33171, lng: 139.40625 }

async function openMenuItem(page: Page, name: '目的地設定' | '目的地一覧' | 'セッション一覧') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test('地図タップで目的地を設定して名前を付けて保存でき、リロード後も残る', async ({ page }) => {
  await page.goto('/')
  await openMenuItem(page, '目的地設定')
  await expect(page.getByText('地図をタップして目的地を指定してください')).toBeVisible()

  await page.getByLabel('走行ルート地図').click({ position: { x: 200, y: 300 } })
  const panel = page.getByRole('dialog', { name: '目的地一覧' })
  await expect(panel).toBeVisible()
  await panel.getByLabel('目的地の名前').fill('自宅')
  await panel.getByRole('button', { name: '目的地を保存' }).click()

  await expect(page.getByText(/目的地を設定しました: 自宅/)).toBeVisible()
  await expect(page.getByText(/目的地: 自宅/)).toBeVisible()
  await expect(page.getByText('GOAL')).toBeVisible()
  await page.getByRole('button', { name: '閉じる' }).click()

  await page.reload()
  await expect(page.getByText(/目的地: 自宅/)).toBeVisible()
})

test('目的地に近いセッションだけがゴースト候補になり、遠いものは選べない', async ({ page }) => {
  const nearSession = {
    id: 'near-1', name: '目的地近くの走行', shortName: '目的地近くの走行', source: 'recorded',
    createdAt: '2026-12-26T00:00:00.000Z', totalDurationSec: 120, totalDistanceM: 5000,
    points: [
      { lat: 35.32743, lng: 139.34871, elapsedSeconds: 0 },
      { lat: MOCK_END.lat, lng: MOCK_END.lng, elapsedSeconds: 120 },
    ],
  }
  const farSession = {
    id: 'far-1', name: '遠くの走行', shortName: '遠くの走行', source: 'recorded',
    createdAt: '2026-12-26T00:00:00.000Z', totalDurationSec: 120, totalDistanceM: 5000,
    points: [
      { lat: 35.0, lng: 139.0, elapsedSeconds: 0 },
      { lat: 35.01, lng: 139.01, elapsedSeconds: 120 },
    ],
  }
  await page.addInitScript(
    ({ near, far, end }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify([near, far]))
      localStorage.setItem('ghost-drive:destinations', JSON.stringify([
        { id: 'dest-1', name: '自宅', lat: end.lat, lng: end.lng, createdAt: '2026-12-26T00:00:00.000Z' },
      ]))
      localStorage.setItem('ghost-drive:selected-destination-id', 'dest-1')
    },
    { near: nearSession, far: farSession, end: MOCK_END },
  )
  await page.goto('/')
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })

  const nearItem = drawer.locator('li', { hasText: '目的地近くの走行' })
  await expect(nearItem.getByText('ゴースト候補')).toBeVisible()
  await expect(nearItem.getByRole('button', { name: 'ゴースト（比較相手）に設定' })).toBeEnabled()

  const farItem = drawer.locator('li', { hasText: '遠くの走行' })
  await expect(farItem.getByText('目的地が違います')).toBeVisible()
  await expect(farItem.getByRole('button', { name: 'ゴースト（比較相手）に設定' })).toBeDisabled()
})

test('目的地と違うゴーストが選択されていると警告が出る', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('ghost-drive:destinations', JSON.stringify([
      { id: 'dest-far', name: '遠い場所', lat: 35.0, lng: 139.0, createdAt: '2026-12-26T00:00:00.000Z' },
    ]))
    localStorage.setItem('ghost-drive:selected-destination-id', 'dest-far')
  })
  await page.goto('/')
  await expect(page.getByText(/選択中のゴーストは目的地が違う/)).toBeVisible()
})

test('記録中に目的地へ到達すると自動で停止・保存される', async ({ page, context }) => {
  const goal = { lat: 35.33043, lng: 139.34871 }
  await page.addInitScript((g) => {
    localStorage.setItem('ghost-drive:destinations', JSON.stringify([
      { id: 'dest-goal', name: '到達テスト', lat: g.lat, lng: g.lng, createdAt: '2026-12-26T00:00:00.000Z' },
    ]))
    localStorage.setItem('ghost-drive:selected-destination-id', 'dest-goal')
  }, goal)
  await page.goto('/')
  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()

  for (const latitude of [35.32843, 35.32943, 35.33043]) {
    await page.waitForTimeout(400)
    await context.setGeolocation({ latitude, longitude: 139.34871 })
  }

  await expect(page.getByText(/目的地に到達しました/)).toBeVisible({ timeout: 10_000 })
  await expect(page.getByRole('button', { name: '記録開始' })).toBeVisible()
})
