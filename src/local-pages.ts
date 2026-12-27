import type { Article } from './article/types.js'

export function pageSlug(title: string, createdAt: string): string {
  const date = new Date(createdAt)
  if (Number.isNaN(date.getTime())) throw new Error('Invalid publication date')
  const titlePart = title
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
  return `${titlePart || 'article'}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`
}

export async function saveLocalPage(article: Article, existingSlug?: string): Promise<string> {
  const response = await fetch('/api/articles', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ article, slug: existingSlug }),
  })
  const result = await response.json() as { slug?: string; error?: string }
  if (!response.ok || !result.slug) throw new Error(result.error || 'Could not publish locally')
  return result.slug
}

export async function loadLocalPage(slug: string): Promise<Article | null> {
  const response = await fetch(`/api/articles/${encodeURIComponent(slug)}`)
  if (response.status === 404) return null
  const result = await response.json() as { article?: Article; error?: string }
  if (!response.ok || !result.article) throw new Error(result.error || 'Could not read the article')
  return result.article
}
