import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
export default defineConfig(({ isSsrBuild }) => ({ plugins: [react()], resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } }, server: { proxy: { '/api': 'http://127.0.0.1:3000' } }, ssr: { noExternal: true, target: 'node' }, build: { copyPublicDir: !isSsrBuild, chunkSizeWarningLimit: 1500 } }))
