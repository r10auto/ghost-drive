import { expect, test, type Page } from '@playwright/test'

/**
 * ユーザー目線のシナリオテスト。
 * 実装詳細（クラス名・内部状態）ではなく、画面に見える文言と操作だけで検証する。
 */

test.beforeEach(async ({ page }) => {
  // 地図タイルは外部ネットワーク依存なので、成否でテストが揺れないよう遮断する
  await page.route('**://*.tile.openstreetmap.org/**', (route) => route.abort())
  await page.goto('/')
})

/** HUDの「経過時間 00:00」を秒数として読む */
async function elapsedSeconds(page: Page): Promise<number> {
  const text = await page.getByText('経過時間').locator('..').innerText()
  const match = text.match(/(\d+):(\d{2})(?::(\d{2}))?/)
  if (!match) throw new Error(`経過時間を読み取れませんでした: ${text}`)
  return match[3]
    ? Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
    : Number(match[1]) * 60 + Number(match[2])
}

test('地図操作アイコンと設定メニューが表示され、管理機能を開ける', async ({ page }) => {
  await expect(page.getByRole('button', { name: '設定・メニューを開く' })).toBeVisible()
  await expect(page.getByRole('button', { name: '記録開始' })).toBeVisible()
  await expect(page.getByRole('button', { name: '現在地へ' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'ノースアップ' })).toBeVisible()
  await expect(page.getByText('SAMPLE', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: '設定・メニューを開く' }).click()
  const menu = page.getByRole('dialog', { name: '設定メニュー' })
  await expect(menu.getByRole('button', { name: 'セッション一覧' })).toBeVisible()
  await expect(menu.getByRole('button', { name: '目的地設定' })).toBeVisible()
  await expect(menu.getByRole('button', { name: '目的地一覧' })).toBeVisible()
  await expect(menu.getByRole('button', { name: '統計' })).toBeVisible()
  await expect(menu.getByRole('button', { name: 'バックアップ' })).toBeVisible()
})

test('アプリを開くと地図・タイム差・再生コントロールが表示される', async ({ page }) => {
  await expect(page).toHaveTitle(/Ghost Drive/)
  await expect(page.getByLabel('走行ルート地図')).toBeVisible()
  await expect(page.getByText('YOU')).toBeVisible()
  await expect(page.getByText('GP')).toBeVisible()

  await expect(page.getByText('経過時間')).toBeVisible()
  await expect(page.getByText('00:00')).toBeVisible()
  await expect(page.getByText('タイム差')).toBeVisible()
  await expect(page.getByText(/リード|遅れ/)).toBeVisible()

  await expect(page.getByRole('button', { name: /再生/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'リセット' })).toBeVisible()
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toBeVisible()
})

test('タイム差の数値とリード／遅れラベルが重ならずに表示される', async ({ page }) => {
  const value = page.getByText(/^[+-]\d+(m \d+)?s$|^±0s$/)
  const label = page.getByText(/^(リード|遅れ)$/)
  await expect(value).toBeVisible()
  await expect(label).toBeVisible()

  const valueBox = await value.boundingBox()
  const labelBox = await label.boundingBox()
  if (!valueBox || !labelBox) throw new Error('タイム差表示の位置を取得できませんでした')

  // 数値とラベルの表示領域が交差していないこと（issue #32 の回帰防止）
  const overlaps =
    valueBox.x < labelBox.x + labelBox.width &&
    labelBox.x < valueBox.x + valueBox.width &&
    valueBox.y < labelBox.y + labelBox.height &&
    labelBox.y < valueBox.y + valueBox.height
  expect(overlaps).toBe(false)
})

test('再生すると経過時間が進み、進捗とタイム差が表示される', async ({ page }) => {
  await page.getByRole('button', { name: '10x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()

  await expect(page.getByRole('button', { name: /一時停止/ })).toBeVisible()
  await expect
    .poll(() => elapsedSeconds(page), { message: '経過時間が進むこと' })
    .toBeGreaterThan(0)
  // 進捗率が 0% から増える
  await expect(page.getByText(/^[1-9]\d*%$/).first()).toBeVisible()
  // タイム差が符号付きで表示される
  await expect(page.getByText(/^[+-]\d+(m \d+)?s$|^±0s$/)).toBeVisible()
})

test('一時停止すると経過時間が止まる', async ({ page }) => {
  await page.getByRole('button', { name: '10x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()
  await expect.poll(() => elapsedSeconds(page)).toBeGreaterThan(0)

  await page.getByRole('button', { name: /一時停止/ }).click()
  await expect(page.getByRole('button', { name: /再生/ })).toBeVisible()

  const stoppedAt = await elapsedSeconds(page)
  await page.waitForTimeout(600)
  expect(await elapsedSeconds(page)).toBe(stoppedAt)
})

test('速度を上げると経過時間の進みが速くなる', async ({ page }) => {
  // モバイル幅でも右端の 20x ボタンがタップできること（ズームコントロールとの重なり回帰防止）
  await page.getByRole('button', { name: '20x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()
  await page.waitForTimeout(700)
  // 20倍速なら 0.7秒で 14秒前後進んでいるはず（余裕を見て 10秒以上）
  expect(await elapsedSeconds(page)).toBeGreaterThanOrEqual(10)
})

test('リセットすると経過時間が 00:00 に戻る', async ({ page }) => {
  await page.getByRole('button', { name: '10x' }).click()
  await page.getByRole('button', { name: /再生/ }).click()
  await expect.poll(() => elapsedSeconds(page)).toBeGreaterThan(0)

  await page.getByRole('button', { name: 'リセット' }).click()
  await expect(page.getByText('00:00')).toBeVisible()
  await expect(page.getByRole('button', { name: /再生/ })).toBeVisible()
})

test('ゴーストのルートを切り替えるとHUDの表示が切り替わる', async ({ page }) => {
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toBeVisible()

  await page.getByLabel('ゴースト（比較相手）').selectOption({ label: 'サンプルA（メインルート）' })
  await expect(page.getByText('ゴースト：サンプルA', { exact: true })).toBeVisible()
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toHaveCount(0)

  await page.getByLabel('ゴースト（比較相手）').selectOption({ label: 'サンプルB（海沿いルート）' })
  await expect(page.getByText('ゴースト：サンプルB', { exact: true })).toBeVisible()
})
