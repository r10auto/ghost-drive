import { expect, test, type Page } from '@playwright/test'

/**
 * 主役は「これから走る（記録中）」、ゴーストは比較相手、という
 * ユーザーの定義が画面から伝わることを検証するシナリオ。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

async function openSessionDrawer(page: Page) {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page
    .getByRole('dialog', { name: '設定メニュー' })
    .getByRole('button', { name: 'セッション一覧' })
    .click()
  return page.getByRole('dialog', { name: '保存済みセッション一覧' })
}

test('通常画面に「再生ルート」は出ず、ゴーストは比較相手として表示される', async ({ page }) => {
  await expect(page.getByText(/再生ルート/)).toHaveCount(0)
  await expect(page.getByLabel('ゴースト（比較相手）')).toBeVisible()
  // サンプルはサンプルと明示される
  await expect(page.getByText('振り返り：サンプルA vs ゴースト：サンプルB')).toBeVisible()
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toBeVisible()
})

test('記録中は「記録中 vs ゴースト名」が表示され、振り返り再生の操作は出ない', async ({
  page,
  context,
}) => {
  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()

  await expect(page.getByText('記録中 vs ゴースト：サンプルA')).toBeVisible()
  await expect(page.getByLabel('自動ゴースト候補')).toBeVisible()
  await expect(page.getByText('記録中', { exact: true })).toBeVisible()
  await expect(page.getByLabel('ゴースト（比較相手）')).toBeVisible()
  // 振り返り再生の操作（再生・速度）は記録中は出ない
  await expect(page.getByRole('button', { name: /再生/ })).toHaveCount(0)
  await expect(page.getByRole('button', { name: '10x' })).toHaveCount(0)

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('振り返りでは過去の2セッション同士を比較できる', async ({ page }) => {
  const drawer = await openSessionDrawer(page)
  await expect(drawer.getByText(/ゴーストは「これから走るルート」以外の比較相手/)).toBeVisible()

  const sampleB = drawer.locator('li', { hasText: 'サンプルB（海沿いルート）' })
  await sampleB.getByRole('button', { name: '振り返り再生（青）に設定' }).click()
  const sampleA = drawer.locator('li', { hasText: 'サンプルA（メインルート）' })
  await sampleA.getByRole('button', { name: 'ゴースト（比較相手）に設定' }).click()
  await page.getByRole('button', { name: '閉じる' }).click()

  await expect(page.getByText('振り返り：サンプルB vs ゴースト：サンプルA')).toBeVisible()
})

test('実記録があるとサンプルは下部のゴースト候補から隠れる', async ({ page }) => {
  const session = {
    id: 'imported-ghost-ui',
    name: '昨日の走行',
    shortName: '昨日の走行',
    source: 'recorded',
    createdAt: '2026-12-28T00:00:00.000Z',
    totalDurationSec: 120,
    totalDistanceM: 1500,
    points: [
      { lat: 35.32743, lng: 139.34871, elapsedSeconds: 0 },
      { lat: 35.33171, lng: 139.40625, elapsedSeconds: 120 },
    ],
  }
  const drawer = await openSessionDrawer(page)
  await drawer.getByLabel('JSONをインポート').setInputFiles({
    name: 'session.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(session)),
  })
  await expect(drawer.getByText('昨日の走行')).toBeVisible()
  await page.getByRole('button', { name: '閉じる' }).click()

  const ghostSelect = page.getByLabel('ゴースト（比較相手）')
  await expect(ghostSelect.locator('option', { hasText: '昨日の走行' })).toHaveCount(1)
  // 選択中のサンプルBだけは現在の選択として残るが、サンプルAは候補に出ない
  await expect(ghostSelect.locator('option', { hasText: 'サンプルA' })).toHaveCount(0)

  await ghostSelect.selectOption({ label: '昨日の走行' })
  await expect(page.getByText('ゴースト：昨日の走行', { exact: true })).toBeVisible()
  await expect(ghostSelect.locator('option', { hasText: 'サンプル' })).toHaveCount(0)
})
