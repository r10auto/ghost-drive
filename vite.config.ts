import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

// GitHub Pages のサブパス配信では VITE_BASE_PATH=/ghost-drive/ を指定する。
// 未指定時は '/'（ローカル開発・E2E は従来どおり）。
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', 'VITE_')
  const basePath = env.VITE_BASE_PATH ?? '/'
  const base = basePath.endsWith('/') ? basePath : `${basePath}/`

  return {
    base,
    plugins: [react()],
    server: {
      allowedHosts: ['0f38e492-e761-4dd4-a76d-c7f214522682--5173.eastus.adcproxy.io'],
    },
  }
})
