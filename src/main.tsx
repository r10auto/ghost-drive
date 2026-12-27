import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import './styles.css'

// PWA: 本番ビルドのみ service worker を登録する（開発時はキャッシュで混乱しないよう登録しない）。
// 登録パスと scope は base（GitHub Pages のサブパス等）に追従させる。
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(() => {
        // SW 登録に失敗してもアプリ自体は通常どおり動作させる
      })
  })
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
