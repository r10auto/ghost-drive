import { expect, test, type Page } from '@playwright/test'

/**
 * ゴースト自動選択・複数表示／同期／仮ゴール到着予測／区間タイムの
 * ユーザー目線シナリオ。位置情報はモックする。
 */

const START = { lat: 35.32743, lng: 139.34871 }
const EAST_END = { lat: 35.32743, lng: 139.40625 }

function session(
  id: string,
  name: string,
  points: { lat: number; lng: number; elapsedSeconds: number }[],
  totalDistanceM = 5200,
) {
  return {
    id,
    name,
    shortName: name,
    source: 'recorded',
    createdAt: '2026-12-28T00:00:00.000Z',
    totalDurationSec: points[points.length - 1].elapsedSeconds,
    totalDistanceM,
    points,
  }
}

async function seedSessions(page: Page, sessions: unknown[]) {
  await page.addInitScript((seeded) => {
    localStorage.setItem('ghost-drive:sessions', JSON.stringify(seeded))
  }, sessions)
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test('記録中は現在地から自動ゴースト候補が複数表示され、手動切替もできる', async ({
  page,
  context,
}) => {
  await seedSessions(page, [
    session('fast', '速い過去走行', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
    session('slow', '遅い過去走行', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 900 },
    ]),
    // 遠くのセッションは候補に入らない
    session('far', '遠くの走行', [
      { lat: 35.0, lng: 139.0, elapsedSeconds: 0 },
      { lat: 35.01, lng: 139.01, elapsedSeconds: 600 },
    ]),
    // 逆向き（西向き）に現在地を通るセッションは、東へ動き出すと候補から外れる
    session('reverse', '逆向き走行', [
      { ...EAST_END, elapsedSeconds: 0 },
      { ...START, elapsedSeconds: 600 },
      { lat: 35.32743, lng: 139.3, elapsedSeconds: 900 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()

  const autoList = page.getByLabel('自動ゴースト候補')
  await expect(autoList).toBeVisible()
  await expect(autoList.getByText(/ベスト：速い過去走行/)).toBeVisible()
  await expect(autoList.getByText('遅い過去走行')).toBeVisible()
  await expect(autoList.getByText('遠くの走行')).toHaveCount(0)
  await expect(page.getByText('記録中 vs ゴースト：速い過去走行')).toBeVisible()

  // 東へ動き出すと逆向きゴーストは候補から外れる
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: 139.35 })
  await page.waitForTimeout(600)
  await expect(autoList.getByText('逆向き走行')).toHaveCount(0)

  // 手動で別ゴーストに切り替えられる
  await page.getByLabel('ゴースト（比較相手）').selectOption({ label: '遅い過去走行' })
  await expect(page.getByText('記録中 vs ゴースト：遅い過去走行')).toBeVisible()
  await expect(page.getByLabel('自動ゴースト候補')).toHaveCount(0)

  // 自動に戻せる
  await page
    .getByLabel('ゴースト（比較相手）')
    .selectOption({ label: '自動（現在地から候補）' })
  await expect(page.getByLabel('自動ゴースト候補')).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})
