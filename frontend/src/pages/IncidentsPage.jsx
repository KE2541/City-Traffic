import { useEffect, useState } from 'react'
import { Plus, RefreshCw } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/settings-context'
import { useToast } from '../lib/toast-context'
import { getErrorMessage } from '../lib/api'
import { useDebounced, useResource } from '../hooks/useResource'
import { useLive } from '../components/layout'
import { IncidentCard, ReportIncidentModal } from '../components/features'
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

const LIMIT = 20
const FILTERS = [
  { value: 'OPEN', label: 'Open' },
  { value: 'RESOLVED', label: 'Resolved' },
  { value: 'ALL', label: 'All' },
]

export function IncidentsPage() {
  const { isAdmin } = useAuth()
  const { settings } = useSettings()
  const { toast } = useToast()
  const { version } = useLive()
  const [status, setStatus] = useState('OPEN')
  const [search, setSearch] = useState('')
  const [offset, setOffset] = useState(0)
  const [reportOpen, setReportOpen] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const debouncedSearch = useDebounced(search, 300)

  const incidents = useResource(
    () => api.get('/api/incidents', { params: { limit: LIMIT, offset } }).then((response) => response.data),
    [offset],
  )
  const options = useResource(
    () => api.get('/api/traffic/options').then((response) => response.data),
    [],
  )

  const { refetch: refetchIncidents } = incidents

  useEffect(() => {
    if (version > 0) refetchIncidents()
  }, [version, refetchIncidents])

  useEffect(() => {
    const interval = window.setInterval(
      refetchIncidents,
      Math.max(10, Number(settings.refreshSeconds) || 30) * 1000,
    )
    return () => window.clearInterval(interval)
  }, [refetchIncidents, settings.refreshSeconds])

  const term = debouncedSearch.trim().toLowerCase()
  const items = (incidents.data?.items || []).filter((incident) => {
    const matchesStatus = status === 'ALL' || incident.status === status
    const matchesSearch = !term ||
      incident.title.toLowerCase().includes(term) ||
      incident.route_name.toLowerCase().includes(term) ||
      incident.description?.toLowerCase().includes(term)
    return matchesStatus && matchesSearch
  })

  async function changeStatus(incident) {
    setBusyId(incident.id)
    try {
      await api.patch(`/api/admin/incidents/${incident.id}`, {
        status: incident.status === 'OPEN' ? 'RESOLVED' : 'OPEN',
      })
      toast(`Incident marked ${incident.status === 'OPEN' ? 'resolved' : 'open'}.`, 'success')
      incidents.refetch()
    } catch (error) {
      toast(getErrorMessage(error), 'error')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
          <SearchInput value={search} onChange={setSearch} placeholder="Search incidents…" className="sm:max-w-xs" />
          <Segmented label="Filter incidents" options={FILTERS} value={status} onChange={setStatus} className="sm:max-w-md" />
        </div>
        <div className="flex gap-2">
          <IconButton label="Refresh incidents" onClick={incidents.refetch}>
            <RefreshCw size={18} className={incidents.loading ? 'animate-spin' : ''} />
          </IconButton>
          <Button onClick={() => setReportOpen(true)}>
            <Plus size={16} /> <span className="sm:hidden">Report</span><span className="hidden sm:inline">Report incident</span>
          </Button>
        </div>
      </div>

      {incidents.error && !incidents.data ? (
        <ErrorState error={incidents.error} onRetry={incidents.refetch} />
      ) : incidents.loading && !incidents.data ? (
        <LoadingRows rows={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title={term ? 'No matching incidents' : `No ${status.toLowerCase()} incidents`}
          description={term ? 'Try another search term.' : 'Reports from the community will appear here.'}
          action={<Button size="sm" onClick={() => setReportOpen(true)}><Plus size={15} /> Report incident</Button>}
        />
      ) : (
        <>
          <div className="grid gap-3 lg:grid-cols-2">
            {items.map((incident) => (
              <IncidentCard
                key={incident.id}
                incident={incident}
                action={isAdmin ? (
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === incident.id}
                    onClick={() => changeStatus(incident)}
                  >
                    Mark as {incident.status === 'OPEN' ? 'resolved' : 'open'}
                  </Button>
                ) : null}
              />
            ))}
          </div>
          <Pagination
            total={incidents.data?.total || 0}
            limit={LIMIT}
            offset={offset}
            onChange={setOffset}
          />
        </>
      )}

      <ReportIncidentModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        onReported={incidents.refetch}
        options={options.data || []}
      />
    </div>
  )
}
