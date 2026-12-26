import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  server: {
    allowedHosts: ['0f38e492-e761-4dd4-a76d-c7f214522682--5173.eastus.adcproxy.io'],
  },
})
