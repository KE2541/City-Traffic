import { useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  Clock3,
  Construction,
  MapPin,
  Route as RouteIcon,
  ShieldAlert,
} from 'lucide-react'
import api, { getErrorMessage } from '../lib/api'
import { relativeTime } from '../lib/format'
import { useResource } from '../hooks/useResource'
import { useToast } from '../lib/toast-context'
import { Badge, Button, ErrorState, Field, LoadingRows, Modal, Skeleton, StatusPill } from './ui'

const STATUS_STYLE = {
  CLEAR: 'border-l-ok',
  SLOW: 'border-l-warn',
  HEAVY: 'border-l-danger',
}

export function RouteCard({ route, compact = false, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`card w-full border-l-4 p-4 text-left transition hover:-translate-y-0.5 hover:border-brand/50 hover:shadow-xl ${STATUS_STYLE[route.status] || 'border-l-faint'}`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="truncate text-sm font-bold text-ink">{route.name}</h3>
          <p className="mt-0.5 flex items-center gap-1 text-xs text-muted">
            <MapPin size={12} className="shrink-0" /> {route.city}
          </p>
        </div>
        <StatusPill status={route.status} />
      </div>
      <div className="mt-3 flex min-w-0 items-center gap-2 text-xs text-muted">
        <span className="truncate">{route.start_point}</span>
        <ArrowRight size={13} className="shrink-0 text-faint" />
        <span className="truncate">{route.end_point}</span>
      </div>
      {!compact && (
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line pt-3 text-xs">
          <span className="inline-flex items-center gap-1.5 text-muted">
            <RouteIcon size={14} /> {route.distance_km} km
          </span>
          <span className="inline-flex items-center gap-1.5 text-muted">
            <Clock3 size={14} /> {route.travel_time_minutes ?? '—'} min
          </span>
          {Number(route.delay_minutes) > 0 && (
            <Badge tone="rose">+{route.delay_minutes} min delay</Badge>
          )}
          <span className="ml-auto text-faint">{relativeTime(route.updated_at)}</span>
        </div>
      )}
    </button>
  )
}

const INCIDENT_ICONS = {
  ACCIDENT: AlertTriangle,
  ROADWORK: Construction,
  CLOSURE: ShieldAlert,
  FLOOD: Construction,
}

export function IncidentCard({ incident, action }) {
  const Icon = INCIDENT_ICONS[incident.type] || AlertTriangle
  return (
    <div className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${
              incident.status === 'OPEN' ? 'bg-danger/12 text-danger' : 'bg-surface-3 text-muted'
            }`}
          >
            <Icon size={17} />
          </span>
          <div className="min-w-0">
            <h3 className="truncate text-sm font-bold text-ink">{incident.title}</h3>
            <p className="truncate text-xs text-muted">{incident.route_name}</p>
          </div>
        </div>
        <Badge tone={incident.status === 'OPEN' ? 'rose' : 'green'}>{incident.status}</Badge>
      </div>
      {incident.description && (
        <p className="mt-3 line-clamp-3 text-sm text-muted">{incident.description}</p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-line pt-3 text-[11px] text-faint">
        <span>{incident.type.replace('_', ' ')}</span>
        <span>Reported by {incident.reported_by}</span>
        <span className="ml-auto">{relativeTime(incident.created_at)}</span>
      </div>
      {action && <div className="mt-3">{action}</div>}
    </div>
  )
}

const TYPES = ['ACCIDENT', 'ROADWORK', 'CLOSURE', 'FLOOD']

export function ReportIncidentModal({ open, onClose, onReported, options = [], defaultRouteId = null }) {
  const { toast } = useToast()
  const [form, setForm] = useState({ route_id: '', type: 'ACCIDENT', title: '', description: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const routeId = form.route_id || defaultRouteId || options[0]?.id || ''
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))

  async function submit(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      await api.post('/api/incidents', {
        route_id: Number(routeId),
        type: form.type,
        title: form.title,
        description: form.description,
      })
      toast('Incident reported. Everyone is now informed.', 'success')
      setForm({ route_id: routeId, type: 'ACCIDENT', title: '', description: '' })
      onReported?.()
      onClose()
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Report an incident"
      description="Share what you’re seeing with other road users."
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Road / route">
          <select className="field" value={routeId} onChange={set('route_id')} required>
            <option value="" disabled>Select a route</option>
            {options.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name} — {option.city}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Incident type">
          <select className="field" value={form.type} onChange={set('type')}>
            {TYPES.map((type) => (
              <option key={type} value={type}>
                {type.charAt(0) + type.slice(1).toLowerCase()}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Title" hint="Short, clear summary (4–160 characters)">
          <input
            className="field"
            value={form.title}
            onChange={set('title')}
            minLength={4}
            maxLength={160}
            placeholder="e.g. Two-car collision at the junction"
            required
          />
        </Field>
        <Field label="Details" hint="Optional, up to 500 characters">
          <textarea
            className="field min-h-24 resize-y"
            value={form.description}
            onChange={set('description')}
            maxLength={500}
            placeholder="Which lane is affected? Any injuries?"
          />
        </Field>
        {error && <p className="rounded-xl bg-danger/10 p-3 text-xs text-danger">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" loading={saving} disabled={!routeId}>Submit report</Button>
        </div>
      </form>
    </Modal>
  )
}

export function RouteDetailModal({ routeId, onClose }) {
  const { data, loading, error, refetch } = useResource(
    () => api.get(`/api/traffic/route/${routeId}`).then((response) => response.data),
    [routeId],
    { enabled: Boolean(routeId) },
  )

  return (
    <Modal open={Boolean(routeId)} onClose={onClose} title="Route details" size="lg">
      {loading && <LoadingRows rows={2} />}
      {error && <ErrorState error={error} onRetry={refetch} />}
      {data && (
        <div>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-lg font-bold text-ink">{data.name}</h3>
              <p className="mt-1 flex items-center gap-1 text-sm text-muted">
                <MapPin size={14} /> {data.city}
              </p>
            </div>
            <StatusPill status={data.status} />
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
            {[
              ['Start', data.start_point],
              ['End', data.end_point],
              ['Distance', `${data.distance_km} km`],
              ['Travel time', data.travel_time_minutes ? `${data.travel_time_minutes} min` : '—'],
              ['Delay', data.delay_minutes ? `+${data.delay_minutes} min` : 'None'],
              ['Updated', relativeTime(data.updated_at)],
            ].map(([label, value]) => (
              <div key={label} className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
                <p className="mt-1 truncate text-sm font-semibold text-ink">{value}</p>
              </div>
            ))}
          </div>
          {data.description && (
            <div className="mt-4 rounded-xl border border-line bg-surface-2 p-4 text-sm text-muted">
              {data.description}
            </div>
          )}
        </div>
      )}
      {!loading && !error && !data && <Skeleton className="h-20 w-full" />}
    </Modal>
  )
}
