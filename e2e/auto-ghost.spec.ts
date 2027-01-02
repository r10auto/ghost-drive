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

/** STARTから東へ指定メートル進んだ経度（緯度35.327付近の近似） */
function eastLng(meters: number) {
  return START.lng + meters / 90840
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
    // 逆向き（西向き）に現在地を通るセッションも候補に入る
    // （最初は違う方向へ走っても目的地が同じケースがあるため）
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

  await expect(autoList.getByText('逆向き走行')).toBeVisible()

  // 東へ動き出しても逆向きゴーストは候補に残る（進行方向では絞らない）
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: 139.35 })
  await page.waitForTimeout(600)
  await expect(autoList.getByText('逆向き走行')).toBeVisible()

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

test('動き出すまでゴーストは待機し、動き出すと同期開始する', async ({ page, context }) => {
  await seedSessions(page, [
    // 冒頭60秒は停車しているゴースト
    session('parked', '停車あり走行', [
      { ...START, elapsedSeconds: 0 },
      { ...START, elapsedSeconds: 60 },
      { ...EAST_END, elapsedSeconds: 660 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByText(/ゴースト待機中/)).toBeVisible()

  // 約110m東へ移動すると同期開始する
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: 139.35 })
  await expect(page.getByText('ゴースト同期中')).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('ゴーストの途中地点から記録を始めると、同じ場所から同期開始する', async ({
  page,
  context,
}) => {
  const midway = { lat: START.lat, lng: 139.37748 }
  await seedSessions(page, [
    session('mid', '途中合流走行', [
      { ...START, elapsedSeconds: 0 },
      { ...midway, elapsedSeconds: 300 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: midway.lat, longitude: midway.lng })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByText(/ゴースト待機中/)).toBeVisible()
  await expect(page.getByText('記録中 vs ゴースト：途中合流走行')).toBeVisible()

  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: midway.lat, longitude: 139.3788 })
  await expect(page.getByText('ゴースト同期中')).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('手動のゴースト開始ボタンでも同期開始できる', async ({ page, context }) => {
  await seedSessions(page, [
    session('manual', '手動開始走行', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByText(/ゴースト待機中/)).toBeVisible()

  await page.getByRole('button', { name: 'ゴースト開始' }).click()
  await expect(page.getByText('ゴースト同期中')).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('開始地点までの距離が違うゴーストは順に開始する', async ({ page, context }) => {
  await seedSessions(page, [
    // 開始地点が現在地から10mのゴースト
    session('near', '近いゴースト', [
      { lat: START.lat, lng: eastLng(10), elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
    // 開始地点が現在地から60mのゴースト
    session('far-start', '遠いゴースト', [
      { lat: START.lat, lng: eastLng(60), elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 900 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()

  const autoList = page.getByLabel('自動ゴースト候補')
  await expect(autoList.getByText(/近いゴースト（待機中）/)).toBeVisible()
  await expect(autoList.getByText(/遠いゴースト（待機中）/)).toBeVisible()

  // 15m東へ移動すると、近いゴーストだけ開始し、遠いゴーストは待機のまま
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: eastLng(15) })
  await expect(autoList.getByText(/近いゴースト（待機中）/)).toHaveCount(0)
  await expect(autoList.getByText(/遠いゴースト（待機中）/)).toBeVisible()
  await expect(page.getByText(/ゴースト同期中（待機中1件）/)).toBeVisible()

  // 合計40m東へ移動して遠いゴーストの開始地点に近づくと、そちらも開始する
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: eastLng(40) })
  await expect(autoList.getByText(/遠いゴースト（待機中）/)).toHaveCount(0)
  await expect(page.getByText('ゴースト同期中', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('開始地点に近づかなくても、その距離を走ればゴーストが開始する', async ({
  page,
  context,
}) => {
  await seedSessions(page, [
    // 開始地点が現在地から60m東のゴースト
    session('east-start', '東スタートゴースト', [
      { lat: START.lat, lng: eastLng(60), elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByText(/ゴースト待機中/)).toBeVisible()

  // 逆方向（西）へ40m走っても、まだ開始地点までの距離（60m）に届かず待機のまま
  await page.waitForTimeout(400)
  await context.setGeolocation({ latitude: START.lat, longitude: eastLng(-40) })
  await page.waitForTimeout(600)
  await expect(page.getByText(/ゴースト待機中/)).toBeVisible()

  // 合計70m走ると、近づいていなくても走行距離で開始する
  await context.setGeolocation({ latitude: START.lat, longitude: eastLng(-70) })
  await expect(page.getByText('ゴースト同期中', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('仮ゴールへの到着予測がゴーストごとに表示される', async ({ page, context }) => {
  await seedSessions(page, [
    session('fast', '速い過去走行', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 600 },
    ]),
    session('slow', '遅い過去走行', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 900 },
    ]),
  ])
  await page.goto('/')
  await context.setGeolocation({ latitude: START.lat, longitude: START.lng })
  await page.getByRole('button', { name: '記録開始' }).click()

  const predictions = page.getByLabel('仮ゴール到着予測')
  await expect(predictions).toBeVisible()
  await expect(predictions.getByText(/直線距離ベースの概算/)).toBeVisible()
  await expect(predictions.getByText(/速い過去走行：計測中/)).toBeVisible()

  // 東へ移動して平均速度が取れると、早い/遅いの見込みが表示される
  for (const longitude of [139.35, 139.3513, 139.3526]) {
    await page.waitForTimeout(700)
    await context.setGeolocation({ latitude: START.lat, longitude })
  }
  await page.waitForTimeout(3500)
  await expect(predictions.getByText(/速い過去走行：ゴーストより.*着く見込み/)).toBeVisible()
  await expect(predictions.getByText(/遅い過去走行：ゴーストより.*着く見込み/)).toBeVisible()

  await page.getByRole('button', { name: '記録停止' }).click()
})

test('ゴーストルートから外れて合流すると区間タイムの差が表示される', async ({ page }) => {
  await seedSessions(page, [
    // 直進するゴースト（300秒）
    session('straight', '直進ゴースト', [
      { ...START, elapsedSeconds: 0 },
      { ...EAST_END, elapsedSeconds: 300 },
    ]),
    // 北へ迂回してから合流する走行（120秒）
    session('detour', '迂回走行', [
      { ...START, elapsedSeconds: 0 },
      { lat: START.lat, lng: 139.355, elapsedSeconds: 20 },
      { lat: 35.33013, lng: 139.36, elapsedSeconds: 50 },
      { lat: START.lat, lng: 139.37748, elapsedSeconds: 100 },
      { ...EAST_END, elapsedSeconds: 120 },
    ]),
  ])
  await page.goto('/')

  // 振り返りで迂回走行を再生し、直進ゴーストと比較する
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page
    .getByRole('dialog', { name: '設定メニュー' })
    .getByRole('button', { name: 'セッション一覧' })
    .click()
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await drawer
    .locator('li', { hasText: '迂回走行' })
    .getByRole('button', { name: '振り返り再生（青）に設定' })
    .click()
  await drawer
    .locator('li', { hasText: '直進ゴースト' })
    .getByRole('button', { name: 'ゴースト（比較相手）に設定' })
    .click()
  await page.getByRole('button', { name: '閉じる' }).click()

  await page.getByRole('button', { name: '20x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()

  const results = page.getByLabel('区間結果')
  await expect(results).toBeVisible({ timeout: 15000 })
  await expect(results.getByText(/直進ゴースト：迂回区間 ゴーストより.*早かった/)).toBeVisible()
})
