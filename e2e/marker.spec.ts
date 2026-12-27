import { expect, test, type Locator } from '@playwright/test'

/**
 * 位置マーカー表示のユーザー目線シナリオ（issue #34）。
 * YOU／GPはカーナビ風の三角形で、先頭が位置を指し、進行方向を向く。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

/** マーカーの三角形が向いている方位角（度、北=0・東=90）を読む */
async function headingDegrees(marker: Locator): Promise<number> {
  const style = await marker.locator('svg').getAttribute('style')
  const match = style?.match(/rotate\((-?[\d.]+)deg\)/)
  if (!match) throw new Error(`マーカーの向きを読み取れませんでした: ${style}`)
  return Number(match[1])
}

test('YOUとGPが三角形マーカーで表示され、進行方向を向いている', async ({ page }) => {
  const you = page.getByTitle('YOU（三角形の先頭が現在位置）')
  const gp = page.getByTitle('GP（三角形の先頭がゴーストの位置）')
  await expect(you).toBeVisible()
  await expect(gp).toBeVisible()
  await expect(page.getByText('YOU')).toBeVisible()
  await expect(page.getByText('GP')).toBeVisible()

  // ルートAは東向き、ルートBは南東向きに走り出す
  const youHeading = await headingDegrees(you)
  const gpHeading = await headingDegrees(gp)
  expect(youHeading).toBeGreaterThan(70)
  expect(youHeading).toBeLessThan(110)
  expect(gpHeading).toBeGreaterThan(110)
  expect(gpHeading).toBeLessThan(170)
})

test('三角形の先頭がマーカーの中心（位置）を指している', async ({ page }) => {
  const you = page.getByTitle('YOU（三角形の先頭が現在位置）')
  await expect(you).toBeVisible()

  // 東向きなので、先頭は三角形の右端にあり、マーカー中心と一致する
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
      { message: '三角形の先頭がマーカー中心と一致すること' },
    )
    .toBeLessThanOrEqual(3)
})

test('ゴーストのルートを切り替えると三角形の向きが進行方向に合わせて変わる', async ({
  page,
}) => {
  const gp = page.getByTitle('GP（三角形の先頭がゴーストの位置）')
  await expect(gp).toBeVisible()
  // ルートBは南東向きに走り出す
  const initialHeading = await headingDegrees(gp)
  expect(initialHeading).toBeGreaterThan(110)

  await page.getByRole('button', { name: 'ルートA', exact: true }).click()

  // ルートAは東向きなので、向きも東（約90度）に変わる
  await expect
    .poll(() => headingDegrees(gp), { message: '進行方向に合わせて向きが変わること' })
    .toBeLessThan(110)
})
