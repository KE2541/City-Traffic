import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'

const DISMISSED_KEY = 'ct.installPromptDismissedAt'
const DISMISS_DAYS = 7

function isStandalone() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  )
}

function wasDismissedRecently() {
  try {
    const value = Number(window.localStorage.getItem(DISMISSED_KEY) || 0)
    if (!value) return false
    return Date.now() - value < DISMISS_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

function rememberDismissal() {
  try {
    window.localStorage.setItem(DISMISSED_KEY, String(Date.now()))
  } catch {
    // Private browsing may block storage; the prompt can still be dismissed for this session.
  }
}

function isIosSafari() {
  const agent = window.navigator.userAgent
  const ios = /iPad|iPhone|iPod/.test(agent)
  const safari = /Safari/.test(agent) && !/CriOS|FxiOS|Chrome|EdgiOS/.test(agent)
  return ios && safari
}

export function PWAInstallPrompt() {
  const [initial] = useState(() => {
    if (isStandalone() || wasDismissedRecently()) {
      return { hidden: true, showIosTip: false }
    }
    const iosTip = isIosSafari()
    return { hidden: !iosTip, showIosTip: iosTip }
  })
  const [deferred, setDeferred] = useState(null)
  const [showIosTip, setShowIosTip] = useState(initial.showIosTip)
  const [hidden, setHidden] = useState(initial.hidden)

  useEffect(() => {
    if (initial.hidden) return undefined

    const onBeforeInstallPrompt = (event) => {
      event.preventDefault()
      setDeferred(event)
      setHidden(false)
    }
    const onAppInstalled = () => {
      setDeferred(null)
      setHidden(true)
      setShowIosTip(false)
    }

    window.addEventListener('beforeinstallprompt', onBeforeInstallPrompt)
    window.addEventListener('appinstalled', onAppInstalled)

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstallPrompt)
      window.removeEventListener('appinstalled', onAppInstalled)
    }
  }, [initial.hidden])

  async function install() {
    if (!deferred) return
    deferred.prompt()
    await deferred.userChoice.catch(() => undefined)
    setDeferred(null)
    setHidden(true)
  }

  function dismiss() {
    rememberDismissal()
    setDeferred(null)
    setHidden(true)
  }

  if (hidden) return null

  return (
    <aside
      className="fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-2xl border border-line bg-surface/95 p-4 shadow-2xl backdrop-blur-xl sm:inset-x-auto sm:bottom-5 sm:right-5 sm:ml-auto"
      aria-label="Install City Traffic"
    >
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-brand-strong text-white">
          <Download size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-bold text-ink">Use City Traffic offline</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            {showIosTip && !deferred
              ? 'Tap Share, then Add to Home Screen for a full-screen app.'
              : 'Install for faster access and a full-screen experience.'}
          </p>
          {deferred && (
            <button
              type="button"
              onClick={install}
              className="tap mt-3 inline-flex items-center gap-2 rounded-xl bg-brand-strong px-4 text-xs font-bold text-white"
            >
              <Download size={15} /> Install app
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={dismiss}
          aria-label="Dismiss install prompt"
          className="tap grid shrink-0 place-items-center rounded-lg text-faint hover:text-ink"
        >
          <X size={18} />
        </button>
      </div>
    </aside>
  )
}
