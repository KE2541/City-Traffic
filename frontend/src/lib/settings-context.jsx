import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'

const SETTINGS_KEY = 'ct.settings'
const DEFAULTS = {
  theme: 'dark',
  refreshSeconds: 30,
  compact: false,
  notifications: true,
  liveUpdates: true,
}

function readSettings() {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SETTINGS_KEY) || '{}') }
  } catch {
    return DEFAULTS
  }
}

const SettingsContext = createContext(null)

function applyTheme(theme) {
  const prefersLight = window.matchMedia?.('(prefers-color-scheme: light)').matches
  const resolved = theme === 'system' ? (prefersLight ? 'light' : 'dark') : theme
  document.documentElement.classList.toggle('light', resolved === 'light')
  document.documentElement.classList.toggle('dark', resolved === 'dark')
  document.querySelector('meta[name="theme-color"]')?.setAttribute(
    'content',
    resolved === 'light' ? '#f3f6fb' : '#080d18',
  )
}

export function SettingsProvider({ children }) {
  const [settings, setSettings] = useState(readSettings)

  useEffect(() => {
    applyTheme(settings.theme)
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings))
    } catch {
      // ignore storage failures
    }
  }, [settings])

  useEffect(() => {
    const media = window.matchMedia?.('(prefers-color-scheme: light)')
    if (!media) return undefined
    const onChange = () => {
      if (settings.theme === 'system') applyTheme('system')
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings.theme])

  const update = useCallback((patch) => {
    setSettings((current) => ({ ...current, ...patch }))
  }, [])

  const reset = useCallback(() => setSettings(DEFAULTS), [])

  const value = useMemo(() => ({ settings, update, reset }), [settings, update, reset])
  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>
}

export function useSettings() {
  const context = useContext(SettingsContext)
  if (!context) throw new Error('useSettings must be used inside SettingsProvider')
  return context
}
