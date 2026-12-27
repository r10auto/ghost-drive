import { expect, test, type Page } from '@playwright/test'

/**
 * 記録の中断対策（下書き自動保存・復旧/破棄）とセッション名自動付けの
 * ユーザー目線シナリオ。
 */

const AUTO_NAME = /\d+\/\d+(朝|昼|午後|夕方|夜|深夜)/

async function openMenuItem(page: Page, name: 'セッション一覧') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
})

test('記録中にリロードしても、起動時に復旧できてセッション一覧に残る', async ({
  page,
  context,
}) => {
  await page.goto('/')
  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()
  // 画面ロック等でGPSが止まる制約と自動保存の案内が出る
  await expect(page.getByText(/画面ロック・アプリ切替中はGPSが止まり/)).toBeVisible()

  for (const latitude of [35.32843, 35.32943, 35.33043]) {
    await page.waitForTimeout(400)
    await context.setGeolocation({ latitude, longitude: 139.34871 })
  }
  await page.waitForTimeout(600)

  // 停止せずにリロード（中断を再現）
  await page.reload()
  const banner = page.getByRole('alertdialog', { name: '中断した記録の復旧' })
  await expect(banner.getByText(/中断した記録があります/)).toBeVisible()

  await banner.getByRole('button', { name: '復旧する' }).click()
  await expect(page.getByText(/中断した記録を復旧しました/)).toBeVisible()
  await expect(banner).toHaveCount(0)

  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  const recoveredItem = drawer.locator('li', { hasText: '実走行' }).first()
  await expect(recoveredItem).toBeVisible()
  // 目的地未設定なので日時ベースの自動名が付いている
  await expect(recoveredItem.locator('strong')).toHaveText(AUTO_NAME)
  await page.getByRole('button', { name: '閉じる' }).click()

  // 復旧済みなので、再度リロードしても復旧バナーは出ず、セッションは残る
  await page.reload()
  await expect(
    page.getByRole('alertdialog', { name: '中断した記録の復旧' }),
  ).toHaveCount(0)
  await openMenuItem(page, 'セッション一覧')
  await expect(drawer.locator('li', { hasText: '実走行' }).first()).toBeVisible()
})

test('中断した記録を破棄でき、破棄後は再表示されない', async ({ page }) => {
  await page.addInitScript(() => {
    // リロード時に再投入されないよう初回だけ下書きを仕込む
    if (sessionStorage.getItem('draft-seeded')) return
    sessionStorage.setItem('draft-seeded', '1')
    localStorage.setItem(
      'ghost-drive:recording-draft',
      JSON.stringify({
        id: 'draft-1',
        startedAt: '2026-12-27T00:00:00.000Z',
        points: [
          { lat: 35.32743, lng: 139.34871, elapsedSeconds: 0 },
          { lat: 35.32943, lng: 139.34871, elapsedSeconds: 60 },
          { lat: 35.33143, lng: 139.34871, elapsedSeconds: 120 },
        ],
        updatedAt: '2026-12-27T00:02:00.000Z',
      }),
    )
  })
  await page.goto('/')
  const banner = page.getByRole('alertdialog', { name: '中断した記録の復旧' })
  await expect(banner.getByText(/中断した記録があります/)).toBeVisible()

  await banner.getByRole('button', { name: '破棄する' }).click()
  await expect(page.getByText('中断した記録を破棄しました')).toBeVisible()
  await expect(banner).toHaveCount(0)

  // セッションとしては保存されていない（モックのみ）
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await expect(drawer.getByText('実走行', { exact: true })).toHaveCount(0)
  await page.getByRole('button', { name: '閉じる' }).click()

  await page.reload()
  await expect(banner).toHaveCount(0)
})

test('目的地を設定して記録・保存すると「目的地名 日付ラベル」の自動名が付き、リネームもできる', async ({
  page,
  context,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      'ghost-drive:destinations',
      JSON.stringify([
        {
          id: 'dest-company',
          name: '会社',
          lat: 35.34,
          lng: 139.34871,
          createdAt: '2026-12-26T00:00:00.000Z',
        },
      ]),
    )
    localStorage.setItem('ghost-drive:selected-destination-id', 'dest-company')
  })
  await page.goto('/')
  await expect(page.getByText(/目的地: 会社/)).toBeVisible()

  await context.setGeolocation({ latitude: 35.32743, longitude: 139.34871 })
  await page.getByRole('button', { name: '記録開始' }).click()
  await expect(page.getByRole('button', { name: '記録停止' })).toBeVisible()
  for (const latitude of [35.32843, 35.32943, 35.33043]) {
    await page.waitForTimeout(400)
    await context.setGeolocation({ latitude, longitude: 139.34871 })
  }
  await page.waitForTimeout(600)
  await page.getByRole('button', { name: '記録停止' }).click()

  await expect(
    page.getByText(new RegExp(`セッションを保存しました: 会社 ${AUTO_NAME.source}`)),
  ).toBeVisible()

  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  const item = drawer.locator('li', { hasText: '会社' }).first()
  await expect(item.locator('strong')).toHaveText(
    new RegExp(`^会社 ${AUTO_NAME.source}$`),
  )

  // 自動名は初期値で、後からリネームできる
  page.once('dialog', (dialog) => void dialog.accept('通勤'))
  await item.getByRole('button', { name: '名前変更' }).click()
  await expect(drawer.getByText('通勤', { exact: true })).toBeVisible()
})
