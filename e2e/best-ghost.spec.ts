import { expect, test, type Page } from '@playwright/test'

/**
 * ベストゴースト自動選択のユーザー目線シナリオ。
 * 目的地選択で最速候補がゴーストになり、手動切替も維持されること、
 * 候補がない場合はその旨が表示されることを検証する。
 */

const MOCK_END = { lat: 35.33171, lng: 139.40625 }

async function openMenuItem(page: Page, name: '目的地一覧' | 'セッション一覧') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}
const START = { lat: 35.32743, lng: 139.34871 }

function session(
  id: string,
  name: string,
  totalDurationSec: number,
  totalDistanceM: number,
  end: { lat: number; lng: number } = MOCK_END,
) {
  return {
    id,
    name,
    shortName: name,
    source: 'recorded',
    createdAt: '2026-12-26T00:00:00.000Z',
    totalDurationSec,
    totalDistanceM,
    points: [
      { lat: START.lat, lng: START.lng, elapsedSeconds: 0 },
      { lat: end.lat, lng: end.lng, elapsedSeconds: totalDurationSec },
    ],
  }
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test('目的地を選択すると最速セッションがゴーストに自動選択され、手動切替もできる', async ({
  page,
}) => {
  await page.addInitScript(
    ({ sessions, end }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify(sessions))
      localStorage.setItem(
        'ghost-drive:destinations',
        JSON.stringify([
          {
            id: 'dest-1',
            name: '会社',
            lat: end.lat,
            lng: end.lng,
            createdAt: '2026-12-26T00:00:00.000Z',
          },
        ]),
      )
    },
    {
      sessions: [
        session('slow-1', '遅い走行', 900, 5100),
        session('fast-1', '速い走行', 600, 5000),
        // 距離が大きく短い（途中から記録開始）セッションは、時間が短くても選ばれない
        session('shortcut-1', '途中からの走行', 300, 2000),
      ],
      end: MOCK_END,
    },
  )
  await page.goto('/')

  await openMenuItem(page, '目的地一覧')
  const panel = page.getByRole('dialog', { name: '目的地一覧' })
  await panel.getByRole('button', { name: 'この目的地を使う' }).click()

  await expect(
    page.getByText(/ベストゴーストを自動選択しました: 速い走行/),
  ).toBeVisible()
  await expect(page.getByText('ゴースト：速い走行', { exact: true })).toBeVisible()

  // 手動で別セッションに切り替えられる（自動選択の表示は消える）
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  const slowItem = drawer.locator('li', { hasText: '遅い走行' })
  await slowItem.getByRole('button', { name: 'ゴースト（比較相手）に設定' }).click()
  await page.getByRole('button', { name: '閉じる' }).click()
  await expect(page.getByText('ゴースト：遅い走行', { exact: true })).toBeVisible()
  await expect(page.getByText(/ベストゴーストを自動選択しました/)).toHaveCount(0)
})

test('候補がない目的地を選択すると、その旨が表示され自動選択されない', async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'ghost-drive:destinations',
      JSON.stringify([
        {
          id: 'dest-far',
          name: '遠い場所',
          lat: 35.0,
          lng: 139.0,
          createdAt: '2026-12-26T00:00:00.000Z',
        },
      ]),
    )
  })
  await page.goto('/')

  await openMenuItem(page, '目的地一覧')
  const panel = page.getByRole('dialog', { name: '目的地一覧' })
  await panel.getByRole('button', { name: 'この目的地を使う' }).click()

  await expect(page.getByText(/ゴースト候補.*がまだありません/)).toBeVisible()
  await expect(page.getByText(/ベストゴーストを自動選択しました/)).toHaveCount(0)
  // ゴーストは既定のモックのまま
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toBeVisible()
})
