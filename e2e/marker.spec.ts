import { expect, test, type Locator } from '@playwright/test'

/**
 * 位置マーカー表示のユーザー目線シナリオ（issue #34 / #38）。
 * YOU／GPはカーナビの自車マーク風の矢じり型（頂点4つの凹四角形）で、先頭が位置を指し、進行方向を向く。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

/** マーカーの矢じりが向いている方位角（度、北=0・東=90）を読む */
async function headingDegrees(marker: Locator): Promise<number> {
  const style = await marker.locator('svg').getAttribute('style')
  const match = style?.match(/rotate\((-?[\d.]+)deg\)/)
  if (!match) throw new Error(`マーカーの向きを読み取れませんでした: ${style}`)
  return Number(match[1])
}

test('YOUとGPが矢じり型マーカーで表示され、進行方向を向いている', async ({ page }) => {
  const you = page.getByTitle('YOU（矢じりの先頭が現在位置）')
  const gp = page.getByTitle('GP（矢じりの先頭がゴーストの位置）')
  await expect(you).toBeVisible()
  await expect(gp).toBeVisible()
  await expect(page.getByText('YOU')).toBeVisible()
  await expect(page.getByText('GP')).toBeVisible()

  // サンプルAは東向き、サンプルBは南東向きに走り出す
  const youHeading = await headingDegrees(you)
  const gpHeading = await headingDegrees(gp)
  expect(youHeading).toBeGreaterThan(70)
  expect(youHeading).toBeLessThan(110)
  expect(gpHeading).toBeGreaterThan(110)
  expect(gpHeading).toBeLessThan(170)
})

test('矢じりの先頭がマーカーの中心（位置）を指している', async ({ page }) => {
  const you = page.getByTitle('YOU（矢じりの先頭が現在位置）')
  await expect(you).toBeVisible()

  // 東向きなので、先頭は矢じりの右端にあり、マーカー中心と一致する
  // （地図の初期フィットアニメーション中は位置が動くため、安定するまで待つ）
  await expect
    .poll(
      async () => {
        const markerBox = await you.boundingBox()
        const arrowBox = await you.locator('polygon').boundingBox()
        if (!markerBox || !arrowBox) return Number.POSITIVE_INFINITY
        const centerX = markerBox.x + markerBox.width / 2
        const centerY = markerBox.y + markerBox.height / 2
        return Math.max(
          Math.abs(arrowBox.x + arrowBox.width - centerX),
          Math.abs(arrowBox.y + arrowBox.height / 2 - centerY),
        )
      },
      { message: '矢じりの先頭がマーカー中心と一致すること' },
    )
    .toBeLessThanOrEqual(3)
})

test('ゴーストのルートを切り替えると矢じりの向きが進行方向に合わせて変わる', async ({
  page,
}) => {
  const gp = page.getByTitle('GP（矢じりの先頭がゴーストの位置）')
  await expect(gp).toBeVisible()
  // サンプルBは南東向きに走り出す
  const initialHeading = await headingDegrees(gp)
  expect(initialHeading).toBeGreaterThan(110)

  await page.getByLabel('ゴースト（比較相手）').selectOption({ label: 'サンプルA（メインルート）' })

  // サンプルAは東向きなので、向きも東（約90度）に変わる
  await expect
    .poll(() => headingDegrees(gp), { message: '進行方向に合わせて向きが変わること' })
    .toBeLessThan(110)
})

test('矢じりは頂点4つの凹四角形で、後方中央がへこんでいる', async ({ page }) => {
  for (const title of ['YOU（矢じりの先頭が現在位置）', 'GP（矢じりの先頭がゴーストの位置）']) {
    const marker = page.getByTitle(title)
    await expect(marker).toBeVisible()
    const points = await marker.locator('polygon').getAttribute('points')
    const vertices = (points ?? '')
      .trim()
      .split(/\s+/)
      .map((pair) => pair.split(',').map(Number))
    // 先頭・左右後方・後方中央のへこみの4頂点
    expect(vertices).toHaveLength(4)
    const [head, rearLeft, notch, rearRight] = vertices
    // 先頭はアイコン中心（24,24）＝位置そのもの
    expect(head).toEqual([24, 24])
    // へこみは左右後方の頂点より先頭側にあり、後方が内側に引っ込んでいる
    expect(notch[1]).toBeLessThan(rearLeft[1])
    expect(notch[1]).toBeLessThan(rearRight[1])
    expect(notch[0]).toBeGreaterThan(rearLeft[0])
    expect(notch[0]).toBeLessThan(rearRight[0])
  }
})

test('現在地もYOUと同じ矢じり型マーカーで表示される', async ({ page }) => {
  const marker = page.getByTitle('現在地（矢じりの先頭が現在地）')
  await expect(marker).toBeVisible()
  await expect(marker.getByText('現在地')).toBeVisible()

  const points = await marker.locator('polygon').getAttribute('points')
  const vertices = (points ?? '')
    .trim()
    .split(/\s+/)
    .map((pair) => pair.split(',').map(Number))
  // YOU/GPと同じ頂点4つの凹四角形で、先頭がアイコン中心＝現在地
  expect(vertices).toHaveLength(4)
  expect(vertices[0]).toEqual([24, 24])
  expect(vertices[2][1]).toBeLessThan(vertices[1][1])
  expect(vertices[2][1]).toBeLessThan(vertices[3][1])
})
