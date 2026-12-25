import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'VITE_')
  const target = (env.VITE_API_URL || 'http://127.0.0.1:8000').replace(/\/+$/, '')
  const httpProxy = { target, changeOrigin: true }
  const wsProxy = { target, ws: true, changeOrigin: false }

  return {
    plugins: [react(), tailwindcss()],
    server: {
      host: true,
      proxy: {
        '/auth': httpProxy,
        '/api': httpProxy,
        '/health': httpProxy,
        '/ws': wsProxy,
      },
    },
    preview: {
      proxy: {
        '/auth': httpProxy,
        '/api': httpProxy,
        '/health': httpProxy,
        '/ws': wsProxy,
      },
    },
    build: {
      target: 'es2022',
      cssCodeSplit: true,
      sourcemap: false,
    },
  }
})
