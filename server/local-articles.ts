import { randomUUID } from 'node:crypto'
import { link, mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { parseArticle } from '../src/article/model.js'
import type { Article } from '../src/article/types.js'
import { pageSlug } from '../src/local-pages.js'

const MAX_BODY_BYTES = 32 * 1024 * 1024
const SAFE_SLUG = /^[\p{L}\p{N}-]+$/u

function validSlug(value: string): boolean {
  return SAFE_SLUG.test(value) && Buffer.byteLength(value, 'utf8') <= 180
}

function reply(res: ServerResponse, status: number, value: unknown): void {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify(value))
}

async function readBody(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    const bytes = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    size += bytes.byteLength
    if (size > MAX_BODY_BYTES) throw new Error('Article exceeds the 32 MB request limit')
    chunks.push(bytes)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
}

async function atomicSave(directory: string, slug: string, article: Article, createOnly: boolean): Promise<boolean> {
  const temporary = resolve(directory, `.${randomUUID()}.tmp`)
  const target = resolve(directory, `${slug}.json`)
  await writeFile(temporary, JSON.stringify(article), { flag: 'wx' })
  try {
    if (createOnly) {
      try {
        await link(temporary, target)
        return true
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false
        throw error
      }
    }
    await rename(temporary, target)
    return true
  } finally {
    await unlink(temporary).catch(() => undefined)
  }
}

export function localArticleMiddleware(directory: string) {
  return async (req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> => {
    let url: URL
    try {
      url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`)
    } catch {
      reply(res, 400, { error: 'Invalid request URL' })
      return
    }
    if (url.pathname !== '/api/articles' && !url.pathname.startsWith('/api/articles/')) {
      next()
      return
    }

    if (req.method === 'GET' && url.pathname.startsWith('/api/articles/')) {
      let slug: string
      try {
        slug = decodeURIComponent(url.pathname.slice('/api/articles/'.length))
      } catch {
        reply(res, 400, { error: 'Invalid article link' })
        return
      }
      if (!validSlug(slug)) {
        reply(res, 400, { error: 'Invalid article link' })
        return
      }
      try {
        const article = parseArticle(JSON.parse(await readFile(resolve(directory, `${slug}.json`), 'utf8')))
        reply(res, 200, { article })
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'ENOENT') reply(res, 404, { error: 'Article not found' })
        else reply(res, 500, { error: 'Could not read the locally stored article' })
      }
      return
    }

    if (req.method !== 'POST' || url.pathname !== '/api/articles') {
      reply(res, 405, { error: 'Method not allowed' })
      return
    }

    let input: { article?: unknown; slug?: unknown }
    let article: Article
    try {
      input = await readBody(req) as { article?: unknown; slug?: unknown }
      article = parseArticle(input?.article)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Invalid article'
      reply(res, message.includes('32 MB') ? 413 : 400, { error: message })
      return
    }
    try {
      await mkdir(directory, { recursive: true })

      if (typeof input.slug === 'string') {
        if (!validSlug(input.slug)) {
          reply(res, 400, { error: 'Invalid article link' })
          return
        }
        await atomicSave(directory, input.slug, article, false)
        reply(res, 200, { slug: input.slug })
        return
      }

      const base = pageSlug(article.title, article.createdAt)
      for (let suffix = 1; suffix < 10000; suffix += 1) {
        const slug = suffix === 1 ? base : `${base}-${suffix}`
        if (!validSlug(slug)) throw new Error('Article title is too long for a local link')
        if (await atomicSave(directory, slug, article, true)) {
          reply(res, 201, { slug })
          return
        }
      }
      reply(res, 409, { error: 'Could not find an available article link' })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not publish locally'
      reply(res, 500, { error: message })
    }
  }
}
