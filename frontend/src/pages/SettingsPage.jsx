import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, Database, LogOut, RotateCcw, Settings2, ShieldCheck, Wifi } from 'lucide-react'
import api from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useSettings } from '../lib/settings-context'
import { useToast } from '../lib/toast-context'
import { relativeTime } from '../lib/format'
import { useResource } from '../hooks/useResource'
import { Badge, Button, ErrorState, Field, Segmented, Skeleton, Toggle } from '../components/ui'

const REFRESH_OPTIONS = [
  { value: '10', label: '10s' },
  { value: '30', label: '30s' },
  { value: '60', label: '60s' },
]

function SettingRow({ title, description, children }) {
  return (
    <div className="flex flex-col gap-3 border-b border-line py-4 last:border-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm font-semibold text-ink">{title}</p>
        <p className="mt-0.5 text-xs text-muted">{description}</p>
      </div>
      <div className="w-full shrink-0 sm:w-56">{children}</div>
    </div>
  )
}

export function SettingsPage() {
  const { settings, update, reset } = useSettings()
  const { isAdmin, logout } = useAuth()
  const { toast } = useToast()
  const [syncing, setSyncing] = useState(false)

  const config = useResource(
    () => api.get('/api/mobile/config').then((response) => response.data),
    [],
  )
  const health = useResource(
    () => api.get('/api/traffic/health').then((response) => response.data),
    [],
  )
  const snapshot = useResource(
    () => api.get('/api/mobile/sync', { params: { limit: 20 } }).then((response) => response.data),
    [],
  )

  async function syncNow() {
    setSyncing(true)
    try {
      await snapshot.refetch()
      toast('Data synced successfully.', 'success')
    } finally {
      setSyncing(false)
    }
  }

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <div className="space-y-5">
        <section className="card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <Settings2 size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-ink">Preferences</h2>
              <p className="text-xs text-muted">Saved on this device only.</p>
            </div>
          </div>
          <div className="mt-4">
            <SettingRow title="Appearance" description="Choose how the app looks to you.">
              <Segmented
                label="Theme"
                value={settings.theme}
                onChange={(theme) => update({ theme })}
                options={[
                  { value: 'dark', label: 'Dark' },
                  { value: 'light', label: 'Light' },
                  { value: 'system', label: 'System' },
                ]}
              />
            </SettingRow>
            <SettingRow title="Auto-refresh" description="How often traffic data is reloaded.">
              <Segmented
                label="Refresh interval"
                value={String(settings.refreshSeconds)}
                onChange={(value) => update({ refreshSeconds: Number(value) })}
                options={REFRESH_OPTIONS}
              />
            </SettingRow>
            <SettingRow title="Live updates" description="Stream traffic and incident changes in real time.">
              <Toggle
                label="WebSocket feed"
                checked={settings.liveUpdates}
                onChange={(liveUpdates) => update({ liveUpdates })}
              />
            </SettingRow>
            <SettingRow title="Incident alerts" description="Show a notification when a new incident is reported.">
              <Toggle
                label="Notifications"
                checked={settings.notifications}
                onChange={(notifications) => update({ notifications })}
              />
            </SettingRow>
            <SettingRow title="Compact layout" description="Fit more information on each screen.">
              <Toggle
                label="Compact view"
                checked={settings.compact}
                onChange={(compact) => update({ compact })}
              />
            </SettingRow>
          </div>
        </section>

        <section className="card p-5 sm:p-6">
          <h2 className="text-sm font-bold text-ink">Account & data</h2>
          <p className="mt-1 text-xs text-muted">Manage your session and local preferences.</p>
          <div className="mt-4 flex flex-wrap gap-2">
            {isAdmin && (
              <Link to="/admin" className="tap inline-flex items-center gap-2 rounded-xl border border-line bg-surface-2 px-4 text-sm font-semibold text-ink hover:bg-surface-3">
                <ShieldCheck size={16} /> Admin console
              </Link>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                reset()
                toast('Preferences restored to defaults.', 'success')
              }}
            >
              <RotateCcw size={16} /> Reset preferences
            </Button>
            <Button variant="danger" onClick={logout}>
              <LogOut size={16} /> Sign out
            </Button>
          </div>
        </section>
      </div>

      <div className="space-y-5">
        <section className="card p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-info/12 text-info">
                <Database size={19} />
              </span>
              <div>
                <h2 className="text-sm font-bold text-ink">Data snapshot</h2>
                <p className="text-xs text-muted">What the mobile API is serving right now.</p>
              </div>
            </div>
            <Button size="sm" variant="secondary" loading={syncing} onClick={syncNow}>
              <Wifi size={15} /> Sync now
            </Button>
          </div>
          {config.error || snapshot.error ? (
            <div className="mt-4">
              <ErrorState error={config.error || snapshot.error} onRetry={() => { config.refetch(); snapshot.refetch() }} />
            </div>
          ) : config.loading || snapshot.loading ? (
            <div className="mt-4 space-y-2">
              <Skeleton className="h-12 w-full" />
              <Skeleton className="h-12 w-full" />
            </div>
          ) : (
            <div className="mt-5 grid grid-cols-2 gap-3">
              {[
                ['App version', config.data?.app_version],
                ['API version', config.data?.api_version],
                ['Routes', snapshot.data?.routes?.length],
                ['Incidents', snapshot.data?.incidents?.length],
              ].map(([label, value]) => (
                <div key={label} className="rounded-xl border border-line bg-surface-2 p-3">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-faint">{label}</p>
                  <p className="mt-1 truncate text-sm font-bold text-ink">{value ?? '—'}</p>
                </div>
              ))}
              <div className="col-span-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3 text-xs text-muted">
                <span>Server time: {config.data?.server_time ? relativeTime(config.data.server_time) : '—'}</span>
                <span>Synced: {snapshot.data?.synced_at ? relativeTime(snapshot.data.synced_at) : '—'}</span>
              </div>
            </div>
          )}
        </section>

        <section className="card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-ok/12 text-ok">
              <Activity size={19} />
            </span>
            <div>
              <h2 className="text-sm font-bold text-ink">API status</h2>
              <p className="text-xs text-muted">Service health and available capabilities.</p>
            </div>
          </div>
          {health.error ? (
            <div className="mt-4"><ErrorState error={health.error} onRetry={health.refetch} /></div>
          ) : health.loading ? (
            <Skeleton className="mt-4 h-16 w-full" />
          ) : (
            <div className="mt-5 flex flex-wrap items-center gap-2">
              <Badge tone={health.data?.status === 'ok' ? 'green' : 'rose'}>
                <span className="h-1.5 w-1.5 rounded-full bg-current" />
                {health.data?.status === 'ok' ? 'Operational' : 'Unavailable'}
              </Badge>
              {(health.data?.features || []).map((feature) => (
                <span key={feature} className="rounded-full border border-line bg-surface-2 px-2.5 py-1 text-[11px] font-semibold text-muted">
                  {feature}
                </span>
              ))}
            </div>
          )}
          <Field className="mt-5" label="API endpoint" hint="Set VITE_API_URL in your environment to point at another backend.">
            <input className="field text-xs" readOnly value={import.meta.env.VITE_API_URL || 'Same origin (proxied in dev)'} />
          </Field>
        </section>
      </div>
    </div>
  )
}
