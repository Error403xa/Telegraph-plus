export const OWNED_ARTICLES_KEY = 'telegraph.owned-articles.v1'

export type StorageLike = {
  getItem: (key: string) => string | null
  setItem: (key: string, value: string) => void
}

export function parseOwnedArticles(raw: string | null): string[] {
  if (!raw) return []
  try {
    const value = JSON.parse(raw) as unknown
    if (!Array.isArray(value)) return []
    return [...new Set(value.filter((item): item is string => typeof item === 'string' && item.length > 0))]
  } catch {
    return []
  }
}

function browserStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

export function rememberOwnedArticle(slug: string, storage: StorageLike | null = browserStorage()): void {
  if (!slug || !storage) return
  const owned = parseOwnedArticles(storage.getItem(OWNED_ARTICLES_KEY))
  if (owned.includes(slug)) return
  owned.push(slug)
  try {
    storage.setItem(OWNED_ARTICLES_KEY, JSON.stringify(owned.slice(-500)))
  } catch {
    // The article is still readable; ownership simply cannot be persisted.
  }
}

export function isOwnedArticle(slug: string, storage: StorageLike | null = browserStorage()): boolean {
  if (!slug || !storage) return false
  return parseOwnedArticles(storage.getItem(OWNED_ARTICLES_KEY)).includes(slug)
}
