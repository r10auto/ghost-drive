# GitHub Pages 公開手順（準備）

実機で GPS 記録を使うため、GitHub Pages へ公開するための準備と手順。
このドキュメント自体は公開を行わない。公開に必要な判断は人間が行う。

想定公開 URL: https://r10auto.github.io/ghost-drive/

## 現在の状態

- リポジトリは **private**、プランは **GitHub Free**。
- GitHub Free では private リポジトリの GitHub Pages 公開はできないため、
  **Pages 公開にはリポジトリの public 化が必要**（下記の判断事項）。
- アプリ側はサブパス `/ghost-drive/` 配信に対応済み
  （`VITE_BASE_PATH=/ghost-drive/` でビルド。manifest の `start_url` / `scope` は
  相対指定、service worker の登録パスと scope は `import.meta.env.BASE_URL` 追従）。
- デプロイ用ワークフローは例ファイル `docs/pages-workflow.example.yml` として置いてある。
  Muse の GitHub App には Workflows 権限がなく `.github/workflows/` 配下へ push できないため、
  実ファイルの配置はブラウザ経由で行う（下記手順 2）。

## 公開すると何が見えるか

- 見えるもの: **アプリの画面と、リポジトリのソースコード**（public 化した場合）。
- 見えないもの: **走行記録**。記録は各端末のブラウザ内 `localStorage` に保存され、
  サーバーへ送信されない。公開ページを開いた人の端末にも、その人の記録しか残らない。
- 位置情報はブラウザの許可を取った端末上でのみ使われ、外部送信は地図タイル取得のみ。

## 公開手順（人間の判断・作業）

1. **public 化の判断**: リポジトリ Settings → General → Danger Zone →
   「Change repository visibility」で public にする。
   ソースコードが誰でも読めるようになる点を確認してから行う。
2. **ワークフロー追加**: `docs/pages-workflow.example.yml` の内容を、
   ブラウザ（GitHub の Web UI）で `.github/workflows/pages.yml` として追加する
   （このPRのブランチ、またはマージ後の `main` に対して）。
   追加後は例ファイル（`docs/pages-workflow.example.yml`）は残しても害はないが、
   二重管理を避けるなら同じタイミングで削除する。
3. **Pages 設定**: リポジトリ Settings → Pages → Build and deployment の
   Source で **「GitHub Actions」** を選択する。
4. `main` への push（または Actions 画面から手動実行）でワークフローが動き、
   https://r10auto.github.io/ghost-drive/ に公開される。
   初回は反映まで数分かかることがある。
5. 実機で公開 URL を開き、「ホーム画面に追加」で PWA としてインストールできること、
   機内モードでも画面が開くこと（地図タイルは表示されない）を確認する。

## ローカル確認

```bash
npm run build                                  # base='/'（開発・E2E用）
VITE_BASE_PATH=/ghost-drive/ npm run build     # Pages 用。dist/index.html の
                                               # アセットパスが /ghost-drive/ 配下になる
npm run test:e2e                               # manifest / SW / オフライン起動を含む全件
```
