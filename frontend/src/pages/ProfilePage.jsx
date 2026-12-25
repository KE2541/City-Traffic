import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AtSign, CalendarDays, CircleUserRound, KeyRound, LogOut, ShieldCheck } from 'lucide-react'
import api, { getErrorMessage } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useToast } from '../lib/toast-context'
import { dateLabel } from '../lib/format'
import { Button, ErrorState, Field, LoadingRows, Modal } from '../components/ui'

export function ProfilePage() {
  const { user, status, logout, refreshUser } = useAuth()
  const { toast } = useToast()
  const [confirmLogout, setConfirmLogout] = useState(false)
  const [form, setForm] = useState({ current_password: '', new_password: '', confirm_password: '' })
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function changePassword(event) {
    event.preventDefault()
    setError('')
    if (form.new_password !== form.confirm_password) {
      setError('New passwords do not match.')
      return
    }
    setSaving(true)
    try {
      await api.post('/auth/change-password', form)
      setForm({ current_password: '', new_password: '', confirm_password: '' })
      toast('Password changed successfully.', 'success')
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setSaving(false)
    }
  }

  if (status === 'loading') return <LoadingRows rows={2} />
  if (!user) return <ErrorState error={new Error('Your profile could not be loaded.')} onRetry={refreshUser} />

  const initials = user.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')

  return (
    <div className="grid gap-5 lg:grid-cols-3">
      <div className="space-y-5 lg:col-span-1">
        <div className="card overflow-hidden">
          <div className="h-20 bg-gradient-to-r from-brand-strong/50 via-brand-strong/20 to-transparent" />
          <div className="px-5 pb-5">
            <div className="-mt-9 grid h-18 w-18 place-items-center rounded-2xl border-4 border-surface bg-brand-soft text-lg font-extrabold text-brand">
              {initials}
            </div>
            <h2 className="mt-3 text-lg font-bold text-ink">{user.full_name}</h2>
            <p className="mt-0.5 flex items-center gap-1.5 break-all text-sm text-muted">
              <AtSign size={14} className="shrink-0" /> {user.email}
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-ok/12 px-2.5 py-1 text-[11px] font-semibold text-ok">
                <span className="h-1.5 w-1.5 rounded-full bg-current" /> Active account
              </span>
              {user.is_admin && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">
                  <ShieldCheck size={12} /> Administrator
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-bold text-ink">Account details</h3>
          <dl className="mt-4 space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-muted"><CircleUserRound size={15} /> User ID</dt>
              <dd className="font-semibold text-ink">#{user.id}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-muted"><CalendarDays size={15} /> Joined</dt>
              <dd className="font-semibold text-ink">{dateLabel(user.created_at)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="flex items-center gap-2 text-muted"><ShieldCheck size={15} /> Role</dt>
              <dd className="font-semibold text-ink">{user.is_admin ? 'Admin' : 'Member'}</dd>
            </div>
          </dl>
          <Link
            to="/settings"
            className="mt-5 flex min-h-11 items-center justify-center rounded-xl border border-line bg-surface-2 text-sm font-semibold text-ink hover:bg-surface-3"
          >
            Manage settings
          </Link>
        </div>
      </div>

      <div className="space-y-5 lg:col-span-2">
        <form onSubmit={changePassword} className="card p-5 sm:p-6">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-soft text-brand">
              <KeyRound size={19} />
            </span>
            <div>
              <h3 className="text-sm font-bold text-ink">Change password</h3>
              <p className="text-xs text-muted">Use at least 8 characters for your new password.</p>
            </div>
          </div>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Current password" className="sm:col-span-2">
              <input
                type="password"
                className="field"
                autoComplete="current-password"
                required
                value={form.current_password}
                onChange={(event) => setForm({ ...form, current_password: event.target.value })}
              />
            </Field>
            <Field label="New password">
              <input
                type="password"
                className="field"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={form.new_password}
                onChange={(event) => setForm({ ...form, new_password: event.target.value })}
              />
            </Field>
            <Field label="Confirm new password">
              <input
                type="password"
                className="field"
                autoComplete="new-password"
                required
                minLength={8}
                maxLength={72}
                value={form.confirm_password}
                onChange={(event) => setForm({ ...form, confirm_password: event.target.value })}
              />
            </Field>
          </div>
          {error && <p role="alert" className="mt-4 rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <div className="mt-5 flex justify-end">
            <Button type="submit" loading={saving}>Update password</Button>
          </div>
        </form>

        <div className="card p-5 sm:p-6">
          <h3 className="text-sm font-bold text-ink">Session</h3>
          <p className="mt-1 text-xs text-muted">
            Your session uses a short-lived access token with automatic refresh.
          </p>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-xl border border-line bg-surface-2 p-4">
              <p className="text-xs font-semibold text-muted">Access token</p>
              <p className="mt-1 text-sm font-bold text-ok">Active</p>
            </div>
            <div className="rounded-xl border border-line bg-surface-2 p-4">
              <p className="text-xs font-semibold text-muted">Auto refresh</p>
              <p className="mt-1 text-sm font-bold text-ok">Enabled</p>
            </div>
          </div>
          <Button variant="danger" className="mt-5" onClick={() => setConfirmLogout(true)}>
            <LogOut size={16} /> Sign out
          </Button>
        </div>
      </div>

      <Modal open={confirmLogout} onClose={() => setConfirmLogout(false)} title="Sign out?">
        <p className="text-sm text-muted">You’ll need to sign in again to see live traffic.</p>
        <div className="mt-6 flex justify-end gap-2">
          <Button variant="ghost" onClick={() => setConfirmLogout(false)}>Cancel</Button>
          <Button variant="danger" onClick={logout}>Sign out</Button>
        </div>
      </Modal>
    </div>
  )
}
