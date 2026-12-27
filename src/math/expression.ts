export const DEFAULT_GRAPH_WIDTH = 82
export const DEFAULT_GRAPH_HEIGHT = 320

export type ExprNode =
  | { kind: 'number'; value: number }
  | { kind: 'variable'; name: string }
  | { kind: 'unary'; op: '+' | '-'; value: ExprNode }
  | { kind: 'binary'; op: '+' | '-' | '*' | '/' | '^'; left: ExprNode; right: ExprNode }
  | { kind: 'call'; name: string; args: ExprNode[] }

export type GraphKind = 'cartesian' | 'surface' | 'polar' | 'parametric' | 'parametric-x' | 'parametric-y'

export type GraphView = {
  zoom: number
  panX: number
  panY: number
}

export type GraphSpec = {
  dimension: 2 | 3
  kind: GraphKind
  lhs: string
  expression: string
  rhs: ExprNode
  rhsY?: ExprNode
  variables: string[]
  parameters: string[]
  parameter?: string
}

export type MathAnalysis = {
  input: string
  display: string
  normalized: string
  formula: boolean
  graph: GraphSpec | null
  error: string | null
}

export type MathToken = {
  type: 'number' | 'ident' | 'op' | 'punct'
  value: string
  start: number
  end: number
}

export const KNOWN_FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'cot', 'sec', 'csc',
  'acot', 'asec', 'acsc',
  'sech', 'csch', 'coth', 'asech', 'acsch', 'acoth',
  'asin', 'acos', 'atan', 'atan2', 'arcsin', 'arccos', 'arctan',
  'sinh', 'cosh', 'tanh', 'asinh', 'acosh', 'atanh',
  'arsinh', 'arcosh', 'artanh',
  'sqrt', 'cbrt', 'root', 'nthroot', 'exp', 'log', 'ln', 'lg', 'log10', 'log2', 'logb', 'logn',
  'abs', 'floor', 'ceil', 'round', 'trunc', 'fract', 'sign', 'sgn', 'min', 'max', 'pow', 'hypot', 'mod',
  'expm1', 'log1p', 'sinc', 'step', 'clamp', 'degrees', 'radians', 'erf', 'erfc', 'gamma', 'fact',
])

const FUNCTION_NAMES_BY_LENGTH = [...KNOWN_FUNCTIONS].sort((left, right) => right.length - left.length)

export const CONSTANTS: Record<string, number> = {
  pi: Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
}

const FUNCTION_ALIASES: Record<string, string> = {
  arcsin: 'asin',
  arccos: 'acos',
  arctan: 'atan',
  arccot: 'acot',
  arcsec: 'asec',
  arccsc: 'acsc',
  arsinh: 'asinh',
  arcosh: 'acosh',
  artanh: 'atanh',
  ln: 'log',
  lg: 'log10',
  logb: 'log',
  logn: 'log',
  root: 'nthroot',
  sgn: 'sign',
}

const FUNCTION_ARITY: Record<string, [number, number]> = {
  sin: [1, 1], cos: [1, 1], tan: [1, 1], cot: [1, 1], sec: [1, 1], csc: [1, 1],
  acot: [1, 1], asec: [1, 1], acsc: [1, 1],
  sech: [1, 1], csch: [1, 1], coth: [1, 1],
  asech: [1, 1], acsch: [1, 1], acoth: [1, 1],
  asin: [1, 1], acos: [1, 1], atan: [1, 1], atan2: [2, 2],
  sinh: [1, 1], cosh: [1, 1], tanh: [1, 1],
  asinh: [1, 1], acosh: [1, 1], atanh: [1, 1],
  sqrt: [1, 1], cbrt: [1, 1], nthroot: [2, 2], exp: [1, 1], log: [1, 2], log10: [1, 1], log2: [1, 1],
  abs: [1, 1], floor: [1, 1], ceil: [1, 1], round: [1, 1], trunc: [1, 1], fract: [1, 1], sign: [1, 1],
  min: [2, Number.POSITIVE_INFINITY], max: [2, Number.POSITIVE_INFINITY],
  pow: [2, 2], hypot: [2, Number.POSITIVE_INFINITY], mod: [2, 2],
  expm1: [1, 1], log1p: [1, 1], sinc: [1, 1], step: [1, 1], clamp: [3, 3],
  degrees: [1, 1], radians: [1, 1], erf: [1, 1], erfc: [1, 1], gamma: [1, 1], fact: [1, 1],
}

const SUPERSCRIPT_MAP: Record<string, string> = {
  '⁰': '0', '¹': '1', '²': '2', '³': '3', '⁴': '4',
  '⁵': '5', '⁶': '6', '⁷': '7', '⁸': '8', '⁹': '9',
  '⁻': '-', '⁺': '+', '⁽': '(', '⁾': ')',
}

const SUBSCRIPT_MAP: Record<string, string> = {
  '₀': '0', '₁': '1', '₂': '2', '₃': '3', '₄': '4',
  '₅': '5', '₆': '6', '₇': '7', '₈': '8', '₉': '9',
  '₋': '-', '₊': '+', '₍': '(', '₎': ')',
}

export const GREEK_NAME_TO_CHAR: Record<string, string> = {
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', omicron: 'ο', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
}

export const GREEK_LETTERS = new Set(Object.values(GREEK_NAME_TO_CHAR))

const LATEX_COMMANDS: Record<string, string> = {
  cdot: '*', times: '*', div: '/', pi: 'pi', pm: '±', mp: '∓',
  le: '<=', leq: '<=', ge: '>=', geq: '>=', ne: '!=', neq: '!=',
  alpha: 'α', beta: 'β', gamma: 'γ', delta: 'δ', epsilon: 'ε', zeta: 'ζ',
  eta: 'η', theta: 'θ', iota: 'ι', kappa: 'κ', lambda: 'λ', mu: 'μ',
  nu: 'ν', xi: 'ξ', omicron: 'ο', rho: 'ρ', sigma: 'σ', tau: 'τ',
  upsilon: 'υ', phi: 'φ', varphi: 'φ', chi: 'χ', psi: 'ψ', omega: 'ω',
  sin: 'sin', cos: 'cos', tan: 'tan', cot: 'cot', sec: 'sec', csc: 'csc',
  acot: 'acot', asec: 'asec', acsc: 'acsc', sech: 'sech', csch: 'csch', coth: 'coth',
  asech: 'asech', acsch: 'acsch', acoth: 'acoth',
  asin: 'asin', acos: 'acos', atan: 'atan', atan2: 'atan2',
  arcsin: 'arcsin', arccos: 'arccos', arctan: 'arctan',
  arccot: 'arccot', arcsec: 'arcsec', arccsc: 'arccsc',
  sinh: 'sinh', cosh: 'cosh', tanh: 'tanh',
  asinh: 'asinh', acosh: 'acosh', atanh: 'atanh',
  arsinh: 'arsinh', arcosh: 'arcosh', artanh: 'artanh',
  sqrt: 'sqrt', cbrt: 'cbrt', root: 'root', nthroot: 'nthroot',
  exp: 'exp', log: 'log', ln: 'ln', lg: 'lg', log10: 'log10', log2: 'log2', logb: 'logb', logn: 'logn',
  abs: 'abs', floor: 'floor', ceil: 'ceil', round: 'round', trunc: 'trunc', fract: 'fract',
  sign: 'sign', sgn: 'sgn', min: 'min', max: 'max', pow: 'pow', hypot: 'hypot', mod: 'mod',
  expm1: 'expm1', log1p: 'log1p', sinc: 'sinc', step: 'step', clamp: 'clamp',
  degrees: 'degrees', radians: 'radians', erf: 'erf', erfc: 'erfc', fact: 'fact',
}

const FUNCTION_CALL_RE = new RegExp(
  `(?:${FUNCTION_NAMES_BY_LENGTH.join('|')})\\(`,
  'i',
)

const FUNCTION_WITH_GREEK_RE = new RegExp(
  `(?:${FUNCTION_NAMES_BY_LENGTH.join('|')})[\\p{L}]`,
  'iu',
)

export function clampGraphWidth(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GRAPH_WIDTH
  return Math.min(100, Math.max(35, Math.round(value)))
}

export function clampGraphHeight(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_GRAPH_HEIGHT
  return Math.min(640, Math.max(180, Math.round(value)))
}

export function clampGraphOffsetX(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Number(value.toFixed(3))
}

export function clampGraphOffsetY(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.round(value)
}

export function clampGraphView(value: Partial<GraphView> | null | undefined): GraphView {
  const zoom = typeof value?.zoom === 'number' && Number.isFinite(value.zoom)
    ? Math.min(1e12, Math.max(1e-12, value.zoom))
    : 1
  const panX = typeof value?.panX === 'number' && Number.isFinite(value.panX)
    ? value.panX
    : 0
  const panY = typeof value?.panY === 'number' && Number.isFinite(value.panY)
    ? value.panY
    : 0
  return { zoom, panX, panY }
}

function stripMathWrappers(input: string): string {
  let text = input.trim()
  while (text.length > 1) {
    if (text.length >= 6 && text.startsWith('```') && text.endsWith('```')) {
      text = text.slice(3, -3).trim()
    } else if (text.length >= 2 && text.startsWith('`') && text.endsWith('`')) {
      text = text.slice(1, -1).trim()
    } else if (text.length >= 4 && text.startsWith('$$') && text.endsWith('$$')) {
      text = text.slice(2, -2).trim()
    } else if (text.length >= 4 && text.startsWith('\\[') && text.endsWith('\\]')) {
      text = text.slice(2, -2).trim()
    } else if (text.length >= 4 && text.startsWith('\\(') && text.endsWith('\\)')) {
      text = text.slice(2, -2).trim()
    } else if (text.startsWith('$') && text.endsWith('$') && !text.startsWith('$$')) {
      text = text.slice(1, -1).trim()
    } else {
      break
    }
  }
  return text
}

function isOperandEnd(char: string | undefined): boolean {
  return !!char && /[\p{L}\p{N})]/u.test(char)
}

function isOperandStart(char: string | undefined): boolean {
  return !!char && /[\p{L}\p{N}(]/u.test(char)
}

function stripMarkdownItalics(input: string): string {
  let out = ''
  let index = 0
  while (index < input.length) {
    if (input[index] === '*' && input[index + 1] === '*') {
      out += '**'
      index += 2
      continue
    }
    if (input[index] === '*') {
      let end = index + 1
      while (end < input.length && /[\p{L}\p{N}]/u.test(input[end]!)) end += 1
      if (end > index + 1 && input[end] === '*') {
        const before = index > 0 ? input[index - 1]! : ''
        const after = end + 1 < input.length ? input[end + 1]! : ''
        const multiplication = isOperandEnd(before) && isOperandStart(after)
        if (!multiplication) {
          out += input.slice(index + 1, end)
          index = end + 1
          continue
        }
      }
      const before = index > 0 ? input[index - 1]! : ''
      const after = index + 1 < input.length ? input[index + 1]! : ''
      const multiplication = (isOperandEnd(before) && (isOperandStart(after) || after === '+' || after === '-'))
        || (before === ')' && isOperandStart(after))
      if (multiplication) {
        out += '*'
        index += 1
        continue
      }
      index += 1
      continue
    }
    out += input[index]
    index += 1
  }
  return out
}

function replaceScripts(input: string): string {
  let out = ''
  let index = 0
  while (index < input.length) {
    const char = input[index]!
    const superscript = SUPERSCRIPT_MAP[char]
    const subscript = SUBSCRIPT_MAP[char]
    if (superscript !== undefined || subscript !== undefined) {
      const map = superscript !== undefined ? SUPERSCRIPT_MAP : SUBSCRIPT_MAP
      const marker = superscript !== undefined ? '^' : '_'
      let mapped = ''
      let cursor = index
      while (cursor < input.length && map[input[cursor]!] !== undefined) {
        mapped += map[input[cursor]!]!
        cursor += 1
      }
      out += `${marker}(${mapped})`
      index = cursor
      continue
    }
    out += char
    index += 1
  }
  return out
}

function readLatexGroup(input: string, start: number): { content: string; end: number } | null {
  let cursor = start
  while (cursor < input.length && /\s/.test(input[cursor]!)) cursor += 1
  if (input[cursor] !== '{') return null
  const begin = cursor + 1
  let depth = 1
  cursor += 1
  while (cursor < input.length) {
    if (input[cursor] === '{') depth += 1
    else if (input[cursor] === '}') {
      depth -= 1
      if (depth === 0) return { content: input.slice(begin, cursor), end: cursor + 1 }
    }
    cursor += 1
  }
  return null
}

function latexToPlain(input: string): string {
  let out = ''
  let index = 0
  while (index < input.length) {
    if (input[index] !== '\\') {
      out += input[index]
      index += 1
      continue
    }
    const rest = input.slice(index + 1)
    if (rest.startsWith('frac')) {
      const numerator = readLatexGroup(input, index + 5)
      const denominator = numerator ? readLatexGroup(input, numerator.end) : null
      if (numerator && denominator) {
        out += `((${latexToPlain(numerator.content)})/(${latexToPlain(denominator.content)}))`
        index = denominator.end
        continue
      }
    }
    if (rest.startsWith('sqrt')) {
      let cursor = index + 5
      while (cursor < input.length && /\s/.test(input[cursor]!)) cursor += 1
      let rootIndex = ''
      if (input[cursor] === '[') {
        const close = input.indexOf(']', cursor + 1)
        if (close !== -1) {
          rootIndex = input.slice(cursor + 1, close)
          cursor = close + 1
        }
      }
      const group = readLatexGroup(input, cursor)
      if (group) {
        const content = latexToPlain(group.content)
        out += rootIndex ? `(${content})^(1/(${latexToPlain(rootIndex)}))` : `sqrt(${content})`
        index = group.end
        continue
      }
    }
    if (rest.startsWith('operatorname') || rest.startsWith('mathrm') || rest.startsWith('text')) {
      const commandLength = rest.startsWith('operatorname') ? 12 : rest.startsWith('mathrm') ? 6 : 4
      const group = readLatexGroup(input, index + 1 + commandLength)
      if (group) {
        out += latexToPlain(group.content)
        index = group.end
        continue
      }
    }
    if (rest.startsWith('left')) {
      index += 5
      continue
    }
    if (rest.startsWith('right')) {
      index += 6
      continue
    }
    const command = /^[A-Za-z]+/.exec(rest)?.[0]
    if (command) {
      if (command === 'quad' || command === 'qquad') {
        out += ' '
      } else if (LATEX_COMMANDS[command] !== undefined) {
        out += LATEX_COMMANDS[command]
      } else {
        out += command
      }
      index += 1 + command.length
      continue
    }
    const next = input[index + 1]
    if (next === ',' || next === ';' || next === '!' || next === ' ') {
      out += ' '
      index += 2
      continue
    }
    if (next === '{' || next === '}' || next === '%') {
      out += next
      index += 2
      continue
    }
    index += 1
  }
  return out.replace(/\{/g, '(').replace(/\}/g, ')')
}

export function prepareMathSource(raw: string): { display: string; normalized: string } {
  let display = stripMathWrappers(raw)
  display = stripMarkdownItalics(display)
  display = replaceScripts(display)
  display = display
    .replace(/[×·⋅∙]/g, '*')
    .replace(/÷/g, '/')
    .replace(/[−–—]/g, '-')
    .replace(/≤/g, '<=')
    .replace(/≥/g, '>=')
    .replace(/≠/g, '!=')
    .replace(/π/g, 'pi')
  display = latexToPlain(display)
  display = display.normalize('NFKC')
  display = display
    .replace(/√\s*\(([^()]*)\)/g, 'sqrt($1)')
    .replace(/√\s*([A-Za-z0-9.]+)/g, 'sqrt($1)')
    .replace(/∛\s*\(([^()]*)\)/g, 'cbrt($1)')
    .replace(/∛\s*([A-Za-z0-9.]+)/g, 'cbrt($1)')
    .replace(/⌊([^⌋]+)⌋/g, 'floor($1)')
    .replace(/⌈([^⌉]+)⌉/g, 'ceil($1)')
    .replace(/\|([^|]+)\|/g, 'abs($1)')
    .replace(/\*\*/g, '^')
    .replace(/\s+/g, ' ')
    .trim()
  return { display, normalized: display.replace(/\s+/g, '') }
}

function readFunctionAt(input: string, index: number): string | null {
  const rest = input.slice(index).toLowerCase()
  for (const name of FUNCTION_NAMES_BY_LENGTH) {
    if (rest.startsWith(name)) return name
  }
  return null
}

function readConstantAt(input: string, index: number): string | null {
  const char = input[index]?.toLowerCase()
  if (!char) return null
  if (char === 'p' && input[index + 1]?.toLowerCase() === 'i') return 'pi'
  if (char === 'e') return 'e'
  return null
}

function isGreekLetter(char: string): boolean {
  return /[\u0370-\u03ff]/u.test(char)
}

export function tokenizeMath(input: string): MathToken[] | null {
  const tokens: MathToken[] = []
  let index = 0
  while (index < input.length) {
    const char = input[index]!
    if (/\s/.test(char)) {
      index += 1
      continue
    }
    if (/[0-9.]/.test(char)) {
      const match = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?/.exec(input.slice(index))
      if (!match) return null
      tokens.push({ type: 'number', value: match[0], start: index, end: index + match[0].length })
      index += match[0].length
      continue
    }
    const functionName = readFunctionAt(input, index)
    if (functionName) {
      tokens.push({ type: 'ident', value: functionName, start: index, end: index + functionName.length })
      index += functionName.length
      continue
    }
    const constantName = readConstantAt(input, index)
    if (constantName) {
      tokens.push({ type: 'ident', value: constantName, start: index, end: index + constantName.length })
      index += constantName.length
      continue
    }
    if (isGreekLetter(char)) {
      tokens.push({ type: 'ident', value: char, start: index, end: index + 1 })
      index += 1
      continue
    }
    if (/[A-Za-z]/.test(char)) {
      let end = index + 1
      while (end < input.length && /[A-Za-z]/.test(input[end]!)) end += 1
      const run = input.slice(index, end).toLowerCase()
      const greek = GREEK_NAME_TO_CHAR[run]
      if (greek) {
        tokens.push({ type: 'ident', value: greek, start: index, end })
        index = end
        continue
      }
      let splitAt = -1
      for (let cursor = 1; cursor < run.length; cursor += 1) {
        if (readFunctionAt(run, cursor) || readConstantAt(run, cursor)) {
          splitAt = cursor
          break
        }
      }
      if (splitAt > 0) {
        tokens.push({ type: 'ident', value: run.slice(0, splitAt), start: index, end: index + splitAt })
        index += splitAt
        continue
      }
      tokens.push({ type: 'ident', value: run, start: index, end })
      index = end
      continue
    }
    const two = input.slice(index, index + 2)
    if (two === '<=' || two === '>=' || two === '!=' || two === '**') {
      tokens.push({ type: 'op', value: two === '**' ? '^' : two, start: index, end: index + 2 })
      index += 2
      continue
    }
    if ('+-*/^=<>±∓'.includes(char)) {
      tokens.push({ type: 'op', value: char, start: index, end: index + 1 })
      index += 1
      continue
    }
    if ('(),_;'.includes(char)) {
      tokens.push({ type: 'punct', value: char, start: index, end: index + 1 })
      index += 1
      continue
    }
    return null
  }
  return tokens
}

class ExpressionParser {
  private index = 0

  constructor(
    private readonly tokens: MathToken[],
    private readonly allowed: Set<string>,
    private readonly independent: Set<string>,
  ) {}

  parse(): ExprNode {
    if (!this.tokens.length) throw new Error('Empty expression')
    const node = this.parseAdditive()
    if (this.index < this.tokens.length) throw new Error('Unexpected token')
    return node
  }

  private peek(): MathToken | undefined {
    return this.tokens[this.index]
  }

  private take(): MathToken {
    const token = this.tokens[this.index]
    if (!token) throw new Error('Unexpected end of expression')
    this.index += 1
    return token
  }

  private matchOp(value: string): boolean {
    const token = this.peek()
    if (token?.type === 'op' && token.value === value) {
      this.index += 1
      return true
    }
    return false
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

  private parseAdditive(): ExprNode {
    let left = this.parseMultiplicative()
    while (true) {
      const token = this.peek()
      if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
        this.index += 1
        const right = this.parseMultiplicative()
        left = { kind: 'binary', op: token.value, left, right }
      } else {
        break
      }
    }
    return left
  }

  private parseMultiplicative(): ExprNode {
    let left = this.parseUnary()
    while (true) {
      const token = this.peek()
      if (token?.type === 'op' && (token.value === '*' || token.value === '/')) {
        this.index += 1
        const right = this.parseUnary()
        left = { kind: 'binary', op: token.value, left, right }
        continue
      }
      if (token && (token.type === 'number' || token.type === 'ident' || (token.type === 'punct' && token.value === '('))) {
        const right = this.parseUnary()
        left = { kind: 'binary', op: '*', left, right }
        continue
      }
      break
    }
    return left
  }

  private parseUnary(): ExprNode {
    const token = this.peek()
    if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
      this.index += 1
      return { kind: 'unary', op: token.value, value: this.parseUnary() }
    }
    return this.parsePower()
  }

  private parsePower(): ExprNode {
    const base = this.parsePrimary()
    if (this.matchOp('^')) {
      return { kind: 'binary', op: '^', left: base, right: this.parseUnary() }
    }
    return base
  }

  private parsePrimary(): ExprNode {
    const token = this.take()
    if (token.type === 'number') {
      const value = Number(token.value)
      if (!Number.isFinite(value)) throw new Error('Invalid number')
      return { kind: 'number', value }
    }
    if (token.type === 'punct' && token.value === '(') {
      const node = this.parseAdditive()
      this.expectPunct(')')
      return node
    }
    if (token.type !== 'ident') throw new Error('Unexpected token')
    const name = token.value
    if (CONSTANTS[name] !== undefined) return { kind: 'number', value: CONSTANTS[name]! }
    if (KNOWN_FUNCTIONS.has(name)) {
      let exponent: ExprNode | null = null
      if (this.matchOp('^')) exponent = this.parseUnary()
      let call: ExprNode
      if (this.matchPunct('(')) {
        const args: ExprNode[] = []
        if (!this.matchPunct(')')) {
          while (true) {
            args.push(this.parseAdditive())
            if (this.matchPunct(')')) break
            this.expectPunct(',')
          }
        }
        call = this.buildCall(name, args)
      } else {
        const next = this.peek()
        if (!next || next.type === 'punct' || (next.type === 'op' && next.value !== '+' && next.value !== '-')) {
          throw new Error(`Missing argument for ${name}`)
        }
        call = this.buildCall(name, [this.parseFunctionArgument()])
      }
      return exponent ? { kind: 'binary', op: '^', left: call, right: exponent } : call
    }
    const next = this.peek()
    if (next?.type === 'punct' && next.value === '(' && name.length > 1) {
      throw new Error(`Unknown function: ${name}`)
    }
    if (name.length === 1) {
      if (!this.allowed.has(name)) throw new Error(`Unsupported variable: ${name}`)
      return { kind: 'variable', name }
    }
    if ([...name].every((char) => this.allowed.has(char)) && [...name].some((char) => this.independent.has(char))) {
      const chars = [...name]
      let node: ExprNode = { kind: 'variable', name: chars[0]! }
      for (let index = 1; index < chars.length - 1; index += 1) {
        node = { kind: 'binary', op: '*', left: node, right: { kind: 'variable', name: chars[index]! } }
      }
      let last: ExprNode = { kind: 'variable', name: chars[chars.length - 1]! }
      if (this.matchOp('^')) {
        last = { kind: 'binary', op: '^', left: last, right: this.parseUnary() }
      }
      node = { kind: 'binary', op: '*', left: node, right: last }
      return node
    }
    throw new Error(`Unknown identifier: ${name}`)
  }

  private parseFunctionArgument(): ExprNode {
    let node = this.parseUnary()
    const numeric = node.kind === 'number' || (node.kind === 'unary' && node.value.kind === 'number')
    const next = this.peek()
    if (numeric && next && (next.type === 'number' || next.type === 'ident' || (next.type === 'punct' && next.value === '('))) {
      node = { kind: 'binary', op: '*', left: node, right: this.parseUnary() }
    }
    return node
  }

  private buildCall(rawName: string, args: ExprNode[]): ExprNode {
    const name = FUNCTION_ALIASES[rawName] ?? rawName
    const arity = FUNCTION_ARITY[name]
    if (!arity || args.length < arity[0] || args.length > arity[1]) {
      throw new Error(`Invalid arguments for ${name}`)
    }
    if (name === 'pow') return { kind: 'binary', op: '^', left: args[0]!, right: args[1]! }
    return { kind: 'call', name, args }
  }
}

export function parseExpression(tokens: MathToken[], allowed: Set<string>, independent = allowed): ExprNode {
  return new ExpressionParser(tokens, allowed, independent).parse()
}

export function evaluateExpression(node: ExprNode, env: Record<string, number>): number {
  switch (node.kind) {
    case 'number':
      return node.value
    case 'variable':
      return env[node.name] ?? Number.NaN
    case 'unary': {
      const value = evaluateExpression(node.value, env)
      return node.op === '-' ? -value : value
    }
    case 'binary': {
      const left = evaluateExpression(node.left, env)
      const right = evaluateExpression(node.right, env)
      switch (node.op) {
        case '+': return left + right
        case '-': return left - right
        case '*': return left * right
        case '/': return left / right
        case '^': return Math.pow(left, right)
      }
    }
    case 'call': {
      const args = node.args.map((arg) => evaluateExpression(arg, env))
      return evaluateCall(node.name, args)
    }
  }
}

function evaluateCall(name: string, args: number[]): number {
  const first = args[0] ?? Number.NaN
  switch (name) {
    case 'sin': return Math.sin(first)
    case 'cos': return Math.cos(first)
    case 'tan': return Math.tan(first)
    case 'cot': return 1 / Math.tan(first)
    case 'sec': return 1 / Math.cos(first)
    case 'csc': return 1 / Math.sin(first)
    case 'acot': return Math.PI / 2 - Math.atan(first)
    case 'asec': return Math.acos(1 / first)
    case 'acsc': return Math.asin(1 / first)
    case 'sech': return 1 / Math.cosh(first)
    case 'csch': return 1 / Math.sinh(first)
    case 'coth': return 1 / Math.tanh(first)
    case 'asech': return Math.acosh(1 / first)
    case 'acsch': return Math.asinh(1 / first)
    case 'acoth': return Math.atanh(1 / first)
    case 'asin': return Math.asin(first)
    case 'acos': return Math.acos(first)
    case 'atan': return Math.atan(first)
    case 'atan2': return Math.atan2(first, args[1] ?? Number.NaN)
    case 'sinh': return Math.sinh(first)
    case 'cosh': return Math.cosh(first)
    case 'tanh': return Math.tanh(first)
    case 'asinh': return Math.asinh(first)
    case 'acosh': return Math.acosh(first)
    case 'atanh': return Math.atanh(first)
    case 'sqrt': return Math.sqrt(first)
    case 'cbrt': return Math.cbrt(first)
    case 'nthroot': {
      const degree = args[1] ?? Number.NaN
      if (!Number.isFinite(degree) || degree === 0) return Number.NaN
      if (first < 0 && Number.isInteger(degree) && Math.abs(degree) % 2 === 1) {
        return -Math.pow(-first, 1 / degree)
      }
      return Math.pow(first, 1 / degree)
    }
    case 'exp': return Math.exp(first)
    case 'log':
      return args.length === 2 ? Math.log(first) / Math.log(args[1] ?? Number.NaN) : Math.log(first)
    case 'log10': return Math.log10(first)
    case 'log2': return Math.log2(first)
    case 'abs': return Math.abs(first)
    case 'floor': return Math.floor(first)
    case 'ceil': return Math.ceil(first)
    case 'round': return Math.round(first)
    case 'trunc': return Math.trunc(first)
    case 'fract': return first - Math.trunc(first)
    case 'sign': return Math.sign(first)
    case 'min': return Math.min(...args)
    case 'max': return Math.max(...args)
    case 'hypot': return Math.hypot(...args)
    case 'mod': {
      const divisor = args[1] ?? Number.NaN
      return first - divisor * Math.floor(first / divisor)
    }
    case 'expm1': return Math.expm1(first)
    case 'log1p': return Math.log1p(first)
    case 'sinc': return first === 0 ? 1 : Math.sin(first) / first
    case 'step': return first >= 0 ? 1 : 0
    case 'clamp': return Math.min(args[2] ?? Number.NaN, Math.max(args[1] ?? Number.NaN, first))
    case 'degrees': return first * 180 / Math.PI
    case 'radians': return first * Math.PI / 180
    case 'erf': return erf(first)
    case 'erfc': return 1 - erf(first)
    case 'gamma': return gamma(first)
    case 'fact': return gamma(first + 1)
    default:
      return Number.NaN
  }
}

function erf(value: number): number {
  const sign = value < 0 ? -1 : 1
  const x = Math.abs(value)
  const t = 1 / (1 + 0.3275911 * x)
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x)
  return sign * y
}

function gamma(value: number): number {
  if (!Number.isFinite(value)) return Number.NaN
  if (value < 0.5) return Math.PI / (Math.sin(Math.PI * value) * gamma(1 - value))
  const coefficients = [
    676.5203681218851, -1259.1392167224028, 771.32342877765313,
    -176.61502916214059, 12.507343278686905, -0.13857109526572012,
    9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  const z = value - 1
  let x = 0.99999999999980993
  for (let index = 0; index < coefficients.length; index += 1) {
    x += coefficients[index]! / (z + index + 1)
  }
  const t = z + coefficients.length - 0.5
  return Math.sqrt(2 * Math.PI) * Math.pow(t, z + 0.5) * Math.exp(-t) * x
}

function collectVariables(node: ExprNode, out = new Set<string>()): Set<string> {
  if (node.kind === 'variable') out.add(node.name)
  else if (node.kind === 'unary') collectVariables(node.value, out)
  else if (node.kind === 'binary') {
    collectVariables(node.left, out)
    collectVariables(node.right, out)
  } else if (node.kind === 'call') {
    for (const arg of node.args) collectVariables(arg, out)
  }
  return out
}

function expressionPrecedence(node: ExprNode): number {
  if (node.kind === 'binary') return node.op === '+' || node.op === '-' ? 1 : node.op === '*' || node.op === '/' ? 2 : 3
  if (node.kind === 'unary') return 4
  return 5
}

export function formatMathNumber(value: number): string {
  if (Object.is(value, -0)) return '0'
  if (Number.isInteger(value)) return String(value)
  return String(Number(value.toPrecision(12)))
}

export function formatExpression(node: ExprNode): string {
  const wrapped = (child: ExprNode, minPrecedence: number): string => {
    const text = formatExpression(child)
    return expressionPrecedence(child) < minPrecedence ? `(${text})` : text
  }
  switch (node.kind) {
    case 'number':
      if (node.value === Math.E) return 'e'
      if (node.value === Math.PI) return 'pi'
      return formatMathNumber(node.value)
    case 'variable':
      return node.name
    case 'unary':
      return `${node.op === '-' ? '-' : ''}${wrapped(node.value, 4)}`
    case 'binary':
      if (node.op === '^') return `${wrapped(node.left, 5)}^${wrapped(node.right, 4)}`
      if (node.op === '/') return `${wrapped(node.left, 2)}/${wrapped(node.right, 3)}`
      if (node.op === '*') return `${wrapped(node.left, 2)} * ${wrapped(node.right, 2)}`
      return `${wrapped(node.left, 1)} ${node.op} ${wrapped(node.right, node.op === '-' ? 2 : 1)}`
    case 'call':
      return `${node.name}(${node.args.map(formatExpression).join(', ')})`
  }
}

export function usesTrig(node: ExprNode): boolean {
  if (node.kind === 'call') {
    if (['sin', 'cos', 'tan', 'cot', 'sec', 'csc'].includes(node.name)) return true
    return node.args.some(usesTrig)
  }
  if (node.kind === 'unary') return usesTrig(node.value)
  if (node.kind === 'binary') return usesTrig(node.left) || usesTrig(node.right)
  return false
}

export function parameterEnvironment(spec: GraphSpec): Record<string, number> {
  const env: Record<string, number> = {}
  for (const name of spec.parameters) env[name] = 1
  return env
}

export function graphParameterDomain(spec: GraphSpec): [number, number] {
  if (spec.kind === 'polar') return usesTrig(spec.rhs) ? [0, Math.PI * 2] : [0, Math.PI * 4]
  const periodic = usesTrig(spec.rhs) || (spec.rhsY ? usesTrig(spec.rhsY) : false)
  return periodic ? [0, Math.PI * 2] : [-5, 5]
}

function sampleFinite(node: ExprNode, env: Record<string, number>, min: number, max: number, count: number): number {
  let finite = 0
  for (let index = 0; index <= count; index += 1) {
    const value = min + (max - min) * index / count
    if (Number.isFinite(evaluateExpression(node, { ...env, x: value }))) finite += 1
  }
  return finite
}

function hasValidCartesianSamples(spec: GraphSpec): boolean {
  const env = parameterEnvironment(spec)
  const ranges: Array<[number, number]> = [[-10, 10], [0, 20], [-20, 0], [-1, 1], [-100, 100]]
  for (const [min, max] of ranges) {
    if (sampleFinite(spec.rhs, env, min, max, 200) >= 4) return true
  }
  return false
}

function hasValidSurfaceSamples(spec: GraphSpec): boolean {
  const env = parameterEnvironment(spec)
  for (const bound of [4, 8, 1]) {
    let finite = 0
    for (let row = 0; row <= 16; row += 1) {
      for (let column = 0; column <= 16; column += 1) {
        const x = -bound + 2 * bound * column / 16
        const y = -bound + 2 * bound * row / 16
        if (Number.isFinite(evaluateExpression(spec.rhs, { ...env, x, y }))) finite += 1
      }
    }
    if (finite >= 9) return true
  }
  return false
}

function hasValidParameterSamples(spec: GraphSpec): boolean {
  const env = parameterEnvironment(spec)
  const [min, max] = graphParameterDomain(spec)
  const parameter = spec.parameter ?? 'θ'
  let finite = 0
  for (let index = 0; index <= 240; index += 1) {
    const value = min + (max - min) * index / 240
    const local = { ...env, [parameter]: value }
    if (spec.rhsY) {
      const x = evaluateExpression(spec.rhs, local)
      const y = evaluateExpression(spec.rhsY, local)
      if (Number.isFinite(x) && Number.isFinite(y)) finite += 1
    } else if (Number.isFinite(evaluateExpression(spec.rhs, local))) {
      finite += 1
    }
  }
  return finite >= 4
}

function buildAllowed(independent: Set<string>, disallowed: Set<string>): Set<string> {
  const allowed = new Set(independent)
  for (const char of 'abcdefghijklmnopqrstuvwxyz') {
    if (char === 'e' || disallowed.has(char) || independent.has(char)) continue
    allowed.add(char)
  }
  for (const char of GREEK_LETTERS) {
    if (disallowed.has(char) || independent.has(char)) continue
    allowed.add(char)
  }
  return allowed
}

function parseGraphSide(text: string, independent: Set<string>, disallowed: Set<string>): {
  node: ExprNode
  variables: string[]
  parameters: string[]
} | null {
  const tokens = tokenizeMath(text)
  if (!tokens || !tokens.length) return null
  try {
    const node = parseExpression(tokens, buildAllowed(independent, disallowed), independent)
    const variables = [...collectVariables(node)]
    const parameters = variables.filter((name) => !independent.has(name))
    return { node, variables, parameters }
  } catch {
    return null
  }
}

function detectParameter(text: string): string | null {
  const tokens = tokenizeMath(text)
  if (!tokens) return null
  const names = new Set(tokens.filter((token) => token.type === 'ident').map((token) => token.value))
  for (const preferred of ['θ', 'φ', 't', 'u', 'v', 's']) {
    if (names.has(preferred)) return preferred
  }
  for (const name of names) {
    if (name.length === 1 && GREEK_LETTERS.has(name)) return name
  }
  return null
}

function splitAtTopLevel(text: string, separator: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]!
    if (char === '(') depth += 1
    else if (char === ')') depth = Math.max(0, depth - 1)
    else if (char === separator && depth === 0) {
      parts.push(text.slice(start, index))
      start = index + 1
    }
  }
  parts.push(text.slice(start))
  return parts.map((part) => part.trim()).filter(Boolean)
}

function splitEquations(normalized: string): string[] {
  let parts = splitAtTopLevel(normalized, ';')
  if (parts.length === 1) {
    const commaParts = splitAtTopLevel(normalized, ',')
    if (commaParts.length === 2 && commaParts.every((part) => part.includes('='))) parts = commaParts
  }
  return parts
}

function analyzeParametricPair(parts: string[]): GraphSpec | null {
  const equations = parts.map((part) => {
    const equal = part.indexOf('=')
    if (equal <= 0 || part.indexOf('=', equal + 1) !== -1) return null
    return { lhs: part.slice(0, equal), rhs: part.slice(equal + 1) }
  })
  if (equations.some((equation) => !equation)) return null
  const left = equations.find((equation) => equation!.lhs === 'x')
  const right = equations.find((equation) => equation!.lhs === 'y')
  if (!left || !right) return null
  const parameter = detectParameter(left.rhs) ?? detectParameter(right.rhs) ?? 't'
  const independent = new Set([parameter])
  const disallowed = new Set(['x', 'y', 'z', 'r', 't', 'θ'])
  for (const name of independent) disallowed.delete(name)
  const parsedX = parseGraphSide(left.rhs, independent, disallowed)
  const parsedY = parseGraphSide(right.rhs, independent, disallowed)
  if (!parsedX || !parsedY) return null
  const parameters = [...new Set([...parsedX.parameters, ...parsedY.parameters])]
  const spec: GraphSpec = {
    dimension: 2,
    kind: 'parametric',
    lhs: 'x, y',
    expression: `x = ${formatExpression(parsedX.node)}; y = ${formatExpression(parsedY.node)}`,
    rhs: parsedX.node,
    rhsY: parsedY.node,
    variables: [parameter],
    parameters,
    parameter,
  }
  return hasValidParameterSamples(spec) ? spec : null
}

const FUNCTION_LHS_RE = /^([a-z][a-z0-9]*)\(([a-z](?:,[a-z])*)\)$/

function collapseChainedFunctionEquation(equation: string): string | null {
  const parts = equation.split('=')
  if (parts.length !== 3) return null
  const [first, second, rhs] = parts
  if (!first || !second || !rhs) return null
  const labels = [first.toLowerCase(), second.toLowerCase()]
  const functionLabel = labels.find((label) => FUNCTION_LHS_RE.test(label))
  const outputLabel = labels.find((label) => label === 'y' || label === 'z')
  if (!functionLabel || !outputLabel) return null
  const match = FUNCTION_LHS_RE.exec(functionLabel)
  if (!match) return null
  const name = match[1]!
  const args = match[2]!.split(',')
  if (KNOWN_FUNCTIONS.has(name) || CONSTANTS[name] !== undefined || ['x', 'y', 'z', 'r'].includes(name)) return null
  if (new Set(args).size !== args.length) return null
  const expected = outputLabel === 'z' ? ['x', 'y'] : ['x']
  if (args.length !== expected.length || !expected.every((arg) => args.includes(arg))) return null
  return `${functionLabel}=${rhs}`
}

function analyzeGraph(normalized: string): GraphSpec | null {
  const parts = splitEquations(normalized)
  if (parts.length === 2) return analyzeParametricPair(parts)
  if (parts.length !== 1) return null
  let equation = parts[0]!
  const firstEqual = equation.indexOf('=')
  if (firstEqual <= 0) return null
  if (equation.indexOf('=', firstEqual + 1) !== -1) {
    const collapsed = collapseChainedFunctionEquation(equation)
    if (!collapsed) return null
    equation = collapsed
  }
  const equalIndex = equation.indexOf('=')
  if (equalIndex <= 0 || equation.indexOf('=', equalIndex + 1) !== -1) return null
  const lhs = equation.slice(0, equalIndex).toLowerCase()
  const rhsText = equation.slice(equalIndex + 1)
  if (!rhsText) return null

  if (lhs === 'r') {
    const parameter = detectParameter(rhsText) ?? 'θ'
    const independent = new Set([parameter])
    const disallowed = new Set(['x', 'y', 'z', 'r', 't', 'θ'])
    for (const name of independent) disallowed.delete(name)
    const parsed = parseGraphSide(rhsText, independent, disallowed)
    if (!parsed) return null
    const spec: GraphSpec = {
      dimension: 2,
      kind: 'polar',
      lhs: 'r',
      expression: `r = ${formatExpression(parsed.node)}`,
      rhs: parsed.node,
      variables: [parameter],
      parameters: parsed.parameters,
      parameter,
    }
    return hasValidParameterSamples(spec) ? spec : null
  }

  if (lhs === 'x') {
    if (rhsText.includes('y')) return null
    const parameter = detectParameter(rhsText)
    if (!parameter) return null
    const independent = new Set([parameter])
    const disallowed = new Set(['x', 'y', 'z', 'r', 't', 'θ'])
    for (const name of independent) disallowed.delete(name)
    const parsed = parseGraphSide(rhsText, independent, disallowed)
    if (!parsed) return null
    const spec: GraphSpec = {
      dimension: 2,
      kind: 'parametric-x',
      lhs: 'x',
      expression: `x = ${formatExpression(parsed.node)}`,
      rhs: parsed.node,
      variables: [parameter],
      parameters: parsed.parameters,
      parameter,
    }
    return hasValidParameterSamples(spec) ? spec : null
  }

  if (lhs === 'y') {
    const parameter = detectParameter(rhsText)
    if (parameter && !rhsText.includes('x')) {
      const independent = new Set([parameter])
      const disallowed = new Set(['x', 'y', 'z', 'r', 't', 'θ'])
      for (const name of independent) disallowed.delete(name)
      const parsed = parseGraphSide(rhsText, independent, disallowed)
      if (!parsed) return null
      const spec: GraphSpec = {
        dimension: 2,
        kind: 'parametric-y',
        lhs: 'y',
        expression: `y = ${formatExpression(parsed.node)}`,
        rhs: parsed.node,
        variables: [parameter],
        parameters: parsed.parameters,
        parameter,
      }
      return hasValidParameterSamples(spec) ? spec : null
    }
    const independent = new Set(['x'])
    const disallowed = new Set(['y', 'z', 'r', 't', 'θ'])
    const parsed = parseGraphSide(rhsText, independent, disallowed)
    if (!parsed) return null
    const spec: GraphSpec = {
      dimension: 2,
      kind: 'cartesian',
      lhs: 'y',
      expression: `y = ${formatExpression(parsed.node)}`,
      rhs: parsed.node,
      variables: ['x'],
      parameters: parsed.parameters,
    }
    return hasValidCartesianSamples(spec) ? spec : null
  }

  if (lhs === 'z') {
    const independent = new Set(['x', 'y'])
    const disallowed = new Set(['z', 'r', 't', 'θ'])
    const parsed = parseGraphSide(rhsText, independent, disallowed)
    if (!parsed) return null
    const spec: GraphSpec = {
      dimension: 3,
      kind: 'surface',
      lhs: 'z',
      expression: `z = ${formatExpression(parsed.node)}`,
      rhs: parsed.node,
      variables: ['x', 'y'],
      parameters: parsed.parameters,
    }
    return hasValidSurfaceSamples(spec) ? spec : null
  }

  const functionMatch = FUNCTION_LHS_RE.exec(lhs)
  if (functionMatch) {
    const name = functionMatch[1]!
    const args = functionMatch[2]!.split(',')
    if (KNOWN_FUNCTIONS.has(name) || CONSTANTS[name] !== undefined || ['x', 'y', 'z', 'r'].includes(name)) return null
    const unique = new Set(args)
    if (unique.size !== args.length) return null
    const isSurface = unique.size === 2 && unique.has('x') && unique.has('y')
    const isCartesian = unique.size === 1 && unique.has('x')
    if (!isSurface && !isCartesian) return null
    const independent = new Set(isSurface ? ['x', 'y'] : ['x'])
    const disallowed = new Set(['z', 'r', 't', 'θ', name])
    const parsed = parseGraphSide(rhsText, independent, disallowed)
    if (!parsed) return null
    const spec: GraphSpec = {
      dimension: isSurface ? 3 : 2,
      kind: isSurface ? 'surface' : 'cartesian',
      lhs: `${name}(${args.join(', ')})`,
      expression: `${name}(${args.join(', ')}) = ${formatExpression(parsed.node)}`,
      rhs: parsed.node,
      variables: isSurface ? ['x', 'y'] : ['x'],
      parameters: parsed.parameters,
    }
    return isSurface ? (hasValidSurfaceSamples(spec) ? spec : null) : (hasValidCartesianSamples(spec) ? spec : null)
  }

  return null
}

function looksLikeFormula(display: string, compact: string): boolean {
  if (!compact) return false
  if (/^https?:\/\//i.test(display) || /^www\./i.test(display)) return false
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(compact)) return false
  if (/^\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}$/.test(compact)) return false
  if (/^[A-Za-z]+(?:[-'][A-Za-z]+)+$/.test(compact)) return false
  if (tokenizeMath(compact) === null) return false

  if (FUNCTION_CALL_RE.test(compact)) return true
  if (FUNCTION_WITH_GREEK_RE.test(compact)) return true
  if (/[\^*/±∓√]/u.test(compact)) return true

  const additive = /(?:^|[^A-Za-z])(?:[A-Za-z]|\d+(?:\.\d+)?)[+\-](?:[A-Za-z]|\d+(?:\.\d+)?)(?:$|[^A-Za-z])/
  if (additive.test(compact)) return true

  const implicitNumber = /\d(?:\.\d+)?(?:[xyzθ]+(?![A-Za-z])|[A-Za-z](?![A-Za-z]))/u
  if (implicitNumber.test(compact)) return true

  const relation = /<=|>=|!=|=|<|>/u
  if (relation.test(compact)) {
    const sides = compact.split(relation)
    if (sides.length < 2 || sides.some((side) => !side)) return false
    return sides.some((side) => (
      /[0-9]/u.test(side)
      || /[A-Za-z]\(/u.test(side)
      || /[\^*/±∓θα-ω]/u.test(side)
      || /^[A-Za-z]$/u.test(side)
      || additive.test(side)
      || implicitNumber.test(side)
    ))
  }
  return false
}

export function analyzeMathExpression(raw: string): MathAnalysis {
  const { display, normalized } = prepareMathSource(raw)
  if (!display) {
    return { input: raw, display, normalized, formula: false, graph: null, error: 'Empty expression' }
  }
  const graph = analyzeGraph(normalized)
  const formula = !!graph || looksLikeFormula(display, normalized)
  return {
    input: raw,
    display,
    normalized,
    formula,
    graph,
    error: graph ? null : formula ? 'Not a function graph' : 'Not a math expression',
  }
}

export function isRenderableFormula(raw: string): boolean {
  return analyzeMathExpression(raw).formula
}

export function cleanFormulaExpression(raw: string): string {
  return prepareMathSource(raw).display
}

export function evaluateNumericExpression(raw: string): number | null {
  const { normalized } = prepareMathSource(raw)
  if (!normalized) return null
  const tokens = tokenizeMath(normalized)
  if (!tokens) return null
  try {
    const node = parseExpression(tokens, new Set(), new Set())
    const value = evaluateExpression(node, {})
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}
