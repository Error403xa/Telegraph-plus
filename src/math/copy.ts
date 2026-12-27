const MATH_SELECTOR = '.math_inline, .math_formula, [data-math-src]'

function closestMath(node: Node | null): HTMLElement | null {
  if (!node) return null
  const element = node.nodeType === Node.ELEMENT_NODE ? node as Element : node.parentElement
  const math = element?.closest(MATH_SELECTOR)
  return math instanceof HTMLElement ? math : null
}

function mathSource(el: Element): string {
  return el.getAttribute('data-math-src')
    ?? el.getAttribute('data-expression')
    ?? el.textContent
    ?? ''
}

export function mathCopyTextFromRange(range: Range): string | null {
  const startMath = closestMath(range.startContainer)
  const endMath = closestMath(range.endContainer)
  if (startMath && startMath === endMath) return mathSource(startMath)
  const common = range.commonAncestorContainer
  const root = common.nodeType === Node.ELEMENT_NODE ? common as Element : common.parentElement
  const hasMath = !!startMath || !!endMath || !!root?.querySelector?.(MATH_SELECTOR)
  if (!hasMath) return null
  const doc = range.startContainer.ownerDocument
  if (!doc) return null
  const expanded = range.cloneRange()
  if (startMath) expanded.setStartBefore(startMath)
  if (endMath) expanded.setEndAfter(endMath)
  const container = doc.createElement('div')
  container.append(expanded.cloneContents())
  const mathNodes = container.querySelectorAll<HTMLElement>(MATH_SELECTOR)
  for (const math of mathNodes) {
    math.replaceWith(doc.createTextNode(mathSource(math)))
  }
  const breaks = container.querySelectorAll('br')
  for (const br of breaks) br.replaceWith('\n')
  const blocks = [...container.children].filter((el) => /^(P|H3|H4|BLOCKQUOTE|ASIDE|PRE|FIGURE|DIV)$/.test(el.tagName))
  for (let index = 0; index < blocks.length - 1; index += 1) blocks[index]!.after('\n')
  return container.textContent || ''
}

export function installMathCopyHandler(doc: Document): () => void {
  const handler = (event: ClipboardEvent) => {
    const selection = doc.defaultView?.getSelection()
    if (!selection || !selection.rangeCount || selection.isCollapsed) return
    const text = mathCopyTextFromRange(selection.getRangeAt(0))
    if (text === null) return
    event.clipboardData?.setData('text/plain', text)
    event.preventDefault()
  }
  doc.addEventListener('copy', handler)
  return () => doc.removeEventListener('copy', handler)
}

export const MATH_COPY_SCRIPT = `(function(){var S='.math_inline,.math_formula,[data-math-src]';function c(n){var e=n&&n.nodeType===1?n:n&&n.parentElement;return e&&e.closest?e.closest(S):null}function s(el){return el.getAttribute('data-math-src')||el.getAttribute('data-expression')||el.textContent||''}document.addEventListener('copy',function(e){var sel=window.getSelection();if(!sel||!sel.rangeCount||sel.isCollapsed)return;var r=sel.getRangeAt(0),a=c(r.startContainer),b=c(r.endContainer);if(a&&a===b){e.clipboardData.setData('text/plain',s(a));e.preventDefault();return}var h=r.commonAncestorContainer,el=h.nodeType===1?h:h.parentElement;if(!a&&!b&&!(el&&el.querySelector&&el.querySelector(S)))return;var x=r.cloneRange();if(a)x.setStartBefore(a);if(b)x.setEndAfter(b);var d=document.createElement('div');d.appendChild(x.cloneContents());var m=d.querySelectorAll(S);for(var i=0;i<m.length;i++){m[i].replaceWith(document.createTextNode(s(m[i])))}var br=d.querySelectorAll('br');for(var j=0;j<br.length;j++){br[j].replaceWith('\\n')}var bl=d.children;for(var k=0;k<bl.length-1;k++){if(/^(P|H3|H4|BLOCKQUOTE|ASIDE|PRE|FIGURE|DIV)$/.test(bl[k].tagName))bl[k].after('\\n')}e.clipboardData.setData('text/plain',d.textContent||'');e.preventDefault()})})();`
