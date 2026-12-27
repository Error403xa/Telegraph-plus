type RuntimeGraph = {
  x: string
  dim: 2 | 3
  k: string
  r: unknown
  y: unknown
  p: string | null
  e: Record<string, number>
  d: [number, number]
  b: { halfX: number; halfY: number; uniform: boolean }
}

type RuntimeView = {
  zoom: number
  panX: number
  panY: number
}

export function graphViewerRuntime(): () => void {
  const MIN_ZOOM = 1e-12
  const MAX_ZOOM = 1e12

  function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value))
  }

  function finite(value: number, fallback = 0): number {
    return Number.isFinite(value) ? value : fallback
  }

  function num(value: number): string {
    return finite(value).toFixed(2).replace(/\.?0+$/, '') || '0'
  }

  function escapeXml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;')
  }

  function niceStep(span: number, target: number): number {
    const safeSpan = Math.max(1e-12, finite(span, 20))
    const rough = safeSpan / Math.max(2, target)
    const power = Math.pow(10, Math.floor(Math.log10(rough)))
    const fraction = rough / power
    const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10
    return nice * power
  }

  function tickLabel(value: number): string {
    if (Math.abs(value) < 1e-9) return '0'
    const abs = Math.abs(value)
    if (abs >= 10000 || abs < 0.001) return value.toExponential(1).replace('+', '')
    return String(Number(value.toPrecision(4)))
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
      default: return Number.NaN
    }
  }

  function evaluateNode(node: any, env: Record<string, number>): number {
    if (!node || typeof node !== 'object') return Number.NaN
    switch (node.kind) {
      case 'number': return node.value
      case 'variable': return env[node.name] ?? Number.NaN
      case 'unary': {
        const value = evaluateNode(node.value, env)
        return node.op === '-' ? -value : value
      }
      case 'binary': {
        const left = evaluateNode(node.left, env)
        const right = evaluateNode(node.right, env)
        switch (node.op) {
          case '+': return left + right
          case '-': return left - right
          case '*': return left * right
          case '/': return left / right
          case '^': return Math.pow(left, right)
        }
        return Number.NaN
      }
      case 'call': {
        const args = node.args.map((arg: any) => evaluateNode(arg, env))
        return evaluateCall(node.name, args)
      }
      default: return Number.NaN
    }
  }

  function sampleCurve(runtime: RuntimeGraph, count: number): Array<[number, number] | null> {
    const points: Array<[number, number] | null> = []
    const min = runtime.d[0]
    const max = runtime.d[1]
    const parameter = runtime.p ?? 'theta'
    for (let index = 0; index <= count; index += 1) {
      const theta = min + (max - min) * index / count
      const local = Object.assign({}, runtime.e, { [parameter]: theta })
      let x = Number.NaN
      let y = Number.NaN
      if (runtime.k === 'polar') {
        const radius = evaluateNode(runtime.r, local)
        x = radius * Math.cos(theta)
        y = radius * Math.sin(theta)
      } else if (runtime.k === 'parametric' && runtime.y) {
        x = evaluateNode(runtime.r, local)
        y = evaluateNode(runtime.y, local)
      } else if (runtime.k === 'parametric-x') {
        x = evaluateNode(runtime.r, local)
        y = theta
      } else if (runtime.k === 'parametric-y') {
        x = theta
        y = evaluateNode(runtime.r, local)
      }
      points.push(Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null)
    }
    return points
  }

  function pathFromPoints(
    points: Array<[number, number] | null>,
    map: (point: [number, number]) => [number, number],
    maxDistance: number,
  ): string {
    let path = ''
    let previous: [number, number] | null = null
    for (const point of points) {
      if (!point) {
        previous = null
        continue
      }
      const mapped = map(point)
      if (!Number.isFinite(mapped[0]) || !Number.isFinite(mapped[1])) {
        previous = null
        continue
      }
      const jump = previous ? Math.hypot(mapped[0] - previous[0], mapped[1] - previous[1]) : 0
      const command = previous && jump <= maxDistance ? 'L' : 'M'
      path += command + num(mapped[0]) + ' ' + num(mapped[1])
      previous = mapped
    }
    return path
  }

  function invalidGraph(message = 'Invalid function'): string {
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320" role="img" aria-label="' + escapeXml(message) + '"><rect width="640" height="320" fill="var(--graph-bg, #fff)"/><text x="320" y="160" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="15">' + escapeXml(message) + '</text></svg>'
  }

  function render3D(runtime: RuntimeGraph, width: number, height: number, view: RuntimeView): string {
    const steps = 20
    const bound = 4
    const angle = Math.PI / 6
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    const projected: Array<Array<{ x: number; y: number; z: number } | null>> = []
    let minPx = Number.POSITIVE_INFINITY
    let maxPx = Number.NEGATIVE_INFINITY
    let minPy = Number.POSITIVE_INFINITY
    let maxPy = Number.NEGATIVE_INFINITY
    for (let row = 0; row <= steps; row += 1) {
      const y = -bound + 2 * bound * row / steps
      const line: Array<{ x: number; y: number; z: number } | null> = []
      for (let column = 0; column <= steps; column += 1) {
        const x = -bound + 2 * bound * column / steps
        const z = evaluateNode(runtime.r, Object.assign({}, runtime.e, { x: x, y: y }))
        if (!Number.isFinite(z) || Math.abs(z) > 1e4) {
          line.push(null)
          continue
        }
        const px = (x - y) * cos
        const py = (x + y) * sin - z
        minPx = Math.min(minPx, px)
        maxPx = Math.max(maxPx, px)
        minPy = Math.min(minPy, py)
        maxPy = Math.max(maxPy, py)
        line.push({ x: x, y: y, z: z })
      }
      projected.push(line)
    }
    if (!Number.isFinite(minPx) || !Number.isFinite(maxPx) || maxPx - minPx < 1e-6) return invalidGraph()
    const padding = 48
    const scale = Math.min(
      (width - padding * 2) / Math.max(1e-6, maxPx - minPx),
      (height - padding * 2) / Math.max(1e-6, maxPy - minPy),
    ) * view.zoom
    const offsetX = width / 2 + view.panX * width * 0.25
    const offsetY = height / 2 + view.panY * height * 0.25
    const project = (x: number, y: number, z: number): [number, number] => {
      const px = (x - y) * cos
      const py = (x + y) * sin - z
      return [
        offsetX + (px - (minPx + maxPx) / 2) * scale,
        offsetY + (py - (minPy + maxPy) / 2) * scale,
      ]
    }

    const faces: Array<{ points: Array<[number, number]>; depth: number }> = []
    for (let row = 0; row < steps; row += 1) {
      for (let column = 0; column < steps; column += 1) {
        const a = projected[row]![column]
        const b = projected[row]![column + 1]
        const c = projected[row + 1]![column + 1]
        const d = projected[row + 1]![column]
        if (!a || !b || !c || !d) continue
        const points = [project(a.x, a.y, a.z), project(b.x, b.y, b.z), project(c.x, c.y, c.z), project(d.x, d.y, d.z)]
        faces.push({ points: points, depth: (a.z + b.z + c.z + d.z) / 4 })
      }
    }
    if (!faces.length) return invalidGraph()
    faces.sort((left, right) => left.depth - right.depth)

    const surface = faces.map((face) => {
      const points = face.points.map((point) => num(point[0]) + ',' + num(point[1])).join(' ')
      return '<polygon class="tl_graph_surface" points="' + points + '" fill="var(--graph-surface, #3f78d6)" fill-opacity="0.58" stroke="var(--graph-mesh, #1d5fc7)" stroke-opacity="0.35" stroke-width="0.7"/>'
    }).join('')

    const origin = project(0, 0, 0)
    const xEnd = project(bound, 0, 0)
    const yEnd = project(0, bound, 0)
    const zEnd = project(0, 0, Math.max(2, (maxPy - minPy) / 4))
    const axis = (from: [number, number], to: [number, number], name: string) => {
      const labelX = to[0] + (to[0] >= from[0] ? 8 : -8)
      const labelY = to[1] + (to[1] >= from[1] ? 12 : -6)
      return '<line class="tl_graph_axis" data-axis="' + name + '" x1="' + num(from[0]) + '" y1="' + num(from[1]) + '" x2="' + num(to[0]) + '" y2="' + num(to[1]) + '" stroke="var(--graph-axis, #2f3740)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/><text x="' + num(clamp(labelX, 10, width - 10)) + '" y="' + num(clamp(labelY, 14, height - 8)) + '" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13">' + name + '</text>'
    }
    return '<g class="tl_graph_surface_group">' + surface + '</g>' + axis(origin, xEnd, 'x') + axis(origin, yEnd, 'y') + axis(origin, zEnd, 'z')
  }

  function render2D(runtime: RuntimeGraph, width: number, height: number, view: RuntimeView): string {
    const bounds = runtime.b
    const centerX = view.panX * bounds.halfX
    const centerY = view.panY * bounds.halfY
    const worldHalfX = bounds.halfX / view.zoom
    const worldHalfY = bounds.halfY / view.zoom
    const rawScaleX = width / (2 * worldHalfX)
    const rawScaleY = height / (2 * worldHalfY)
    const scaleX = bounds.uniform ? Math.min(rawScaleX, rawScaleY) : rawScaleX
    const scaleY = bounds.uniform ? scaleX : rawScaleY
    const visibleHalfX = width / (2 * scaleX)
    const visibleHalfY = height / (2 * scaleY)
    const toSvg = (point: [number, number]): [number, number] => [
      width / 2 + (point[0] - centerX) * scaleX,
      height / 2 - (point[1] - centerY) * scaleY,
    ]
    const toSvgX = (x: number): number => width / 2 + (x - centerX) * scaleX
    const toSvgY = (y: number): number => height / 2 - (y - centerY) * scaleY

    const stepX = niceStep(visibleHalfX * 2, 10)
    const stepY = niceStep(visibleHalfY * 2, bounds.uniform ? 8 : 6)
    const gridLines: string[] = []
    const xStart = Math.ceil((centerX - visibleHalfX) / stepX) * stepX
    const xEnd = centerX + visibleHalfX
    const xCount = Math.max(-1, Math.floor((xEnd - xStart) / stepX + 1e-9))
    for (let index = 0; index <= xCount; index += 1) {
      const x = xStart + index * stepX
      const sx = toSvgX(x)
      if (sx < -1 || sx > width + 1) continue
      gridLines.push('<line x1="' + num(sx) + '" y1="0" x2="' + num(sx) + '" y2="' + height + '" vector-effect="non-scaling-stroke"/>')
    }
    const yStart = Math.ceil((centerY - visibleHalfY) / stepY) * stepY
    const yEnd = centerY + visibleHalfY
    const yCount = Math.max(-1, Math.floor((yEnd - yStart) / stepY + 1e-9))
    for (let index = 0; index <= yCount; index += 1) {
      const y = yStart + index * stepY
      const sy = toSvgY(y)
      if (sy < -1 || sy > height + 1) continue
      gridLines.push('<line x1="0" y1="' + num(sy) + '" x2="' + width + '" y2="' + num(sy) + '" vector-effect="non-scaling-stroke"/>')
    }

    const originX = toSvgX(0)
    const originY = toSvgY(0)
    const axisX = clamp(originY, 0, height)
    const axisY = clamp(originX, 0, width)
    const tickLabels: string[] = []
    const tickFont = 11
    for (let index = 0; index <= xCount; index += 1) {
      const x = xStart + index * stepX
      if (Math.abs(x) < stepX * 0.25) continue
      const sx = toSvgX(x)
      if (sx < 18 || sx > width - 18) continue
      const ty = clamp(axisX + 16, 16, height - 5)
      tickLabels.push('<text x="' + num(sx) + '" y="' + num(ty) + '" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="' + tickFont + '">' + tickLabel(x) + '</text>')
    }
    for (let index = 0; index <= yCount; index += 1) {
      const y = yStart + index * stepY
      if (Math.abs(y) < stepY * 0.25) continue
      const sy = toSvgY(y)
      if (sy < 16 || sy > height - 12) continue
      const tx = clamp(axisY - 7, 30, width - 4)
      tickLabels.push('<text x="' + num(tx) + '" y="' + num(sy + 4) + '" text-anchor="end" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="' + tickFont + '">' + tickLabel(y) + '</text>')
    }

    const curvePoints: Array<[number, number] | null> = []
    if (runtime.k === 'cartesian') {
      const count = 520
      let previousY: number | null = null
      for (let index = 0; index <= count; index += 1) {
        const x = centerX - visibleHalfX + (2 * visibleHalfX) * index / count
        const y = evaluateNode(runtime.r, Object.assign({}, runtime.e, { x: x }))
        if (!Number.isFinite(y) || Math.abs(y - centerY) > visibleHalfY * 24) {
          curvePoints.push(null)
          previousY = null
          continue
        }
        if (previousY !== null
          && Math.abs(y - previousY) > visibleHalfY * 5
          && Math.sign(y - centerY) !== Math.sign(previousY - centerY)) {
          curvePoints.push(null)
        }
        curvePoints.push([x, y])
        previousY = y
      }
    } else {
      const sampleCount = Math.min(3000, Math.round(520 * Math.max(1, Math.min(6, Math.sqrt(view.zoom)))))
      curvePoints.push(...sampleCurve(runtime, sampleCount))
    }
    const curvePath = pathFromPoints(curvePoints, toSvg, Math.max(300, 240 / Math.max(0.25, view.zoom)))

    const xLabelX = width - 16
    const xLabelY = clamp(axisX - 7, 16, height - 8)
    const yLabelX = clamp(axisY + 10, 12, width - 12)
    const yLabelY = 16

    const grid = '<g class="tl_graph_grid" stroke="var(--graph-grid, #d6dbe1)" stroke-width="1">' + gridLines.join('') + '</g>'
    const axes = '<g class="tl_graph_axes"><line class="tl_graph_axis" data-axis="x" x1="0" y1="' + num(axisX) + '" x2="' + width + '" y2="' + num(axisX) + '" stroke="var(--graph-axis, #2f3740)" stroke-width="2.2" vector-effect="non-scaling-stroke"/><line class="tl_graph_axis" data-axis="y" x1="' + num(axisY) + '" y1="0" x2="' + num(axisY) + '" y2="' + height + '" stroke="var(--graph-axis, #2f3740)" stroke-width="2.2" vector-effect="non-scaling-stroke"/></g>'
    const labels = '<text x="' + num(xLabelX) + '" y="' + num(xLabelY) + '" text-anchor="end" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13" font-style="italic">x</text><text x="' + num(yLabelX) + '" y="' + num(yLabelY) + '" text-anchor="start" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13" font-style="italic">y</text>'
    const ticks = '<g class="tl_graph_ticks">' + tickLabels.join('') + '</g>'
    const curve = curvePath
      ? '<path class="tl_graph_curve" d="' + curvePath + '" fill="none" stroke="var(--graph-curve, #1d5fc7)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>'
      : ''

    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" role="img" aria-label="' + escapeXml(runtime.x || 'graph') + '" data-graph-kind="' + runtime.k + '"><rect width="' + width + '" height="' + height + '" fill="var(--graph-bg, #fff)"/>' + grid + axes + ticks + curve + labels + '</svg>'
  }

  function renderGraph(runtime: RuntimeGraph, view: RuntimeView, width: number, height: number): string {
    if (runtime.dim === 3) {
      return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" role="img" aria-label="' + escapeXml(runtime.x || 'graph') + '" data-graph-kind="surface"><rect width="' + width + '" height="' + height + '" fill="var(--graph-bg, #fff)"/>' + render3D(runtime, width, height, view) + '</svg>'
    }
    return render2D(runtime, width, height, view)
  }

  function readView(fig: HTMLElement): RuntimeView {
    const zoom = Number(fig.dataset.zoom)
    const panX = Number(fig.dataset.panX)
    const panY = Number(fig.dataset.panY)
    return {
      zoom: Number.isFinite(zoom) && zoom > 0 ? clamp(zoom, MIN_ZOOM, MAX_ZOOM) : 1,
      panX: Number.isFinite(panX) ? panX : 0,
      panY: Number.isFinite(panY) ? panY : 0,
    }
  }

  function writeView(fig: HTMLElement, view: RuntimeView): void {
    fig.dataset.zoom = String(view.zoom)
    fig.dataset.panX = String(view.panX)
    fig.dataset.panY = String(view.panY)
  }

  const runtimes = new WeakMap<HTMLElement, RuntimeGraph | null>()
  function runtimeOf(fig: HTMLElement): RuntimeGraph | null {
    if (runtimes.has(fig)) return runtimes.get(fig) ?? null
    try {
      const raw = fig.getAttribute('data-graph-runtime')
      const runtime = raw ? JSON.parse(raw) as RuntimeGraph : null
      runtimes.set(fig, runtime)
      return runtime
    } catch {
      runtimes.set(fig, null)
      return null
    }
  }

  function canvasOf(fig: HTMLElement): HTMLElement {
    return fig.querySelector<HTMLElement>('.graph_canvas') ?? fig
  }

  function renderFigure(fig: HTMLElement, runtime = runtimeOf(fig)): void {
    if (!runtime) return
    const canvas = canvasOf(fig)
    const rect = canvas.getBoundingClientRect()
    const width = clamp(Math.round(rect.width || 640), 180, 1600)
    const height = clamp(Math.round(rect.height || 320), 160, 1200)
    canvas.innerHTML = renderGraph(runtime, readView(fig), width, height)
  }

  function graphFromTarget(target: EventTarget | null): HTMLElement | null {
    if (!(target instanceof Element)) return null
    const fig = target.closest('.graph_block')
    return fig instanceof HTMLElement ? fig : null
  }

  function panFactors(runtime: RuntimeGraph, rect: DOMRect): { x: number; y: number; divide: boolean } {
    if (runtime.dim === 3) {
      return { x: 4 / Math.max(1, rect.width), y: 4 / Math.max(1, rect.height), divide: false }
    }
    if (runtime.b.uniform) {
      const minSide = Math.max(1, Math.min(rect.width, rect.height))
      return { x: 2 / minSide, y: 2 / minSide, divide: true }
    }
    return { x: 2 / Math.max(1, rect.width), y: 2 / Math.max(1, rect.height), divide: true }
  }

  let drag: {
    fig: HTMLElement
    id: number
    startX: number
    startY: number
    startPanX: number
    startPanY: number
    zoom: number
    fx: number
    fy: number
    divide: boolean
    is3D: boolean
    moved: boolean
  } | null = null
  const touches = new Map<number, { x: number; y: number; fig: HTMLElement }>()
  let pinch: {
    fig: HTMLElement
    ids: [number, number]
    startDistance: number
    startZoom: number
  } | null = null

  function startDrag(fig: HTMLElement, event: PointerEvent): void {
    const runtime = runtimeOf(fig)
    if (!runtime) return
    const view = readView(fig)
    const factors = panFactors(runtime, canvasOf(fig).getBoundingClientRect())
    drag = {
      fig: fig,
      id: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      startPanX: view.panX,
      startPanY: view.panY,
      zoom: view.zoom,
      fx: factors.x,
      fy: factors.y,
      divide: factors.divide,
      is3D: runtime.dim === 3,
      moved: false,
    }
  }

  function onWheel(event: WheelEvent): void {
    const fig = graphFromTarget(event.target)
    if (!fig) return
    event.preventDefault()
    const runtime = runtimeOf(fig)
    if (!runtime) return
    const view = readView(fig)
    const delta = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 400 : 1)
    if (!delta) return
    const sensitivity = event.ctrlKey ? 0.01 : 0.0025
    const exponent = clamp(-delta * sensitivity, -2, 2)
    const zoom = clamp(view.zoom * Math.exp(exponent), MIN_ZOOM, MAX_ZOOM)
    if (zoom === view.zoom && view.panX === 0 && view.panY === 0) return
    writeView(fig, { zoom: zoom, panX: 0, panY: 0 })
    renderFigure(fig, runtime)
  }

  function onPointerDown(event: PointerEvent): void {
    const fig = graphFromTarget(event.target)
    if (!fig) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (!runtimeOf(fig)) return
    event.preventDefault()
    window.getSelection()?.removeAllRanges()
    try {
      fig.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is optional on older browsers.
    }
    if (event.pointerType === 'mouse') {
      startDrag(fig, event)
      return
    }
    touches.set(event.pointerId, { x: event.clientX, y: event.clientY, fig: fig })
    const entries = [...touches.entries()].filter(([, value]) => value.fig === fig)
    if (entries.length === 1) {
      startDrag(fig, event)
    } else if (entries.length === 2) {
      if (drag && drag.fig === fig) drag = null
      const first = entries[0]!
      const second = entries[1]!
      const view = readView(fig)
      pinch = {
        fig: fig,
        ids: [first[0], second[0]],
        startDistance: Math.max(1, Math.hypot(first[1].x - second[1].x, first[1].y - second[1].y)),
        startZoom: view.zoom,
      }
    }
  }

  function onPointerMove(event: PointerEvent): void {
    const touch = touches.get(event.pointerId)
    if (touch) {
      touch.x = event.clientX
      touch.y = event.clientY
    }
    if (pinch && (event.pointerId === pinch.ids[0] || event.pointerId === pinch.ids[1])) {
      event.preventDefault()
      const first = touches.get(pinch.ids[0])
      const second = touches.get(pinch.ids[1])
      if (!first || !second) return
      const distance = Math.max(1, Math.hypot(first.x - second.x, first.y - second.y))
      const zoom = clamp(pinch.startZoom * distance / pinch.startDistance, MIN_ZOOM, MAX_ZOOM)
      writeView(pinch.fig, { zoom: zoom, panX: 0, panY: 0 })
      renderFigure(pinch.fig)
      return
    }
    if (!drag || event.pointerId !== drag.id) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved && Math.hypot(dx, dy) < 3) return
    if (!drag.moved) {
      drag.moved = true
      drag.fig.classList.add('panning')
    }
    event.preventDefault()
    const scale = drag.divide ? drag.zoom : 1
    writeView(drag.fig, {
      zoom: drag.zoom,
      panX: drag.startPanX + (drag.is3D ? 1 : -1) * drag.fx * dx / scale,
      panY: drag.startPanY + drag.fy * dy / scale,
    })
    renderFigure(drag.fig)
  }

  function onPointerUp(event: PointerEvent): void {
    if (touches.has(event.pointerId)) {
      touches.delete(event.pointerId)
      if (pinch && (event.pointerId === pinch.ids[0] || event.pointerId === pinch.ids[1])) pinch = null
    }
    if (drag && event.pointerId === drag.id) {
      drag.fig.classList.remove('panning')
      drag = null
    }
  }

  function onResize(): void {
    for (const fig of document.querySelectorAll<HTMLElement>('.graph_block')) renderFigure(fig)
  }

  document.addEventListener('wheel', onWheel, { passive: false })
  document.addEventListener('pointerdown', onPointerDown)
  window.addEventListener('pointermove', onPointerMove, { passive: false })
  window.addEventListener('pointerup', onPointerUp)
  window.addEventListener('pointercancel', onPointerUp)
  window.addEventListener('resize', onResize)

  return () => {
    document.removeEventListener('wheel', onWheel)
    document.removeEventListener('pointerdown', onPointerDown)
    window.removeEventListener('pointermove', onPointerMove)
    window.removeEventListener('pointerup', onPointerUp)
    window.removeEventListener('pointercancel', onPointerUp)
    window.removeEventListener('resize', onResize)
    if (drag) drag.fig.classList.remove('panning')
    drag = null
    pinch = null
    touches.clear()
  }
}
