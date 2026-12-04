import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The back office (docs/RECIPE-PACKS.md). In production Caddy serves the build on its own host
// (admin.tabooki.xyz) next to the same /api. In development this server proxies /api to the
// local stack (https://localhost, whose certificate is Caddy's own: not checked here).
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: {
    host: '127.0.0.1',
    port: 5176,
    strictPort: true,
    proxy: {
      '/api': { target: 'https://localhost', secure: false, changeOrigin: true },
    },
  },
})
