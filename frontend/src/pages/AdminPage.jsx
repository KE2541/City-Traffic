import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'
import {
  Activity,
  Building2,
  CircleAlert,
  Play,
  Plus,
  Route as RouteIcon,
  Trash2,
  Users,
} from 'lucide-react'
import api, { getErrorMessage } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useToast } from '../lib/toast-context'
import { useResource } from '../hooks/useResource'
import { Badge, Button, ErrorState, Field, IconButton, LoadingRows, Modal, Segmented, StatusPill } from '../components/ui'
import { useLive } from '../components/layout'

const TABS = [
  { value: 'overview', label: 'Overview' },
  { value: 'users', label: 'Users' },
  { value: 'cities', label: 'Cities' },
  { value: 'routes', label: 'Routes' },
  { value: 'updates', label: 'Updates' },
  { value: 'incidents', label: 'Incidents' },
]

function ListRow({ primary, secondary, meta, actions }) {
  return (
    <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 last:border-0">
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-semibold text-ink">{primary}</p>
        {secondary && <p className="truncate text-xs text-muted">{secondary}</p>}
      </div>
      {meta && <div className="shrink-0">{meta}</div>}
      {actions && <div className="flex shrink-0 flex-wrap gap-2">{actions}</div>}
    </div>
  )
}

function ListCard({ title, action, loading, error, onRetry, empty, children }) {
  return (
    <div className="card overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
        <h3 className="text-sm font-bold text-ink">{title}</h3>
        {action}
      </div>
      {loading ? (
        <div className="p-4"><LoadingRows rows={2} /></div>
      ) : error ? (
        <div className="p-4"><ErrorState error={error} onRetry={onRetry} /></div>
      ) : empty ? (
        <p className="px-4 py-8 text-center text-sm text-muted">Nothing here yet.</p>
      ) : (
        children
      )}
    </div>
  )
}

const EMPTY_CITY = { name: '', country: '', timezone: '', latitude: '', longitude: '' }
const EMPTY_ROUTE = { name: '', city: '', city_id: '', start_point: '', end_point: '', distance_km: '' }
const EMPTY_UPDATE = { route_id: '', status: 'CLEAR', travel_time_minutes: '', delay_minutes: '0', description: '' }

export function AdminPage() {
  const { isAdmin } = useAuth()
  const { toast } = useToast()
  const [tab, setTab] = useState('overview')
  const [modal, setModal] = useState(null)
  const [form, setForm] = useState({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const [busyId, setBusyId] = useState(null)
  const [simulating, setSimulating] = useState(false)

  const stats = useResource(
    () => api.get('/api/admin/stats').then((response) => response.data),
    [],
    { enabled: tab === 'overview' },
  )
  const users = useResource(
    () => api.get('/api/admin/users').then((response) => response.data),
    [],
    { enabled: tab === 'users' },
  )
  const cities = useResource(
    () => api.get('/api/admin/cities').then((response) => response.data),
    [],
    { enabled: tab === 'cities' || tab === 'routes' || tab === 'updates' },
  )
  const routes = useResource(
    () => api.get('/api/admin/routes').then((response) => response.data),
    [],
    { enabled: tab === 'routes' || tab === 'updates' || tab === 'incidents' || tab === 'overview' },
  )
  const incidents = useResource(
    () => api.get('/api/admin/incidents').then((response) => response.data),
    [],
    { enabled: tab === 'incidents' || tab === 'overview' },
  )

  const { version, lastEvent } = useLive()
  const { refetch: refetchStats } = stats
  const { refetch: refetchCities } = cities
  const { refetch: refetchRoutes } = routes
  const { refetch: refetchIncidents } = incidents
  useEffect(() => {
    if (version === 0 || !lastEvent?.type) return
    if (lastEvent.type.startsWith('city.')) refetchCities()
    else if (lastEvent.type.startsWith('incident.')) refetchIncidents()
    else refetchRoutes()
    refetchStats()
  }, [version, lastEvent, refetchStats, refetchCities, refetchRoutes, refetchIncidents])

  if (!isAdmin) return <Navigate to="/dashboard" replace />

  const setField = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }))

  function openModal(kind, initial = {}) {
    const defaults = kind === 'city' ? EMPTY_CITY : kind === 'route' ? EMPTY_ROUTE : EMPTY_UPDATE
    setForm({ ...defaults, ...initial })
    setFormError('')
    setModal(kind)
  }

  async function submitForm(event) {
    event.preventDefault()
    setSaving(true)
    setFormError('')
    try {
      if (modal === 'city') {
        await api.post('/api/admin/cities', {
          ...form,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
        })
        cities.refetch()
      } else if (modal === 'route') {
        await api.post('/api/admin/routes', {
          ...form,
          city_id: form.city_id ? Number(form.city_id) : null,
          distance_km: Number(form.distance_km),
        })
        routes.refetch()
      } else if (modal === 'update') {
        await api.post('/api/admin/traffic-updates', {
          ...form,
          route_id: Number(form.route_id),
          travel_time_minutes: Number(form.travel_time_minutes),
          delay_minutes: Number(form.delay_minutes),
        })
        routes.refetch()
      }
      toast('Saved successfully.', 'success')
      setModal(null)
    } catch (error) {
      setFormError(getErrorMessage(error))
    } finally {
      setSaving(false)
    }
  }

  async function patch(endpoint, payload, refresh, message) {
    setBusyId(endpoint)
    try {
      await api.patch(endpoint, payload)
      toast(message, 'success')
      refresh()
    } catch (error) {
      toast(getErrorMessage(error), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function remove(endpoint, refresh, message) {
    setBusyId(endpoint)
    try {
      await api.delete(endpoint)
      toast(message, 'success')
      refresh()
    } catch (error) {
      toast(getErrorMessage(error), 'error')
    } finally {
      setBusyId(null)
    }
  }

  async function simulate() {
    setSimulating(true)
    try {
      const { data } = await api.post('/api/admin/simulate/session')
      toast(`Traffic updated on ${data.route?.name || 'a route'}.`, 'success')
      routes.refetch()
      stats.refetch()
    } catch (error) {
      toast(getErrorMessage(error), 'error')
    } finally {
      setSimulating(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
        <div>
          <h2 className="text-sm font-bold text-ink">Back-office controls</h2>
          <p className="mt-0.5 text-xs text-muted">Changes broadcast instantly to connected clients.</p>
        </div>
        <Button size="sm" variant="secondary" loading={simulating} onClick={simulate}>
          <Play size={15} /> Simulate update
        </Button>
      </div>
      <Segmented label="Admin sections" options={TABS} value={tab} onChange={setTab} />

      {tab === 'overview' && (
        <div className="space-y-5">
          {stats.error ? (
            <ErrorState error={stats.error} onRetry={stats.refetch} />
          ) : stats.loading ? (
            <LoadingRows rows={2} />
          ) : (
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {[
                ['Users', stats.data?.users, Users, 'text-brand'],
                ['Cities', stats.data?.cities, Building2, 'text-info'],
                ['Routes', stats.data?.routes, RouteIcon, 'text-ok'],
                ['Traffic updates', stats.data?.traffic_updates, Activity, 'text-brand'],
                ['Incidents', stats.data?.incidents, CircleAlert, 'text-warn'],
                ['Open incidents', stats.data?.open_incidents, CircleAlert, 'text-danger'],
              ].map(([label, value, Icon, color]) => (
                <div key={label} className="card p-4">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-muted">{label}</span>
                    <Icon size={16} className={color} />
                  </div>
                  <p className="mt-3 text-2xl font-extrabold text-ink">{value ?? 0}</p>
                </div>
              ))}
            </div>
          )}
          <ListCard
            title="Open incidents"
            loading={incidents.loading}
            error={incidents.error}
            onRetry={incidents.refetch}
            empty={!incidents.data?.some((item) => item.status === 'OPEN')}
          >
            {(incidents.data || []).filter((item) => item.status === 'OPEN').map((incident) => (
              <ListRow
                key={incident.id}
                primary={incident.title}
                secondary={`${incident.route_name} · ${incident.type}`}
                actions={
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === `/api/admin/incidents/${incident.id}`}
                    onClick={() => patch(`/api/admin/incidents/${incident.id}`, { status: 'RESOLVED' }, incidents.refetch, 'Incident resolved.')}
                  >
                    Resolve
                  </Button>
                }
              />
            ))}
          </ListCard>
        </div>
      )}

      {tab === 'users' && (
        <ListCard
          title="Registered users"
          loading={users.loading}
          error={users.error}
          onRetry={users.refetch}
          empty={!users.data?.length}
        >
          {(users.data || []).map((user) => (
            <ListRow
              key={user.id}
              primary={user.full_name}
              secondary={user.email}
              meta={<Badge tone={user.is_admin ? 'blue' : 'slate'}>{user.is_admin ? 'Admin' : 'Member'}</Badge>}
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === `/api/admin/users/${user.id}-active`}
                    onClick={() => patch(
                      `/api/admin/users/${user.id}`,
                      { is_active: !user.is_active },
                      users.refetch,
                      `Account ${user.is_active ? 'disabled' : 'enabled'}.`,
                    )}
                  >
                    {user.is_active ? 'Disable' : 'Enable'}
                  </Button>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === `/api/admin/users/${user.id}-admin`}
                    onClick={() => patch(
                      `/api/admin/users/${user.id}`,
                      { is_admin: !user.is_admin },
                      users.refetch,
                      `Admin access ${user.is_admin ? 'revoked' : 'granted'}.`,
                    )}
                  >
                    {user.is_admin ? 'Revoke admin' : 'Make admin'}
                  </Button>
                </>
              }
            />
          ))}
        </ListCard>
      )}

      {tab === 'cities' && (
        <ListCard
          title="Cities"
          action={<Button size="sm" onClick={() => openModal('city')}><Plus size={15} /> Add city</Button>}
          loading={cities.loading}
          error={cities.error}
          onRetry={cities.refetch}
          empty={!cities.data?.length}
        >
          {(cities.data || []).map((city) => (
            <ListRow
              key={city.id}
              primary={city.name}
              secondary={`${city.country} · ${city.timezone}`}
              actions={
                <IconButton
                  label={`Delete ${city.name}`}
                  loading={busyId === `/api/admin/cities/${city.id}`}
                  onClick={() => remove(`/api/admin/cities/${city.id}`, cities.refetch, 'City deleted.')}
                  className="text-danger"
                >
                  <Trash2 size={16} />
                </IconButton>
              }
            />
          ))}
        </ListCard>
      )}

      {tab === 'routes' && (
        <ListCard
          title="Routes"
          action={<Button size="sm" onClick={() => openModal('route')}><Plus size={15} /> Add route</Button>}
          loading={routes.loading}
          error={routes.error}
          onRetry={routes.refetch}
          empty={!routes.data?.length}
        >
          {(routes.data || []).map((route) => (
            <ListRow
              key={route.id}
              primary={route.name}
              secondary={`${route.city} · ${route.start_point} → ${route.end_point}`}
              meta={<StatusPill status={route.status} />}
              actions={
                <IconButton
                  label={`Delete ${route.name}`}
                  loading={busyId === `/api/admin/routes/${route.id}`}
                  onClick={() => remove(`/api/admin/routes/${route.id}`, routes.refetch, 'Route deleted.')}
                  className="text-danger"
                >
                  <Trash2 size={16} />
                </IconButton>
              }
            />
          ))}
        </ListCard>
      )}

      {tab === 'updates' && (
        <ListCard
          title="Publish a traffic update"
          action={<Button size="sm" onClick={() => openModal('update')}><Plus size={15} /> New update</Button>}
          loading={routes.loading}
          error={routes.error}
          onRetry={routes.refetch}
          empty={!routes.data?.length}
        >
          {(routes.data || []).map((route) => (
            <ListRow
              key={route.id}
              primary={route.name}
              secondary={`${route.city} · ${route.travel_time_minutes ?? '—'} min · delay ${route.delay_minutes ?? 0} min`}
              meta={<StatusPill status={route.status} />}
            />
          ))}
        </ListCard>
      )}

      {tab === 'incidents' && (
        <ListCard
          title="All incidents"
          loading={incidents.loading}
          error={incidents.error}
          onRetry={incidents.refetch}
          empty={!incidents.data?.length}
        >
          {(incidents.data || []).map((incident) => (
            <ListRow
              key={incident.id}
              primary={incident.title}
              secondary={`${incident.route_name} · ${incident.type} · ${incident.reported_by}`}
              meta={<Badge tone={incident.status === 'OPEN' ? 'rose' : 'green'}>{incident.status}</Badge>}
              actions={
                <>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={busyId === `/api/admin/incidents/${incident.id}`}
                    onClick={() => patch(
                      `/api/admin/incidents/${incident.id}`,
                      { status: incident.status === 'OPEN' ? 'RESOLVED' : 'OPEN' },
                      incidents.refetch,
                      'Incident status updated.',
                    )}
                  >
                    {incident.status === 'OPEN' ? 'Resolve' : 'Reopen'}
                  </Button>
                  <IconButton
                    label={`Delete ${incident.title}`}
                    onClick={() => remove(`/api/admin/incidents/${incident.id}`, incidents.refetch, 'Incident deleted.')}
                    className="text-danger"
                  >
                    <Trash2 size={16} />
                  </IconButton>
                </>
              }
            />
          ))}
        </ListCard>
      )}

      <Modal
        open={Boolean(modal)}
        onClose={() => setModal(null)}
        title={modal === 'city' ? 'Add a city' : modal === 'route' ? 'Add a route' : 'Publish traffic update'}
        size="lg"
      >
        <form onSubmit={submitForm} className="grid gap-4 sm:grid-cols-2">
          {modal === 'city' && (
            <>
              <Field label="City name"><input className="field" required minLength={2} maxLength={120} value={form.name || ''} onChange={setField('name')} /></Field>
              <Field label="Country"><input className="field" required minLength={2} maxLength={120} value={form.country || ''} onChange={setField('country')} /></Field>
              <Field label="Timezone" className="sm:col-span-2"><input className="field" required placeholder="Africa/Nairobi" value={form.timezone || ''} onChange={setField('timezone')} /></Field>
              <Field label="Latitude"><input type="number" step="any" min={-90} max={90} className="field" required value={form.latitude ?? ''} onChange={setField('latitude')} /></Field>
              <Field label="Longitude"><input type="number" step="any" min={-180} max={180} className="field" required value={form.longitude ?? ''} onChange={setField('longitude')} /></Field>
            </>
          )}
          {modal === 'route' && (
            <>
              <Field label="Route name"><input className="field" required minLength={2} maxLength={120} value={form.name || ''} onChange={setField('name')} /></Field>
              <Field label="City"><input className="field" required minLength={2} maxLength={80} value={form.city || ''} onChange={setField('city')} /></Field>
              <Field label="Linked city (optional)">
                <select className="field" value={form.city_id || ''} onChange={setField('city_id')}>
                  <option value="">None</option>
                  {(cities.data || []).map((city) => <option key={city.id} value={city.id}>{city.name}, {city.country}</option>)}
                </select>
              </Field>
              <Field label="Distance (km)"><input type="number" step="any" min="0.1" className="field" required value={form.distance_km || ''} onChange={setField('distance_km')} /></Field>
              <Field label="Start point"><input className="field" required minLength={2} maxLength={160} value={form.start_point || ''} onChange={setField('start_point')} /></Field>
              <Field label="End point"><input className="field" required minLength={2} maxLength={160} value={form.end_point || ''} onChange={setField('end_point')} /></Field>
            </>
          )}
          {modal === 'update' && (
            <>
              <Field label="Route" className="sm:col-span-2">
                <select className="field" required value={form.route_id || ''} onChange={setField('route_id')}>
                  <option value="" disabled>Select a route</option>
                  {(routes.data || []).map((route) => <option key={route.id} value={route.id}>{route.name} — {route.city}</option>)}
                </select>
              </Field>
              <Field label="Status">
                <select className="field" value={form.status || 'CLEAR'} onChange={setField('status')}>
                  {['CLEAR', 'SLOW', 'HEAVY'].map((status) => <option key={status}>{status}</option>)}
                </select>
              </Field>
              <Field label="Travel time (min)"><input type="number" min="1" className="field" required value={form.travel_time_minutes ?? ''} onChange={setField('travel_time_minutes')} /></Field>
              <Field label="Delay (min)"><input type="number" min="0" className="field" value={form.delay_minutes ?? 0} onChange={setField('delay_minutes')} /></Field>
              <Field label="Description" className="sm:col-span-2"><input className="field" maxLength={500} value={form.description || ''} onChange={setField('description')} /></Field>
            </>
          )}
          {formError && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger sm:col-span-2">{formError}</p>}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setModal(null)}>Cancel</Button>
            <Button type="submit" loading={saving}>Save</Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
