import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'

const THEME_KEY = 'evolexa.theme'
const LEGACY_THEME_KEY = 'evolexa.landing-theme'
const THEME_CHANGE_EVENT = 'evolexa:theme-change'
const THEME_VT_ATTR = 'data-theme-vt'
let activeThemeVtToken = 0

function readTheme() {
  try {
    const savedTheme = window.localStorage.getItem(THEME_KEY)
      ?? window.localStorage.getItem(LEGACY_THEME_KEY)
    return savedTheme === 'light' ? 'light' : 'dark'
  } catch {
    return 'dark'
  }
}

function applyDocumentTheme(theme) {
  if (typeof document !== 'undefined') {
    document.documentElement.setAttribute('data-theme', theme)
  }
}

export default function useAppTheme() {
  const [theme, setThemeState] = useState(readTheme)

  useEffect(() => {
    applyDocumentTheme(theme)

    const handleThemeChange = (event) => {
      const nextTheme = event.detail
      if (nextTheme === 'light' || nextTheme === 'dark') {
        setThemeState(nextTheme)
        applyDocumentTheme(nextTheme)
      } else {
        const fallback = readTheme()
        setThemeState(fallback)
        applyDocumentTheme(fallback)
      }
    }

    const handleStorageChange = (event) => {
      if (event.key === THEME_KEY || event.key === LEGACY_THEME_KEY) {
        const updated = readTheme()
        setThemeState(updated)
        applyDocumentTheme(updated)
      }
    }

    window.addEventListener(THEME_CHANGE_EVENT, handleThemeChange)
    window.addEventListener('storage', handleStorageChange)

    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, handleThemeChange)
      window.removeEventListener('storage', handleStorageChange)
    }
  }, [theme])

  const setTheme = useCallback((newTheme) => {
    const next = typeof newTheme === 'function' ? newTheme(readTheme()) : newTheme
    const validated = next === 'light' ? 'light' : 'dark'
    const current = document.documentElement.getAttribute('data-theme')

    const commitTheme = () => {
      try {
        window.localStorage.setItem(THEME_KEY, validated)
      } catch {
        // Storage unavailable
      }

      applyDocumentTheme(validated)
      setThemeState(validated)

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: validated }))
      }
    }

    const canTransition =
      current !== validated &&
      typeof document !== 'undefined' &&
      typeof document.startViewTransition === 'function' &&
      Boolean(document.querySelector('.landing-page')) &&
      !document.documentElement.hasAttribute('data-profile-dir') &&
      !window.matchMedia('(prefers-reduced-motion: reduce)').matches

    if (!canTransition) {
      commitTheme()
      return
    }

    const token = ++activeThemeVtToken
    document.documentElement.setAttribute(THEME_VT_ATTR, 'true')
    const transition = document.startViewTransition(() => {
      flushSync(commitTheme)
    })

    transition.finished
      .catch(() => {})
      .finally(() => {
        if (activeThemeVtToken === token) {
          document.documentElement.removeAttribute(THEME_VT_ATTR)
        }
      })
  }, [])

  const toggleTheme = useCallback(() => {
    setTheme((current) => (current === 'dark' ? 'light' : 'dark'))
  }, [setTheme])

  return { theme, setTheme, toggleTheme }
}
