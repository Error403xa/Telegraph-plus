import { defineConfig } from 'vite'
import { resolve } from 'node:path'
import { localArticleMiddleware } from './server/local-articles.js'

const localArticles = localArticleMiddleware(resolve(process.cwd(), '.local-pages'))

// Vite, not bun build: the app is a static site with a base path that has to
// work on GitHub Pages and on an IPFS gateway, plus CSS and files from public/.
// Vite rewrites those asset URLs and gives us a dev server. Bun stays the
// package manager and the test runner.
export default defineConfig({
  base: './',
  plugins: [{
    name: 'local-article-storage',
    configureServer(server) {
      server.middlewares.use(localArticles)
    },
    configurePreviewServer(server) {
      server.middlewares.use(localArticles)
    },
  }],
  server: { host: '0.0.0.0', port: 5173 },
  preview: { host: '0.0.0.0', port: 4173 },
  build: {
    outDir: 'dist',
    sourcemap: true,
    target: 'es2022',
  },
})
