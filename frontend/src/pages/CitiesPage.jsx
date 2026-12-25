import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowUpRight, Clock3, Globe2, MapPin, RefreshCw } from 'lucide-react'
import api from '../lib/api'
import { useDebounced, useResource } from '../hooks/useResource'
import { Button, EmptyState, ErrorState, IconButton, LoadingRows, SearchInput } from '../components/ui'
import { useLive } from '../components/layout'

export function CitiesPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const debounced = useDebounced(search, 300)
  const cities = useResource(
    () => api.get('/api/traffic/cities', { params: { search: debounced || undefined, limit: 500 } })
      .then((response) => response.data),
    [debounced],
  )

  const { version } = useLive()
  const { refetch: refetchCities } = cities
  useEffect(() => {
    if (version > 0) refetchCities()
  }, [version, refetchCities])

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-sm font-bold text-ink">Cities in the network</h2>
          <p className="mt-0.5 text-xs text-muted">{cities.data?.length ?? 0} cities available</p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <SearchInput value={search} onChange={setSearch} placeholder="Search city or country…" className="flex-1 sm:w-72" />
          <IconButton label="Refresh cities" onClick={cities.refetch}>
            <RefreshCw size={18} className={cities.loading ? 'animate-spin' : ''} />
          </IconButton>
        </div>
      </div>

      {cities.error && !cities.data ? (
        <ErrorState error={cities.error} onRetry={cities.refetch} />
      ) : cities.loading && !cities.data ? (
        <LoadingRows rows={4} />
      ) : cities.data?.length === 0 ? (
        <EmptyState icon={Globe2} title="No cities found" description="Try a different city name or country." />
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {(cities.data || []).map((city) => (
            <div key={city.id} className="card flex flex-col p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="truncate text-sm font-bold text-ink">{city.name}</h3>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
                    <Globe2 size={12} className="shrink-0" /> {city.country}
                  </p>
                </div>
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <MapPin size={17} />
                </span>
              </div>
              <div className="mt-4 space-y-1.5 border-t border-line pt-3 text-xs text-muted">
                <p className="flex items-center gap-2 truncate"><Clock3 size={13} className="shrink-0" /> {city.timezone}</p>
                <p className="truncate tabular-nums">
                  {city.latitude.toFixed(2)}°, {city.longitude.toFixed(2)}°
                </p>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="mt-3 justify-between"
                onClick={() => navigate(`/traffic?city=${encodeURIComponent(city.name)}`)}
              >
                View traffic <ArrowUpRight size={15} />
              </Button>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
