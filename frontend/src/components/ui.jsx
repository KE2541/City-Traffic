import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Inbox,
  Loader2,
  Lock,
  RefreshCw,
  Search,
  X,
} from 'lucide-react'
import { getErrorMessage } from '../lib/api'

export function Button({
  variant = 'primary',
  size = 'md',
  className = '',
  loading = false,
  children,
  disabled,
  ...props
}) {
  const variants = {
    primary: 'bg-brand-strong text-white hover:brightness-110 shadow-lg shadow-brand-strong/20',
    secondary: 'bg-surface-2 text-ink border border-line hover:bg-surface-3',
    ghost: 'text-muted hover:bg-surface-2 hover:text-ink',
    danger: 'bg-danger/15 text-danger border border-danger/30 hover:bg-danger/25',
  }
  const sizes = { sm: 'px-3 text-xs min-h-11', md: 'px-4 text-sm min-h-11', lg: 'px-5 text-base min-h-12' }
  return (
    <button
      className={`tap inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Loader2 size={16} className="animate-spin" />}
      {children}
    </button>
  )
}

export function IconButton({ label, className = '', loading = false, children, ...props }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={`tap grid shrink-0 place-items-center rounded-xl border border-line bg-surface-2 text-muted transition hover:text-ink disabled:opacity-50 ${className}`}
      {...props}
      disabled={loading || props.disabled}
    >
      {loading ? <Loader2 size={17} className="animate-spin" /> : children}
    </button>
  )
}

const TONES = {
  green: 'bg-ok/12 text-ok ring-ok/25',
  amber: 'bg-warn/12 text-warn ring-warn/25',
  rose: 'bg-danger/12 text-danger ring-danger/25',
  blue: 'bg-info/12 text-info ring-info/25',
  slate: 'bg-surface-3 text-muted ring-line',
}

export function Badge({ tone = 'slate', className = '', children }) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 ring-inset ${TONES[tone]} ${className}`}
    >
      {children}
    </span>
  )
}

export function StatusPill({ status }) {
  const value = (status || 'UNKNOWN').toUpperCase()
  const tone = value === 'CLEAR' ? 'green' : value === 'SLOW' ? 'amber' : value === 'HEAVY' ? 'rose' : 'slate'
  return (
    <Badge tone={tone}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {value === 'UNKNOWN' ? 'No data' : value[0] + value.slice(1).toLowerCase()}
    </Badge>
  )
}

export function Field({ label, hint, error, children, className = '', ...props }) {
  return (
    <label className={`block ${className}`} {...props}>
      {label && <span className="mb-1.5 block text-xs font-semibold text-muted">{label}</span>}
      {children}
      {error ? (
        <span className="mt-1 block text-xs text-danger">{error}</span>
      ) : hint ? (
        <span className="mt-1 block text-xs text-faint">{hint}</span>
      ) : null}
    </label>
  )
}

export function SearchInput({ value, onChange, placeholder = 'Search…', className = '' }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={17} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-faint" />
      <input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={placeholder}
        className="field pl-10"
        aria-label={placeholder}
      />
    </div>
  )
}

export function Skeleton({ className = '' }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />
}

export function LoadingRows({ rows = 3, className = '' }) {
  return (
    <div className={`space-y-3 ${className}`} role="status" aria-label="Loading">
      {Array.from({ length: rows }, (_, index) => (
        <div key={index} className="card p-4">
          <Skeleton className="h-4 w-2/5" />
          <Skeleton className="mt-3 h-3 w-4/5" />
          <Skeleton className="mt-2 h-3 w-3/5" />
        </div>
      ))}
    </div>
  )
}

export function EmptyState({ title, description, action, icon: Icon = Inbox }) {
  return (
    <div className="card flex flex-col items-center px-5 py-12 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-surface-3 text-muted">
        <Icon size={22} />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1.5 max-w-sm text-sm text-muted">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  )
}

export function ErrorState({ error, onRetry }) {
  if (error?.status === 402) {
    return (
      <div className="card flex flex-col items-center px-5 py-10 text-center">
        <div className="grid h-12 w-12 place-items-center rounded-2xl bg-brand-soft text-brand">
          <Lock size={22} />
        </div>
        <h3 className="mt-4 text-sm font-semibold text-ink">Premium feature</h3>
        <p className="mt-1.5 max-w-md text-sm text-muted">Your trial has ended. Upgrade to unlock live incidents, all cities and route alerts.</p>
        <Link to="/pricing" className="mt-5 inline-flex min-h-11 items-center rounded-xl bg-brand-strong px-5 text-sm font-semibold text-white">
          Upgrade to Premium
        </Link>
      </div>
    )
  }
  return (
    <div className="card flex flex-col items-center px-5 py-10 text-center">
      <div className="grid h-12 w-12 place-items-center rounded-2xl bg-danger/12 text-danger">
        <AlertCircle size={22} />
      </div>
      <h3 className="mt-4 text-sm font-semibold text-ink">Couldn’t load this section</h3>
      <p className="mt-1.5 max-w-md text-sm text-muted">{getErrorMessage(error)}</p>
      {onRetry && (
        <Button variant="secondary" size="sm" className="mt-5" onClick={onRetry}>
          <RefreshCw size={15} /> Try again
        </Button>
      )}
    </div>
  )
}

export function SectionHeader({ title, subtitle, action }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-bold tracking-tight text-ink sm:text-lg">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-muted sm:text-sm">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Pagination({ total = 0, limit = 20, offset = 0, onChange }) {
  const from = total === 0 ? 0 : offset + 1
  const to = Math.min(offset + limit, total)
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
      <p className="text-xs text-muted">
        {total === 0 ? 'No results' : `Showing ${from}–${to} of ${total}`}
      </p>
      <div className="flex items-center gap-2">
        <IconButton
          label="Previous page"
          onClick={() => onChange(Math.max(0, offset - limit))}
          disabled={offset === 0}
        >
          <ChevronLeft size={18} />
        </IconButton>
        <IconButton
          label="Next page"
          onClick={() => onChange(offset + limit)}
          disabled={to >= total}
        >
          <ChevronRight size={18} />
        </IconButton>
      </div>
    </div>
  )
}

export function Modal({ open, onClose, title, description, children, size = 'md' }) {
  useEffect(() => {
    if (!open) return undefined
    const onKey = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previous
    }
  }, [open, onClose])

  if (!open) return null
  const width = size === 'lg' ? 'sm:max-w-2xl' : 'sm:max-w-md'

  return createPortal(
    <div className="fixed inset-0 z-[90] flex items-end justify-center sm:items-center sm:p-4">
      <div
        className="absolute inset-0 bg-black/65 backdrop-blur-sm"
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative max-h-[90dvh] w-full overflow-y-auto rounded-t-3xl border border-line bg-surface p-5 shadow-2xl sm:rounded-2xl sm:p-6 ${width}`}
      >
        <div className="mb-5 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <h2 className="text-lg font-bold text-ink">{title}</h2>
            {description && <p className="mt-1 text-sm text-muted">{description}</p>}
          </div>
          <IconButton label="Close dialog" onClick={onClose} className="border-transparent bg-transparent">
            <X size={18} />
          </IconButton>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}

export function Toggle({ checked, onChange, label, description }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="tap flex w-full items-center justify-between gap-4 text-left"
    >
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{label}</span>
        {description && <span className="mt-0.5 block text-xs text-muted">{description}</span>}
      </span>
      <span
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? 'bg-brand-strong' : 'bg-surface-3'}`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? 'left-6' : 'left-1'}`}
        />
      </span>
    </button>
  )
}

export function Segmented({ options, value, onChange, label, className = '' }) {
  return (
    <div className={`flex flex-wrap gap-1 rounded-xl border border-line bg-surface-2 p-1 ${className}`} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          onClick={() => onChange(option.value)}
          className={`tap flex-1 rounded-lg px-3 text-xs font-semibold transition sm:text-sm ${
            value === option.value ? 'bg-brand-strong text-white shadow' : 'text-muted hover:text-ink'
          }`}
          aria-pressed={value === option.value}
        >
          {option.label}
        </button>
      ))}
    </div>
  )
}
