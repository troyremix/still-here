import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'
import { sitePath } from './site-path'

export default defineConfig(({ mode }) => {
  const base = sitePath(mode)
  return {
    base,
    plugins: [
      react(),
      VitePWA({
        registerType: 'prompt',
        injectRegister: 'auto',
        scope: base,
        // The Workbox PNG glob includes the manifest icons at both deployment paths.
        includeManifestIcons: false,
        manifest: {
          id: base,
          name: '照旧 · Still Here',
          short_name: '照旧',
          description: '记录同一角度下的不同日子',
          lang: 'zh-CN',
          start_url: base,
          scope: base,
          display: 'standalone',
          background_color: '#24040b',
          theme_color: '#24040b',
          icons: [192, 512].map((n) => ({
            src: base + 'still-' + n + '.png',
            sizes: n + 'x' + n,
            type: 'image/png',
            purpose: 'any maskable',
          })),
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,svg,png,webp,jpg,woff,woff2}'],
          // The gallery uses only local photos. Keep archived demo assets out of the offline install.
          globIgnores: ['images/*.webp', 'fonts/book.woff'],
          navigateFallback: base + 'index.html',
          cleanupOutdatedCaches: true,
          clientsClaim: true,
        },
      }),
    ],
    build: { target: 'safari17', outDir: mode === 'pages' || base !== '/' ? 'dist-pages' : 'dist' },
    worker: { format: 'es' },
  }
})
