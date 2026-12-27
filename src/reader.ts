import { renderArticleHtml, formatDate } from './article/render'
import type { Article } from './article/types'
import { isOwnedArticle } from './device'
import { graphViewerRuntime } from './math/viewer-runtime'

export function showArticle(host: HTMLElement, article: Article, slug: string, hooks: {
  onEdit: (article: Article, slug: string) => void
}): () => void {
  const owned = isOwnedArticle(slug)
  const corner = owned ? `
      <div class="corner reader_corner">
        <button type="button" class="text_button" id="share">Share</button>
        <button type="button" class="text_button" id="edit">Edit</button>
        <div class="error_msg" id="error" role="status"></div>
      </div>` : ''
  host.innerHTML = `
    <div class="tl_page_wrap">${corner}
      <article class="tl_article">
        <header class="tl_article_header">
          <h1 dir="auto"></h1>
          <address dir="auto"></address>
        </header>
        <div class="tl_article_content" dir="auto"></div>
      </article>
    </div>
  `
  const heading = host.querySelector('h1') as HTMLElement
  const address = host.querySelector('address') as HTMLElement
  const content = host.querySelector('.tl_article_content') as HTMLElement
  heading.textContent = article.title
  if (article.author) {
    const author = document.createElement('span')
    author.textContent = article.author
    address.append(author)
  }
  const date = formatDate(article.createdAt)
  if (date) {
    const time = document.createElement('time')
    time.dateTime = article.createdAt
    time.textContent = date
    address.append(time)
  }
  content.innerHTML = renderArticleHtml(article)
  const cleanupGraphViewer = graphViewerRuntime()

  if (!owned) return cleanupGraphViewer

  host.querySelector('#share')?.addEventListener('click', async () => {
    const url = `${location.origin}/${encodeURIComponent(slug)}`
    try {
      if (navigator.share) await navigator.share({ title: article.title, url })
      else if (navigator.clipboard) await navigator.clipboard.writeText(url)
      else window.prompt('Article link', url)
      flash(host, 'Link copied')
    } catch {
      flash(host, url)
    }
  })
  host.querySelector('#edit')?.addEventListener('click', () => hooks.onEdit(article, slug))
  return cleanupGraphViewer
}

function flash(host: HTMLElement, message: string): void {
  const status = host.querySelector('#error')
  if (!(status instanceof HTMLElement)) return
  status.textContent = message
  status.classList.add('shown', 'note')
  window.setTimeout(() => status.classList.remove('shown', 'note'), 2500)
}
