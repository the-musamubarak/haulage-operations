import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'
/** The browser demo runs the server's rules in the page, with storage and sign-in swapped for versions that need no server. */
const browserDemo: Plugin = { name: 'browser-demo', enforce: 'pre', resolveId: (id, from) => (from?.includes('/server/') && ['./store', './auth'].includes(id) ? fileURLToPath(new URL(`./src/demo/${id.slice(2)}.ts`, import.meta.url)) : undefined) }
const ABOUT = 'Follow every tanker load from the depot to the customer, and see what went missing on the way. A working demo with made-up data, by Zorbit Technology.'
const SITE = 'https://haulage-operations.vercel.app/'
/** What a shared link to the demo shows. */
const shareTags: Plugin = { name: 'share-tags', transformIndexHtml: html => ({ html: html.replace(/<title>.*<\/title>/, '<title>Litremark, operations software for petroleum haulage</title>').replace('#DBE2DF', '#00553B'), tags: [['description', ABOUT], ['twitter:card', 'summary_large_image']].map(([name, content]) => ({ tag: 'meta', attrs: { name, content } })).concat([['og:type', 'website'], ['og:url', SITE], ['og:title', 'Litremark: know where every litre went'], ['og:description', ABOUT], ['og:image', SITE + 'brand/share.jpg']].map(([property, content]) => ({ tag: 'meta', attrs: { property, content } as any }))) }) }
export default defineConfig(({ isSsrBuild, mode }) => ({ plugins: [react(), ...(mode === 'demo' ? [browserDemo, shareTags] : [])], resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } }, server: { proxy: { '/api': 'http://127.0.0.1:3000' } }, ssr: { noExternal: true, target: 'node' }, build: { copyPublicDir: !isSsrBuild, chunkSizeWarningLimit: 1500 } }))
