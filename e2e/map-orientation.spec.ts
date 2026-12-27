import { expect, test } from '@playwright/test'

/**
 * 現在地ボタンとヘディングアップ／ノースアップ切替のユーザー目線シナリオ（issue #39）。
 * 現在地ボタンで地図中心が現在地に戻り、ヘディングアップでは進行方向が上になるよう地図が回転する。
 */

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test.describe('位置情報が許可されている場合', () => {
  test.use({
    permissions: ['geolocation'],
    geolocation: { latitude: 35.681236, longitude: 139.767125 },
  })

  test('現在地ボタンを押すと地図中心が現在地に戻る', async ({ page }) => {
    await page.goto('/')
    const marker = page.getByTitle('現在地（矢じりの先頭が現在地）')
    await expect(marker).toBeVisible()

    // 地図をドラッグして現在地を中心からずらす
    const mapBox = await page.getByLabel('走行ルート地図').boundingBox()
    if (!mapBox) throw new Error('地図の位置を取得できません')
    const centerX = mapBox.x + mapBox.width / 2
    const centerY = mapBox.y + mapBox.height / 2
    await page.mouse.move(centerX, centerY)
    await page.mouse.down()
    await page.mouse.move(centerX - 160, centerY - 160, { steps: 10 })
    await page.mouse.up()

    await page.getByRole('button', { name: '現在地へ' }).click()

    // 現在地マーカーが再び地図の中心付近に来る
    await expect
      .poll(
        async () => {
          const box = await marker.boundingBox()
          if (!box) return Number.POSITIVE_INFINITY
          return Math.max(
            Math.abs(box.x + box.width / 2 - centerX),
            Math.abs(box.y + box.height / 2 - centerY),
          )
        },
        { message: '現在地が地図中心に戻ること' },
      )
      .toBeLessThan(80)
  })

  test('ヘディングアップに切り替えると進行方向が上になるよう地図が回転する', async ({
    page,
    context,
  }) => {
    await page.goto('/')
    await expect(page.getByTitle('現在地（矢じりの先頭が現在地）')).toBeVisible()

    // 東へ移動して進行方向を東（90度）にする
    await context.setGeolocation({ latitude: 35.681236, longitude: 139.768125 })
    await page.waitForTimeout(500)

    await page.getByRole('button', { name: 'ノースアップ' }).click()
    await expect(page.getByRole('button', { name: 'ヘディングアップ' })).toBeVisible()

    // 地図が東を上にするため -90度回転する
    await expect
      .poll(
        async () =>
          page.locator('.map-view').evaluate((element) => {
            const match = (element as HTMLElement).style.transform.match(
              /rotate\((-?[\d.]+)deg\)/,
            )
            return match ? Number(match[1]) : Number.NaN
          }),
        { message: '地図が進行方向（東）を上にする回転になること' },
      )
      .toBeLessThan(-70)

    // ノースアップに戻すと回転が解ける
    await page.getByRole('button', { name: 'ヘディングアップ' }).click()
    await expect(page.getByRole('button', { name: 'ノースアップ' })).toBeVisible()
    await expect
      .poll(async () =>
        page.locator('.map-view').evaluate((element) => {
          const match = (element as HTMLElement).style.transform.match(
            /rotate\((-?[\d.]+)deg\)/,
          )
          return match ? Number(match[1]) : Number.NaN
        }),
      )
      .toBeGreaterThan(-10)
  })
})

test.describe('位置情報が許可されていない場合', () => {
  test.use({ permissions: [], geolocation: undefined })

  test('現在地ボタンを押すと取得できていない旨が表示される', async ({ page }) => {
    await page.goto('/')
    await expect(page.getByText(/現在地を取得できませんでした/)).toBeVisible({
      timeout: 15_000,
    })

    await page.getByRole('button', { name: '現在地へ' }).click()
    await expect(
      page.getByText('現在地を取得できていないため、地図を現在地に移動できません'),
    ).toBeVisible()
  })
})

test.describe('現在地追従（issue #40）', () => {
  test.use({
    permissions: ['geolocation'],
    geolocation: { latitude: 35.681236, longitude: 139.767125 },
  })

  test('追従中は現在地の移動に合わせて地図がスクロールし、手動ドラッグで解除される', async ({
    page,
    context,
  }) => {
    await page.goto('/')
    const marker = page.getByTitle('現在地（矢じりの先頭が現在地）')
    await expect(marker).toBeVisible()

    await page.getByRole('button', { name: '現在地へ' }).click()
    await expect(page.getByRole('button', { name: '追従中' })).toBeVisible()

    const mapBox = await page.getByLabel('走行ルート地図').boundingBox()
    if (!mapBox) throw new Error('地図の位置を取得できません')
    const centerX = mapBox.x + mapBox.width / 2
    const centerY = mapBox.y + mapBox.height / 2

    // 現在地が大きく動いても、マーカーは地図中心に留まる（地図がスクロールしている）
    await context.setGeolocation({ latitude: 35.691236, longitude: 139.777125 })
    await expect
      .poll(
        async () => {
          const box = await marker.boundingBox()
          if (!box) return Number.POSITIVE_INFINITY
          return Math.max(
            Math.abs(box.x + box.width / 2 - centerX),
            Math.abs(box.y + box.height / 2 - centerY),
          )
        },
        { message: '追従中は現在地が地図中心に留まること' },
      )
      .toBeLessThan(80)

    // 手動ドラッグで追従が解除される
    await page.mouse.move(centerX, centerY)
    await page.mouse.down()
    await page.mouse.move(centerX - 160, centerY - 160, { steps: 10 })
    await page.mouse.up()
    await expect(page.getByRole('button', { name: '追従オフ' })).toBeVisible()
  })
})
