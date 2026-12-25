import { createContext, useCallback, useContext, useMemo, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  BellRing,
  Building2,
  CircleUserRound,
  Crown,
  LayoutDashboard,
  LogOut,
  Settings,
  ShieldCheck,
  TrafficCone,
} from 'lucide-react'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/settings-context'
import { useToast } from '../lib/toast-context'
import { useTrafficSocket } from '../hooks/useTrafficSocket'

const LiveContext = createContext(null)

export function useLive() {
  const context = useContext(LiveContext)
  if (!context) throw new Error('useLive must be used inside AppLayout')
  return context
}

const MAIN_NAV = [
  { to: '/dashboard', label: 'Overview', icon: LayoutDashboard },
  { to: '/traffic', label: 'Live traffic', icon: Activity },
  { to: '/incidents', label: 'Incidents', icon: BellRing },
  { to: '/cities', label: 'Cities', icon: Building2 },
  { to: '/pricing', label: 'Premium', icon: Crown },
]

const MOBILE_NAV = [
  { to: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { to: '/traffic', label: 'Traffic', icon: Activity },
  { to: '/incidents', label: 'Reports', icon: BellRing },
  { to: '/profile', label: 'Profile', icon: CircleUserRound },
  { to: '/settings', label: 'Settings', icon: Settings },
]

const TITLES = {
  '/dashboard': 'Overview',
  '/traffic': 'Live traffic',
  '/incidents': 'Incidents',
  '/pricing': 'Premium',
  '/cities': 'Cities',
  '/profile': 'Profile',
  '/settings': 'Settings',
  '/admin': 'Admin console',
}

export function Brand({ compact = false }) {
  return (
    <Link to="/dashboard" className="flex min-w-0 items-center gap-2.5" aria-label="City Traffic home">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-strong shadow-lg shadow-brand-strong/25">
        <TrafficCone size={19} className="text-white" />
      </span>
      {!compact && (
        <span className="min-w-0">
          <span className="block truncate text-sm font-extrabold tracking-tight text-ink">City Traffic</span>
          <span className="block truncate text-[10px] font-medium uppercase tracking-[0.14em] text-faint">
            Live updates
          </span>
        </span>
      )}
    </Link>
  )
}

function NavItems({ items }) {
  return (
    <nav className="space-y-1" aria-label="Main navigation">
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          className={({ isActive }) =>
            `tap flex items-center gap-3 rounded-xl px-3 text-sm font-semibold transition ${
              isActive ? 'bg-brand-soft text-brand' : 'text-muted hover:bg-surface-2 hover:text-ink'
            }`
          }
        >
          <Icon size={18} className="shrink-0" />
          <span className="truncate">{label}</span>
        </NavLink>
      ))}
    </nav>
  )
}

function LiveIndicator({ status }) {
  const labels = { live: 'Live', connecting: 'Connecting', offline: 'Offline' }
  const colors = {
    live: 'bg-ok text-ok',
    connecting: 'bg-warn text-warn',
    offline: 'bg-faint text-faint',
  }
  return (
    <span
      className={`inline-flex items-center gap-2 rounded-full border border-line bg-surface-2 px-2.5 py-1.5 text-[11px] font-semibold ${colors[status]}`}
      title="Real-time traffic feed"
    >
      <span className={`h-2 w-2 rounded-full bg-current ${status === 'live' ? 'live-dot' : ''}`} />
      <span className="hidden sm:inline">{labels[status]}</span>
    </span>
  )
}

export function AppLayout() {
  const { user, logout, isAdmin } = useAuth()
  const { settings } = useSettings()
  const { toast } = useToast()
  const location = useLocation()
  const [lastEvent, setLastEvent] = useState(null)
  const [version, setVersion] = useState(0)

  const handleEvent = useCallback((message) => {
    setLastEvent(message)
    setVersion((value) => value + 1)
    if (
      settings.notifications &&
      (message?.type === 'incident.created' || message?.type === 'incident.updated') &&
      message.incident?.status === 'OPEN'
    ) {
      toast(`New incident: ${message.incident.title}`)
    }
  }, [settings.notifications, toast])

  const socket = useTrafficSocket({ enabled: settings.liveUpdates, onEvent: handleEvent })
  const live = useMemo(
    () => ({ ...socket, lastEvent, version }),
    [socket, lastEvent, version],
  )

  const title =
    TITLES[location.pathname] ||
    (location.pathname.startsWith('/admin') ? 'Admin console' : 'City Traffic')
  const initials = (user?.full_name || '?')
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() || '')
    .join('')

  return (
    <LiveContext.Provider value={live}>
      <div className="min-h-dvh bg-canvas lg:pl-64">
        <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
          <div className="px-2 pb-7">
            <Brand />
          </div>
          <NavItems items={MAIN_NAV} />
          {isAdmin && (
            <>
              <p className="mt-7 px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">
                Management
              </p>
              <NavItems items={[{ to: '/admin', label: 'Admin console', icon: ShieldCheck }]} />
            </>
          )}
          <p className="mt-7 px-3 pb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-faint">
            Account
          </p>
          <NavItems
            items={[
              { to: '/profile', label: 'Profile', icon: CircleUserRound },
              { to: '/settings', label: 'Settings', icon: Settings },
            ]}
          />
          <div className="mt-auto rounded-2xl border border-line bg-surface-2 p-3">
            <div className="flex items-center gap-2.5">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-bold text-brand">
                {initials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-bold text-ink">{user?.full_name}</p>
                <p className="truncate text-[11px] text-muted">{user?.email}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={logout}
              className="tap mt-2 flex w-full items-center gap-2 rounded-lg px-2 text-xs font-semibold text-muted hover:bg-surface-3 hover:text-danger"
            >
              <LogOut size={15} /> Sign out
            </button>
          </div>
        </aside>

        <header className="sticky top-0 z-30 border-b border-line bg-canvas/85 backdrop-blur-xl">
          <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:pl-8 lg:pr-8">
            <div className="lg:hidden">
              <Brand compact />
            </div>
            <div className="min-w-0 flex-1">
              <h1 className="truncate text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h1>
              <p className="hidden truncate text-[11px] text-faint sm:block">
                Live traffic from cities around the world
              </p>
            </div>
            <LiveIndicator status={socket.status} />
            <Link
              to="/profile"
              aria-label="Open profile"
              className="tap grid place-items-center rounded-full border border-line bg-brand-soft text-xs font-bold text-brand lg:hidden"
            >
              {initials || <CircleUserRound size={18} />}
            </Link>
          </div>
        </header>

        <main className="mx-auto max-w-7xl px-4 pb-28 pt-5 sm:px-6 sm:pt-7 lg:pb-12 lg:pl-8 lg:pr-8">
          <div className="page-enter">
            <Outlet />
          </div>
        </main>

        <nav
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-xl lg:hidden"
          aria-label="Mobile navigation"
        >
          <div className="grid grid-cols-5">
            {MOBILE_NAV.map(({ to, label, icon: Icon }) => (
              <NavLink
                key={to}
                to={to}
                className={({ isActive }) =>
                  `tap flex min-h-16 flex-col items-center justify-center gap-1 px-1 text-[10px] font-semibold transition ${
                    isActive ? 'text-brand' : 'text-faint'
                  }`
                }
              >
                <Icon size={20} strokeWidth={2} />
                <span className="truncate">{label}</span>
              </NavLink>
            ))}
          </div>
        </nav>
      </div>
    </LiveContext.Provider>
  )
}
