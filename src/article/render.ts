import type { Article, Block } from './types'
import { escapeHtml, inlinesToText, isDirectoryImagePath, isImageDataUrl, renderInlines } from './text'
import {
  analyzeMathExpression,
  clampGraphHeight,
  clampGraphOffsetX,
  clampGraphOffsetY,
  clampGraphView,
  clampGraphWidth,
  graphParameterDomain,
  parameterEnvironment,
} from '../math/expression'
import { MATH_COPY_SCRIPT } from '../math/copy'
import { renderFormulaHtml } from '../math/formula'
import { curveBounds, renderGraphSvg } from '../math/plot'
import { graphViewerRuntime } from '../math/viewer-runtime'

export function formatDate(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

export function renderBlockHtml(block: Block): string {
  switch (block.type) {
    case 'p':
      return `<p>${renderInlines(block.inlines)}</p>`
    case 'h3':
      return `<h3>${escapeHtml(block.text)}</h3>`
    case 'h4':
      return `<h4>${escapeHtml(block.text)}</h4>`
    case 'quote':
      return `<blockquote>${renderInlines(block.inlines)}</blockquote>`
    case 'pull':
      return `<aside>${renderInlines(block.inlines)}</aside>`
    case 'code':
      return `<pre>${escapeHtml(block.text)}</pre>`
    case 'hr':
      return '<hr>'
    case 'image': {
      if (!isDirectoryImagePath(block.src) && !isImageDataUrl(block.src)) return ''
      const src = isDirectoryImagePath(block.src) ? `./${block.src}` : block.src
      const caption = block.caption.trim()
        ? `<figcaption>${escapeHtml(block.caption.trim())}</figcaption>`
        : ''
      return `<figure><div class="figure_wrapper"><img src="${escapeHtml(src)}" alt="${escapeHtml(block.caption.trim())}"></div>${caption}</figure>`
    }
    case 'embed':
      return `<figure><div class="iframe_wrap"><div class="iframe_helper"><iframe src="${escapeHtml(block.src)}" allowfullscreen frameborder="0"></iframe></div></div></figure>`
    case 'graph': {
      const width = clampGraphWidth(block.width)
      const height = clampGraphHeight(block.height)
      const offsetX = clampGraphOffsetX(block.offsetX ?? 0)
      const offsetY = clampGraphOffsetY(block.offsetY ?? 0)
      const view = clampGraphView(block.view)
      const spec = analyzeMathExpression(block.expression).graph
      const runtime = spec ? {
        x: spec.expression,
        dim: spec.dimension,
        k: spec.kind,
        r: spec.rhs,
        y: spec.rhsY ?? null,
        p: spec.parameter ?? null,
        e: parameterEnvironment(spec),
        d: graphParameterDomain(spec),
        b: spec.dimension === 2 ? curveBounds(spec) : { halfX: 1, halfY: 1, uniform: false },
      } : null
      const style = `--graph-width:${width}%;--graph-height:${height}px;--graph-offset-x:${offsetX}%;--graph-offset-y:${offsetY}px`
      const runtimeAttr = runtime ? ` data-graph-runtime="${escapeHtml(JSON.stringify(runtime))}"` : ''
      return `<figure class="graph_block" data-dimension="${block.dimension}" data-expression="${escapeHtml(block.expression)}" data-zoom="${view.zoom}" data-pan-x="${view.panX}" data-pan-y="${view.panY}"${runtimeAttr} style="${style}"><div class="graph_canvas">${renderGraphSvg({ expression: block.expression, dimension: block.dimension, view, width: 640 * width / 100, height })}</div></figure>`
    }
    case 'formula':
      return `<div class="math_formula" data-math-src="${escapeHtml(block.expression)}" data-expression="${escapeHtml(block.expression)}" role="math" aria-label="${escapeHtml(block.expression)}">${renderFormulaHtml(block.expression)}</div>`
  }
}

export function renderArticleHtml(article: Article): string {
  return article.blocks.map(renderBlockHtml).join('\n')
}

const PAGE_CSS = `
:root {
  color-scheme: light dark;
  --ul-red: #b4232a;
  --ul-blue: #2553a8;
  --ul-yellow-bg: #fff1a6;
  --ul-yellow-ink: #1a1a1a;
  --graph-bg: #fff;
  --graph-grid: #d6dbe1;
  --graph-axis: #2f3740;
  --graph-text: #3f4852;
  --graph-curve: #1d5fc7;
  --graph-surface: #3f78d6;
  --graph-mesh: #1d5fc7;
  --graph-border: #e38b2c;
}
html, body { margin: 0; padding: 0; overflow-x: hidden; background: #fff; }
html, body, *, *::before, *::after { -webkit-tap-highlight-color: transparent; }
body { color: rgba(0,0,0,.8); }
.tl_page_wrap { max-width: 732px; margin: 0 auto; padding: 28px 0 64px; }
.ta_header h1, .tac h3, .tac h4, .tac figcaption, address {
  font-family: CustomSansSerif, "Lucida Grande", Arial, sans-serif;
}
.ta_header h1 {
  font-weight: 700; font-size: 32px; line-height: 34px; margin: 21px 21px 12px; color: #222;
}
address { font-style: normal; font-size: 15px; line-height: 18px; color: #79828B; margin: 12px 21px 20px; }
address time:before { content: "•"; padding: 0 7px; }
.tac, .tac p, .tac blockquote, .tac aside {
  font-family: CustomSerif, Georgia, Cambria, "Times New Roman", serif;
  font-size: 18px; line-height: 1.58; margin: 0;
}
.tac p { margin: 0 21px 12px; white-space: pre-wrap; word-wrap: break-word; }
.tac a[href] { color: inherit; text-decoration: none; border-bottom: .1em solid rgba(0,0,0,.7); }
.tac u[data-underline="red"], .tac u[data-underline="blue"], .tac u[data-underline="black"] {
  text-decoration-line: underline; text-decoration-thickness: .09em; text-underline-offset: .16em; text-decoration-skip-ink: auto;
}
.tac u[data-underline="red"] { text-decoration-color: var(--ul-red); }
.tac u[data-underline="blue"] { text-decoration-color: var(--ul-blue); }
.tac u[data-underline="black"] { text-decoration-color: currentColor; }
.tac u[data-underline="yellow"] {
  text-decoration: none; background: var(--ul-yellow-bg); color: var(--ul-yellow-ink);
  padding: 0 .08em; border-radius: 2px; box-decoration-break: clone; -webkit-box-decoration-break: clone;
}
.tac s, .tac del, .tac strike { text-decoration-line: line-through; text-decoration-thickness: .09em; text-decoration-skip-ink: auto; }
.tac h3, .tac h4 { font-weight: 700; font-size: 28px; margin: 18px 21px 9px; }
.tac h4 { font-size: 24px; margin: 18px 21px 7px; }
.tac blockquote {
  margin: 18px 21px 16px 0; padding-left: 15px; border-left: 3px solid #000; font-style: italic;
}
@media (max-width: 720px) { .tac blockquote { margin-left: 21px; } }
.tac aside {
  font-size: 21px; color: rgba(0,0,0,.6); margin: 18px 21px 16px; padding: 0 18px; text-align: center; font-style: italic;
}
.tac pre, .tac code { font-family: Menlo, "Courier New", Courier, monospace; font-size: 16px; background: #F5F8FC; }
.tac code { padding: 1px 3px; }
.tac pre { margin: 14px 0; padding: 7px 21px; white-space: pre-wrap; }
.tac hr { width: 50%; margin: 30px auto; border: none; border-top: 1px solid #c9cdd1; }
.tac figure { margin: 0 21px 16px; text-align: center; }
.tac img, .tac iframe { max-width: 100%; }
.tac figcaption { font-size: 15px; color: #79828B; padding: 12px 21px 0; line-height: 18px; }
.tac figure.graph_block {
  width: min(var(--graph-width, 82%), calc(100% - 42px));
  height: var(--graph-height, 320px);
  margin: 10px auto 18px;
  position: relative;
  left: var(--graph-offset-x, 0%);
  top: var(--graph-offset-y, 0px);
  border: 2px solid transparent;
  border-radius: 4px;
  background: var(--graph-bg);
  overflow: hidden;
  line-height: 0;
  cursor: grab;
  touch-action: none;
}
.tac figure.graph_block.panning { cursor: grabbing; }
.tac .graph_canvas { width: 100%; height: 100%; overflow: hidden; line-height: 0; }
.tac figure.graph_block svg { display: block; width: 100%; height: 100%; }
.math_inline {
  display: inline;
  font-family: "Cambria Math", "STIX Two Math", "Latin Modern Math", "Times New Roman", Georgia, serif;
  white-space: nowrap;
  vertical-align: baseline;
}
.math_inline .math_expr { display: inline; }
.tac .math_formula {
  margin: 14px 21px 18px;
  padding: 8px 4px;
  text-align: center;
  font-family: "Cambria Math", "STIX Two Math", "Latin Modern Math", "Times New Roman", Georgia, serif;
  font-size: clamp(20px, 5vw, 26px);
  line-height: 1.5;
  color: inherit;
  overflow-x: auto;
  overflow-y: hidden;
  white-space: nowrap;
  scrollbar-width: thin;
  -webkit-overflow-scrolling: touch;
}
.math_expr { display: inline-block; }
.math-var { font-style: italic; }
.math-num, .math-fn, .math-const { font-style: normal; }
.math-op { padding: 0 .14em; }
.math-rel { padding: 0 .3em; }
.math-comma { padding-right: .22em; }
.math-frac { display: inline-flex; flex-direction: column; vertical-align: middle; text-align: center; font-size: .9em; line-height: 1.15; margin: 0 .12em; }
.math-frac > .math-num { padding: 0 .18em .06em; }
.math-frac > .math-den { padding: .06em .18em 0; border-top: 1.4px solid currentColor; }
.math-sqrt { display: inline-flex; align-items: flex-start; vertical-align: middle; margin: 0 .08em; }
.math-radical { font-size: 1.18em; line-height: 1; }
.math-radicand { border-top: 1.4px solid currentColor; padding: .04em .16em 0 .08em; line-height: 1.15; }
.math-root-index { font-size: .55em; vertical-align: super; margin-right: -.28em; }
.math-sup { font-size: .68em; line-height: 0; vertical-align: super; padding-left: .04em; }
.math-sub { font-size: .68em; line-height: 0; vertical-align: sub; padding-left: .04em; }
.math-paren { display: inline-block; }
.math-abs { display: inline-block; padding: 0 .08em; }
.iframe_wrap { position: relative; max-width: 100%; }
.iframe_helper { position: relative; padding-top: 56.25%; }
.iframe_helper iframe { position: absolute; inset: 0; width: 100%; height: 100%; border: 0; }
@media (prefers-color-scheme: dark) {
  :root {
    --ul-red: #d85a60; --ul-blue: #5c8fe0;
    --graph-bg: #1f1f1f;
    --graph-grid: #343a41;
    --graph-axis: #c3ccd5;
    --graph-text: #a9b3bd;
    --graph-curve: #7fb0ff;
    --graph-surface: #5d93e8;
    --graph-mesh: #7da9ef;
    --graph-border: #f0a046;
  }
  html, body { background: #191919; }
  body { color: rgba(255,255,255,.85); }
  .ta_header h1 { color: rgba(255,255,255,.92); }
  address, .tac figcaption { color: #9aa2aa; }
  .tac a[href] { border-bottom-color: rgba(255,255,255,.7); }
  .tac blockquote { border-left-color: rgba(255,255,255,.85); }
  .tac aside { color: rgba(255,255,255,.64); }
  .tac pre, .tac code { background: #25292e; }
  .tac hr { border-top-color: #3c4043; }
  ::selection { background: #3c3c3c; }
}
`.trim()

export function renderPublishedHtml(article: Article, extraCss = ''): string {
  const safeCss = extraCss.replace(/<\/style/gi, '<\\/style')
  const graphScript = graphViewerRuntime.toString().replace(/<\/script/gi, '<\\/script')
  const title = escapeHtml(article.title)
  const author = escapeHtml(article.author)
  const description = escapeHtml(descriptionOf(article))
  const date = formatDate(article.createdAt)
  const authorHtml = author
    ? `<a rel="author">${author}</a>${date ? `<time datetime="${escapeHtml(article.createdAt)}">${escapeHtml(date)}</time>` : ''}`
    : (date ? `<time datetime="${escapeHtml(article.createdAt)}">${escapeHtml(date)}</time>` : '')
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#ffffff" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#191919" media="(prefers-color-scheme: dark)">
<title>${title}</title>
<meta name="description" content="${description}">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:type" content="article">
<style>${safeCss}\n${PAGE_CSS}</style>
</head>
<body>
<div class="tl_page_wrap">
<main class="ta">
<header class="ta_header">
<h1 dir="auto">${title}</h1>
<address dir="auto">${authorHtml}</address>
</header>
<article class="tac" dir="auto">
${renderArticleHtml(article)}
</article>
</main>
</div>
<script>${MATH_COPY_SCRIPT}</script>
<script>(${graphScript})();</script>
</body>
</html>`
}

export function descriptionOf(article: Article): string {
  const parts: string[] = []
  for (const block of article.blocks) {
    if (block.type === 'p' || block.type === 'quote' || block.type === 'pull') {
      parts.push(inlinesToText(block.inlines))
    } else if (block.type === 'h3' || block.type === 'h4' || block.type === 'code') {
      parts.push(block.text)
    }
    if (parts.join(' ').length > 160) break
  }
  return parts.join(' ').replace(/\s+/g, ' ').trim().slice(0, 140)
}
