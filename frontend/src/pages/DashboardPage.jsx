import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  Activity,
  ArrowUpRight,
  Building2,
  CircleAlert,
  Clock3,
  Plus,
  RefreshCw,
  Route as RouteIcon,
  TimerReset,
} from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/settings-context'
import { relativeTime } from '../lib/format'
import { useDebounced, useResource } from '../hooks/useResource'
import { useLive } from '../components/layout'
import { IncidentCard, ReportIncidentModal, RouteCard, RouteDetailModal } from '../components/features'
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingRows,
  Segmented,
  Skeleton,
} from '../components/ui'

const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'CLEAR', label: 'Clear' },
  { value: 'SLOW', label: 'Slow' },
  { value: 'HEAVY', label: 'Heavy' },
]

function StatCard({ icon: Icon, label, value, tone = 'text-brand', hint }) {
  return (
    <div className="card p-4">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-muted">{label}</span>
        <Icon size={17} className={tone} />
      </div>
      <p className="mt-3 text-2xl font-extrabold tracking-tight text-ink">{value}</p>
      {hint && <p className="mt-1 truncate text-[11px] text-faint">{hint}</p>}
    </div>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const { settings } = useSettings()
  const { version } = useLive()
  const [city, setCity] = useState('Nairobi')
  const [filter, setFilter] = useState('ALL')
  const [reportOpen, setReportOpen] = useState(false)
  const [selectedRoute, setSelectedRoute] = useState(null)
  const [syncedAt, setSyncedAt] = useState(null)
  const debouncedCity = useDebounced(city, 250)

  const snapshot = useResource(
    () => api.get('/api/mobile/sync', { params: { limit: 100, city: debouncedCity || undefined } })
      .then((response) => response.data),
    [debouncedCity],
  )
  const cities = useResource(
    () => api.get('/api/traffic/cities', { params: { limit: 500 } }).then((response) => response.data),
    [],
  )
  const options = useResource(
    () => api.get('/api/traffic/options', { params: { city: debouncedCity || undefined } })
      .then((response) => response.data),
    [debouncedCity],
  )

  const { refetch: refetchSnapshot } = snapshot
  const { refetch: refetchCities } = cities
  const { refetch: refetchOptions } = options
  const refetch = () => {
    refetchSnapshot()
    options.refetch()
    setSyncedAt(new Date())
  }

  useEffect(() => {
    if (version > 0) {
      refetchSnapshot()
      refetchCities()
      refetchOptions()
    }
  }, [version, refetchSnapshot, refetchCities, refetchOptions])

  useEffect(() => {
    const interval = window.setInterval(
      refetchSnapshot,
      Math.max(10, Number(settings.refreshSeconds) || 30) * 1000,
    )
    return () => window.clearInterval(interval)
  }, [refetchSnapshot, settings.refreshSeconds])

  const routes = useMemo(() => snapshot.data?.routes || [], [snapshot.data])
  const incidents = useMemo(() => snapshot.data?.incidents || [], [snapshot.data])
  const counts = useMemo(() => {
    const byStatus = { CLEAR: 0, SLOW: 0, HEAVY: 0 }
    routes.forEach((route) => {
      if (route.status && byStatus[route.status] !== undefined) byStatus[route.status] += 1
    })
    return byStatus
  }, [routes])

  const visibleRoutes = filter === 'ALL' ? routes : routes.filter((route) => route.status === filter)
  const openIncidents = incidents.filter((incident) => incident.status === 'OPEN')
  const firstName = (user?.full_name || 'there').split(/\s+/)[0]
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'

  return (
    <div className="space-y-7">
      <section className="relative overflow-hidden rounded-2xl border border-line bg-gradient-to-br from-brand-strong/25 via-surface to-surface p-5 sm:p-7">
        <div className="grid-fade pointer-events-none absolute inset-0 opacity-30" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand">{greeting}, {firstName}</p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">
              Your city, in real time.
            </h2>
            <p className="mt-2 max-w-xl text-sm text-muted">
              Check conditions before you move. Live updates stream in automatically.
            </p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Button onClick={() => setReportOpen(true)} size="sm">
                <Plus size={16} /> Report incident
              </Button>
              <Link
                to="/traffic"
                className="tap inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-3 text-xs font-semibold text-ink hover:bg-surface-3"
              >
                Explore traffic <ArrowUpRight size={15} />
              </Link>
            </div>
          </div>
          <div className="flex flex-col items-start gap-2 sm:items-end">
            <IconButton label="Refresh data" onClick={refetch} className="bg-surface/80">
              <RefreshCw size={17} className={snapshot.loading ? 'animate-spin' : ''} />
            </IconButton>
            <span className="text-[11px] text-faint">
              {syncedAt ? `Synced ${relativeTime(syncedAt.toISOString())}` : 'Syncing automatically'}
            </span>
          </div>
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {snapshot.loading && !snapshot.data ? (
          Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-28" />)
        ) : (
          <>
            <StatCard icon={RouteIcon} label="Monitored routes" value={snapshot.data?.routes?.length ?? 0} />
            <StatCard
              icon={CircleAlert}
              label="Open incidents"
              value={openIncidents.length}
              tone="text-danger"
            />
            <StatCard
              icon={Clock3}
              label="Delayed routes"
              value={(counts.SLOW || 0) + (counts.HEAVY || 0)}
              tone="text-warn"
              hint={`${counts.CLEAR || 0} running clear`}
            />
            <StatCard icon={Building2} label="Cities available" value={cities.data?.length ?? 0} tone="text-info" />
          </>
        )}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink sm:text-lg">Live conditions</h2>
            <p className="mt-0.5 text-xs text-muted sm:text-sm">Latest status for roads near you</p>
          </div>
          <select
            aria-label="Filter by city"
            className="field w-auto min-w-40 py-2 text-xs"
            value={city}
            onChange={(event) => setCity(event.target.value)}
          >
            <option value="">All cities</option>
            {(cities.data || []).map((item) => (
              <option key={item.id} value={item.name}>
                {item.name}, {item.country}
              </option>
            ))}
          </select>
        </div>

        {snapshot.error && !snapshot.data ? (
          <ErrorState error={snapshot.error} onRetry={snapshot.refetch} />
        ) : snapshot.loading && !snapshot.data ? (
          <LoadingRows rows={3} />
        ) : visibleRoutes.length === 0 ? (
          <EmptyState
            title="No routes match this filter"
            description="Try another city or status to see more traffic updates."
            action={<Button variant="secondary" size="sm" onClick={() => { setCity(''); setFilter('ALL') }}>Clear filters</Button>}
          />
        ) : (
          <div className="space-y-3">
            <Segmented
              label="Filter routes by status"
              options={FILTERS.map((item) => ({
                ...item,
                label: `${item.label}${item.value === 'ALL' ? ` (${routes.length})` : ` (${counts[item.value] || 0})`}`,
              }))}
              value={filter}
              onChange={setFilter}
            />
            <div className={`grid md:grid-cols-2 ${settings.compact ? 'gap-2' : 'gap-3'}`}>
              {visibleRoutes.slice(0, 6).map((route) => (
                <RouteCard key={route.id} route={route} onClick={() => setSelectedRoute(route.id)} compact />
              ))}
            </div>
            {routes.length > 6 && (
              <Link to="/traffic" className="flex min-h-11 items-center justify-center gap-2 text-sm font-semibold text-brand">
                View all {routes.length} routes <ArrowUpRight size={16} />
              </Link>
            )}
          </div>
        )}
      </section>

      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-ink sm:text-lg">Recent incidents</h2>
            <p className="mt-0.5 text-xs text-muted sm:text-sm">Reports from drivers in your area</p>
          </div>
          <Link to="/incidents" className="flex min-h-11 items-center gap-1 text-sm font-semibold text-brand">
            See all <ArrowUpRight size={15} />
          </Link>
        </div>
        {incidents.length === 0 ? (
          <EmptyState
            icon={TimerReset}
            title="No incidents reported"
            description="Roads are looking quiet. Be the first to report an issue."
            action={<Button size="sm" onClick={() => setReportOpen(true)}><Plus size={15} /> Report incident</Button>}
          />
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {incidents.slice(0, 4).map((incident) => (
              <IncidentCard key={incident.id} incident={incident} />
            ))}
          </div>
        )}
      </section>

      <ReportIncidentModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onReported={refetch}
        options={options.data || []}
      />
      <RouteDetailModal routeId={selectedRoute} onClose={() => setSelectedRoute(null)} />
    </div>
  )
}
