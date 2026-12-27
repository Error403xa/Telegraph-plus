import { CONSTANTS, GREEK_NAME_TO_CHAR, KNOWN_FUNCTIONS, prepareMathSource, tokenizeMath, type MathToken } from './expression.js'

type FormulaNode =
  | { kind: 'number'; value: string }
  | { kind: 'ident'; value: string }
  | { kind: 'unary'; op: string; value: FormulaNode }
  | { kind: 'binary'; op: string; left: FormulaNode; right: FormulaNode; implicit?: boolean; expStart?: number; expEnd?: number; expTokenStart?: number; expIndex?: number }
  | { kind: 'call'; name: string; args: FormulaNode[] }
  | { kind: 'relation'; op: string; left: FormulaNode; right: FormulaNode }
  | { kind: 'list'; items: FormulaNode[]; separators: string[] }

type RenderContext = {
  expIndex: number
  source: string
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

class FormulaParser {
  private index = 0

  constructor(private readonly tokens: MathToken[]) {}

  parse(): FormulaNode {
    if (!this.tokens.length) throw new Error('Empty formula')
    const node = this.parseList()
    if (this.index < this.tokens.length) throw new Error('Unexpected token')
    return node
  }

  private peek(): MathToken | undefined {
    return this.tokens[this.index]
  }

  private take(): MathToken {
    const token = this.tokens[this.index]
    if (!token) throw new Error('Unexpected end of formula')
    this.index += 1
    return token
  }

  private matchOp(...values: string[]): string | null {
    const token = this.peek()
    if (token?.type === 'op' && values.includes(token.value)) {
      this.index += 1
      return token.value
    }
    return null
  }

  private matchPunct(value: string): boolean {
    const token = this.peek()
    if (token?.type === 'punct' && token.value === value) {
      this.index += 1
      return true
    }
    return false
  }

  private expectPunct(value: string): void {
    if (!this.matchPunct(value)) throw new Error(`Expected ${value}`)
  }

  private parseList(): FormulaNode {
    const items: FormulaNode[] = [this.parseRelation()]
    const separators: string[] = []
    while (true) {
      const token = this.peek()
      if (token?.type === 'punct' && (token.value === ',' || token.value === ';')) {
        this.index += 1
        separators.push(token.value)
        items.push(this.parseRelation())
        continue
      }
      break
    }
    return items.length === 1 ? items[0]! : { kind: 'list', items, separators }
  }

  private parseRelation(): FormulaNode {
    let left = this.parseAdditive()
    while (true) {
      const op = this.matchOp('=', '<', '>', '<=', '>=', '!=')
      if (!op) break
      left = { kind: 'relation', op, left, right: this.parseAdditive() }
    }
    return left
  }

  private parseAdditive(): FormulaNode {
    let left = this.parseMultiplicative()
    while (true) {
      const op = this.matchOp('+', '-', '±', '∓')
      if (!op) break
      left = { kind: 'binary', op, left, right: this.parseMultiplicative() }
    }
    return left
  }

  private parseMultiplicative(): FormulaNode {
    let left = this.parseUnary()
    while (true) {
      const op = this.matchOp('*', '/')
      if (op) {
        left = { kind: 'binary', op, left, right: this.parseUnary() }
        continue
      }
      const token = this.peek()
      if (token && (token.type === 'number' || token.type === 'ident' || (token.type === 'punct' && token.value === '('))) {
        left = { kind: 'binary', op: '*', left, right: this.parseUnary(), implicit: true }
        continue
      }
      break
    }
    return left
  }

  private parseUnary(): FormulaNode {
    const op = this.matchOp('+', '-', '±', '∓')
    if (op) return { kind: 'unary', op, value: this.parseUnary() }
    return this.parsePower()
  }

  private parsePower(): FormulaNode {
    const base = this.parsePrimary()
    const opToken = this.peek()
    const op = this.matchOp('^', '_')
    if (!op) return base
    const rightStart = this.peek()?.start
    const right = this.parseUnary()
    const rightEnd = this.tokens[this.index - 1]?.end
    return { kind: 'binary', op, left: base, right, expStart: rightStart, expEnd: rightEnd, expTokenStart: opToken?.start }
  }

  private parsePrimary(): FormulaNode {
    const token = this.take()
    if (token.type === 'number') return { kind: 'number', value: token.value }
    if (token.type === 'punct' && token.value === '(') {
      const node = this.parseAdditive()
      this.expectPunct(')')
      return node
    }
    if (token.type !== 'ident') throw new Error('Unexpected token')
    const name = token.value
    if (KNOWN_FUNCTIONS.has(name)) {
      const opToken = this.peek()
      const hasExponent = !!this.matchOp('^')
      const rightStart = hasExponent ? this.peek()?.start : undefined
      const exponent = hasExponent ? this.parseUnary() : null
      const rightEnd = hasExponent ? this.tokens[this.index - 1]?.end : undefined
      let call: FormulaNode
      if (this.matchPunct('(')) {
        const args: FormulaNode[] = []
        if (!this.matchPunct(')')) {
          while (true) {
            args.push(this.parseRelation())
            if (this.matchPunct(')')) break
            this.expectPunct(',')
          }
        }
        if (name === 'pow' && args.length === 2) {
          call = { kind: 'binary', op: '^', left: args[0]!, right: args[1]! }
        } else {
          call = { kind: 'call', name, args }
        }
      } else if (!this.peek()) {
        if (exponent) throw new Error(`Missing argument for ${name}`)
        return { kind: 'ident', value: name }
      } else {
        call = { kind: 'call', name, args: [this.parseFunctionArgument()] }
      }
      if (!exponent) return call
      return {
        kind: 'binary',
        op: '^',
        left: call,
        right: exponent,
        expStart: rightStart,
        expEnd: rightEnd,
        expTokenStart: opToken?.start,
      }
    }
    const next = this.peek()
    if (next?.type === 'punct' && next.value === '(' && (name.length > 1 || ['f', 'g', 'h'].includes(name))) {
      this.index += 1
      const args: FormulaNode[] = []
      if (!this.matchPunct(')')) {
        while (true) {
          args.push(this.parseRelation())
          if (this.matchPunct(')')) break
          this.expectPunct(',')
        }
      }
      if (name === 'pow' && args.length === 2) {
        return { kind: 'binary', op: '^', left: args[0]!, right: args[1]! }
      }
      return { kind: 'call', name, args }
    }
    if (CONSTANTS[name] !== undefined || name.length === 1) {
      return { kind: 'ident', value: name }
    }
    let node: FormulaNode = { kind: 'ident', value: name[0]! }
    for (const char of name.slice(1)) {
      node = { kind: 'binary', op: '*', left: node, right: { kind: 'ident', value: char }, implicit: true }
    }
    return node
  }

  private parseFunctionArgument(): FormulaNode {
    let node = this.parseUnary()
    const numeric = node.kind === 'number' || (node.kind === 'unary' && node.value.kind === 'number')
    const next = this.peek()
    if (numeric && next && (next.type === 'number' || next.type === 'ident' || (next.type === 'punct' && next.value === '('))) {
      node = { kind: 'binary', op: '*', left: node, right: this.parseUnary() }
    }
    return node
  }
}

function precedence(node: FormulaNode): number {
  if (node.kind === 'relation' || node.kind === 'list') return 1
  if (node.kind === 'binary') {
    if (node.op === '+' || node.op === '-' || node.op === '±' || node.op === '∓') return 2
    if (node.op === '*' || node.op === '/') return 3
    return 5
  }
  if (node.kind === 'unary') return 4
  return 6
}

function renderIdent(value: string): string {
  const greek = GREEK_NAME_TO_CHAR[value]
  if (greek) return `<span class="math-var">${greek}</span>`
  if (value === 'pi') return '<span class="math-const">π</span>'
  if (value === 'tau') return '<span class="math-const">τ</span>'
  if (KNOWN_FUNCTIONS.has(value)) return `<span class="math-fn">${escapeHtml(value)}</span>`
  if (value.length === 1) return `<span class="math-var">${escapeHtml(value)}</span>`
  return [...value].map((char) => `<span class="math-var">${escapeHtml(char)}</span>`).join('&thinsp;')
}

function relationSymbol(op: string): string {
  if (op === '<=') return '≤'
  if (op === '>=') return '≥'
  if (op === '!=') return '≠'
  return op
}

function operatorSymbol(op: string): string {
  if (op === '-') return '−'
  return op
}

function renderNode(node: FormulaNode, minPrecedence = 0, ctx: RenderContext = { expIndex: 0, source: '' }): string {
  const wrap = (child: FormulaNode, minimum: number): string => {
    const html = renderNode(child, 0, ctx)
    if (precedence(child) >= minimum) return html
    return `<span class="math-paren">(</span>${html}<span class="math-paren">)</span>`
  }
  switch (node.kind) {
    case 'number':
      return `<span class="math-num">${escapeHtml(node.value)}</span>`
    case 'ident':
      return renderIdent(node.value)
    case 'unary':
      return `<span class="math-op">${operatorSymbol(node.op)}</span>${wrap(node.value, 4)}`
    case 'relation': {
      const html = `${renderNode(node.left, 0, ctx)}<span class="math-rel">${relationSymbol(node.op)}</span>${renderNode(node.right, 0, ctx)}`
      return precedence(node) < minPrecedence ? `<span class="math-paren">(</span>${html}<span class="math-paren">)</span>` : html
    }
    case 'list':
      return node.items.map((item, index) => {
        const separator = node.separators[index]
        if (separator === undefined) return renderNode(item, 0, ctx)
        const sep = separator === ';'
          ? '<span class="math-sep">;</span> '
          : '<span class="math-comma">,</span> '
        return `${renderNode(item, 0, ctx)}${sep}`
      }).join('')
    case 'binary': {
      if (node.op === '/') {
        return `<span class="math-frac"><span class="math-num">${renderNode(node.left, 0, ctx)}</span><span class="math-den">${renderNode(node.right, 0, ctx)}</span></span>`
      }
      if (node.op === '^') {
        const expIndex = node.expIndex ?? ctx.expIndex
        ctx.expIndex += 1
        const rawExpText = node.expStart !== undefined && node.expEnd !== undefined
          ? ctx.source.slice(node.expStart, node.expEnd)
          : ''
        const expText = cleanExponentText(rawExpText)
        const start = node.expStart !== undefined ? String(node.expStart) : ''
        const end = node.expEnd !== undefined ? String(node.expEnd) : ''
        return `${wrap(node.left, 6)}<sup class="math-sup math_exp" data-exp-index="${expIndex}" data-exp-start="${start}" data-exp-end="${end}" data-exp-value="${escapeHtml(expText)}">${renderNode(node.right, 0, ctx)}</sup>`
      }
      if (node.op === '_') {
        return `${wrap(node.left, 6)}<sub class="math-sub">${renderNode(node.right, 0, ctx)}</sub>`
      }
      if (node.op === '*') {
        if (node.implicit) {
          const left = wrap(node.left, 3)
          const right = wrap(node.right, 5)
          const gap = ((node.left.kind === 'ident' || node.left.kind === 'call')
            && (node.right.kind === 'ident' || node.right.kind === 'call')) || node.right.kind === 'call'
            ? '&thinsp;'
            : ''
          return `${left}${gap}${right}`
        }
        return `${wrap(node.left, 3)}<span class="math-op">·</span>${wrap(node.right, 3)}`
      }
      const op = operatorSymbol(node.op)
      const left = wrap(node.left, 2)
      const right = wrap(node.right, node.op === '-' ? 3 : 2)
      return `${left}<span class="math-op">${op}</span>${right}`
    }
    case 'call': {
      if (node.name === 'sqrt' && node.args.length === 1) {
        return `<span class="math-sqrt"><span class="math-radical">√</span><span class="math-radicand">${renderNode(node.args[0]!, 0, ctx)}</span></span>`
      }
      if (node.name === 'cbrt' && node.args.length === 1) {
        return `<span class="math-sqrt"><span class="math-root-index">3</span><span class="math-radical">√</span><span class="math-radicand">${renderNode(node.args[0]!, 0, ctx)}</span></span>`
      }
      if (node.name === 'abs' && node.args.length === 1) {
        return `<span class="math-abs">|${renderNode(node.args[0]!, 0, ctx)}|</span>`
      }
      const args = node.args.map((arg) => renderNode(arg, 0, ctx)).join('<span class="math-comma">,</span> ')
      return `<span class="math-fn">${escapeHtml(node.name)}</span><span class="math-paren">(</span>${args}<span class="math-paren">)</span>`
    }
  }
}

function renderFallbackToken(token: MathToken): string {
  if (token.type === 'number') return `<span class="math-num">${escapeHtml(token.value)}</span>`
  if (token.type === 'ident') return renderIdent(token.value)
  if (token.value === '=' || token.value === '<' || token.value === '>' || token.value === '<=' || token.value === '>=' || token.value === '!=') {
    return `<span class="math-rel">${relationSymbol(token.value)}</span>`
  }
  if (token.value === ',') return '<span class="math-comma">,</span>'
  if (token.value === ';') return '<span class="math-sep">;</span>'
  if (token.value === '(' || token.value === ')') return `<span class="math-paren">${token.value}</span>`
  if (token.value === '*') return '<span class="math-op">·</span>'
  return `<span class="math-op">${operatorSymbol(token.value)}</span>`
}

function renderTokensFallback(tokens: MathToken[], source: string): string {
  let out = ''
  let index = 0
  let expIndex = 0
  while (index < tokens.length) {
    const token = tokens[index]!
    if (token.type === 'op' && (token.value === '^' || token.value === '_')) {
      index += 1
      const inner: MathToken[] = []
      const expStart = tokens[index]?.start
      if (tokens[index]?.type === 'punct' && tokens[index]?.value === '(') {
        index += 1
        let depth = 1
        while (index < tokens.length && depth > 0) {
          const current = tokens[index]!
          if (current.type === 'punct' && current.value === '(') depth += 1
          else if (current.type === 'punct' && current.value === ')') {
            depth -= 1
            if (depth === 0) {
              index += 1
              break
            }
          }
          inner.push(current)
          index += 1
        }
      } else if (tokens[index]) {
        inner.push(tokens[index]!)
        index += 1
      }
      const expEnd = tokens[index - 1]?.end
      const html = inner.map(renderFallbackToken).join('')
      if (token.value === '^') {
        const expText = cleanExponentText(expStart !== undefined && expEnd !== undefined ? source.slice(expStart, expEnd) : '')
        out += `<sup class="math-sup math_exp" data-exp-index="${expIndex}" data-exp-start="${expStart ?? ''}" data-exp-end="${expEnd ?? ''}" data-exp-value="${escapeHtml(expText)}">${html}</sup>`
        expIndex += 1
      } else {
        out += `<sub class="math-sub">${html}</sub>`
      }
      continue
    }
    out += renderFallbackToken(token)
    index += 1
  }
  return out
}

function cleanExponentText(value: string): string {
  let text = value.trim()
  while (text.startsWith('(') && text.endsWith(')')) {
    let depth = 0
    let wraps = true
    for (let index = 0; index < text.length; index += 1) {
      const char = text[index]!
      if (char === '(') depth += 1
      else if (char === ')') {
        depth -= 1
        if (depth === 0 && index < text.length - 1) {
          wraps = false
          break
        }
      }
    }
    if (!wraps || depth !== 0) break
    text = text.slice(1, -1).trim()
  }
  return text
}

type PowerNode = Extract<FormulaNode, { kind: 'binary' }>

function collectPowerNodes(node: FormulaNode, out: PowerNode[] = []): PowerNode[] {
  if (node.kind === 'binary') {
    if (node.op === '^') out.push(node)
    collectPowerNodes(node.left, out)
    collectPowerNodes(node.right, out)
  } else if (node.kind === 'unary') {
    collectPowerNodes(node.value, out)
  } else if (node.kind === 'call') {
    for (const arg of node.args) collectPowerNodes(arg, out)
  } else if (node.kind === 'relation') {
    collectPowerNodes(node.left, out)
    collectPowerNodes(node.right, out)
  } else if (node.kind === 'list') {
    for (const item of node.items) collectPowerNodes(item, out)
  }
  return out
}

function assignExponentIndices(tree: FormulaNode): void {
  const powers = collectPowerNodes(tree)
  powers.sort((left, right) => (left.expTokenStart ?? Number.MAX_SAFE_INTEGER) - (right.expTokenStart ?? Number.MAX_SAFE_INTEGER))
  powers.forEach((node, index) => {
    node.expIndex = index
  })
}

export function renderFormulaHtml(expression: string): string {
  const { display, normalized } = prepareMathSource(expression)
  const tokens = tokenizeMath(normalized)
  if (tokens) {
    try {
      const tree = new FormulaParser(tokens).parse()
      assignExponentIndices(tree)
      return `<span class="math_expr" data-math-normalized="${escapeHtml(normalized)}">${renderNode(tree, 0, { expIndex: 0, source: normalized })}</span>`
    } catch {
      return `<span class="math_expr" data-math-normalized="${escapeHtml(normalized)}">${renderTokensFallback(tokens, normalized)}</span>`
    }
  }
  return `<span class="math_expr math-text" data-math-normalized="${escapeHtml(normalized)}">${escapeHtml(display || expression)}</span>`
}

const SUPERSCRIPT_FORWARD: Record<string, string> = {
  '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴',
  '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
  '-': '⁻', '+': '⁺', '(': '⁽', ')': '⁾',
}

const SUPERSCRIPT_BACKWARD: Record<string, boolean> = {
  '⁰': true, '¹': true, '²': true, '³': true, '⁴': true,
  '⁵': true, '⁶': true, '⁷': true, '⁸': true, '⁹': true,
  '⁻': true, '⁺': true, '⁽': true, '⁾': true,
}

function formatExponentValue(value: string, grouped: boolean): string {
  const trimmed = value.trim()
  if (grouped) return trimmed
  if (/^[+-]?(?:\d+(?:\.\d+)?|[\p{L}])$/u.test(trimmed)) return trimmed
  if (KNOWN_FUNCTIONS.has(trimmed.toLowerCase())) return trimmed
  return `(${trimmed})`
}

function toSuperscript(value: string): string | null {
  const trimmed = value.trim()
  if (!/^[+-]?[0-9]+$/.test(trimmed)) return null
  let out = ''
  for (const char of trimmed) {
    const mapped = SUPERSCRIPT_FORWARD[char]
    if (!mapped) return null
    out += mapped
  }
  return out
}

function maskMathSource(raw: string): string {
  const chars = [...raw]
  const masked = chars.map((char) => {
    if (char === '$' || char === '`') return ' '
    if (char === '{') return '('
    if (char === '}') return ')'
    if (SUPERSCRIPT_BACKWARD[char]) return ' '
    return char
  })
  let index = 0
  while (index < masked.length) {
    if (masked[index] === '*' && masked[index + 1] === '*') {
      index += 2
      continue
    }
    if (masked[index] === '*') {
      let end = index + 1
      while (end < masked.length && /[\p{L}\p{N}]/u.test(masked[end]!)) end += 1
      if (end > index + 1 && masked[end] === '*') {
        const before = index > 0 ? masked[index - 1]! : ''
        const after = end + 1 < masked.length ? masked[end + 1]! : ''
        const multiplication = /[\p{L}\p{N})]/u.test(before) && /[\p{L}\p{N}(]/u.test(after)
        if (!multiplication) {
          masked[index] = ' '
          masked[end] = ' '
          index = end + 1
          continue
        }
      }
      const before = index > 0 ? masked[index - 1]! : ''
      const after = index + 1 < masked.length ? masked[index + 1]! : ''
      const multiplication = /[\p{L}\p{N})]/u.test(before) && (/[\p{L}\p{N}(]/u.test(after) || after === '+' || after === '-')
      if (!multiplication) masked[index] = ' '
    }
    index += 1
  }
  return masked.join('')
}

function consumeExponent(tokens: MathToken[], index: number): number {
  let cursor = index
  if (cursor >= tokens.length) return cursor
  const sign = tokens[cursor]!
  if (sign.type === 'op' && ['+', '-', '±', '∓'].includes(sign.value)) cursor += 1
  if (cursor >= tokens.length) return cursor
  const token = tokens[cursor]!
  if (token.type === 'punct' && token.value === '(') {
    let depth = 1
    cursor += 1
    while (cursor < tokens.length && depth > 0) {
      const current = tokens[cursor]!
      if (current.type === 'punct' && current.value === '(') depth += 1
      else if (current.type === 'punct' && current.value === ')') depth -= 1
      cursor += 1
    }
  } else if (token.type === 'number' || token.type === 'ident') {
    cursor += 1
    if (token.type === 'ident' && KNOWN_FUNCTIONS.has(token.value)) {
      if (tokens[cursor]?.type === 'punct' && tokens[cursor]?.value === '(') {
        cursor = consumeExponent(tokens, cursor)
      } else if (tokens[cursor]) {
        cursor = consumeExponent(tokens, cursor)
      }
    }
  } else {
    return cursor
  }
  if (tokens[cursor]?.type === 'op' && tokens[cursor]?.value === '^') {
    cursor = consumeExponent(tokens, cursor + 1)
  }
  return cursor
}

export function updateExponentSource(source: string, expIndex: number, newValue: string): string | null {
  const masked = maskMathSource(source)
  const tokens = tokenizeMath(masked)
  if (!tokens) return null
  const powerTokens = tokens
    .map((token, index) => ({ token, index }))
    .filter((item) => item.token.type === 'op' && item.token.value === '^')
  const superscripts: Array<{ start: number; end: number }> = []
  for (let index = 0; index < source.length; index += 1) {
    if (!SUPERSCRIPT_BACKWARD[source[index]!]) continue
    let end = index + 1
    while (end < source.length && SUPERSCRIPT_BACKWARD[source[end]!]) end += 1
    superscripts.push({ start: index, end })
    index = end - 1
  }
  const markers = [
    ...powerTokens.map((item) => ({ kind: 'caret' as const, start: item.token.start, tokenIndex: item.index })),
    ...superscripts.map((item) => ({ kind: 'super' as const, start: item.start, end: item.end })),
  ].sort((left, right) => left.start - right.start)
  const marker = markers[expIndex]
  if (!marker) return null
  if (marker.kind === 'super') {
    const superscript = toSuperscript(newValue)
    const replacement = superscript ?? `^${formatExponentValue(newValue, false)}`
    return source.slice(0, marker.start) + replacement + source.slice(marker.end)
  }
  const caret = powerTokens.find((item) => item.index === marker.tokenIndex)!
  const first = caret.index + 1
  if (first >= tokens.length) return null
  const exponentStartToken = tokens[first]!
  const lastExclusive = consumeExponent(tokens, first)
  const lastToken = tokens[lastExclusive - 1]
  if (!lastToken) return null
  const rawStart = exponentStartToken.start
  const rawEnd = lastToken.end
  const opening = source[rawStart]
  const closing = source[rawEnd - 1]
  const grouped = (opening === '(' && closing === ')') || (opening === '{' && closing === '}')
  if (grouped) {
    const replacement = opening + formatExponentValue(newValue, true) + closing
    return source.slice(0, rawStart) + replacement + source.slice(rawEnd)
  }
  const replacement = formatExponentValue(newValue, false)
  return source.slice(0, rawStart) + replacement + source.slice(rawEnd)
}
