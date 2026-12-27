import {
  analyzeMathExpression,
  clampGraphView,
  evaluateExpression,
  graphParameterDomain,
  parameterEnvironment,
  type ExprNode,
  type GraphSpec,
  type GraphView,
} from './expression.js'

export type GraphRenderOptions = {
  expression: string
  dimension: 2 | 3
  view?: Partial<GraphView> | null
  width?: number
  height?: number
}

type Point = [number, number]

const DEFAULT_WIDTH = 640
const DEFAULT_HEIGHT = 320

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

function invalidGraph(message = 'Invalid function'): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 320" role="img" aria-label="${escapeXml(message)}"><rect width="640" height="320" fill="var(--graph-bg, #fff)"/><text x="320" y="160" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="15">${escapeXml(message)}</text></svg>`
}

function sampleCurve(spec: GraphSpec, count: number): Array<Point | null> {
  const env = parameterEnvironment(spec)
  const [min, max] = graphParameterDomain(spec)
  const parameter = spec.parameter ?? 'θ'
  const points: Array<Point | null> = []
  for (let index = 0; index <= count; index += 1) {
    const theta = min + (max - min) * index / count
    const local = { ...env, [parameter]: theta }
    let x = Number.NaN
    let y = Number.NaN
    if (spec.kind === 'polar') {
      const radius = evaluateExpression(spec.rhs, local)
      x = radius * Math.cos(theta)
      y = radius * Math.sin(theta)
    } else if (spec.kind === 'parametric' && spec.rhsY) {
      x = evaluateExpression(spec.rhs, local)
      y = evaluateExpression(spec.rhsY, local)
    } else if (spec.kind === 'parametric-x') {
      x = evaluateExpression(spec.rhs, local)
      y = theta
    } else if (spec.kind === 'parametric-y') {
      x = theta
      y = evaluateExpression(spec.rhs, local)
    }
    points.push(Number.isFinite(x) && Number.isFinite(y) ? [x, y] : null)
  }
  return points
}

export function curveBounds(spec: GraphSpec): { halfX: number; halfY: number; uniform: boolean } {
  if (spec.kind === 'cartesian') {
    const env = parameterEnvironment(spec)
    const magnitudes: number[] = []
    for (let index = 0; index <= 400; index += 1) {
      const x = -10 + 20 * index / 400
      const y = evaluateExpression(spec.rhs, { ...env, x })
      if (Number.isFinite(y) && Math.abs(y) <= 1e4) magnitudes.push(Math.abs(y))
    }
    let halfY = 10
    if (magnitudes.length >= 8) {
      magnitudes.sort((left, right) => left - right)
      const pick = magnitudes[Math.min(magnitudes.length - 1, Math.floor(magnitudes.length * 0.92))]!
      if (pick > 0.05) halfY = Math.min(250, Math.max(2, pick * 1.15))
    }
    return { halfX: 10, halfY, uniform: false }
  }
  const samples = sampleCurve(spec, 360)
  let maxX = 0
  let maxY = 0
  for (const point of samples) {
    if (!point) continue
    maxX = Math.max(maxX, Math.abs(point[0]))
    maxY = Math.max(maxY, Math.abs(point[1]))
  }
  const halfX = Math.max(2, maxX * 1.16)
  const halfY = Math.max(2, maxY * 1.16)
  if (spec.kind === 'polar' || spec.kind === 'parametric') {
    const half = Math.max(halfX, halfY)
    return { halfX: half, halfY: half, uniform: true }
  }
  return { halfX, halfY, uniform: false }
}

function pathFromPoints(points: Array<Point | null>, map: (point: Point) => Point, maxDistance: number): string {
  let path = ''
  let previous: Point | null = null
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
    path += `${command}${num(mapped[0])} ${num(mapped[1])}`
    previous = mapped
  }
  return path
}

function render3D(spec: GraphSpec, width: number, height: number, view: GraphView): string {
  const env = parameterEnvironment(spec)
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
      const z = evaluateExpression(spec.rhs, { ...env, x, y })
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
      line.push({ x, y, z })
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
  const project = (x: number, y: number, z: number): Point => {
    const px = (x - y) * cos
    const py = (x + y) * sin - z
    return [
      offsetX + (px - (minPx + maxPx) / 2) * scale,
      offsetY + (py - (minPy + maxPy) / 2) * scale,
    ]
  }

  const faces: Array<{ points: Point[]; depth: number }> = []
  for (let row = 0; row < steps; row += 1) {
    for (let column = 0; column < steps; column += 1) {
      const a = projected[row]![column]
      const b = projected[row]![column + 1]
      const c = projected[row + 1]![column + 1]
      const d = projected[row + 1]![column]
      if (!a || !b || !c || !d) continue
      const points = [project(a.x, a.y, a.z), project(b.x, b.y, b.z), project(c.x, c.y, c.z), project(d.x, d.y, d.z)]
      faces.push({ points, depth: (a.z + b.z + c.z + d.z) / 4 })
    }
  }
  if (!faces.length) return invalidGraph()
  faces.sort((left, right) => left.depth - right.depth)

  const surface = faces.map((face) => {
    const points = face.points.map((point) => `${num(point[0])},${num(point[1])}`).join(' ')
    return `<polygon class="tl_graph_surface" points="${points}" fill="var(--graph-surface, #3f78d6)" fill-opacity="0.58" stroke="var(--graph-mesh, #1d5fc7)" stroke-opacity="0.35" stroke-width="0.7"/>`
  }).join('')

  const origin = project(0, 0, 0)
  const xEnd = project(bound, 0, 0)
  const yEnd = project(0, bound, 0)
  const zEnd = project(0, 0, Math.max(2, (maxPy - minPy) / 4))
  const axis = (from: Point, to: Point, name: string) => {
    const labelX = to[0] + (to[0] >= from[0] ? 8 : -8)
    const labelY = to[1] + (to[1] >= from[1] ? 12 : -6)
    return `<line class="tl_graph_axis" data-axis="${name}" x1="${num(from[0])}" y1="${num(from[1])}" x2="${num(to[0])}" y2="${num(to[1])}" stroke="var(--graph-axis, #2f3740)" stroke-width="2" stroke-linecap="round" vector-effect="non-scaling-stroke"/><text x="${num(clamp(labelX, 10, width - 10))}" y="${num(clamp(labelY, 14, height - 8))}" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13">${name}</text>`
  }
  return `<g class="tl_graph_surface_group">${surface}</g>${axis(origin, xEnd, 'x')}${axis(origin, yEnd, 'y')}${axis(origin, zEnd, 'z')}`
}

export function renderGraphSvg(options: GraphRenderOptions): string {
  const analysis = analyzeMathExpression(options.expression)
  if (!analysis.graph || analysis.graph.dimension !== options.dimension) return invalidGraph()
  const spec = analysis.graph
  const width = clamp(Math.round(finite(options.width ?? DEFAULT_WIDTH, DEFAULT_WIDTH)), 180, 1600)
  const height = clamp(Math.round(finite(options.height ?? DEFAULT_HEIGHT, DEFAULT_HEIGHT)), 160, 1200)
  const view = clampGraphView(options.view)

  if (spec.dimension === 3) {
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${escapeXml(spec.expression)}" data-graph-kind="surface"><rect width="${width}" height="${height}" fill="var(--graph-bg, #fff)"/>${render3D(spec, width, height, view)}</svg>`
  }

  const bounds = curveBounds(spec)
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
  const toSvg = (point: Point): Point => [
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
    gridLines.push(`<line x1="${num(sx)}" y1="0" x2="${num(sx)}" y2="${height}" vector-effect="non-scaling-stroke"/>`)
  }
  const yStart = Math.ceil((centerY - visibleHalfY) / stepY) * stepY
  const yEnd = centerY + visibleHalfY
  const yCount = Math.max(-1, Math.floor((yEnd - yStart) / stepY + 1e-9))
  for (let index = 0; index <= yCount; index += 1) {
    const y = yStart + index * stepY
    const sy = toSvgY(y)
    if (sy < -1 || sy > height + 1) continue
    gridLines.push(`<line x1="0" y1="${num(sy)}" x2="${width}" y2="${num(sy)}" vector-effect="non-scaling-stroke"/>`)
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
    tickLabels.push(`<text x="${num(sx)}" y="${num(ty)}" text-anchor="middle" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="${tickFont}">${tickLabel(x)}</text>`)
  }
  for (let index = 0; index <= yCount; index += 1) {
    const y = yStart + index * stepY
    if (Math.abs(y) < stepY * 0.25) continue
    const sy = toSvgY(y)
    if (sy < 16 || sy > height - 12) continue
    const tx = clamp(axisY - 7, 30, width - 4)
    tickLabels.push(`<text x="${num(tx)}" y="${num(sy + 4)}" text-anchor="end" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="${tickFont}">${tickLabel(y)}</text>`)
  }

  const curvePoints: Array<Point | null> = []
  if (spec.kind === 'cartesian') {
    const env = parameterEnvironment(spec)
    const count = 520
    let previousY: number | null = null
    for (let index = 0; index <= count; index += 1) {
      const x = centerX - visibleHalfX + (2 * visibleHalfX) * index / count
      const y = evaluateExpression(spec.rhs, { ...env, x })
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
    curvePoints.push(...sampleCurve(spec, sampleCount))
  }
  const curvePath = pathFromPoints(curvePoints, toSvg, Math.max(300, 240 / Math.max(0.25, view.zoom)))

  const xLabelX = width - 16
  const xLabelY = clamp(axisX - 7, 16, height - 8)
  const yLabelX = clamp(axisY + 10, 12, width - 12)
  const yLabelY = 16

  const grid = `<g class="tl_graph_grid" stroke="var(--graph-grid, #d6dbe1)" stroke-width="1">${gridLines.join('')}</g>`
  const axes = `<g class="tl_graph_axes"><line class="tl_graph_axis" data-axis="x" x1="0" y1="${num(axisX)}" x2="${width}" y2="${num(axisX)}" stroke="var(--graph-axis, #2f3740)" stroke-width="2.2" vector-effect="non-scaling-stroke"/><line class="tl_graph_axis" data-axis="y" x1="${num(axisY)}" y1="0" x2="${num(axisY)}" y2="${height}" stroke="var(--graph-axis, #2f3740)" stroke-width="2.2" vector-effect="non-scaling-stroke"/></g>`
  const labels = `<text x="${num(xLabelX)}" y="${num(xLabelY)}" text-anchor="end" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13" font-style="italic">x</text><text x="${num(yLabelX)}" y="${num(yLabelY)}" text-anchor="start" fill="var(--graph-text, #3f4852)" font-family="Arial, sans-serif" font-size="13" font-style="italic">y</text>`
  const ticks = `<g class="tl_graph_ticks">${tickLabels.join('')}</g>`
  const curve = curvePath
    ? `<path class="tl_graph_curve" d="${curvePath}" fill="none" stroke="var(--graph-curve, #1d5fc7)" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`
    : ''

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" role="img" aria-label="${escapeXml(spec.expression)}" data-graph-kind="${spec.kind}"><rect width="${width}" height="${height}" fill="var(--graph-bg, #fff)"/>${grid}${axes}${ticks}${curve}${labels}</svg>`
}

export function sampleExpressionNode(node: ExprNode, x: number, parameters: Record<string, number> = {}): number {
  return evaluateExpression(node, { ...parameters, x })
}
