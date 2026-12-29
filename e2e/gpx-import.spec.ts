import { expect, test, type Page } from '@playwright/test'

async function openMenuItem(page: Page, name: 'セッション一覧') {
  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  await page.getByRole('dialog', { name: '設定メニュー' }).getByRole('button', { name }).click()
}

/**
 * GPX取り込みのユーザー目線シナリオ。
 * GPSロガーアプリで記録したGPXを後からセッション化できることを検証する。
 */

const SAMPLE_GPX = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="GPS Logger" xmlns="http://www.topografix.com/GPX/1/1">
  <trk>
    <name>会社へのドライブ</name>
    <trkseg>
      <trkpt lat="35.32743" lon="139.34871"><ele>12.0</ele><time>2026-12-20T00:00:00Z</time></trkpt>
      <trkpt lat="35.32843" lon="139.36000"><ele>13.0</ele><time>2026-12-20T00:01:00Z</time><speed>10.5</speed></trkpt>
      <trkpt lat="35.32943" lon="139.38000"><time>2026-12-20T00:02:00Z</time></trkpt>
    </trkseg>
    <trkseg>
      <trkpt lat="35.33043" lon="139.39500"><time>2026-12-20T00:03:00Z</time></trkpt>
      <trkpt lat="35.33171" lon="139.40625"><time>2026-12-20T00:04:00Z</time></trkpt>
    </trkseg>
  </trk>
</gpx>`

test.beforeEach(async ({ page }) => {
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

test('GPXを取り込むとセッション一覧に現れ、再生ルートに設定して再生できる', async ({
  page,
}) => {
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  await drawer.getByLabel('GPXをインポート').setInputFiles({
    name: 'drive.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(SAMPLE_GPX),
  })

  // GPX内の名前で一覧に現れ、実走行として扱われる
  await expect(drawer.getByText('会社へのドライブ')).toBeVisible()
  await expect(page.getByText(/GPXをインポートしました/)).toBeVisible()

  // 再生ルートに設定して再生すると経過時間が進む
  const item = drawer.locator('.session-item', { hasText: '会社へのドライブ' })
  await item.getByRole('button', { name: '振り返り再生（青）に設定' }).click()
  await page.getByRole('button', { name: '閉じる' }).click()
  await page.getByRole('button', { name: '20x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()
  await expect(page.getByRole('button', { name: /一時停止/ })).toBeVisible()
  await expect
    .poll(
      async () => {
        const text = await page.getByText('経過時間').locator('..').innerText()
        return text
      },
      { message: '経過時間が00:00から進むこと' },
    )
    .not.toContain('00:00')

  // リロードしても残る
  await page.reload()
  await openMenuItem(page, 'セッション一覧')
  await expect(
    page
      .getByRole('dialog', { name: '保存済みセッション一覧' })
      .getByText('会社へのドライブ'),
  ).toBeVisible()
})

test('壊れたGPXや時刻のないGPXはエラーになり、既存セッションが残る', async ({ page }) => {
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })

  // まず正常なGPXを取り込んで既存データを作る
  await drawer.getByLabel('GPXをインポート').setInputFiles({
    name: 'drive.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(SAMPLE_GPX),
  })
  await expect(drawer.getByText('会社へのドライブ')).toBeVisible()

  // XMLとして壊れたファイル
  await drawer.getByLabel('GPXをインポート').setInputFiles({
    name: 'broken.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from('これはGPXではありません'),
  })
  await expect(page.getByText(/GPXのインポートに失敗しました/)).toBeVisible()
  await expect(drawer.getByText('会社へのドライブ')).toBeVisible()

  // 時刻のないポイントを含むGPX
  const noTimeGpx = `<?xml version="1.0"?>
<gpx version="1.1" xmlns="http://www.topografix.com/GPX/1/1">
  <trk><trkseg>
    <trkpt lat="35.32743" lon="139.34871"><time>2026-12-20T00:00:00Z</time></trkpt>
    <trkpt lat="35.33171" lon="139.40625"></trkpt>
  </trkseg></trk>
</gpx>`
  await drawer.getByLabel('GPXをインポート').setInputFiles({
    name: 'no-time.gpx',
    mimeType: 'application/gpx+xml',
    buffer: Buffer.from(noTimeGpx),
  })
  await expect(page.getByText(/時刻がありません/)).toBeVisible()
  await expect(drawer.getByText('会社へのドライブ')).toBeVisible()
})

test('GPXのファイル選択に形式制限がなく、GPX以外を選ぶとエラーになる', async ({ page }) => {
  await openMenuItem(page, 'セッション一覧')
  const drawer = page.getByRole('dialog', { name: '保存済みセッション一覧' })
  const gpxInput = drawer.getByLabel('GPXをインポート')

  // iOSは.gpxを既知の形式として認識しないため、acceptで制限すると
  // ファイル選択画面で.gpxがグレーアウトして選べなくなる（issue #46）
  await expect(gpxInput).not.toHaveAttribute('accept', /.*/)

  // 制限がない代わりに、GPX以外のファイルはパースエラーで弾かれる
  await gpxInput.setInputFiles({
    name: 'memo.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('ただのメモ'),
  })
  await expect(page.getByText(/GPXのインポートに失敗しました/)).toBeVisible()
})
