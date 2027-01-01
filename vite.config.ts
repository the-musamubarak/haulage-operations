import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
/** The browser demo runs the server's rules in the page, with storage and sign-in swapped for versions that need no server. */
const browserDemo: Plugin = { name: 'browser-demo', enforce: 'pre', resolveId: (id, from) => (from?.includes('/server/') && ['./store', './auth'].includes(id) ? fileURLToPath(new URL(`./src/demo/${id.slice(2)}.ts`, import.meta.url)) : undefined) }
export default defineConfig(({ isSsrBuild, mode }) => ({ plugins: [react(), ...(mode === 'demo' ? [browserDemo] : [])], resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } }, server: { proxy: { '/api': 'http://127.0.0.1:3000' } }, ssr: { noExternal: true, target: 'node' }, build: { copyPublicDir: !isSsrBuild, chunkSizeWarningLimit: 1500 } }))
