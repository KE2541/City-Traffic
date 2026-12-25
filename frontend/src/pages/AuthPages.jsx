import { useEffect, useState } from 'react'
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  LockKeyhole,
  Mail,
  ShieldCheck,
  TrafficCone,
  UserRound,
} from 'lucide-react'
import api, { getErrorMessage } from '../lib/api'
import { useAuth } from '../lib/auth-context'
import { useToast } from '../lib/toast-context'
import { Button, Field } from '../components/ui'

const INTRO_KEY = 'ct.introSeen'

function AuthBrand() {
  return (
    <div className="flex items-center gap-3">
      <span className="grid h-11 w-11 place-items-center rounded-2xl bg-brand-strong shadow-lg shadow-brand-strong/30">
        <TrafficCone size={22} className="text-white" />
      </span>
      <div>
        <p className="text-base font-extrabold tracking-tight text-ink">City Traffic</p>
        <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-faint">Live updates</p>
      </div>
    </div>
  )
}

function AuthShell({ title, subtitle, children, footer }) {
  return (
    <div className="relative flex min-h-dvh overflow-hidden bg-canvas">
      <div className="grid-fade pointer-events-none absolute inset-0 opacity-40" />
      <div className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full bg-brand-strong/20 blur-3xl" />
      <div className="relative mx-auto flex w-full max-w-6xl flex-col lg:flex-row">
        <div className="hidden flex-1 flex-col justify-between p-12 lg:flex">
          <AuthBrand />
          <div className="max-w-md">
            <ShieldCheck size={30} className="text-brand" />
            <h2 className="mt-5 text-4xl font-extrabold leading-tight tracking-tight text-ink">
              Know the road before you leave.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-muted">
              Live conditions, route delays, and community incident reports — in one fast,
              real-time dashboard for cities around the world.
            </p>
            <div className="mt-8 flex flex-wrap gap-2">
              {['Real-time feed', 'City search', 'Incident alerts'].map((item) => (
                <span key={item} className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-muted">
                  {item}
                </span>
              ))}
            </div>
          </div>
          <p className="text-xs text-faint">© {new Date().getFullYear()} City Traffic Updates</p>
        </div>

        <div className="flex flex-1 items-center justify-center px-4 py-8 sm:px-8 lg:max-w-lg lg:py-12">
          <div className="w-full max-w-md">
            <div className="mb-8 lg:hidden">
              <AuthBrand />
            </div>
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{title}</h1>
            <p className="mt-2 text-sm leading-relaxed text-muted">{subtitle}</p>
            <div className="mt-7">{children}</div>
            {footer && <div className="mt-6 text-center text-sm text-muted">{footer}</div>}
          </div>
        </div>
      </div>
    </div>
  )
}

function PasswordInput({ value, onChange, placeholder = 'Password', ...props }) {
  const [visible, setVisible] = useState(false)
  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className="field pr-12"
        {...props}
      />
      <button
        type="button"
        onClick={() => setVisible((current) => !current)}
        className="tap absolute right-1 top-1 grid w-11 place-items-center rounded-lg text-muted hover:text-ink"
        aria-label={visible ? 'Hide password' : 'Show password'}
      >
        {visible ? <EyeOff size={17} /> : <Eye size={17} />}
      </button>
    </div>
  )
}

export function SplashPage() {
  const navigate = useNavigate()
  const { isAuthenticated, status } = useAuth()

  useEffect(() => {
    if (status !== 'loading' && isAuthenticated) {
      navigate('/dashboard', { replace: true })
      return undefined
    }
    const timer = window.setTimeout(() => {
      try {
        sessionStorage.setItem(INTRO_KEY, '1')
      } catch {
        // ignore
      }
      navigate('/login', { replace: true })
    }, 3200)
    return () => window.clearTimeout(timer)
  }, [isAuthenticated, status, navigate])

  const proceed = (path) => {
    try {
      sessionStorage.setItem(INTRO_KEY, '1')
    } catch {
      // ignore
    }
    navigate(path, { replace: true })
  }

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-canvas px-6 text-center">
      <div className="grid-fade pointer-events-none absolute inset-0 opacity-50" />
      <div className="pointer-events-none absolute h-80 w-80 rounded-full bg-brand-strong/20 blur-[100px]" />
      <div className="relative flex flex-col items-center">
        <div className="flex flex-col items-center gap-2 rounded-3xl border border-line bg-surface/80 p-5 shadow-2xl backdrop-blur">
          {['bg-danger', 'bg-warn', 'bg-ok'].map((color, index) => (
            <span
              key={color}
              className={`h-5 w-5 rounded-full ${color} ${index === 1 ? 'animate-pulse' : ''}`}
              style={{ animationDelay: `${index * 0.2}s` }}
            />
          ))}
        </div>
        <h1 className="mt-9 text-3xl font-extrabold tracking-tight text-ink sm:text-5xl">
          City Traffic
        </h1>
        <p className="mt-3 max-w-sm text-sm leading-relaxed text-muted sm:text-base">
          Live traffic updates and incident reports from cities around the world.
        </p>
        <div className="mt-8 flex w-full max-w-xs flex-col gap-2">
          <Button size="lg" onClick={() => proceed('/login')}>
            Sign in <ArrowRight size={17} />
          </Button>
          <Button size="lg" variant="secondary" onClick={() => proceed('/register')}>
            Create an account
          </Button>
        </div>
        <div className="mt-8 h-1 w-40 overflow-hidden rounded-full bg-surface-3">
          <div className="h-full origin-left animate-[progress_3.2s_linear_forwards] rounded-full bg-brand" />
        </div>
      </div>
      <style>{'@keyframes progress { from { transform: scaleX(0) } to { transform: scaleX(1) } }'}</style>
    </div>
  )
}

export function LoginPage() {
  const { login } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const location = useLocationSafe()
  const [form, setForm] = useState({ email: '', password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      await login(form)
      toast('Welcome back.', 'success')
      navigate(location.from || '/dashboard', { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to see live conditions on your routes."
      footer={
        <>
          New here?{' '}
          <Link to="/register" className="font-semibold text-brand hover:underline">
            Create an account
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email address">
          <div className="relative">
            <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="email"
              autoComplete="email"
              required
              className="field pl-10"
              placeholder="you@example.com"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
        </Field>
        <Field label="Password">
          <PasswordInput
            autoComplete="current-password"
            required
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </Field>
        <div className="flex justify-end">
          <Link to="/forgot-password" className="text-xs font-semibold text-brand hover:underline">
            Forgot password?
          </Link>
        </div>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Sign in <ArrowRight size={17} />
        </Button>
      </form>
    </AuthShell>
  )
}

function useLocationSafe() {
  const location = useLocation()
  const [params] = useSearchParams()
  const from = params.get('next') || location.state?.from
  return { from: typeof from === 'string' && from.startsWith('/') ? from : '/dashboard' }
}

export function RegisterPage() {
  const { register } = useAuth()
  const { toast } = useToast()
  const navigate = useNavigate()
  const [form, setForm] = useState({ full_name: '', email: '', password: '', confirm_password: '' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (form.password !== form.confirm_password) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await register(form)
      toast('Account created. You’re all set.', 'success')
      navigate('/dashboard', { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Create your account"
      subtitle="Join in under a minute. No credit card, no fuss."
      footer={
        <>
          Already have an account?{' '}
          <Link to="/login" className="font-semibold text-brand hover:underline">
            Sign in
          </Link>
        </>
      }
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name">
          <div className="relative">
            <UserRound size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              className="field pl-10"
              autoComplete="name"
              required
              minLength={2}
              maxLength={120}
              placeholder="Alex Morgan"
              value={form.full_name}
              onChange={(event) => setForm({ ...form, full_name: event.target.value })}
            />
          </div>
        </Field>
        <Field label="Email address">
          <div className="relative">
            <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
            <input
              type="email"
              className="field pl-10"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={form.email}
              onChange={(event) => setForm({ ...form, email: event.target.value })}
            />
          </div>
        </Field>
        <Field label="Password" hint="At least 8 characters">
          <PasswordInput
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            value={form.password}
            onChange={(event) => setForm({ ...form, password: event.target.value })}
          />
        </Field>
        <Field label="Confirm password">
          <PasswordInput
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            placeholder="Repeat your password"
            value={form.confirm_password}
            onChange={(event) => setForm({ ...form, confirm_password: event.target.value })}
          />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Create account <ArrowRight size={17} />
        </Button>
      </form>
    </AuthShell>
  )
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    setLoading(true)
    setError('')
    try {
      const response = await api.post('/auth/forgot-password', { email })
      setResult(response.data || { message: response.message })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Reset your password"
      subtitle="We’ll generate a reset link for your account."
      footer={<Link to="/login" className="font-semibold text-brand hover:underline">Back to sign in</Link>}
    >
      {result ? (
        <div className="rounded-2xl border border-ok/25 bg-ok/10 p-5">
          <CheckCircle2 size={24} className="text-ok" />
          <p className="mt-3 text-sm text-ink">
            {result.message || 'If an account exists for that email, a reset link has been generated.'}
          </p>
          {result.reset_link && (
            <a
              href={result.reset_link}
              className="mt-3 inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-brand hover:underline"
            >
              Open reset link <ArrowRight size={15} />
            </a>
          )}
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4">
          <Field label="Email address">
            <div className="relative">
              <Mail size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
              <input
                type="email"
                required
                className="field pl-10"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="you@example.com"
              />
            </div>
          </Field>
          {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          <Button type="submit" size="lg" className="w-full" loading={loading}>
            Send reset link
          </Button>
        </form>
      )}
    </AuthShell>
  )
}

export function ResetPasswordPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { toast } = useToast()
  const [form, setForm] = useState({
    token: params.get('token') || '',
    new_password: '',
    confirm_password: '',
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function submit(event) {
    event.preventDefault()
    if (form.new_password !== form.confirm_password) {
      setError('Passwords do not match.')
      return
    }
    setLoading(true)
    setError('')
    try {
      await api.post('/auth/reset-password', form)
      toast('Password updated. Sign in with your new password.', 'success')
      navigate('/login', { replace: true })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthShell
      title="Choose a new password"
      subtitle="Use at least 8 characters you haven’t used before."
      footer={<Link to="/login" className="font-semibold text-brand hover:underline">Back to sign in</Link>}
    >
      <form onSubmit={submit} className="space-y-4">
        <Field label="Reset token">
          <input
            className="field"
            required
            minLength={20}
            value={form.token}
            onChange={(event) => setForm({ ...form, token: event.target.value })}
            placeholder="Paste the token from your reset link"
          />
        </Field>
        <Field label="New password">
          <PasswordInput
            required
            minLength={8}
            autoComplete="new-password"
            value={form.new_password}
            onChange={(event) => setForm({ ...form, new_password: event.target.value })}
          />
        </Field>
        <Field label="Confirm password">
          <PasswordInput
            required
            minLength={8}
            autoComplete="new-password"
            value={form.confirm_password}
            onChange={(event) => setForm({ ...form, confirm_password: event.target.value })}
          />
        </Field>
        {error && <p role="alert" className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          <LockKeyhole size={17} /> Update password
        </Button>
      </form>
    </AuthShell>
  )
}

export function RootRedirect() {
  let seen = true
  try {
    seen = sessionStorage.getItem(INTRO_KEY) === '1'
  } catch {
    // Keep the default when storage is unavailable.
  }
  return <Navigate to={seen ? '/login' : '/welcome'} replace />
}
