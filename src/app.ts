import { mountEditor, type EditorController } from './editor'
import { saveLocalPage, loadLocalPage } from './local-pages'
import { showArticle } from './reader'
import { rememberOwnedArticle } from './device'
import type { Article } from './article/types'

let editor: EditorController | null = null
let readerCleanup: (() => void) | null = null
let pendingEdit: { article: Article; slug: string } | null = null
let renderVersion = 0

export function startApp(root: HTMLElement): void {
  window.addEventListener('popstate', () => render(root))
  render(root)
  document.body.classList.remove('loading')
}

function routeSlug(): string | null {
  const path = location.pathname.replace(/^\/+|\/+$/g, '')
  if (!path || path === 'index.html') return null
  try {
    return decodeURIComponent(path)
  } catch {
    return path
  }
}

function render(root: HTMLElement): void {
  const version = ++renderVersion
  readerCleanup?.()
  readerCleanup = null
  const slug = routeSlug()
  if (!slug) {
    const editing = pendingEdit
    pendingEdit = null
    editor?.destroy()
    editor = mountEditor(root, {
      initial: editing?.article ?? null,
      onPublish: (article) => void publish(root, article, editing?.slug),
    })
    return
  }

  editor?.destroy()
  editor = null
  root.innerHTML = '<div class="tl_page_wrap"><div class="article_loading" aria-label="Loading article"></div></div>'
  void openArticle(root, slug, version)
}

async function openArticle(root: HTMLElement, slug: string, version: number): Promise<void> {
  try {
    const article = await loadLocalPage(slug)
    if (version !== renderVersion) return
    if (!article) {
      root.innerHTML = `
        <div class="tl_page_wrap not_found_page">
          <a class="text_button" href="/">New article</a>
          <p>This article could not be found.</p>
        </div>
      `
      return
    }
    readerCleanup = showArticle(root, article, slug, {
      onEdit: (article, pageSlug) => {
        pendingEdit = { article, slug: pageSlug }
        history.pushState({}, '', '/')
        render(root)
      },
    })
  } catch {
    if (version !== renderVersion) return
    root.innerHTML = `
      <div class="tl_page_wrap not_found_page">
        <a class="text_button" href="/">New article</a>
        <p>Could not open the locally stored article.</p>
      </div>
    `
  }
}

async function publish(root: HTMLElement, article: Article, existingSlug?: string): Promise<void> {
  const activeEditor = editor
  activeEditor?.setPublishing(true)
  try {
    const publishedArticle = { ...article, createdAt: new Date().toISOString() }
    const slug = await saveLocalPage(publishedArticle, existingSlug)
    rememberOwnedArticle(slug)
    activeEditor?.discardDraft()
    history.pushState({}, '', `/${encodeURIComponent(slug)}`)
    render(root)
  } catch (error) {
    activeEditor?.showError(error instanceof Error ? error.message : 'Could not publish locally')
  } finally {
    activeEditor?.setPublishing(false)
  }
}
