import { blockElement, readArticle } from './article/model'
import { UNDERLINE_COLORS, type Article, type UnderlineColor } from './article/types'
import { inlinesFromElement, normalizeLinkInput, sanitizeEmbed, sanitizeHref, sanitizeUnderlineColor } from './article/text'
import {
  analyzeMathExpression,
  clampGraphOffsetX,
  clampGraphOffsetY,
  clampGraphView,
  DEFAULT_GRAPH_HEIGHT,
  DEFAULT_GRAPH_WIDTH,
  evaluateNumericExpression,
  formatMathNumber,
  type MathAnalysis,
} from './math/expression'
import { renderFormulaHtml, updateExponentSource } from './math/formula'
import { renderGraphSvg } from './math/plot'
import { mathCopyTextFromRange } from './math/copy'

const DRAFT_KEY = 'telegraph.draft.v1'
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const UNDERLINE_SELECTOR = 'u[data-underline], u, ins'
const STRIKE_SELECTOR = 's, del, strike'

function isUnderlineElement(el: Element): boolean {
  return el.tagName === 'U' || el.tagName === 'INS'
}

function isStrikeElement(el: Element): boolean {
  return el.tagName === 'S' || el.tagName === 'DEL' || el.tagName === 'STRIKE'
}

function usesUnderlineTapCycle(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(hover: none), (pointer: coarse)').matches
}

export type EditorController = {
  destroy: () => void
  getArticle: () => Article
  setPublishing: (publishing: boolean) => void
  showError: (message: string) => void
  discardDraft: () => void
}

export function loadDraft(): Article | null {
  try {
    const raw = localStorage.getItem(DRAFT_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as Article
    if (!parsed || parsed.version !== 1 || !Array.isArray(parsed.blocks)) return null
    return parsed
  } catch {
    return null
  }
}

export function saveDraft(article: Article): void {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(article))
  } catch {
    // A draft with large images can exceed localStorage. Publishing still works.
  }
}

export function clearDraft(): void {
  localStorage.removeItem(DRAFT_KEY)
}

export function mountEditor(host: HTMLElement, hooks: {
  initial: Article | null
  onPublish: (article: Article) => void
}): EditorController {
  host.innerHTML = `
    <div class="tl_page_wrap">
      <article class="tl_article tl_article_edit" id="article">
        <h1 class="field title empty" id="title" contenteditable="plaintext-only" data-placeholder="Title" dir="auto"></h1>
        <address class="field author empty" id="author" contenteditable="plaintext-only" data-placeholder="Your name" dir="auto"></address>
        <div class="tl_article_content" id="body" dir="auto"></div>
      </article>
      <div class="corner">
        <button type="button" class="button publish_button" id="publish">Publish</button>
        <div class="error_msg" id="error" role="alert"></div>
      </div>
      <div class="tl_tooltip" id="toolbar">
        <div class="buttons">
          <span class="button_hover" aria-hidden="true"></span>
          <span class="button_group">
            ${toolButton('bold', 'Bold')}${toolButton('italic', 'Italic')}${toolButton('link', 'Link')}
          </span>
          <span class="button_group">
            ${toolButton('h', 'Header', 'h3')}${toolButton('h2', 'Subheader', 'h4')}${toolButton('quote', 'Quote')}
          </span>
          <span class="button_group">
            ${toolButton('underline', 'Underline')}${toolButton('strike', 'Strikethrough')}
          </span>
          <span class="button_group">
            ${toolButton('graph', 'Insert function graph')}${toolButton('formula', 'Render formula')}
          </span>
        </div>
        <div class="prompt">
          <button type="button" class="close" aria-label="Close"></button>
          <input class="prompt_input" type="url" placeholder="Paste or type a link...">
        </div>
      </div>
      <div class="tl_blocks" id="blocks">
        <div class="buttons">
          <button type="button" id="_image_button" data-act="image" aria-label="Add image"></button>
          <button type="button" id="_embed_button" data-act="embed" aria-label="Insert video link"></button>
        </div>
      </div>
    </div>
    <div class="math_ruler" id="math_ruler" role="dialog" aria-label="Adjust exponent">
      <div class="math_ruler_track" id="math_ruler_track" role="slider" tabindex="0" aria-valuemin="-1000000" aria-valuemax="1000000" aria-valuenow="2">
        <div class="math_ruler_ticks" id="math_ruler_ticks"></div>
        <div class="math_ruler_thumb" id="math_ruler_thumb"></div>
      </div>
    </div>
    <input id="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden>
  `

  const article = host.querySelector('#article') as HTMLElement
  const title = host.querySelector('#title') as HTMLElement
  const author = host.querySelector('#author') as HTMLElement
  const body = host.querySelector('#body') as HTMLElement
  const toolbar = host.querySelector('#toolbar') as HTMLElement
  const blocks = host.querySelector('#blocks') as HTMLElement
  const linkInput = toolbar.querySelector('.prompt_input') as HTMLInputElement
  const underlineButton = toolbar.querySelector('[data-act="underline"]') as HTMLButtonElement
  const strikeButton = toolbar.querySelector('[data-act="strike"]') as HTMLButtonElement
  const graphButton = toolbar.querySelector('[data-act="graph"]') as HTMLButtonElement
  const formulaButton = toolbar.querySelector('[data-act="formula"]') as HTMLButtonElement
  const error = host.querySelector('#error') as HTMLElement
  const fileInput = host.querySelector('#file') as HTMLInputElement
  const publishButton = host.querySelector('#publish') as HTMLButtonElement
  const ruler = host.querySelector('#math_ruler') as HTMLElement
  const rulerTrack = host.querySelector('#math_ruler_track') as HTMLElement
  const rulerTicks = host.querySelector('#math_ruler_ticks') as HTMLElement
  const rulerThumb = host.querySelector('#math_ruler_thumb') as HTMLElement

  let previousCid = hooks.initial?.previousCid
  let savedRange: Range | null = null
  let formatRange: Range | null = null
  let errorTimer = 0
  let draftTimer = 0
  let hoverTimer = 0
  let embedPromptBlock: HTMLElement | null = null
  let imageTargetBlock: HTMLElement | null = null
  let underlineColor: UnderlineColor = 'black'
  underlineButton.dataset.color = underlineColor
  graphButton.classList.add('is-hidden')
  formulaButton.classList.add('is-hidden')
  let mathRange: Range | null = null
  let mathAnalysis: MathAnalysis | null = null
  let graphResize: {
    graph: HTMLElement
    edge: string
    startX: number
    startY: number
    startPercent: number
    startHeight: number
    parentWidth: number
    pointerId: number
  } | null = null
  let graphPan: {
    graph: HTMLElement
    startX: number
    startY: number
    startPanX: number
    startPanY: number
    factorX: number
    factorY: number
    divideByZoom: boolean
    pointerId: number
    moved: boolean
  } | null = null
  let graphMove: {
    graph: HTMLElement
    startX: number
    startY: number
    startOffsetX: number
    startOffsetY: number
    parentWidth: number
    pointerId: number
    moved: boolean
  } | null = null
  let graphLayoutMode: HTMLElement | null = null
  const graphTouches = new Map<number, { x: number; y: number; graph: HTMLElement }>()
  let graphPinch: {
    graph: HTMLElement
    ids: [number, number]
    startDistance: number
    startZoom: number
  } | null = null
  let exponentState: {
    sup: HTMLElement
    root: HTMLElement
    expIndex: number
    value: number
  } | null = null
  let exponentDrag: {
    pointerId: number
    startX: number
    startValue: number
    step: number
  } | null = null
  let longPressTimer = 0
  let longPressStart: { x: number; y: number; sup: HTMLElement } | null = null
  let graphLongPressTimer = 0
  let graphLongPressStart: { x: number; y: number; graph: HTMLElement; pointerId: number } | null = null
  let graphRenderFrame = 0
  const graphRenderQueue = new Set<HTMLElement>()
  type GraphSourceRange = { start: number; end: number }
  let graphLinks = new WeakMap<HTMLElement, Map<HTMLElement, GraphSourceRange>>()
  const blockTextSnapshots = new WeakMap<HTMLElement, string>()

  if (hooks.initial) applyArticle(hooks.initial)
  else {
    const draft = loadDraft()
    if (draft) applyArticle(draft)
  }
  if (!body.querySelector('.block')) body.append(makeParagraph())
  syncPlaceholders()

  function applyArticle(next: Article) {
    closeExponentUi()
    setGraphLayoutMode(null)
    title.textContent = next.title
    author.textContent = next.author
    previousCid = next.previousCid
    body.replaceChildren()
    graphLinks = new WeakMap<HTMLElement, Map<HTMLElement, GraphSourceRange>>()
    for (const block of next.blocks) body.append(blockElement(document, block))
    if (!body.childElementCount) body.append(makeParagraph())
    for (const graph of body.querySelectorAll<HTMLElement>('.graph_block')) renderGraphElement(graph)
    linkExistingGraphs()
  }

  function makeParagraph(): HTMLElement {
    const p = document.createElement('p')
    p.className = 'block'
    p.dataset.type = 'p'
    p.contentEditable = 'true'
    p.append(document.createElement('br'))
    return p
  }

  function isMathInline(node: Node | null): node is HTMLElement {
    return node instanceof HTMLElement && node.classList.contains('math_inline')
  }

  function createMathSpan(source: string): HTMLElement {
    const span = document.createElement('span')
    span.className = 'math_inline'
    span.setAttribute('contenteditable', 'false')
    span.setAttribute('data-math-src', source)
    span.setAttribute('role', 'math')
    span.setAttribute('aria-label', source)
    span.innerHTML = renderFormulaHtml(source)
    return span
  }

  function graphViewOf(graph: HTMLElement) {
    return clampGraphView({
      zoom: Number(graph.dataset.zoom ?? Number.NaN),
      panX: Number(graph.dataset.panX ?? Number.NaN),
      panY: Number(graph.dataset.panY ?? Number.NaN),
    })
  }

  function graphCanvasRect(graph: HTMLElement): DOMRect {
    const canvas = graph.querySelector<HTMLElement>('.graph_canvas')
    return canvas?.getBoundingClientRect() ?? graph.getBoundingClientRect()
  }

  function graphPanFactors(graph: HTMLElement, rect: DOMRect) {
    if (Number(graph.dataset.dimension) === 3) {
      return {
        x: 4 / Math.max(1, rect.width),
        y: 4 / Math.max(1, rect.height),
        divideByZoom: false,
      }
    }
    const spec = analyzeMathExpression(graph.dataset.expression || '').graph
    const uniform = spec?.kind === 'polar' || spec?.kind === 'parametric'
    if (uniform) {
      const minSide = Math.max(1, Math.min(rect.width, rect.height))
      return { x: 2 / minSide, y: 2 / minSide, divideByZoom: true }
    }
    return {
      x: 2 / Math.max(1, rect.width),
      y: 2 / Math.max(1, rect.height),
      divideByZoom: true,
    }
  }

  function graphSizeOf(graph: HTMLElement) {
    const canvas = graph.querySelector<HTMLElement>('.graph_canvas')
    const widthPercent = Number(graph.dataset.width) || DEFAULT_GRAPH_WIDTH
    const height = Number(graph.dataset.height) || DEFAULT_GRAPH_HEIGHT
    return {
      width: Math.max(180, Math.round(canvas?.clientWidth || 640 * widthPercent / 100)),
      height: Math.max(160, Math.round(canvas?.clientHeight || height)),
    }
  }

  function renderGraphElement(graph: HTMLElement) {
    const canvas = graph.querySelector<HTMLElement>('.graph_canvas')
    if (!canvas) return
    const expression = graph.dataset.expression || ''
    const dimension = Number(graph.dataset.dimension) === 3 ? 3 : 2
    const { width, height } = graphSizeOf(graph)
    canvas.innerHTML = renderGraphSvg({
      expression,
      dimension,
      view: graphViewOf(graph),
      width,
      height,
    })
  }

  function rawOffsetAtPoint(root: HTMLElement, container: Node, offset: number): number | null {
    if (!root.contains(container)) return null
    const before = document.createRange()
    before.selectNodeContents(root)
    before.setEnd(container, offset)
    return fragmentText(before.cloneContents()).length
  }

  function rawRangeOffsets(root: HTMLElement, range: Range): GraphSourceRange | null {
    const start = rawOffsetAtPoint(root, range.startContainer, range.startOffset)
    const end = rawOffsetAtPoint(root, range.endContainer, range.endOffset)
    if (start === null || end === null) return null
    return { start: Math.min(start, end), end: Math.max(start, end) }
  }

  function shiftGraphRange(range: GraphSourceRange, oldText: string, newText: string): GraphSourceRange {
    let prefix = 0
    const prefixLimit = Math.min(oldText.length, newText.length)
    while (prefix < prefixLimit && oldText[prefix] === newText[prefix]) prefix += 1
    let suffix = 0
    const suffixLimit = Math.min(oldText.length - prefix, newText.length - prefix)
    while (suffix < suffixLimit && oldText[oldText.length - 1 - suffix] === newText[newText.length - 1 - suffix]) suffix += 1
    const oldChangeEnd = oldText.length - suffix
    const newChangeEnd = newText.length - suffix
    const delta = newText.length - oldText.length
    let start = range.start
    let end = range.end
    if (oldChangeEnd < start) {
      start += delta
      end += delta
    } else if (prefix <= end) {
      start = Math.min(start, prefix)
      end = Math.max(end + delta, newChangeEnd)
    }
    start = Math.max(0, Math.min(newText.length, start))
    end = Math.max(start, Math.min(newText.length, end))
    return { start, end }
  }

  function linkGraphToBlock(block: HTMLElement, graph: HTMLElement, range?: GraphSourceRange) {
    const linked = graphLinks.get(block) ?? new Map<HTMLElement, GraphSourceRange>()
    const text = fragmentText(block)
    const next = range ?? { start: 0, end: text.length }
    linked.set(graph, {
      start: Math.max(0, Math.min(text.length, next.start)),
      end: Math.max(0, Math.min(text.length, next.end)),
    })
    graphLinks.set(block, linked)
  }

  function transferGraphLinks(from: HTMLElement, to: HTMLElement, offset = 0) {
    const linked = graphLinks.get(from)
    if (!linked) return
    const target = graphLinks.get(to) ?? new Map<HTMLElement, GraphSourceRange>()
    for (const [graph, range] of linked) {
      target.set(graph, { start: range.start + offset, end: range.end + offset })
    }
    graphLinks.set(to, target)
    graphLinks.delete(from)
  }

  function moveGraphLinksForSplit(from: HTMLElement, to: HTMLElement, splitOffset: number) {
    const linked = graphLinks.get(from)
    if (!linked) return
    const moved = new Map<HTMLElement, GraphSourceRange>()
    for (const [graph, range] of [...linked]) {
      if (range.start >= splitOffset) {
        moved.set(graph, { start: range.start - splitOffset, end: range.end - splitOffset })
        linked.delete(graph)
      } else if (range.end > splitOffset) {
        range.end = splitOffset
      }
    }
    if (!moved.size) return
    const target = graphLinks.get(to) ?? new Map<HTMLElement, GraphSourceRange>()
    for (const [graph, range] of moved) target.set(graph, range)
    graphLinks.set(to, target)
  }

  function applyGraphExpression(graph: HTMLElement, analysis: MathAnalysis) {
    const spec = analysis.graph
    if (!spec) return
    if (graph.dataset.expression === spec.expression && Number(graph.dataset.dimension) === spec.dimension) return
    graph.dataset.expression = spec.expression
    graph.dataset.dimension = String(spec.dimension)
    renderGraphElement(graph)
  }

  function syncGraphsForBlock(block: HTMLElement | null, override?: MathAnalysis) {
    if (!block || !body.contains(block) || !block.isContentEditable) return
    const text = fragmentText(block)
    const previousText = blockTextSnapshots.get(block)
    const linked = graphLinks.get(block)
    if (linked) {
      for (const [graph, range] of [...linked]) {
        if (!body.contains(graph)) {
          linked.delete(graph)
          continue
        }
        if (previousText !== undefined && previousText !== text) {
          const shifted = shiftGraphRange(range, previousText, text)
          range.start = shifted.start
          range.end = shifted.end
        }
        const analysis = analyzeMathExpression(text.slice(range.start, range.end))
        if (analysis.graph) applyGraphExpression(graph, analysis)
        else if (override?.graph && linked.size === 1) applyGraphExpression(graph, override)
      }
    }
    blockTextSnapshots.set(block, text)
  }

  function findGraphExpressionRange(text: string, expression: string): GraphSourceRange | null {
    for (const needle of [expression, expression.replace(/\s+/g, '')]) {
      if (!needle || analyzeMathExpression(needle).graph?.expression !== expression) continue
      const index = text.indexOf(needle)
      if (index !== -1) return { start: index, end: index + needle.length }
    }
    for (let equalIndex = text.indexOf('='); equalIndex !== -1; equalIndex = text.indexOf('=', equalIndex + 1)) {
      for (let start = equalIndex; start >= 0; start -= 1) {
        if (start > 0 && !/[\s(*]/u.test(text[start - 1]!)) continue
        for (let end = equalIndex + 1; end <= text.length && end - start <= 160; end += 1) {
          if (end < text.length && !/[\s).,;:!?，。；：！？]/u.test(text[end]!)) continue
          const slice = text.slice(start, end)
          const candidate = slice.trim()
          if (!candidate || analyzeMathExpression(candidate).graph?.expression !== expression) continue
          const leading = slice.indexOf(candidate)
          return { start: start + leading, end: start + leading + candidate.length }
        }
      }
    }
    return null
  }

  function linkExistingGraphs() {
    for (const graph of body.querySelectorAll<HTMLElement>('.graph_block')) {
      const source = graph.previousElementSibling
      if (!(source instanceof HTMLElement) || !source.isContentEditable) continue
      const text = fragmentText(source)
      const full = analyzeMathExpression(text)
      if (full.graph) {
        linkGraphToBlock(source, graph, { start: 0, end: text.length })
        blockTextSnapshots.set(source, text)
        applyGraphExpression(graph, full)
        continue
      }
      const inlines = [...source.querySelectorAll<HTMLElement>('.math_inline')]
      const matching = inlines.find((inline) => {
        const analysis = analyzeMathExpression(inline.getAttribute('data-math-src') || '')
        return analysis.graph?.expression === graph.dataset.expression
      })
      const inline = matching ?? (inlines.length === 1 ? inlines[0] : null)
      let offsets: GraphSourceRange | null = null
      let analysis: MathAnalysis | null = null
      if (inline) {
        analysis = analyzeMathExpression(inline.getAttribute('data-math-src') || '')
        if (!analysis.graph) continue
        const range = document.createRange()
        range.selectNode(inline)
        offsets = rawRangeOffsets(source, range)
      } else {
        offsets = findGraphExpressionRange(text, graph.dataset.expression || '')
        if (offsets) analysis = analyzeMathExpression(text.slice(offsets.start, offsets.end))
      }
      if (!offsets || !analysis?.graph) continue
      linkGraphToBlock(source, graph, offsets)
      blockTextSnapshots.set(source, text)
      applyGraphExpression(graph, analysis)
    }
  }

  function setGraphView(graph: HTMLElement, patch: { zoom?: number; panX?: number; panY?: number }) {
    const next = clampGraphView({ ...graphViewOf(graph), ...patch })
    graph.dataset.zoom = String(next.zoom)
    graph.dataset.panX = String(next.panX)
    graph.dataset.panY = String(next.panY)
    scheduleGraphRender(graph)
  }

  function setGraphOffset(graph: HTMLElement, offsetX: number, offsetY: number) {
    const nextX = clampGraphOffsetX(offsetX)
    const nextY = clampGraphOffsetY(offsetY)
    graph.dataset.offsetX = String(nextX)
    graph.dataset.offsetY = String(nextY)
    graph.style.setProperty('--graph-offset-x', `${nextX}%`)
    graph.style.setProperty('--graph-offset-y', `${nextY}px`)
  }

  function scheduleGraphRender(graph: HTMLElement) {
    graphRenderQueue.add(graph)
    if (graphRenderFrame) return
    graphRenderFrame = requestAnimationFrame(() => {
      graphRenderFrame = 0
      const queued = [...graphRenderQueue]
      graphRenderQueue.clear()
      for (const item of queued) {
        if (body.contains(item)) renderGraphElement(item)
      }
    })
  }

  function rerenderGraphs() {
    for (const graph of body.querySelectorAll<HTMLElement>('.graph_block')) scheduleGraphRender(graph)
  }

  function rootMathOf(sup: HTMLElement): HTMLElement | null {
    const root = sup.closest('.math_inline, .math_formula')
    return root instanceof HTMLElement ? root : null
  }

  function mathSourceOf(root: HTMLElement): string {
    return root.getAttribute('data-math-src') ?? root.getAttribute('data-expression') ?? root.textContent ?? ''
  }

  function clearExponentSelection() {
    for (const el of host.querySelectorAll('.math-exp-selected')) el.classList.remove('math-exp-selected')
  }

  function closeExponentUi() {
    clearExponentSelection()
    ruler.classList.remove('shown')
    exponentState = null
    exponentDrag = null
  }

  function positionExponentUi() {
    if (!exponentState) return
    const { sup } = exponentState
    if (!host.contains(sup)) {
      closeExponentUi()
      return
    }
    const rect = sup.getBoundingClientRect()
    const width = ruler.offsetWidth || 112
    const height = ruler.offsetHeight || 24
    const gap = 8
    let x = rect.left + rect.width / 2 - width / 2
    let y = rect.top - height - gap
    if (y < gap) y = rect.bottom + gap
    x = Math.min(window.innerWidth - width - gap, Math.max(gap, x))
    y = Math.min(window.innerHeight - height - gap, Math.max(gap, y))
    ruler.style.left = `${Math.round(x)}px`
    ruler.style.top = `${Math.round(y)}px`
    const originX = Math.min(width, Math.max(0, rect.left + rect.width / 2 - x))
    ruler.style.transformOrigin = `${Math.round(originX)}px 50%`
  }

  function buildRulerTicks() {
    rulerTicks.replaceChildren()
    const count = 10
    for (let index = 0; index <= count; index += 1) {
      const tick = document.createElement('span')
      tick.className = 'math_ruler_tick'
      tick.dataset.offset = String(index - count / 2)
      tick.style.left = `${(index / count) * 100}%`
      rulerTicks.append(tick)
    }
  }

  function updateRulerTicks(value: number) {
    const rounded = Math.round(value)
    for (const tick of rulerTicks.querySelectorAll<HTMLElement>('.math_ruler_tick')) {
      const offset = Number(tick.dataset.offset)
      tick.classList.toggle('major', (rounded + offset) % 5 === 0)
    }
  }

  function updateRulerVisual() {
    if (!exponentState) return
    const { value } = exponentState
    rulerThumb.style.left = '50%'
    rulerTrack.setAttribute('aria-valuenow', formatMathNumber(value))
    rulerTrack.setAttribute('aria-valuetext', `Exponent ${formatMathNumber(value)}`)
    updateRulerTicks(value)
  }

  function selectExponent(sup: HTMLElement) {
    const root = rootMathOf(sup)
    if (!root) return
    clearExponentSelection()
    sup.classList.add('math-exp-selected')
    const rawIndex = Number(sup.dataset.expIndex)
    const rawValue = sup.dataset.expValue ?? ''
    const evaluated = evaluateNumericExpression(rawValue)
    const value = evaluated !== null ? evaluated : 1
    const wasOpen = ruler.classList.contains('shown')
    const expIndex = Number.isFinite(rawIndex) ? rawIndex : 0
    exponentState = {
      sup,
      root,
      expIndex,
      value,
    }
    buildRulerTicks()
    updateRulerVisual()
    if (wasOpen) {
      positionExponentUi()
      rulerTrack.focus({ preventScroll: true })
      return
    }
    ruler.classList.remove('shown')
    positionExponentUi()
    requestAnimationFrame(() => {
      const state = exponentState
      if (!state || state.root !== root || state.expIndex !== expIndex) return
      positionExponentUi()
      ruler.classList.add('shown')
      rulerTrack.focus({ preventScroll: true })
    })
  }

  function applyExponentValue(nextValue: number) {
    const state = exponentState
    if (!state) return
    const next = Math.round(nextValue)
    if (!Number.isFinite(next) || next === state.value) return
    const source = mathSourceOf(state.root)
    const updated = updateExponentSource(source, state.expIndex, formatMathNumber(next))
    if (updated === null) return
    const wasFormulaBlock = state.root.classList.contains('math_formula')
    state.value = next
    state.root.setAttribute('data-math-src', updated)
    if (wasFormulaBlock) state.root.setAttribute('data-expression', updated)
    else state.root.setAttribute('aria-label', updated)
    state.root.innerHTML = renderFormulaHtml(updated)
    const nextSup = state.root.querySelector<HTMLElement>(`.math_exp[data-exp-index="${state.expIndex}"]`)
    if (!nextSup) {
      closeExponentUi()
      scheduleDraft()
      return
    }
    state.sup = nextSup
    nextSup.classList.add('math-exp-selected')
    const after = analyzeMathExpression(updated)
    if (after.graph) syncGraphsForBlock(blockOfNode(state.root), after)
    updateRulerVisual()
    positionExponentUi()
    scheduleDraft()
  }

  function updateExponentDrag(event: PointerEvent) {
    if (!exponentDrag || event.pointerId !== exponentDrag.pointerId) return
    event.preventDefault()
    const steps = Math.round((event.clientX - exponentDrag.startX) / exponentDrag.step)
    applyExponentValue(exponentDrag.startValue + steps)
  }

  function getArticle(): Article {
    return readArticle({
      title: title.textContent || '',
      author: author.textContent || '',
      body,
      createdAt: hooks.initial?.createdAt || '',
      previousCid,
    })
  }

  function scheduleDraft() {
    clearTimeout(draftTimer)
    draftTimer = window.setTimeout(() => saveDraft(getArticle()), 300)
  }

  function showError(message: string) {
    error.textContent = message
    error.classList.add('shown')
    clearTimeout(errorTimer)
    errorTimer = window.setTimeout(() => error.classList.remove('shown'), 4000)
  }

  function blockOfNode(node: Node | null): HTMLElement | null {
    const el = node instanceof Element ? node : node?.parentElement
    const block = el?.closest('.block')
    return block instanceof HTMLElement && body.contains(block) ? block : null
  }

  function currentBlock(): HTMLElement | null {
    const sel = window.getSelection()
    return blockOfNode(sel?.anchorNode ?? null)
  }

  function isTextOnlyBlock(el: HTMLElement): boolean {
    return el.dataset.type === 'h3' || el.dataset.type === 'h4' || el.dataset.type === 'code'
  }

  function syncPlaceholders() {
    title.classList.toggle('empty', !(title.textContent || '').length)
    author.classList.toggle('empty', !(author.textContent || '').length)
    const items = [...body.querySelectorAll(':scope > .block')]
    items.forEach((node, index) => {
      const el = node as HTMLElement
      if (el.dataset.type !== 'p') return
      const empty = !(el.textContent || '').length
      el.classList.toggle('empty', empty)
      if (empty && embedPromptBlock === el) delete el.dataset.placeholder
      else if (empty && items.length === 1 && index === 0) el.dataset.placeholder = 'Your story...'
      else delete el.dataset.placeholder
      const caption = el.querySelector('figcaption')
      if (caption) caption.classList.toggle('empty', !(caption.textContent || '').length)
    })
    for (const caption of body.querySelectorAll('figcaption')) {
      caption.classList.toggle('empty', !(caption.textContent || '').length)
    }
  }

  function placeCaret(el: HTMLElement, atStart: boolean) {
    el.focus({ preventScroll: true })
    const range = document.createRange()
    const placeholderOnly = !el.textContent && (
      el.childNodes.length === 0
      || (el.childNodes.length === 1 && el.firstChild instanceof HTMLBRElement)
    )
    if (atStart || placeholderOnly) {
      range.selectNodeContents(el)
      range.collapse(true)
    } else {
      const point = pointAtOffset(el, textLength(el))
      if (point) range.setStart(point.node, point.offset)
      else {
        range.selectNodeContents(el)
        range.collapse(false)
      }
      range.collapse(true)
    }
    const sel = window.getSelection()
    if (!sel) return
    sel.removeAllRanges()
    sel.addRange(range)
  }

  function placeCaretAt(root: HTMLElement, offset: number) {
    root.focus({ preventScroll: true })
    const point = pointAtOffset(root, offset, true)
    if (!point) {
      placeCaret(root, true)
      return
    }
    const range = document.createRange()
    range.setStart(point.node, point.offset)
    range.collapse(true)
    const sel = window.getSelection()
    if (!sel) return
    sel.removeAllRanges()
    sel.addRange(range)
  }

  function collapsedOffset(root: HTMLElement): number | null {
    const sel = window.getSelection()
    if (!sel?.isCollapsed || !sel.rangeCount) return null
    const range = sel.getRangeAt(0)
    return offsetAtPoint(root, range.startContainer, range.startOffset)
  }

  function insertText(text: string) {
    const sel = window.getSelection()
    if (!sel?.rangeCount) return
    const value = text.replace(/\r\n/g, '\n')
    if (!value) return
    let range = sel.getRangeAt(0)
    if (!range.collapsed) {
      const startBlock = blockOfNode(range.startContainer)
      const endBlock = blockOfNode(range.endContainer)
      if (startBlock && endBlock && startBlock !== endBlock
        && startBlock.isContentEditable && endBlock.isContentEditable) {
        const caret = deleteAcrossBlocks(startBlock, endBlock, range)
        startBlock.focus({ preventScroll: true })
        const point = pointAtOffset(startBlock, caret, true) ?? { node: startBlock, offset: 0 }
        range = document.createRange()
        range.setStart(point.node, point.offset)
        range.collapse(true)
        sel.removeAllRanges()
        sel.addRange(range)
      }
    }
    const block = blockOfNode(range.startContainer)
    const placeholderBreak = block
      && !(block.textContent || '').trim()
      && block.childNodes.length === 1
      && block.firstChild instanceof HTMLBRElement
      ? block.firstChild
      : null
    if (block && placeholderBreak) {
      placeholderBreak.remove()
      range.setStart(block, 0)
      range.collapse(true)
    } else {
      range.deleteContents()
    }
    const node = document.createTextNode(value)
    range.insertNode(node)
    range.setStartAfter(node)
    range.collapse(true)
    sel.removeAllRanges()
    sel.addRange(range)
    syncGraphsForBlock(block)
  }

  function ignoredNode(node: Node): boolean {
    if (node.nodeType !== Node.ELEMENT_NODE) return false
    const tag = (node as Element).tagName
    return tag === 'BUTTON' || tag === 'IMG' || tag === 'IFRAME' || tag === 'SCRIPT' || tag === 'STYLE'
  }

  function nodeTextLength(node: Node): number {
    if (node.nodeType === Node.TEXT_NODE) return (node as Text).data.length
    if (node.nodeType !== Node.ELEMENT_NODE || ignoredNode(node)) return 0
    if (isMathInline(node)) return 1
    if ((node as Element).tagName === 'BR') return 1
    let length = 0
    for (const child of node.childNodes) length += nodeTextLength(child)
    return length
  }

  function textLength(root: HTMLElement): number {
    return nodeTextLength(root)
  }

  function offsetAtPoint(root: HTMLElement, container: Node, offset: number): number | null {
    if (!root.contains(container)) return null
    let total = 0
    let found = false
    const visit = (node: Node): void => {
      if (found) return
      if (node === container) {
        if (node.nodeType === Node.TEXT_NODE) {
          total += Math.min(offset, (node as Text).data.length)
        } else if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR') {
          total += offset > 0 ? 1 : 0
        } else {
          for (let index = 0; index < offset && index < node.childNodes.length; index += 1) {
            total += nodeTextLength(node.childNodes[index]!)
          }
        }
        found = true
        return
      }
      if (node.nodeType === Node.TEXT_NODE) {
        total += (node as Text).data.length
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE || ignoredNode(node)) return
      if (isMathInline(node)) {
        total += 1
        return
      }
      if ((node as Element).tagName === 'BR') {
        total += 1
        return
      }
      for (const child of node.childNodes) visit(child)
    }
    visit(root)
    return found ? total : null
  }

  function pointAtOffset(root: HTMLElement, offset: number, preferNext = false): { node: Node; offset: number } | null {
    let remaining = Math.max(0, offset)
    let last: { node: Node; offset: number } | null = null
    let found: { node: Node; offset: number } | null = null
    const visit = (parent: Node): void => {
      if (found) return
      for (let index = 0; index < parent.childNodes.length; index += 1) {
        const child = parent.childNodes[index]!
        if (child.nodeType === Node.TEXT_NODE) {
          const text = child as Text
          const length = text.data.length
          if (length === 0) continue
          if (remaining < length || (remaining === length && !preferNext)) {
            found = { node: text, offset: remaining }
            return
          }
          remaining -= length
          last = { node: text, offset: length }
          continue
        }
        if (isMathInline(child)) {
          if (remaining === 0) {
            found = { node: parent, offset: index }
            return
          }
          remaining -= 1
          last = { node: parent, offset: index + 1 }
          continue
        }
        if (child.nodeType !== Node.ELEMENT_NODE || ignoredNode(child)) continue
        const element = child as Element
        if (element.tagName === 'BR') {
          if (remaining === 0) {
            found = { node: parent, offset: index }
            return
          }
          remaining -= 1
          last = { node: parent, offset: index + 1 }
          continue
        }
        visit(element)
        if (found) return
      }
    }
    visit(root)
    return found ?? last ?? { node: root, offset: 0 }
  }

  function textBeforePoint(root: HTMLElement, container: Node, offset: number): string | null {
    if (!root.contains(container)) return null
    let out = ''
    let found = false
    const appendText = (node: Node): void => {
      if (node.nodeType === Node.TEXT_NODE) {
        out += (node as Text).data
      } else if (isMathInline(node)) {
        out += '\uFFFC'
      } else if (node.nodeType === Node.ELEMENT_NODE && !ignoredNode(node)) {
        if ((node as Element).tagName === 'BR') out += '\n'
        else for (const child of node.childNodes) appendText(child)
      }
    }
    const visit = (node: Node): void => {
      if (found) return
      if (node === container) {
        if (node.nodeType === Node.TEXT_NODE) {
          out += (node as Text).data.slice(0, offset)
        } else if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR') {
          if (offset > 0) out += '\n'
        } else {
          for (let index = 0; index < offset && index < node.childNodes.length; index += 1) {
            appendText(node.childNodes[index]!)
          }
        }
        found = true
        return
      }
      if (node.nodeType === Node.TEXT_NODE) {
        out += (node as Text).data
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE || ignoredNode(node)) return
      if (isMathInline(node)) {
        out += '\uFFFC'
        return
      }
      if ((node as Element).tagName === 'BR') {
        out += '\n'
        return
      }
      for (const child of node.childNodes) visit(child)
    }
    visit(root)
    return found ? out : null
  }

  function rangeOffsets(root: HTMLElement, range: Range): { start: number; end: number } | null {
    const start = offsetAtPoint(root, range.startContainer, range.startOffset)
    const end = offsetAtPoint(root, range.endContainer, range.endOffset)
    if (start === null || end === null) return null
    return { start, end }
  }

  function selectOffsets(root: HTMLElement, start: number, end: number): boolean {
    root.focus({ preventScroll: true })
    const startPoint = pointAtOffset(root, start, start < end)
    const endPoint = pointAtOffset(root, end)
    if (!startPoint || !endPoint) return false
    const range = document.createRange()
    range.setStart(startPoint.node, startPoint.offset)
    range.setEnd(endPoint.node, endPoint.offset)
    const sel = window.getSelection()
    if (!sel) return false
    sel.removeAllRanges()
    sel.addRange(range)
    return true
  }

  function fragmentText(node: Node): string {
    if (node.nodeType === Node.TEXT_NODE) return (node as Text).data
    if (node.nodeType !== Node.ELEMENT_NODE && node.nodeType !== Node.DOCUMENT_FRAGMENT_NODE) return ''
    if (isMathInline(node)) return node.getAttribute('data-math-src') ?? node.textContent ?? ''
    if (node.nodeType === Node.ELEMENT_NODE && ignoredNode(node)) return ''
    if (node.nodeType === Node.ELEMENT_NODE && (node as Element).tagName === 'BR') return '\n'
    let out = ''
    for (const child of node.childNodes) out += fragmentText(child)
    return out
  }

  function deleteAcrossBlocks(startBlock: HTMLElement, endBlock: HTMLElement, range: Range): number {
    const startOffset = offsetAtPoint(startBlock, range.startContainer, range.startOffset) ?? 0
    const endOffset = offsetAtPoint(endBlock, range.endContainer, range.endOffset) ?? textLength(endBlock)
    const endWasEmpty = !(endBlock.textContent || '')
    const startPoint = pointAtOffset(startBlock, startOffset, true) ?? { node: startBlock, offset: 0 }
    const cut = document.createRange()
    cut.selectNodeContents(startBlock)
    cut.setStart(startPoint.node, startPoint.offset)
    cut.deleteContents()
    const suffixRange = document.createRange()
    suffixRange.selectNodeContents(endBlock)
    const endPoint = pointAtOffset(endBlock, endOffset) ?? { node: endBlock, offset: endBlock.childNodes.length }
    suffixRange.setStart(endPoint.node, endPoint.offset)
    const suffix = suffixRange.extractContents()
    if (endWasEmpty) suffix.replaceChildren()
    let sibling = startBlock.nextElementSibling
    while (sibling && sibling !== endBlock) {
      const next = sibling.nextElementSibling
      if (sibling instanceof HTMLElement) transferGraphLinks(sibling, startBlock)
      sibling.remove()
      sibling = next
    }
    transferGraphLinks(endBlock, startBlock)
    endBlock.remove()
    if (isTextOnlyBlock(startBlock)) {
      const incoming = fragmentText(suffix)
      if (incoming) startBlock.append(document.createTextNode(incoming))
    } else {
      const placeholder = startBlock.childNodes.length === 1 && startBlock.firstChild instanceof HTMLBRElement
      if (placeholder && suffix.childNodes.length) startBlock.replaceChildren()
      startBlock.append(suffix)
    }
    if (!startBlock.childNodes.length) startBlock.append(document.createElement('br'))
    return startOffset
  }

  function deleteSelectionAcrossBlocks(event: KeyboardEvent): boolean {
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return false
    const range = sel.getRangeAt(0)
    const startBlock = blockOfNode(range.startContainer)
    const endBlock = blockOfNode(range.endContainer)
    if (!startBlock || !endBlock || startBlock === endBlock
      || !startBlock.isContentEditable || !endBlock.isContentEditable) return false
    event.preventDefault()
    const caret = deleteAcrossBlocks(startBlock, endBlock, range)
    placeCaretAt(startBlock, caret)
    syncGraphsForBlock(startBlock)
    syncPlaceholders()
    scheduleDraft()
    hideChrome()
    return true
  }

  function linkifyTrailingUrl(block: HTMLElement): string | null {
    const sel = window.getSelection()
    if (!sel?.rangeCount || !sel.isCollapsed) return null
    const range = sel.getRangeAt(0)
    if (!block.contains(range.startContainer)) return null
    const before = textBeforePoint(block, range.startContainer, range.startOffset)
    if (before === null) return null
    const match = before.match(/(^|\s)(https?:\/\/\S+)$/)
    if (!match?.[2]) return null
    const url = match[2]
    const startPoint = pointAtOffset(block, before.length - url.length, true)
    const endPoint = pointAtOffset(block, before.length)
    if (!startPoint || !endPoint) return null
    const startEl = startPoint.node instanceof Element ? startPoint.node : startPoint.node.parentElement
    if (startEl?.closest('a')) return null
    const linkRange = document.createRange()
    linkRange.setStart(startPoint.node, startPoint.offset)
    linkRange.setEnd(endPoint.node, endPoint.offset)
    if (linkRange.collapsed) return null
    const anchor = document.createElement('a')
    anchor.setAttribute('href', url)
    anchor.setAttribute('target', '_blank')
    anchor.setAttribute('rel', 'noopener noreferrer')
    anchor.append(linkRange.extractContents())
    linkRange.insertNode(anchor)
    const after = document.createRange()
    after.setStartAfter(anchor)
    after.collapse(true)
    sel.removeAllRanges()
    sel.addRange(after)
    return url
  }

  function splitBlock(block: HTMLElement) {
    const text = (block.textContent || '').trim()
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(text)) {
      const hr = document.createElement('hr')
      hr.className = 'block'
      hr.dataset.type = 'hr'
      const next = makeParagraph()
      block.replaceWith(hr, next)
      placeCaret(next, true)
      return
    }
    if (embedPromptBlock === block) {
      if (text) {
        const href = normalizeLinkInput(text)
        if (href) {
          const embed = sanitizeEmbed(href)
          const next = makeParagraph()
          if (embed) {
            const figure = blockElement(document, { type: 'embed', ...embed })
            block.replaceWith(figure, next)
          } else {
            const anchor = document.createElement('a')
            anchor.setAttribute('href', href)
            anchor.setAttribute('target', '_blank')
            anchor.setAttribute('rel', 'noopener noreferrer')
            anchor.textContent = text
            block.replaceChildren(anchor)
            block.after(next)
          }
          embedPromptBlock = null
          placeCaret(next, true)
          return
        }
      }
      embedPromptBlock = null
    }
    if (block.dataset.type === 'p') {
      const url = linkifyTrailingUrl(block)
      if (url) {
        const whole = (block.textContent || '').trim() === url
        const embed = whole ? sanitizeEmbed(url) : null
        if (embed) {
          const figure = blockElement(document, { type: 'embed', ...embed })
          const next = makeParagraph()
          block.replaceWith(figure, next)
          placeCaret(next, true)
          return
        }
      }
    }
    const sel = window.getSelection()
    if (!sel?.rangeCount) return
    const range = sel.getRangeAt(0)
    if (!block.contains(range.startContainer) || !block.contains(range.endContainer)) return
    const blockType = block.dataset.type
    if (blockType !== 'p') {
      if (!(block.textContent || '').trim()) {
        const next = makeParagraph()
        block.replaceWith(next)
        placeCaret(next, true)
        return
      }
      if (range.collapsed && offsetAtPoint(block, range.startContainer, range.startOffset) === 0) {
        const next = makeParagraph()
        block.before(next)
        placeCaret(next, true)
        return
      }
    }
    if (!range.collapsed) range.deleteContents()
    const splitOffset = rawOffsetAtPoint(block, range.startContainer, range.startOffset) ?? fragmentText(block).length
    const tail = document.createRange()
    tail.selectNodeContents(block)
    tail.setStart(range.endContainer, range.endOffset)
    const fragment = tail.extractContents()
    if (!block.childNodes.length) block.append(document.createElement('br'))
    const next = makeParagraph()
    next.replaceChildren(fragment)
    if (!(next.textContent || '') && !next.querySelector('br')) next.append(document.createElement('br'))
    moveGraphLinksForSplit(block, next, splitOffset)
    if (blockType !== 'p' && !(block.textContent || '').trim()) block.replaceWith(next)
    else block.after(next)
    blockTextSnapshots.set(block, fragmentText(block))
    blockTextSnapshots.set(next, fragmentText(next))
    syncGraphsForBlock(block)
    syncGraphsForBlock(next)
    placeCaret(next, true)
  }

  function deleteBlock(block: HTMLElement) {
    const before = block.previousElementSibling
    const after = block.nextElementSibling
    if (embedPromptBlock === block) embedPromptBlock = null
    block.remove()
    let next: HTMLElement | null = null
    if (!body.childElementCount) {
      next = makeParagraph()
      body.append(next)
    } else {
      next = (before instanceof HTMLElement && before.isContentEditable ? before : null)
        ?? (after instanceof HTMLElement && after.isContentEditable ? after : null)
        ?? body.querySelector<HTMLElement>('.block[contenteditable="true"]')
    }
    if (!next) {
      next = makeParagraph()
      body.append(next)
    }
    placeCaret(next, next === before ? false : true)
    syncPlaceholders()
    scheduleDraft()
  }

  function onKeyDown(event: KeyboardEvent) {
    const target = event.target
    if (!(target instanceof HTMLElement)) return
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
      return
    }
    if (target === title || target === author) {
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        if (target === title) placeCaret(author, true)
        else {
          const first = body.querySelector<HTMLElement>('.block[contenteditable="true"]')
          if (first) placeCaret(first, true)
          else {
            const next = makeParagraph()
            body.append(next)
            placeCaret(next, true)
          }
        }
      }
      return
    }
    const caption = target.closest('figcaption')
    if (caption instanceof HTMLElement) {
      if (event.key === 'Delete' && !(caption.textContent || '').length) {
        const figure = caption.closest('.block')
        if (figure instanceof HTMLElement && figure.dataset.type === 'image') {
          event.preventDefault()
          deleteBlock(figure)
          return
        }
      }
      if (event.key === 'Enter' && !event.isComposing) {
        event.preventDefault()
        const figure = caption.closest('.block')
        const next = makeParagraph()
        figure?.after(next)
        placeCaret(next, true)
        syncPlaceholders()
        scheduleDraft()
      }
      return
    }
    const block = target.closest('.block')
    if (!(block instanceof HTMLElement) || !body.contains(block)) return
    if ((event.key === 'Delete' || event.key === 'Backspace')
      && ['image', 'graph', 'formula'].includes(block.dataset.type || '') && !target.isContentEditable) {
      event.preventDefault()
      deleteBlock(block)
      return
    }
    if (!target.isContentEditable) return
    if ((event.key === 'Escape' || event.key === 'Backspace' || event.key === 'Delete')
      && embedPromptBlock === block && !(block.textContent || '').trim()) {
      event.preventDefault()
      embedPromptBlock = null
      syncPlaceholders()
      positionBlocks()
      return
    }
    if (event.key === 'Enter' && !event.isComposing) {
      const sel = window.getSelection()
      const range = sel?.rangeCount ? sel.getRangeAt(0) : null
      if (range && !range.collapsed && (!block.contains(range.startContainer) || !block.contains(range.endContainer))) {
        const startBlock = blockOfNode(range.startContainer)
        const endBlock = blockOfNode(range.endContainer)
        if (!startBlock || !endBlock || startBlock === endBlock
          || !startBlock.isContentEditable || !endBlock.isContentEditable) return
        event.preventDefault()
        const caret = deleteAcrossBlocks(startBlock, endBlock, range)
        placeCaretAt(startBlock, caret)
        splitBlock(startBlock)
        syncPlaceholders()
        scheduleDraft()
        hideChrome()
        return
      }
      event.preventDefault()
      if (event.shiftKey) {
        insertText('\n')
      } else {
        splitBlock(block)
      }
      syncPlaceholders()
      scheduleDraft()
      hideChrome()
      return
    }
    if (event.key === 'Backspace' || event.key === 'Delete') {
      if (deleteSelectionAcrossBlocks(event)) return
    }
    if (event.key === 'Backspace') {
      const offset = collapsedOffset(block)
      if (offset === null) return
      if (offset > 0) {
        const prevPoint = pointAtOffset(block, offset - 1)
        if (prevPoint?.node.nodeType === Node.TEXT_NODE) {
          const text = prevPoint.node as Text
          if (text.data[prevPoint.offset] === '\n') {
            event.preventDefault()
            text.deleteData(prevPoint.offset, 1)
            placeCaretAt(block, offset - 1)
            syncGraphsForBlock(block)
            syncPlaceholders()
            scheduleDraft()
            return
          }
        }
      }
      const raw = block.textContent || ''
      const empty = !raw.trim()
      const placeholderOnly = raw.length === 0 && (
        block.childNodes.length === 0
        || (block.childNodes.length === 1 && block.firstChild instanceof HTMLBRElement)
      )
      if (!placeholderOnly && offset !== 0) return
      const prev = block.previousElementSibling as HTMLElement | null
      if (!prev) {
        event.preventDefault()
        return
      }
      event.preventDefault()
      if (embedPromptBlock === block) embedPromptBlock = null
      if (prev.dataset.type === 'image' || prev.dataset.type === 'embed' || prev.dataset.type === 'hr'
        || prev.dataset.type === 'graph' || prev.dataset.type === 'formula') {
        const before = prev.previousElementSibling
        const after = block.nextElementSibling
        prev.remove()
        if (empty && body.childElementCount > 1) block.remove()
        if (!body.childElementCount) {
          const next = makeParagraph()
          body.append(next)
          placeCaret(next, true)
        } else if (!body.contains(block)) {
          const target = (before instanceof HTMLElement && before.isContentEditable ? before : null)
            ?? (after instanceof HTMLElement && after.isContentEditable ? after : null)
            ?? body.querySelector<HTMLElement>('.block[contenteditable="true"]')
          if (target) placeCaret(target, target === before ? false : true)
          else {
            const next = makeParagraph()
            body.append(next)
            placeCaret(next, true)
          }
        } else if (empty) {
          placeCaret(block, true)
        }
      } else if (empty) {
        block.remove()
        if (prev.isContentEditable) placeCaret(prev, false)
      } else if (prev.isContentEditable) {
        const prevText = prev.textContent || ''
        const at = prevText ? textLength(prev) : 0
        const mergeOffset = prevText ? fragmentText(prev).length : 0
        if (isTextOnlyBlock(prev)) {
          const incoming = block.textContent || ''
          if (!prevText) prev.replaceChildren()
          if (incoming) prev.append(document.createTextNode(incoming))
        } else {
          if (!prevText) prev.replaceChildren()
          while (block.firstChild) prev.append(block.firstChild)
        }
        transferGraphLinks(block, prev, mergeOffset)
        block.remove()
        blockTextSnapshots.set(prev, fragmentText(prev))
        placeCaretAt(prev, at)
        syncGraphsForBlock(prev)
      }
      syncPlaceholders()
      scheduleDraft()
    } else if (event.key === 'Delete') {
      const offset = collapsedOffset(block)
      if (offset === null) return
      const nextPoint = pointAtOffset(block, offset)
      if (nextPoint?.node.nodeType === Node.TEXT_NODE) {
        const text = nextPoint.node as Text
        if (text.data[nextPoint.offset] === '\n') {
          event.preventDefault()
          text.deleteData(nextPoint.offset, 1)
          placeCaretAt(block, offset)
          syncGraphsForBlock(block)
          syncPlaceholders()
          scheduleDraft()
          return
        }
      }
      const raw = block.textContent || ''
      const placeholderOnly = raw.length === 0 && (
        block.childNodes.length === 0
        || (block.childNodes.length === 1 && block.firstChild instanceof HTMLBRElement)
      )
      if (!placeholderOnly && offset !== textLength(block)) return
      const next = block.nextElementSibling as HTMLElement | null
      if (!next) {
        event.preventDefault()
        return
      }
      event.preventDefault()
      if (embedPromptBlock === block) embedPromptBlock = null
      if (next.dataset.type === 'image' || next.dataset.type === 'embed' || next.dataset.type === 'hr'
        || next.dataset.type === 'graph' || next.dataset.type === 'formula') {
        next.remove()
      } else if (next.isContentEditable) {
        const nextRaw = next.textContent || ''
        if (!nextRaw.trim()) {
          next.remove()
          placeCaretAt(block, placeholderOnly ? 0 : textLength(block))
        } else {
          const at = placeholderOnly ? 0 : textLength(block)
          const mergeOffset = placeholderOnly ? 0 : fragmentText(block).length
          if (placeholderOnly) block.replaceChildren()
          if (isTextOnlyBlock(block)) block.append(document.createTextNode(nextRaw))
          else while (next.firstChild) block.append(next.firstChild)
          transferGraphLinks(next, block, mergeOffset)
          next.remove()
          blockTextSnapshots.set(block, fragmentText(block))
          placeCaretAt(block, at)
          syncGraphsForBlock(block)
        }
      }
      syncPlaceholders()
      scheduleDraft()
    }
  }

  function activeRange(): Range | null {
    const sel = window.getSelection()
    if (sel?.rangeCount && !sel.isCollapsed) return sel.getRangeAt(0)
    if (formatRange && !formatRange.collapsed) {
      sel?.removeAllRanges()
      sel?.addRange(formatRange)
      return formatRange
    }
    return null
  }

  function inlineElementOf(node: Node | null): HTMLElement | null {
    const el = node instanceof Element ? node : node?.parentElement
    return el instanceof HTMLElement ? el : null
  }

  type InlineRunStyle = {
    bold: boolean
    italic: boolean
    underline: UnderlineColor | null
    strike: boolean
    link: string | null
    code: boolean
  }

  type InlineRun =
    | { kind: 'text'; text: string; style: InlineRunStyle }
    | { kind: 'br'; style: InlineRunStyle }
    | { kind: 'math'; source: string; style: InlineRunStyle }

  const BASE_INLINE_STYLE: InlineRunStyle = {
    bold: false,
    italic: false,
    underline: null,
    strike: false,
    link: null,
    code: false,
  }

  function sameInlineStyle(left: InlineRunStyle, right: InlineRunStyle): boolean {
    return left.bold === right.bold
      && left.italic === right.italic
      && left.underline === right.underline
      && left.strike === right.strike
      && left.link === right.link
      && left.code === right.code
  }

  function appendInlineRun(runs: InlineRun[], run: InlineRun): void {
    if (run.kind === 'text' && !run.text) return
    const previous = runs[runs.length - 1]
    if (run.kind === 'text' && previous?.kind === 'text' && sameInlineStyle(previous.style, run.style)) {
      previous.text += run.text
      return
    }
    runs.push(run)
  }

  function flattenInlineChildren(parent: Node, style: InlineRunStyle, runs: InlineRun[]): void {
    for (const child of parent.childNodes) flattenInlineNode(child, style, runs)
  }

  function flattenInlineNode(node: Node, style: InlineRunStyle, runs: InlineRun[]): void {
    if (node.nodeType === Node.TEXT_NODE) {
      appendInlineRun(runs, { kind: 'text', text: (node as Text).data, style })
      return
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return
    const el = node as Element
    const tag = el.tagName
    if (tag === 'SPAN' && (el.classList.contains('math_inline') || el.hasAttribute('data-math-src'))) {
      appendInlineRun(runs, { kind: 'math', source: el.getAttribute('data-math-src') ?? el.textContent ?? '', style })
      return
    }
    if (tag === 'BR') {
      appendInlineRun(runs, { kind: 'br', style })
    } else if (tag === 'STRONG' || tag === 'B') {
      flattenInlineChildren(el, { ...style, bold: true }, runs)
    } else if (tag === 'EM' || tag === 'I') {
      flattenInlineChildren(el, { ...style, italic: true }, runs)
    } else if (tag === 'U' || tag === 'INS') {
      const color = sanitizeUnderlineColor(el.getAttribute('data-underline') || el.getAttribute('data-color'))
      flattenInlineChildren(el, { ...style, underline: color }, runs)
    } else if (tag === 'S' || tag === 'DEL' || tag === 'STRIKE') {
      flattenInlineChildren(el, { ...style, strike: true }, runs)
    } else if (tag === 'A') {
      const href = sanitizeHref(el.getAttribute('href') || '')
      flattenInlineChildren(el, href ? { ...style, link: href } : style, runs)
    } else if (tag === 'CODE') {
      appendInlineRun(runs, { kind: 'text', text: el.textContent || '', style: { ...style, code: true } })
    } else if (!ignoredNode(el)) {
      flattenInlineChildren(el, style, runs)
    }
  }

  type InlineStyleDimension = keyof InlineRunStyle

  const INLINE_STYLE_ORDER: InlineStyleDimension[] = ['link', 'bold', 'italic', 'underline', 'strike', 'code']

  function createInlineWrapper(dimension: InlineStyleDimension, value: string | boolean): HTMLElement {
    if (dimension === 'link') {
      const anchor = document.createElement('a')
      anchor.setAttribute('href', String(value))
      anchor.setAttribute('target', '_blank')
      anchor.setAttribute('rel', 'noopener noreferrer')
      return anchor
    }
    if (dimension === 'underline') {
      const underline = document.createElement('u')
      underline.setAttribute('data-underline', String(value))
      return underline
    }
    if (dimension === 'bold') return document.createElement('strong')
    if (dimension === 'italic') return document.createElement('em')
    if (dimension === 'strike') return document.createElement('s')
    return document.createElement('code')
  }

  function appendInlineRunGroup(runs: InlineRun[], depth: number, parent: Node): void {
    if (depth >= INLINE_STYLE_ORDER.length) {
      for (const run of runs) {
        if (run.kind === 'br') parent.appendChild(document.createElement('br'))
        else if (run.kind === 'math') parent.appendChild(createMathSpan(run.source))
        else parent.appendChild(document.createTextNode(run.text))
      }
      return
    }
    const dimension = INLINE_STYLE_ORDER[depth]!
    let index = 0
    while (index < runs.length) {
      const value = runs[index]!.style[dimension]
      let next = index + 1
      while (next < runs.length && runs[next]!.style[dimension] === value) next += 1
      const group = runs.slice(index, next)
      if (value) {
        const wrapper = createInlineWrapper(dimension, value)
        appendInlineRunGroup(group, depth + 1, wrapper)
        parent.appendChild(wrapper)
      } else {
        appendInlineRunGroup(group, depth + 1, parent)
      }
      index = next
    }
  }

  function transformInlineRuns(
    block: HTMLElement,
    range: Range,
    transform: (style: InlineRunStyle) => InlineRunStyle,
  ): boolean {
    const offsets = rangeOffsets(block, range)
    if (!offsets || offsets.end <= offsets.start) return false
    const runs: InlineRun[] = []
    flattenInlineChildren(block, BASE_INLINE_STYLE, runs)
    const transformed: InlineRun[] = []
    let position = 0
    for (const run of runs) {
      const length = run.kind === 'text' ? run.text.length : 1
      const start = position
      const end = position + length
      position = end
      if (end <= offsets.start || start >= offsets.end) {
        appendInlineRun(transformed, run)
        continue
      }
      if (run.kind === 'br') {
        appendInlineRun(transformed, { kind: 'br', style: transform(run.style) })
        continue
      }
      if (run.kind === 'math') {
        appendInlineRun(transformed, { ...run, style: transform(run.style) })
        continue
      }
      const localStart = Math.max(0, offsets.start - start)
      const localEnd = Math.min(length, offsets.end - start)
      if (localStart > 0) {
        appendInlineRun(transformed, { kind: 'text', text: run.text.slice(0, localStart), style: run.style })
      }
      if (localEnd > localStart) {
        appendInlineRun(transformed, {
          kind: 'text',
          text: run.text.slice(localStart, localEnd),
          style: transform(run.style),
        })
      }
      if (localEnd < length) {
        appendInlineRun(transformed, { kind: 'text', text: run.text.slice(localEnd), style: run.style })
      }
    }
    const fragment = document.createDocumentFragment()
    appendInlineRunGroup(transformed, 0, fragment)
    block.replaceChildren(fragment)
    selectOffsets(block, offsets.start, offsets.end)
    return true
  }

  function rangeIntersectsElement(range: Range, el: Element): boolean {
    try {
      return range.intersectsNode(el)
    } catch {
      return false
    }
  }

  function elementsInRange(block: HTMLElement, range: Range, selector: string): HTMLElement[] {
    return [...block.querySelectorAll<HTMLElement>(selector)].filter((el) => rangeIntersectsElement(range, el))
  }

  function rangeCoveredBy(block: HTMLElement, range: Range, matches: (el: Element) => boolean): boolean {
    const offsets = rangeOffsets(block, range)
    if (!offsets || offsets.end <= offsets.start) return false
    let position = 0
    let hasText = false
    let covered = true
    const visit = (node: Node, inside: boolean): void => {
      if (!covered) return
      if (node.nodeType === Node.TEXT_NODE) {
        const text = (node as Text).data
        const start = position
        const end = position + text.length
        position = end
        if (Math.min(end, offsets.end) > Math.max(start, offsets.start)) {
          hasText = true
          if (!inside) covered = false
        }
        return
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return
      const el = node as Element
      if (el.tagName === 'BR') {
        position += 1
        return
      }
      if (isMathInline(el)) {
        position += 1
        return
      }
      if (ignoredNode(el)) return
      const nextInside = inside || matches(el)
      for (const child of el.childNodes) visit(child, nextInside)
    }
    for (const child of block.childNodes) visit(child, false)
    return hasText && covered
  }

  function applyInlineTag(block: HTMLElement, range: Range, tag: 'u' | 's', color?: UnderlineColor): void {
    const nextColor = color ?? underlineColor
    transformInlineRuns(block, range, (style) => (
      tag === 'u'
        ? { ...style, underline: nextColor }
        : { ...style, strike: true }
    ))
  }

  function removeInlineTagFromRange(block: HTMLElement, range: Range, tag: 'u' | 's'): void {
    transformInlineRuns(block, range, (style) => (
      tag === 'u'
        ? { ...style, underline: null }
        : { ...style, strike: false }
    ))
  }

  function toggleInline(tag: 'strong' | 'em' | 'a' | 'u' | 's', href?: string, color?: UnderlineColor) {
    const sel = window.getSelection()
    if (!sel) return
    const range = (tag === 'a' && savedRange) ? savedRange : activeRange()
    if (!range) return
    const block = (range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement)?.closest('.block')
    if (!(block instanceof HTMLElement) || !block.isContentEditable) return
    if (block.dataset.type === 'h3' || block.dataset.type === 'h4' || block.dataset.type === 'code') return
    const offsets = rangeOffsets(block, range)
    if (tag === 'u' || tag === 's') {
      if (rangeCoveredBy(block, range, tag === 'u' ? isUnderlineElement : isStrikeElement)) {
        removeInlineTagFromRange(block, range, tag)
      } else {
        applyInlineTag(block, range, tag, color)
      }
      markActive(block)
      scheduleDraft()
      return
    }
    if (tag === 'a' && savedRange) {
      sel.removeAllRanges()
      sel.addRange(savedRange)
    }
    const anchor = range.commonAncestorContainer instanceof Element
      ? range.commonAncestorContainer
      : range.commonAncestorContainer.parentElement
    const existing = anchor?.closest(tag)
    if (existing && block.contains(existing) && (tag !== 'a' || !href)) {
      const parent = existing.parentNode
      if (!parent) return
      while (existing.firstChild) parent.insertBefore(existing.firstChild, existing)
      existing.remove()
      if (offsets) selectOffsets(block, offsets.start, offsets.end)
      else block.focus({ preventScroll: true })
      scheduleDraft()
      return
    }
    if (range.collapsed) return
    const wrap = document.createElement(tag)
    if (tag === 'a' && href) {
      wrap.setAttribute('href', href)
      wrap.setAttribute('target', '_blank')
      wrap.setAttribute('rel', 'noopener noreferrer')
    }
    wrap.append(range.extractContents())
    range.insertNode(wrap)
    if (offsets) selectOffsets(block, offsets.start, offsets.end)
    else {
      block.focus({ preventScroll: true })
      const next = document.createRange()
      next.selectNodeContents(wrap)
      sel.removeAllRanges()
      sel.addRange(next)
    }
    scheduleDraft()
  }

  function convert(type: 'p' | 'h3' | 'h4' | 'quote' | 'pull') {
    activeRange()
    const sel = window.getSelection()
    const liveRange = sel?.rangeCount ? sel.getRangeAt(0) : null
    const block = currentBlock() || (formatRange ? blockOfNode(formatRange.commonAncestorContainer) : null)
    if (!block || ['image', 'embed', 'hr', 'graph', 'formula'].includes(block.dataset.type || '')) return
    const offsets = liveRange && block.contains(liveRange.startContainer) && block.contains(liveRange.endContainer)
      ? rangeOffsets(block, liveRange)
      : null
    const next = type === 'h3' || type === 'h4'
      ? blockElement(document, { type, text: block.innerText || '' })
      : blockElement(document, { type, inlines: inlinesFromElement(block) })
    if (!(next.textContent || '').trim()) {
      next.replaceChildren(document.createElement('br'))
    }
    transferGraphLinks(block, next)
    block.replaceWith(next)
    blockTextSnapshots.set(next, fragmentText(next))
    syncGraphsForBlock(next)
    if (!offsets || !selectOffsets(next, offsets.start, offsets.end)) placeCaret(next, false)
    syncPlaceholders()
    scheduleDraft()
    hideChrome()
  }

  function clearMathSelection() {
    mathRange = null
    mathAnalysis = null
    graphButton.classList.add('is-hidden')
    formulaButton.classList.add('is-hidden')
  }

  function updateMathButtons(block: HTMLElement, range: Range) {
    if (block.dataset.type === 'code' || !block.isContentEditable
      || !block.contains(range.startContainer) || !block.contains(range.endContainer)) {
      clearMathSelection()
      return
    }
    const analysis = analyzeMathExpression(mathCopyTextFromRange(range) ?? range.toString())
    if (!analysis.graph && !analysis.formula) {
      clearMathSelection()
      return
    }
    mathAnalysis = analysis
    mathRange = range.cloneRange()
    graphButton.classList.toggle('is-hidden', !analysis.graph)
    formulaButton.classList.toggle('is-hidden', !analysis.formula)
  }

  function hideChrome() {
    toolbar.classList.remove('shown', 'prompting')
    blocks.classList.remove('shown')
    savedRange = null
    clearMathSelection()
  }

  function positionToolbar() {
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed || toolbar.classList.contains('prompting')) {
      if (!toolbar.classList.contains('prompting')) {
        toolbar.classList.remove('shown')
        clearMathSelection()
      }
      return
    }
    const block = currentBlock()
    if (!block || ['image', 'embed', 'graph', 'formula'].includes(block.dataset.type || '')) {
      toolbar.classList.remove('shown')
      clearMathSelection()
      return
    }
    const range = sel.getRangeAt(0)
    updateMathButtons(block, range)
    const rect = range.getBoundingClientRect()
    if (!rect || (rect.width === 0 && rect.height === 0)) {
      toolbar.classList.remove('shown')
      return
    }
    const wasShown = toolbar.classList.contains('shown')
    blocks.classList.remove('shown')
    const narrow = window.innerWidth <= 960
    toolbar.classList.toggle('mobile', narrow)
    let top = narrow ? rect.bottom + 10 : rect.top - toolbar.offsetHeight - 10
    let below = narrow
    if (top < 9) {
      top = rect.bottom + 10
      below = true
    }
    if (top + toolbar.offsetHeight > window.innerHeight - 9) {
      top = rect.top - toolbar.offsetHeight - 10
      below = false
    }
    const left = Math.max(9, Math.min(
      window.innerWidth - toolbar.offsetWidth - 9,
      rect.left + rect.width / 2 - toolbar.offsetWidth / 2,
    ))
    const wrapperRect = (host.querySelector('.tl_page_wrap') as HTMLElement).getBoundingClientRect()
    toolbar.classList.toggle('bottom', below)
    toolbar.style.top = `${Math.round(top - wrapperRect.top)}px`
    toolbar.style.left = `${Math.round(left - wrapperRect.left)}px`
    if (wasShown) toolbar.classList.add('move_anim')
    else requestAnimationFrame(() => {
      if (window.getSelection()?.isCollapsed === false) {
        toolbar.classList.add('move_anim', 'shown')
      }
    })
    markActive(block)
  }

  function activeFormattingRange(block: HTMLElement): Range | null {
    const sel = window.getSelection()
    const live = sel?.rangeCount && !sel.isCollapsed ? sel.getRangeAt(0) : null
    if (live && (block.contains(live.commonAncestorContainer) || block.contains(live.startContainer))) return live
    if (formatRange && !formatRange.collapsed
      && (block.contains(formatRange.commonAncestorContainer) || block.contains(formatRange.startContainer))) {
      return formatRange
    }
    return null
  }

  function selectedUnderlineElement(range: Range | null): HTMLElement | null {
    if (!range) return null
    const block = blockOfNode(range.commonAncestorContainer) ?? blockOfNode(range.startContainer)
    if (block) {
      const hit = elementsInRange(block, range, UNDERLINE_SELECTOR)[0]
      if (hit) return hit
    }
    return inlineElementOf(range.startContainer)?.closest(UNDERLINE_SELECTOR) as HTMLElement | null
  }

  function selectedUnderlineColor(range: Range | null): UnderlineColor | null {
    const el = selectedUnderlineElement(range)
    return el ? sanitizeUnderlineColor(el.getAttribute('data-underline')) : null
  }

  function cycleUnderlineColor() {
    const range = activeRange()
    const block = range ? blockOfNode(range.commonAncestorContainer) ?? blockOfNode(range.startContainer) : null
    const current = selectedUnderlineColor(range) ?? underlineColor
    const next = UNDERLINE_COLORS[(UNDERLINE_COLORS.indexOf(current) + 1) % UNDERLINE_COLORS.length]!
    underlineColor = next
    underlineButton.dataset.color = next
    if (range && block instanceof HTMLElement && block.isContentEditable) {
      applyInlineTag(block, range, 'u', next)
      markActive(block)
      scheduleDraft()
    }
  }

  function cycleUnderlineOnTap() {
    const range = activeRange()
    if (!range) return
    const block = blockOfNode(range.commonAncestorContainer) ?? blockOfNode(range.startContainer)
    if (!(block instanceof HTMLElement) || !block.isContentEditable) return
    if (block.dataset.type === 'h3' || block.dataset.type === 'h4' || block.dataset.type === 'code') return
    if (!rangeCoveredBy(block, range, isUnderlineElement)) {
      underlineColor = UNDERLINE_COLORS[0]
      underlineButton.dataset.color = underlineColor
      applyInlineTag(block, range, 'u', underlineColor)
      markActive(block)
      scheduleDraft()
      return
    }
    const current = selectedUnderlineColor(range) ?? UNDERLINE_COLORS[0]
    const next = UNDERLINE_COLORS[UNDERLINE_COLORS.indexOf(current) + 1]
    if (next) {
      underlineColor = next
      underlineButton.dataset.color = next
      applyInlineTag(block, range, 'u', next)
    } else {
      underlineColor = UNDERLINE_COLORS[0]
      underlineButton.dataset.color = underlineColor
      removeInlineTagFromRange(block, range, 'u')
    }
    markActive(block)
    scheduleDraft()
  }

  function markActive(block: HTMLElement) {
    const range = activeFormattingRange(block)
    const anchorEl = inlineElementOf(window.getSelection()?.anchorNode ?? null)
    const intersects = (selector: string): boolean => {
      if (range) return elementsInRange(block, range, selector).length > 0
      return !!anchorEl?.closest(selector)
    }
    toolbar.querySelector('[data-act="bold"]')?.classList.toggle('active', intersects('strong, b'))
    toolbar.querySelector('[data-act="italic"]')?.classList.toggle('active', intersects('em, i'))
    toolbar.querySelector('[data-act="link"]')?.classList.toggle('active', intersects('a[href]'))
    const underline = range
      ? selectedUnderlineElement(range)
      : (anchorEl?.closest(UNDERLINE_SELECTOR) as HTMLElement | null) ?? null
    if (underline) {
      const color = sanitizeUnderlineColor(underline.getAttribute('data-underline'))
      underlineColor = color
      underlineButton.dataset.color = color
    } else if (usesUnderlineTapCycle()) {
      underlineColor = UNDERLINE_COLORS[0]
      underlineButton.dataset.color = underlineColor
    } else {
      underlineButton.dataset.color = underlineColor
    }
    underlineButton.classList.toggle('active', !!underline)
    const strike = range
      ? elementsInRange(block, range, STRIKE_SELECTOR)[0]
      : anchorEl?.closest(STRIKE_SELECTOR)
    strikeButton.classList.toggle('active', !!strike)
    toolbar.querySelector('[data-act="h3"]')?.classList.toggle('active', block.dataset.type === 'h3')
    toolbar.querySelector('[data-act="h4"]')?.classList.toggle('active', block.dataset.type === 'h4')
    toolbar.querySelector('[data-act="quote"]')?.classList.toggle('active', block.dataset.type === 'quote' || block.dataset.type === 'pull')
    toolbar.querySelector('[data-act="quote"]')?.classList.toggle('pull', block.dataset.type === 'pull')
  }

  function positionBlocks() {
    const sel = window.getSelection()
    const block = currentBlock()
    if (!sel?.isCollapsed || !block || block.dataset.type !== 'p' || (block.textContent || '').trim() || embedPromptBlock === block) {
      blocks.classList.remove('shown')
      return
    }
    if (toolbar.classList.contains('shown')) return
    const rect = block.getBoundingClientRect()
    const articleRect = article.getBoundingClientRect()
    const wrapperRect = (host.querySelector('.tl_page_wrap') as HTMLElement).getBoundingClientRect()
    blocks.classList.add('shown')
    blocks.classList.toggle('blocks-mobile', window.innerWidth <= 960)
    blocks.style.top = `${Math.round(rect.top + 13 - wrapperRect.top)}px`
    blocks.style.left = `${Math.round(articleRect.left - wrapperRect.left)}px`
    blocks.style.width = `${Math.round(articleRect.width)}px`
  }

  function onSelection() {
    const sel = window.getSelection()
    if (sel?.rangeCount && !sel.isCollapsed) {
      const block = blockOfNode(sel.anchorNode)
      if (block) formatRange = sel.getRangeAt(0).cloneRange()
    }
    if (toolbar.classList.contains('prompting')) {
      positionExponentUi()
      return
    }
    positionToolbar()
    if (!toolbar.classList.contains('shown')) positionBlocks()
    else blocks.classList.remove('shown')
    positionExponentUi()
  }

  async function addImageFile(file: File) {
    const targetBlock = imageTargetBlock && body.contains(imageTargetBlock) ? imageTargetBlock : currentBlock()
    imageTargetBlock = null
    if (!/^image\/(png|jpe?g|gif|webp)$/.test(file.type)) {
      showError('Invalid file format')
      return
    }
    if (file.size > MAX_IMAGE_BYTES) {
      showError('File too big (up to 5 MB allowed)')
      return
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(file)
    })
    const figure = blockElement(document, { type: 'image', src: dataUrl, caption: '' })
    const block = targetBlock && body.contains(targetBlock) ? targetBlock : currentBlock()
    const next = makeParagraph()
    if (block && block.dataset.type === 'p' && !(block.textContent || '').trim()) {
      block.replaceWith(figure)
      figure.after(next)
    } else if (block) {
      block.after(figure)
      figure.after(next)
    } else {
      body.append(figure, next)
    }
    syncPlaceholders()
    scheduleDraft()
    hideChrome()
    placeCaret(next, true)
  }

  function insertMathBlock(kind: 'graph' | 'formula') {
    const range = mathRange
    const analysis = mathAnalysis
    if (!range || !analysis) return
    const source = blockOfNode(range.commonAncestorContainer) ?? blockOfNode(range.startContainer)
    if (!source || !body.contains(source)) return
    if (kind === 'formula') {
      if (!analysis.formula) return
      const raw = mathCopyTextFromRange(range) ?? range.toString()
      if (!raw.trim()) return
      const startEl = range.startContainer instanceof Element
        ? range.startContainer
        : range.startContainer.parentElement
      const existing = startEl?.closest('.math_inline')
      if (existing instanceof HTMLElement && existing.contains(range.endContainer)) {
        existing.setAttribute('data-math-src', raw)
        existing.setAttribute('aria-label', raw)
        existing.innerHTML = renderFormulaHtml(raw)
        syncGraphsForBlock(source, analysis)
        syncPlaceholders()
        scheduleDraft()
        hideChrome()
        return
      }
      const span = createMathSpan(raw)
      range.deleteContents()
      range.insertNode(span)
      syncGraphsForBlock(source, analysis)
      const sel = window.getSelection()
      const after = document.createRange()
      after.setStartAfter(span)
      after.collapse(true)
      source.focus({ preventScroll: true })
      sel?.removeAllRanges()
      sel?.addRange(after)
      syncPlaceholders()
      scheduleDraft()
      hideChrome()
      return
    }
    if (!analysis.graph) return
    const sourceRange = rawRangeOffsets(source, range)
    const inserted = blockElement(document, {
      type: 'graph',
      expression: analysis.graph.expression,
      dimension: analysis.graph.dimension,
      width: DEFAULT_GRAPH_WIDTH,
      height: DEFAULT_GRAPH_HEIGHT,
    })
    const next = source.nextElementSibling
    source.after(inserted)
    linkGraphToBlock(source, inserted, sourceRange ?? undefined)
    blockTextSnapshots.set(source, fragmentText(source))
    renderGraphElement(inserted)
    let caretBlock: HTMLElement
    if (next instanceof HTMLElement && next.isContentEditable) {
      caretBlock = next
    } else {
      caretBlock = makeParagraph()
      inserted.after(caretBlock)
    }
    syncPlaceholders()
    scheduleDraft()
    hideChrome()
    placeCaret(caretBlock, true)
  }

  function openLinkPrompt() {
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    savedRange = sel.getRangeAt(0).cloneRange()
    toolbar.classList.add('shown', 'prompting')
    linkInput.value = ''
    linkInput.focus()
  }

  function closeLinkPrompt(restoreSelection = true) {
    const range = savedRange
    savedRange = null
    toolbar.classList.remove('prompting')
    hideChrome()
    if (!restoreSelection || !range) return
    const block = blockOfNode(range.commonAncestorContainer)
    if (!block) return
    block.focus({ preventScroll: true })
    const sel = window.getSelection()
    if (!sel) return
    sel.removeAllRanges()
    sel.addRange(range)
  }

  function applyLink() {
    let value = linkInput.value.trim()
    if (!value) {
      closeLinkPrompt()
      return
    }
    if (!/^(https?:|mailto:)/i.test(value)) {
      value = value.includes('@') && !value.includes('/') ? `mailto:${value}` : `https://${value}`
    }
    toggleInline('a', value)
    closeLinkPrompt(false)
  }

  function startGraphResize(graph: HTMLElement, edge: string, event: PointerEvent) {
    const parent = graph.parentElement
    if (!parent || !edge) return
    const rect = graph.getBoundingClientRect()
    const parentWidth = Math.max(1, parent.getBoundingClientRect().width)
    const startPercent = Number(graph.dataset.width) || DEFAULT_GRAPH_WIDTH
    graphResize = {
      graph,
      edge,
      startX: event.clientX,
      startY: event.clientY,
      startPercent,
      startHeight: rect.height,
      parentWidth,
      pointerId: event.pointerId,
    }
    graph.classList.add('resizing')
    window.getSelection()?.removeAllRanges()
    try {
      graph.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is optional on older browsers.
    }
  }

  function updateGraphResize(event: PointerEvent) {
    if (!graphResize || event.pointerId !== graphResize.pointerId) return
    event.preventDefault()
    const { graph, edge, startX, startY, startPercent, startHeight, parentWidth } = graphResize
    let percent = startPercent
    let height = startHeight
    if (edge === 'e') percent += (event.clientX - startX) / parentWidth * 100
    else if (edge === 'w') percent -= (event.clientX - startX) / parentWidth * 100
    if (edge === 's') height += event.clientY - startY
    else if (edge === 'n') height -= event.clientY - startY
    percent = Math.min(100, Math.max(35, Math.round(percent)))
    height = Math.min(640, Math.max(180, Math.round(height)))
    graph.dataset.width = String(percent)
    graph.dataset.height = String(height)
    graph.style.setProperty('--graph-width', `${percent}%`)
    graph.style.setProperty('--graph-height', `${height}px`)
    rerenderGraphs()
  }

  function finishGraphResize() {
    if (!graphResize) return
    const graph = graphResize.graph
    graph.classList.remove('resizing')
    graphResize = null
    renderGraphElement(graph)
    scheduleDraft()
  }

  function setGraphLayoutMode(graph: HTMLElement | null) {
    if (graphLayoutMode === graph) return
    if (graphMove) finishGraphMove()
    graphLayoutMode?.classList.remove('layout-moving')
    graphLayoutMode = graph
    graphLayoutMode?.classList.add('layout-moving')
  }

  function startGraphMove(graph: HTMLElement, pointerId: number, clientX: number, clientY: number) {
    const parent = graph.parentElement
    if (!parent) return
    graphMove = {
      graph,
      startX: clientX,
      startY: clientY,
      startOffsetX: Number(graph.dataset.offsetX) || 0,
      startOffsetY: Number(graph.dataset.offsetY) || 0,
      parentWidth: Math.max(1, parent.getBoundingClientRect().width),
      pointerId,
      moved: false,
    }
    window.getSelection()?.removeAllRanges()
    hideChrome()
  }

  function updateGraphMove(event: PointerEvent) {
    if (!graphMove || event.pointerId !== graphMove.pointerId) return
    const dx = event.clientX - graphMove.startX
    const dy = event.clientY - graphMove.startY
    if (!graphMove.moved && Math.hypot(dx, dy) < 2) return
    graphMove.moved = true
    event.preventDefault()
    setGraphOffset(
      graphMove.graph,
      graphMove.startOffsetX + dx / graphMove.parentWidth * 100,
      graphMove.startOffsetY + dy,
    )
  }

  function finishGraphMove() {
    if (!graphMove) return
    const { moved } = graphMove
    graphMove = null
    if (moved) {
      syncPlaceholders()
      scheduleDraft()
      hideChrome()
    }
  }

  function startGraphPan(graph: HTMLElement, event: PointerEvent) {
    const view = graphViewOf(graph)
    const factors = graphPanFactors(graph, graphCanvasRect(graph))
    graphPan = {
      graph,
      startX: event.clientX,
      startY: event.clientY,
      startPanX: view.panX,
      startPanY: view.panY,
      factorX: factors.x,
      factorY: factors.y,
      divideByZoom: factors.divideByZoom,
      pointerId: event.pointerId,
      moved: false,
    }
  }

  function updateGraphPan(event: PointerEvent) {
    if (!graphPan || event.pointerId !== graphPan.pointerId) return
    const dx = event.clientX - graphPan.startX
    const dy = event.clientY - graphPan.startY
    if (!graphPan.moved && Math.hypot(dx, dy) < 3) return
    if (!graphPan.moved) {
      graphPan.moved = true
      graphPan.graph.classList.add('panning')
      window.getSelection()?.removeAllRanges()
      hideChrome()
    }
    event.preventDefault()
    const view = graphViewOf(graphPan.graph)
    const is3D = Number(graphPan.graph.dataset.dimension) === 3
    const scale = graphPan.divideByZoom ? view.zoom : 1
    setGraphView(graphPan.graph, {
      panX: graphPan.startPanX + (is3D ? 1 : -1) * graphPan.factorX * dx / scale,
      panY: graphPan.startPanY + graphPan.factorY * dy / scale,
    })
  }

  function finishGraphPan() {
    if (!graphPan) return
    const { graph, moved } = graphPan
    graph.classList.remove('panning')
    graphPan = null
    if (moved) {
      scheduleDraft()
      hideChrome()
    }
  }

  function updateGraphPinch() {
    if (!graphPinch) return
    const first = graphTouches.get(graphPinch.ids[0])
    const second = graphTouches.get(graphPinch.ids[1])
    if (!first || !second) return
    const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y))
    const zoom = clampGraphView({ zoom: graphPinch.startZoom * distance / graphPinch.startDistance }).zoom
    setGraphView(graphPinch.graph, { zoom, panX: 0, panY: 0 })
  }

  function onArticlePointerDown(event: PointerEvent) {
    const target = event.target
    if (!(target instanceof Element)) return
    const mathExp = target.closest('.math_exp')
    if (mathExp instanceof HTMLElement && body.contains(mathExp) && event.pointerType !== 'mouse') {
      clearTimeout(longPressTimer)
      longPressStart = { x: event.clientX, y: event.clientY, sup: mathExp }
      longPressTimer = window.setTimeout(() => {
        if (longPressStart?.sup === mathExp) {
          selectExponent(mathExp)
          navigator.vibrate?.(8)
        }
        longPressStart = null
      }, 450)
      return
    }
    const graph = target.closest('.graph_block')
    if (!(graph instanceof HTMLElement) || !body.contains(graph)) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const handle = target.closest('.graph_resize')
    if (handle instanceof HTMLElement) {
      event.preventDefault()
      event.stopPropagation()
      startGraphResize(graph, handle.dataset.edge || '', event)
      return
    }
    if (!target.closest('.graph_canvas')) return
    event.preventDefault()
    window.getSelection()?.removeAllRanges()
    hideChrome()
    graph.focus({ preventScroll: true })
    if (event.pointerType === 'mouse') {
      if (graphLayoutMode === graph) startGraphMove(graph, event.pointerId, event.clientX, event.clientY)
      else startGraphPan(graph, event)
    } else {
      const pointerId = event.pointerId
      graphTouches.set(pointerId, { x: event.clientX, y: event.clientY, graph })
      const touches = [...graphTouches.entries()].filter(([, value]) => value.graph === graph)
      if (touches.length === 1) {
        if (graphLayoutMode === graph) {
          startGraphMove(graph, pointerId, event.clientX, event.clientY)
        } else {
          startGraphPan(graph, event)
          clearTimeout(graphLongPressTimer)
          graphLongPressStart = { x: event.clientX, y: event.clientY, graph, pointerId }
          graphLongPressTimer = window.setTimeout(() => {
            const start = graphLongPressStart
            if (!start || start.graph !== graph || start.pointerId !== pointerId) return
            graphLongPressStart = null
            if (graphPan) {
              graphPan.graph.classList.remove('panning')
              graphPan = null
            }
            setGraphLayoutMode(graph)
            startGraphMove(graph, pointerId, start.x, start.y)
            navigator.vibrate?.(8)
          }, 450)
        }
      } else if (touches.length === 2) {
        clearTimeout(graphLongPressTimer)
        graphLongPressStart = null
        if (graphPan) {
          graphPan.graph.classList.remove('panning')
          graphPan = null
        }
        graphMove = null
        const first = touches[0]!
        const second = touches[1]!
        const view = graphViewOf(graph)
        graphPinch = {
          graph,
          ids: [first[0], second[0]],
          startDistance: Math.max(1, Math.hypot(first[1].x - second[1].x, first[1].y - second[1].y)),
          startZoom: view.zoom,
        }
      }
    }
    try {
      graph.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is optional on older browsers.
    }
  }

  function onWindowPointerMove(event: PointerEvent) {
    if (longPressStart && Math.hypot(event.clientX - longPressStart.x, event.clientY - longPressStart.y) > 8) {
      clearTimeout(longPressTimer)
      longPressStart = null
    }
    if (graphLongPressStart
      && event.pointerId === graphLongPressStart.pointerId
      && Math.hypot(event.clientX - graphLongPressStart.x, event.clientY - graphLongPressStart.y) > 8) {
      clearTimeout(graphLongPressTimer)
      graphLongPressStart = null
    }
    if (exponentDrag && event.pointerId === exponentDrag.pointerId) {
      updateExponentDrag(event)
      return
    }
    if (graphResize) {
      updateGraphResize(event)
      return
    }
    const touch = graphTouches.get(event.pointerId)
    if (touch) {
      touch.x = event.clientX
      touch.y = event.clientY
    }
    if (graphPinch && (event.pointerId === graphPinch.ids[0] || event.pointerId === graphPinch.ids[1])) {
      event.preventDefault()
      updateGraphPinch()
      return
    }
    if (graphMove && event.pointerId === graphMove.pointerId) {
      updateGraphMove(event)
      return
    }
    if (graphPan && event.pointerId === graphPan.pointerId) updateGraphPan(event)
  }

  function onWindowPointerUp(event: PointerEvent) {
    if (longPressStart) {
      clearTimeout(longPressTimer)
      longPressStart = null
    }
    if (graphLongPressStart && event.pointerId === graphLongPressStart.pointerId) {
      clearTimeout(graphLongPressTimer)
      graphLongPressStart = null
    }
    if (exponentDrag && event.pointerId === exponentDrag.pointerId) {
      exponentDrag = null
      return
    }
    if (graphResize && event.pointerId === graphResize.pointerId) {
      finishGraphResize()
      return
    }
    if (graphTouches.has(event.pointerId)) {
      graphTouches.delete(event.pointerId)
      if (graphPinch && (event.pointerId === graphPinch.ids[0] || event.pointerId === graphPinch.ids[1])) {
        graphPinch = null
        scheduleDraft()
        return
      }
    }
    if (graphMove && event.pointerId === graphMove.pointerId) {
      finishGraphMove()
      return
    }
    if (graphPan && event.pointerId === graphPan.pointerId) finishGraphPan()
  }

  function onArticleFocusOut() {
    onSelection()
  }

  function onArticleWheel(event: WheelEvent) {
    const target = event.target
    if (!(target instanceof Element)) return
    const graph = target.closest('.graph_block')
    if (!(graph instanceof HTMLElement) || !body.contains(graph)) return
    event.preventDefault()
    const view = graphViewOf(graph)
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1)
    if (!delta) return
    const sensitivity = event.ctrlKey ? 0.01 : 0.0025
    const exponent = Math.max(-2, Math.min(2, -delta * sensitivity))
    const zoom = clampGraphView({ zoom: view.zoom * Math.exp(exponent) }).zoom
    if (zoom === view.zoom && view.panX === 0 && view.panY === 0) return
    setGraphView(graph, { zoom, panX: 0, panY: 0 })
    scheduleDraft()
  }

  function onDocumentPointerDown(event: PointerEvent) {
    const target = event.target
    if (!(target instanceof Element)) return
    if (graphLayoutMode && !graphLayoutMode.contains(target)) setGraphLayoutMode(null)
    if (exponentState && !target.closest('.math_exp, .math_ruler')) {
      closeExponentUi()
    }
  }

  function onRulerPointerDown(event: PointerEvent) {
    if (!exponentState) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    rulerTrack.focus({ preventScroll: true })
    exponentDrag = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startValue: exponentState.value,
      step: 10,
    }
    try {
      rulerTrack.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is optional on older browsers.
    }
  }

  function onRulerKeyDown(event: KeyboardEvent) {
    if (!exponentState) return
    if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault()
      applyExponentValue(exponentState.value - 1)
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault()
      applyExponentValue(exponentState.value + 1)
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeExponentUi()
    }
  }

  function onRulerWheel(event: WheelEvent) {
    if (!exponentState) return
    event.preventDefault()
    event.stopPropagation()
    if (!event.deltaY) return
    applyExponentValue(exponentState.value + (event.deltaY < 0 ? 1 : -1))
  }

  function onArticleContextMenu(event: MouseEvent) {
    const target = event.target
    if (!(target instanceof Element)) return
    const graph = target.closest('.graph_block')
    if (graph instanceof HTMLElement && body.contains(graph)) {
      event.preventDefault()
      setGraphLayoutMode(graph)
      return
    }
    const mathExp = target.closest('.math_exp')
    if (!(mathExp instanceof HTMLElement) || !body.contains(mathExp)) return
    event.preventDefault()
    selectExponent(mathExp)
  }

  function onWindowResize() {
    for (const graph of body.querySelectorAll<HTMLElement>('.graph_block')) renderGraphElement(graph)
    onSelection()
  }

  publishButton.addEventListener('click', () => {
    if (!publishButton.disabled) hooks.onPublish(getArticle())
  })
  article.addEventListener('focusin', onSelection)
  article.addEventListener('focusout', onArticleFocusOut)
  article.addEventListener('keydown', onKeyDown)
  article.addEventListener('pointerdown', onArticlePointerDown)
  article.addEventListener('input', (event) => {
    if (event.target instanceof Node) syncGraphsForBlock(blockOfNode(event.target))
    syncPlaceholders()
    scheduleDraft()
  })
  article.addEventListener('beforeinput', (event) => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
    const input = event as InputEvent
    if (input.inputType !== 'insertText' && input.inputType !== 'insertReplacementText') return
    const sel = window.getSelection()
    if (!sel?.rangeCount || sel.isCollapsed) return
    const range = sel.getRangeAt(0)
    const startBlock = blockOfNode(range.startContainer)
    const endBlock = blockOfNode(range.endContainer)
    if (!startBlock || !endBlock || startBlock === endBlock
      || !startBlock.isContentEditable || !endBlock.isContentEditable) return
    event.preventDefault()
    insertText(input.data || '')
    syncPlaceholders()
    scheduleDraft()
  })
  article.addEventListener('paste', (event) => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
    const file = [...(event.clipboardData?.files || [])].find((item) => /^image\/(png|jpe?g|gif|webp)$/.test(item.type))
    event.preventDefault()
    if (file) {
      void addImageFile(file)
      return
    }
    insertText(event.clipboardData?.getData('text/plain') || '')
    syncPlaceholders()
    scheduleDraft()
  })
  article.addEventListener('dragover', (event) => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
    event.preventDefault()
  })
  article.addEventListener('drop', (event) => {
    const target = event.target
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return
    const file = [...(event.dataTransfer?.files || [])].find((item) => /^image\/(png|jpe?g|gif|webp)$/.test(item.type))
    if (!file) return
    event.preventDefault()
    void addImageFile(file)
  })
  article.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const mathExp = target.closest('.math_exp')
    if (mathExp instanceof HTMLElement && body.contains(mathExp)) {
      event.preventDefault()
      selectExponent(mathExp)
      return
    }
    if (target.classList.contains('remove_block')) {
      const block = target.closest('.block')
      if (block instanceof HTMLElement && body.contains(block)) deleteBlock(block)
      return
    }
    const mediaBlock = target.closest('.block[data-type="image"], .block[data-type="graph"], .block[data-type="formula"]')
    if (mediaBlock instanceof HTMLElement && !target.closest('figcaption')) {
      if (mediaBlock.dataset.type === 'graph' || mediaBlock.dataset.type === 'formula') {
        window.getSelection()?.removeAllRanges()
        hideChrome()
      }
      mediaBlock.focus({ preventScroll: true })
    }
  })
  article.addEventListener('contextmenu', onArticleContextMenu)
  article.addEventListener('wheel', onArticleWheel, { passive: false })
  rulerTrack.addEventListener('pointerdown', onRulerPointerDown)
  rulerTrack.addEventListener('keydown', onRulerKeyDown)
  ruler.addEventListener('wheel', onRulerWheel, { passive: false })
  toolbar.addEventListener('mousedown', (event) => {
    const target = event.target
    if (target instanceof Element && target.closest('input')) return
    event.preventDefault()
  })
  toolbar.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest('button')
    if (!(button instanceof HTMLButtonElement)) return
    const act = button.dataset.act
    if (act === 'bold') toggleInline('strong')
    else if (act === 'italic') toggleInline('em')
    else if (act === 'link') {
      const sel = window.getSelection()
      const node = sel?.anchorNode
      const el = node instanceof Element ? node : node?.parentElement
      if (el?.closest('a')) toggleInline('a')
      else openLinkPrompt()
    } else if (act === 'underline') {
      if (usesUnderlineTapCycle()) cycleUnderlineOnTap()
      else toggleInline('u')
    }
    else if (act === 'strike') toggleInline('s')
    else if (act === 'h3') {
      const block = currentBlock()
      convert(block?.dataset.type === 'h3' ? 'p' : 'h3')
    } else if (act === 'h4') {
      const block = currentBlock()
      convert(block?.dataset.type === 'h4' ? 'p' : 'h4')
    } else if (act === 'quote') {
      const block = currentBlock()
      convert(block?.dataset.type === 'quote' ? 'pull' : block?.dataset.type === 'pull' ? 'p' : 'quote')
    } else if (act === 'graph') {
      insertMathBlock('graph')
    } else if (act === 'formula') {
      insertMathBlock('formula')
    } else if (button.classList.contains('close')) closeLinkPrompt()
    syncPlaceholders()
  })
  toolbar.addEventListener('contextmenu', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    if (!target.closest('button[data-act="underline"]')) return
    event.preventDefault()
    cycleUnderlineColor()
  })
  toolbar.addEventListener('pointerover', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest('button[data-act]')
    if (!(button instanceof HTMLButtonElement)) return
    clearTimeout(hoverTimer)
    const hover = toolbar.querySelector('.button_hover') as HTMLElement | null
    const buttons = toolbar.querySelector('.buttons') as HTMLElement | null
    if (hover && buttons) {
      const left = button.getBoundingClientRect().left - buttons.getBoundingClientRect().left
      hover.style.transform = `translate3d(${Math.round(left)}px, 0, 0)`
    }
    toolbar.classList.add('hover')
    requestAnimationFrame(() => toolbar.classList.add('hover_anim'))
  })
  toolbar.addEventListener('pointerout', (event) => {
    const target = event.target
    const next = event.relatedTarget
    if (!(target instanceof Element) || (next instanceof Node && toolbar.contains(next))) return
    if (target.closest('button[data-act]')) {
      toolbar.classList.remove('hover')
      clearTimeout(hoverTimer)
      hoverTimer = window.setTimeout(() => toolbar.classList.remove('hover_anim'), 70)
    }
  })
  linkInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault()
      applyLink()
    } else if (event.key === 'Escape') {
      event.preventDefault()
      closeLinkPrompt()
    } else if ((event.key === 'Backspace' || event.key === 'Delete') && !linkInput.value) {
      event.preventDefault()
      closeLinkPrompt()
    }
  })
  blocks.addEventListener('mousedown', (event) => event.preventDefault())
  blocks.addEventListener('click', (event) => {
    const target = event.target
    if (!(target instanceof Element)) return
    const button = target.closest('button')
    if (!(button instanceof HTMLButtonElement)) return
    if (button.dataset.act === 'image') {
      imageTargetBlock = currentBlock()
      fileInput.click()
    }
    else if (button.dataset.act === 'embed') {
      const block = currentBlock()
      if (!block || block.dataset.type !== 'p' || (block.textContent || '').trim()) return
      embedPromptBlock = block
      syncPlaceholders()
      blocks.classList.remove('shown')
      placeCaret(block, true)
    }
  })
  fileInput.addEventListener('cancel', () => { imageTargetBlock = null })
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0]
    fileInput.value = ''
    if (file) void addImageFile(file)
    else imageTargetBlock = null
  })
  document.addEventListener('selectionchange', onSelection)
  document.addEventListener('pointerdown', onDocumentPointerDown, true)
  window.addEventListener('resize', onWindowResize)
  window.addEventListener('scroll', onSelection, true)
  window.addEventListener('pointermove', onWindowPointerMove, { passive: false })
  window.addEventListener('pointerup', onWindowPointerUp)
  window.addEventListener('pointercancel', onWindowPointerUp)
  if (!(title.textContent || '').trim()) placeCaret(title, true)

  return {
    destroy() {
      clearTimeout(draftTimer)
      clearTimeout(errorTimer)
      clearTimeout(hoverTimer)
      clearTimeout(longPressTimer)
      clearTimeout(graphLongPressTimer)
      closeExponentUi()
      setGraphLayoutMode(null)
      if (graphRenderFrame) cancelAnimationFrame(graphRenderFrame)
      graphRenderFrame = 0
      graphRenderQueue.clear()
      document.removeEventListener('selectionchange', onSelection)
      document.removeEventListener('pointerdown', onDocumentPointerDown, true)
      window.removeEventListener('resize', onWindowResize)
      window.removeEventListener('scroll', onSelection, true)
      window.removeEventListener('pointermove', onWindowPointerMove)
      window.removeEventListener('pointerup', onWindowPointerUp)
      window.removeEventListener('pointercancel', onWindowPointerUp)
      article.removeEventListener('wheel', onArticleWheel)
      article.removeEventListener('contextmenu', onArticleContextMenu)
      graphResize = null
      graphPan = null
      graphMove = null
      graphLayoutMode = null
      graphPinch = null
      graphTouches.clear()
      exponentDrag = null
      longPressStart = null
      graphLongPressStart = null
      host.replaceChildren()
    },
    discardDraft() {
      clearTimeout(draftTimer)
      clearDraft()
    },
    getArticle,
    setPublishing(publishing: boolean) {
      publishButton.disabled = publishing
      publishButton.classList.toggle('is_publishing', publishing)
      publishButton.setAttribute('aria-busy', String(publishing))
      publishButton.textContent = publishing ? 'Publishing' : 'Publish'
    },
    showError,
  }
}

function toolButton(icon: 'bold' | 'italic' | 'link' | 'h' | 'h2' | 'quote' | 'underline' | 'strike' | 'graph' | 'formula', label: string, act?: string): string {
  const action = act ?? icon
  const id = action === 'h3' ? 'header' : action === 'h4' ? 'subheader' : action
  return `<button type="button" id="_${id}_button" data-act="${action}" aria-label="${label}"></button>`
}
