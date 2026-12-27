import { expect, test, type Page } from '@playwright/test'

/**
 * 全データバックアップ書き出し→データ削除→読み込み復元のユーザー目線シナリオ。
 */

const START = { lat: 35.32743, lng: 139.34871 }
const END = { lat: 35.33171, lng: 139.40625 }

async function openMenuItem(page: Page, name: 'セッション一覧' | '目的地一覧' | 'バックアップ') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

const session = {
  id: 'session-1',
  name: '通勤の走行',
  shortName: '通勤の走行',
  source: 'recorded',
  createdAt: '2026-12-26T08:00:00+09:00',
  totalDurationSec: 900,
  totalDistanceM: 5200,
  points: [
    { lat: START.lat, lng: START.lng, elapsedSeconds: 0 },
    { lat: END.lat, lng: END.lng, elapsedSeconds: 900 },
  ],
}

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  page.on('dialog', (dialog) => void dialog.accept())
})

test('バックアップを書き出し、データを削除してから読み込むと復元される', async ({
  page,
}, testInfo) => {
  await page.addInitScript(
    ({ seededSession, end }) => {
      localStorage.setItem('ghost-drive:sessions', JSON.stringify([seededSession]))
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
    { seededSession: session, end: END },
  )
  await page.goto('/')
  await expect(page.getByText(/目的地: 会社/)).toBeVisible()

  // 書き出し
  await openMenuItem(page, 'バックアップ')
  const panel = page.getByRole('dialog', { name: 'バックアップと復元' })
  await expect(panel.getByText('現在のデータ: セッション1件・目的地1件')).toBeVisible()
  const downloadPromise = page.waitForEvent('download')
  await panel.getByRole('button', { name: 'バックアップを書き出す' }).click()
  const download = await downloadPromise
  expect(download.suggestedFilename()).toMatch(/^ghost-drive-backup-.*\.json$/)
  const backupPath = testInfo.outputPath('backup.json')
  await download.saveAs(backupPath)
  await page.getByRole('button', { name: '閉じる' }).click()

  // セッションと目的地を削除する
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await drawer
    .locator('li', { hasText: '通勤の走行' })
    .getByRole('button', { name: '削除' })
    .click()
  await expect(drawer.getByText('通勤の走行')).toHaveCount(0)
  await page.getByRole('button', { name: '閉じる' }).click()

  await openMenuItem(page, '目的地一覧')
  const destinationPanel = page.getByRole('dialog', { name: '目的地一覧' })
  await destinationPanel
    .locator('li', { hasText: '会社' })
    .getByRole('button', { name: '削除' })
    .click()
  await page.getByRole('button', { name: '閉じる' }).click()
  await expect(page.getByText(/目的地: 会社/)).toHaveCount(0)

  // 読み込んで復元（既定はマージ、確認ダイアログを承認）
  await openMenuItem(page, 'バックアップ')
  await panel.getByLabel('バックアップJSONを読み込む').setInputFiles(backupPath)
  await expect(
    panel.getByText(/読み込んだバックアップ: セッション1件・目的地1件/),
  ).toBeVisible()
  await expect(panel.getByLabel(/マージする/)).toBeChecked()
  await panel.getByRole('button', { name: '復元する' }).click()

  await expect(page.getByText(/バックアップを復元しました/)).toBeVisible()
  await expect(page.getByText(/目的地: 会社/)).toBeVisible()
  await openMenuItem(page, 'セッション一覧')
  await expect(drawer.getByText('通勤の走行')).toBeVisible()
})

test('置換モードでは既存データが消え、壊れたファイルは受け付けない', async ({ page }) => {
  await page.addInitScript((seededSession) => {
    localStorage.setItem('ghost-drive:sessions', JSON.stringify([seededSession]))
  }, session)
  await page.goto('/')

  await openMenuItem(page, 'バックアップ')
  const panel = page.getByRole('dialog', { name: 'バックアップと復元' })

  // バックアップではないJSONはエラーになり、既存データは変わらない
  await panel.getByLabel('バックアップJSONを読み込む').setInputFiles({
    name: 'broken.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ hello: 'world' })),
  })
  await expect(panel.getByText(/バックアップファイルではありません/)).toBeVisible()

  // 別セッションだけ入ったバックアップを置換で復元すると既存は消える
  const otherBackup = {
    app: 'ghost-drive',
    version: 1,
    exportedAt: '2026-12-27T09:00:00+09:00',
    sessions: [{ ...session, id: 'session-2', name: '休日の走行', shortName: '休日の走行' }],
    destinations: [],
    selection: { currentRouteId: null, ghostRouteId: null, selectedDestinationId: null },
    recordingDraft: null,
  }
  await panel.getByLabel('バックアップJSONを読み込む').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(otherBackup)),
  })
  await expect(panel.getByText(/読み込んだバックアップ: セッション1件・目的地0件/)).toBeVisible()
  await panel.getByLabel(/置換する/).check()
  await panel.getByRole('button', { name: '復元する' }).click()
  await expect(page.getByText(/バックアップを復元しました/)).toBeVisible()

  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await expect(drawer.getByText('休日の走行')).toBeVisible()
  await expect(drawer.getByText('通勤の走行')).toHaveCount(0)
})
