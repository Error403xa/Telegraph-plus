import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'
import { localArticleMiddleware } from './local-articles.js'

const dist = resolve(process.cwd(), 'dist')
const articles = localArticleMiddleware(resolve(process.cwd(), '.local-pages'))
const port = Number.parseInt(process.env.PORT || '5173', 10)
const mimeTypes: Record<string, string> = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
}

async function serveStatic(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse): Promise<void> {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.end('Method not allowed')
    return
  }
  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`).pathname)
  } catch {
    res.statusCode = 400
    res.end('Invalid URL')
    return
  }
  const requested = resolve(dist, `.${pathname}`)
  const safePath = requested === dist || requested.startsWith(`${dist}${sep}`)
  let file = safePath ? requested : resolve(dist, 'index.html')
  try {
    if (!(await stat(file)).isFile()) file = resolve(dist, 'index.html')
  } catch {
    file = resolve(dist, 'index.html')
  }
  try {
    const bytes = await readFile(file)
    res.statusCode = 200
    res.setHeader('content-type', mimeTypes[extname(file).toLowerCase()] || 'application/octet-stream')
    res.setHeader('cache-control', extname(file) === '.html' ? 'no-cache' : 'public, max-age=3600')
    res.setHeader('content-length', bytes.byteLength)
    res.end(req.method === 'HEAD' ? undefined : bytes)
  } catch {
    res.statusCode = 503
    res.end('Build the site first with bun run build')
  }
}

const server = createServer((req, res) => {
  void articles(req, res, () => void serveStatic(req, res))
})

server.listen(port, '0.0.0.0', () => {
  console.log(`Telegraph listening on http://0.0.0.0:${port}`)
})
