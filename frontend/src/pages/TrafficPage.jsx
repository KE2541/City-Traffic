import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { MapPinned, Plus, RefreshCw, SearchX } from 'lucide-react'
import api from '../lib/api'
import { useSettings } from '../lib/settings-context'
import { useDebounced, useResource } from '../hooks/useResource'
import { useLive } from '../components/layout'
import { ReportIncidentModal, RouteCard, RouteDetailModal } from '../components/features'
import {
  Button,
  EmptyState,
  ErrorState,
  IconButton,
  LoadingRows,
  Pagination,
  SearchInput,
  Segmented,
} from '../components/ui'

const LIMIT = 12
const FILTERS = [
  { value: 'ALL', label: 'All' },
  { value: 'CLEAR', label: 'Clear' },
  { value: 'SLOW', label: 'Slow' },
  { value: 'HEAVY', label: 'Heavy' },
]

export function TrafficPage() {
  const [params, setParams] = useSearchParams()
  const { settings } = useSettings()
  const { version } = useLive()
  const city = params.get('city') || ''
  const status = params.get('status') || 'ALL'
  const search = params.get('search') || ''
  const offset = Number(params.get('offset') || 0)
  const debouncedSearch = useDebounced(search, 350)
  const [selectedRoute, setSelectedRoute] = useState(null)
  const [reportOpen, setReportOpen] = useState(false)

  const updateParams = (patch) => {
    const next = new URLSearchParams(params)
    Object.entries(patch).forEach(([key, value]) => {
      if (!value || value === 'ALL' || value === 0) next.delete(key)
      else next.set(key, String(value))
    })
    setParams(next, { replace: true })
  }

  const routes = useResource(
    () => api.get('/api/traffic/live', {
      params: {
        limit: LIMIT,
        offset,
        city: city || undefined,
        search: debouncedSearch || undefined,
      },
    }).then((response) => response.data),
    [city, debouncedSearch, status, offset],
  )
  const cities = useResource(
    () => api.get('/api/traffic/cities', { params: { limit: 500 } }).then((response) => response.data),
    [],
  )
  const options = useResource(
    () => api.get('/api/traffic/options', { params: { city: city || undefined } })
      .then((response) => response.data),
    [city],
  )

  const { refetch: refetchRoutes } = routes
  const { refetch: refetchCities } = cities
  const { refetch: refetchOptions } = options

  useEffect(() => {
    if (version > 0) {
      refetchRoutes()
      refetchCities()
      refetchOptions()
    }
  }, [version, refetchRoutes, refetchCities, refetchOptions])

  useEffect(() => {
    const interval = window.setInterval(
      refetchRoutes,
      Math.max(10, Number(settings.refreshSeconds) || 30) * 1000,
    )
    return () => window.clearInterval(interval)
  }, [refetchRoutes, settings.refreshSeconds])

  const filtered = status === 'ALL'
    ? routes.data?.items || []
    : (routes.data?.items || []).filter((route) => route.status === status)

  const hasFilters = Boolean(city || search || status !== 'ALL')

  return (
    <div className="space-y-5">
      <div className="card p-4 sm:p-5">
        <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,190px)_auto]">
          <SearchInput
            value={search}
            onChange={(value) => updateParams({ search: value, offset: 0 })}
            placeholder="Search roads, cities, endpoints…"
          />
          <select
            className="field"
            aria-label="Filter by city"
            value={city}
            onChange={(event) => updateParams({ city: event.target.value, offset: 0 })}
          >
            <option value="">All cities</option>
            {(cities.data || []).map((item) => (
              <option key={item.id} value={item.name}>{item.name}, {item.country}</option>
            ))}
          </select>
          <div className="flex gap-2">
            <IconButton label="Refresh traffic data" onClick={routes.refetch} className="flex-1 sm:w-11 sm:flex-none">
              <RefreshCw size={18} className={routes.loading ? 'animate-spin' : ''} />
            </IconButton>
            <Button onClick={() => setReportOpen(true)} className="flex-1 sm:flex-none">
              <Plus size={16} /> <span className="sm:hidden">Report</span>
              <span className="hidden sm:inline">Report incident</span>
            </Button>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="Filter by traffic status"
            options={FILTERS}
            value={status}
            onChange={(value) => updateParams({ status: value, offset: 0 })}
          />
          {hasFilters && (
            <Button variant="ghost" size="sm" onClick={() => setParams({}, { replace: true })}>
              Clear filters
            </Button>
          )}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3 text-xs text-muted">
        <span>
          {routes.loading ? 'Updating…' : `${routes.data?.total ?? 0} routes found`}
          {city && ` in ${city}`}
        </span>
        <span className="hidden sm:inline">Updates every {settings.refreshSeconds}s</span>
      </div>

      {routes.error && !routes.data ? (
        <ErrorState error={routes.error} onRetry={routes.refetch} />
      ) : routes.loading && !routes.data ? (
        <LoadingRows rows={4} />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={search ? SearchX : MapPinned}
          title={search ? 'No roads found' : 'No traffic data yet'}
          description={search ? 'Try a different name, city, or endpoint.' : 'Check back soon — routes are updated regularly.'}
          action={hasFilters ? <Button size="sm" variant="secondary" onClick={() => setParams({}, { replace: true })}>Reset filters</Button> : null}
        />
      ) : (
        <>
          <div className={`grid md:grid-cols-2 xl:grid-cols-3 ${settings.compact ? 'gap-2' : 'gap-3'}`}>
            {filtered.map((route) => (
              <RouteCard
                key={route.id}
                route={route}
                compact={settings.compact}
                onClick={() => setSelectedRoute(route.id)}
              />
            ))}
          </div>
          <Pagination
            total={routes.data?.total || 0}
            limit={LIMIT}
            offset={offset}
            onChange={(next) => updateParams({ offset: next })}
          />
        </>
      )}

      <ReportIncidentModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onReported={routes.refetch}
        options={options.data || []}
        defaultRouteId={filtered[0]?.id || null}
      />
      <RouteDetailModal routeId={selectedRoute} onClose={() => setSelectedRoute(null)} />
    </div>
  )
}
