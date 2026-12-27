export type Theme = 'light' | 'dark'

export const THEME_STORAGE_KEY = 'telegraph.theme'
export const THEME_COOKIE_NAME = 'telegraph_theme'

type ViewTransitionLike = {
  ready: Promise<void>
  finished: Promise<void>
  skipTransition?: () => void
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (callback: () => void | Promise<void>) => ViewTransitionLike
}

let currentTheme: Theme = 'light'
let activeTransition: ViewTransitionLike | null = null
let activeReveal: Animation | null = null
let transitionSequence = 0
let initialized = false

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark'
}

export function resolveTheme(saved: string | null | undefined, prefersDark: boolean): Theme {
  if (isTheme(saved)) return saved
  return prefersDark ? 'dark' : 'light'
}

export function nextTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark'
}

function readCookieTheme(): Theme | null {
  try {
    const match = document.cookie.match(/(?:^|;\s*)telegraph_theme=(light|dark)(?:;|$)/)
    return match && isTheme(match[1]) ? match[1] : null
  } catch {
    return null
  }
}

function readSavedTheme(): Theme | null {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    if (isTheme(saved)) return saved
  } catch {
    // Fall through to the cookie when storage is unavailable.
  }
  return readCookieTheme()
}

function saveTheme(theme: Theme): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme)
  } catch {
    // The cookie below is the fallback when localStorage is unavailable.
  }
  try {
    document.cookie = `${THEME_COOKIE_NAME}=${theme}; path=/; max-age=31536000; samesite=lax`
  } catch {
    // Ignore cookie failures; the current page still switches immediately.
  }
}

function applyTheme(theme: Theme): void {
  currentTheme = theme
  document.documentElement.dataset.theme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#191919' : '#ffffff')
  const button = document.querySelector<HTMLButtonElement>('#theme-toggle')
  if (button) {
    const label = theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'
    button.setAttribute('aria-label', label)
    button.title = label
  }
}

export function initTheme(): void {
  if (initialized) return
  initialized = true

  let button = document.querySelector<HTMLButtonElement>('#theme-toggle')
  if (!button) {
    button = document.createElement('button')
    button.type = 'button'
    button.id = 'theme-toggle'
    button.className = 'theme-toggle'
    document.body.append(button)
  }

  const media = window.matchMedia?.('(prefers-color-scheme: dark)')
  const rootTheme = document.documentElement.dataset.theme
  currentTheme = isTheme(rootTheme)
    ? rootTheme
    : resolveTheme(readSavedTheme(), media?.matches ?? false)
  applyTheme(currentTheme)

  const toggleButton = button
  toggleButton.addEventListener('click', () => toggleTheme(toggleButton))

  media?.addEventListener?.('change', (event) => {
    if (readSavedTheme()) return
    applyTheme(event.matches ? 'dark' : 'light')
  })
}

export function toggleTheme(button: HTMLElement): void {
  const next = nextTheme(currentTheme)
  saveTheme(next)

  const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
  const doc = document as ViewTransitionDocument
  if (!doc.startViewTransition || reduceMotion) {
    stopActiveTransition()
    applyTheme(next)
    return
  }

  stopActiveTransition()
  const sequence = transitionSequence

  const vw = window.innerWidth
  const vh = window.innerHeight
  const rect = button.getBoundingClientRect()
  let cx = rect.width ? rect.left + rect.width / 2 : vw
  let cy = rect.height ? rect.top + rect.height / 2 : 0
  if (!Number.isFinite(cx)) cx = vw
  if (!Number.isFinite(cy)) cy = 0

  let end = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy))
  if (!Number.isFinite(end) || end <= 0) end = Math.hypot(vw, vh)

  const px = vw ? (cx / vw) * 100 : 95
  const py = vh ? (cy / vh) * 100 : 2
  let from: string
  let to: string

  if (next === 'dark') {
    const scale = window.devicePixelRatio || 1
    const cxp = cx * scale
    const cyp = cy * scale
    const maxR = end * scale * 1.02
    const rectRight = vw * scale + 1
    const rectBottom = vh * scale + 1
    const holePath = (radius: number): string => {
      const outer = `M-1 -1H${rectRight}V${rectBottom}H-1Z`
      const hole = `M${cxp - radius} ${cyp}A${radius} ${radius} 0 1 0 ${cxp + radius} ${cyp}A${radius} ${radius} 0 1 0 ${cxp - radius} ${cyp}Z`
      return `path(evenodd, '${outer}${hole}')`
    }
    from = holePath(0.01)
    to = holePath(maxR)
  } else {
    const ref = Math.hypot(vw, vh) / Math.SQRT2
    const rpct = ref ? (end / ref) * 100 + 1 : 145
    from = `circle(${rpct}% at ${px}% ${py}%)`
    to = `circle(0% at ${px}% ${py}%)`
  }

  try {
    const transition = doc.startViewTransition(() => {
      applyTheme(next)
    })
    activeTransition = transition
    transition.ready.then(() => {
      if (sequence !== transitionSequence) return
      try {
        const reveal = document.documentElement.animate(
          { clipPath: [from, to] },
          {
            duration: next === 'dark' ? 800 : 500,
            easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
            fill: 'forwards',
            pseudoElement: '::view-transition-old(root)',
          },
        )
        if (sequence !== transitionSequence) {
          reveal.cancel()
          return
        }
        activeReveal = reveal
      } catch {
        if (sequence === transitionSequence) applyTheme(next)
      }
    }).catch(() => {})
    const clear = (): void => {
      if (sequence !== transitionSequence) return
      if (activeReveal) {
        try {
          activeReveal.cancel()
        } catch {
          // The browser may already have discarded the transition animation.
        }
        activeReveal = null
      }
      if (activeTransition === transition) activeTransition = null
    }
    transition.finished.then(clear, clear)
  } catch {
    applyTheme(next)
  }
}

function stopActiveTransition(): void {
  transitionSequence += 1
  if (activeReveal) {
    try {
      activeReveal.cancel()
    } catch {
      // A finished reveal has nothing left to cancel.
    }
    activeReveal = null
  }
  const transition = activeTransition
  activeTransition = null
  if (transition?.skipTransition) {
    try {
      transition.skipTransition()
    } catch {
      // A finished transition has nothing left to skip.
    }
  }
}
