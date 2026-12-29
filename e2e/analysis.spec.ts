import { expect, test, type Page } from '@playwright/test'

/**
 * 区間タイム・到着予測・目的地ごとの統計のユーザー目線シナリオ。
 */

test.use({ timezoneId: 'Asia/Tokyo' })

async function openMenuItem(page: Page, name: 'セッション一覧' | '統計' | '区間タイム') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

const START = { lat: 35.33171, lng: 139.34871 }
const END = { lat: 35.33171, lng: 139.40625 }

function straightSession(
  id: string,
  name: string,
  createdAt: string,
  segmentElapsed: number[],
  end = END,
) {
  const fractions = [0, 0.25, 0.5, 0.75, 1]
  return {
    id,
    name,
    shortName: name,
    source: 'recorded',
    createdAt,
    totalDurationSec: segmentElapsed[segmentElapsed.length - 1],
    totalDistanceM: 5200,
    points: fractions.map((fraction, index) => ({
      lat: START.lat + (end.lat - START.lat) * fraction,
      lng: START.lng + (end.lng - START.lng) * fraction,
      elapsedSeconds: segmentElapsed[index],
    })),
  }
}

function seedDestination(page: import('@playwright/test').Page, sessions: unknown[]) {
  return page.addInitScript(
    ({ seededSessions, end }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify(seededSessions))
      localStorage.setItem(
        'ghost-drive:destinations',
        JSON.stringify([
          {
            id: 'dest-1',
            name: '会社',
            lat: end.lat,
            lng: end.lng,
            createdAt: '2026-12-20T08:00:00+09:00',
          },
        ]),
      )
      localStorage.setItem('ghost-drive:selected-destination-id', 'dest-1')
    },
    { seededSessions: sessions, end: END },
  )
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test('目的地があると到着予測が表示され、区間タイムで速い/遅い区間が分かる', async ({
  page,
}) => {
  await seedDestination(page, [
    straightSession('slow-1', '遅い走行', '2026-12-26T08:00:00+09:00', [0, 300, 450, 750, 900]),
    straightSession('fast-1', '速い走行', '2026-12-25T08:00:00+09:00', [0, 100, 200, 300, 600]),
  ])
  await page.goto('/')

  // 到着予測（開始直後はゴーストの残り時間ベース）がHUDに出る
  await expect(page.getByText(/到着予測 \d+:\d{2}/)).toBeVisible()
  await expect(page.getByText(/ゴーストより[+-]?\d+分|ゴーストより±0分/)).toBeVisible()

  // 遅い走行を再生ルートにすると、速い走行がゴーストのまま比較できる
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await drawer
    .locator('li', { hasText: '遅い走行' })
    .getByRole('button', { name: '振り返り再生（青）に設定' })
    .click()
  await page.getByRole('button', { name: '閉じる' }).click()
  await expect(page.getByText('ゴースト：速い走行', { exact: true })).toBeVisible()

  await openMenuItem(page, '区間タイム')
  const panel = page.getByRole('dialog', { name: '区間タイム' })
  await expect(panel.getByText('区間1')).toBeVisible()
  await expect(panel.getByText('区間4')).toBeVisible()
  // 区間1: 自分5分 vs ゴースト1分40秒 → 3分20秒遅い
  const firstRow = panel.locator('tr', { hasText: '区間1' })
  await expect(firstRow.getByText('5分0秒')).toBeVisible()
  await expect(firstRow.getByText(/-3分20秒 遅い/)).toBeVisible()
  // 区間4: 自分2分30秒 vs ゴースト5分 → 2分30秒速い
  const lastRow = panel.locator('tr', { hasText: '区間4' })
  await expect(lastRow.getByText(/\+2分30秒 速い/)).toBeVisible()
  await expect(panel.getByText(/到着予測 \d+:\d{2}/)).toBeVisible()
})

test('記録中も到着予測と進行中の区間が表示される', async ({ page, context }) => {
  const goal = { lat: 35.33743, lng: 139.34871 }
  const ghost = {
    id: 'ghost-1',
    name: 'いつもの走行',
    shortName: 'いつもの走行',
    source: 'recorded',
    createdAt: '2026-12-26T08:00:00+09:00',
    totalDurationSec: 600,
    totalDistanceM: 1100,
    points: [
      { lat: 35.32743, lng: 139.34871, elapsedSeconds: 0 },
      { lat: goal.lat, lng: goal.lng, elapsedSeconds: 600 },
    ],
  }
  await page.addInitScript(
    ({ seededGhost, seededGoal }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify([seededGhost]))
      localStorage.setItem(
        'ghost-drive:destinations',
        JSON.stringify([
          {
            id: 'dest-goal',
            name: '会社',
            lat: seededGoal.lat,
            lng: seededGoal.lng,
            createdAt: '2026-12-20T08:00:00+09:00',
          },
        ]),
      )
      localStorage.setItem('ghost-drive:selected-destination-id', 'dest-goal')
    },
    { seededGhost: ghost, seededGoal: goal },
  )
  await page.goto('/')
  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()
  await page.waitForTimeout(500)
  await context.setGeolocation({ latitude: 35.32843, longitude: 139.34871 })

  await expect(page.getByText(/到着予測 \d+:\d{2}/)).toBeVisible()
  await openMenuItem(page, '区間タイム')
  const panel = page.getByRole('dialog', { name: '区間タイム' })
  await expect(panel.getByText('区間1')).toBeVisible()
  await expect(panel.getByText('進行中')).toBeVisible()
})

test('目的地ごとの統計に平均・最速・直近・曜日別・時間帯別が出る', async ({ page }) => {
  const sessions = [
    // 2026-12-21(月)朝 10分 / 12-22(火)朝 15分 / 12-26(土)夕方 20分 / 12-27(日)昼 12分
    straightSession('s-mon', '月曜の走行', '2026-12-21T08:00:00+09:00', [0, 150, 300, 450, 600]),
    straightSession('s-tue', '火曜の走行', '2026-12-22T08:30:00+09:00', [0, 225, 450, 675, 900]),
    straightSession('s-sat', '土曜の走行', '2026-12-26T18:00:00+09:00', [0, 300, 600, 900, 1200]),
    straightSession('s-sun', '日曜の走行', '2026-12-27T12:00:00+09:00', [0, 180, 360, 540, 720]),
    // 終点が遠いセッションは集計対象外
    straightSession('s-far', '遠くの走行', '2026-12-27T09:00:00+09:00', [0, 60, 120, 180, 240], {
      lat: 35.0,
      lng: 139.0,
    }),
  ]
  await page.addInitScript(
    ({ seededSessions, end }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify(seededSessions))
      localStorage.setItem(
        'ghost-drive:destinations',
        JSON.stringify([
          {
            id: 'dest-1',
            name: '会社',
            lat: end.lat,
            lng: end.lng,
            createdAt: '2026-12-20T08:00:00+09:00',
          },
          {
            id: 'dest-empty',
            name: '空き地',
            lat: 35.1,
            lng: 139.1,
            createdAt: '2026-12-20T08:00:00+09:00',
          },
        ]),
      )
    },
    { seededSessions: sessions, end: END },
  )
  await page.goto('/')

  await openMenuItem(page, '統計')
  const panel = page.getByRole('dialog', { name: '目的地ごとの履歴・統計' })
  const company = panel.locator('section', { hasText: '会社' })
  // モック2件も終点は会社付近だが集計対象外なので4回
  await expect(company.getByText('回数: 4回')).toBeVisible()
  await expect(company.getByText('平均所要時間: 14分15秒')).toBeVisible()
  await expect(company.getByText('最速: 10分0秒')).toBeVisible()
  await expect(company.getByText(/直近: 12分0秒/)).toBeVisible()
  await expect(company.getByText('月曜')).toBeVisible()
  await expect(company.getByText('平均10分0秒（1回）')).toBeVisible()
  await expect(company.getByText('平均12分30秒（2回）')).toBeVisible() // 朝
  // 土曜と夕方はどちらも20分なので行単位で確認する
  await expect(
    company.locator('li', { hasText: '土曜' }).getByText('平均20分0秒（1回）'),
  ).toBeVisible()
  await expect(
    company.locator('li', { hasText: '夕方' }).getByText('平均20分0秒（1回）'),
  ).toBeVisible()

  const empty = panel.locator('section', { hasText: '空き地' })
  await expect(empty.getByText(/この目的地への記録はまだありません/)).toBeVisible()
})
