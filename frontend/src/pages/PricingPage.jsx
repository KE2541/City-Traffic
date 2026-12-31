import { useEffect, useState } from 'react'
import { Check, Crown, Lock } from 'lucide-react'
import api, { getErrorMessage } from '../lib/api'
import { ErrorState, LoadingRows } from '../components/ui'

const PLANS = {
  KE: { currency: 'KES', monthly: 100, yearly: 1200, methods: ['M-Pesa'] },
  INTL: { currency: 'USD', monthly: 1, yearly: 12, methods: ['PayPal'] },
}
const FEATURES = ['Live traffic updates', 'All cities', 'Incident details', 'Route alerts', 'Live websocket feed']

export function PricingPage() {
  const [sub, setSub] = useState(null)
  const [error, setError] = useState(null)
  const [country, setCountry] = useState('KE')
  const [plan, setPlan] = useState('monthly')
  const [code, setCode] = useState('')
  const [copied, setCopied] = useState('')
  const [paying, setPaying] = useState(false)
  const [payMessage, setPayMessage] = useState('')

  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const subId = localStorage.getItem('paypal_sub_id')
    if (params.get('paypal')) setCountry('INTL')
    if (params.get('paypal') === 'success') {
      setPaying(true); setPayMessage('Confirming PayPal payment…')
      ;(async () => {
        const sid = subId || (await api.get('/api/subscription/paypal/latest').catch(() => ({data:{}}))).data.subscription_id
        if (!sid) { setPayMessage('No PayPal checkout found for this account. Start checkout again.'); setPaying(false); return }
        for (let i = 0; i < 20; i++) {
          try {
            const { data: st } = await api.get(`/api/subscription/paypal/status/${sid}`)
            if (st.payment_status === 'success') {
              setSub(st.subscription); setPayMessage('Payment received. Premium active.')
              localStorage.removeItem('paypal_sub_id'); break
            }
            if (st.payment_status === 'failed') { setPayMessage('PayPal payment failed. Try again.'); break }
          } catch { /* keep polling */ }
          if (i === 19) setPayMessage('Still confirming. Refresh this page in a minute.')
          await new Promise((r) => setTimeout(r, 3000))
        }
        setPaying(false)
        window.history.replaceState({}, '', window.location.pathname)
      })()
    } else if (params.get('paypal') === 'cancel') {
      setPayMessage('PayPal checkout cancelled.')
      window.history.replaceState({}, '', window.location.pathname)
    }
    api.get('/api/subscription/me')
      .then(({ data }) => { setSub(data); if (data.currency === 'USD') setCountry('INTL') })
      .catch(setError)
  }, [])

  async function copyText(label, value) {
    try { await navigator.clipboard.writeText(value); setCopied(label) }
    catch { setCopied('') }
    setTimeout(() => setCopied(''), 2000)
  }

  async function submitManual() {
    setPaying(true); setPayMessage('')
    try {
      const { data } = await api.post('/api/subscription/mpesa/manual', { code: code.trim().toUpperCase(), plan })
      setPayMessage(data.message || 'Payment submitted. We will verify it and activate Premium.')
      setCode('')
    } catch (e) {
      setPayMessage(getErrorMessage(e))
    } finally { setPaying(false) }
  }

  async function payPaypal() {
    setPaying(true); setPayMessage('')
    try {
      const { data } = await api.post('/api/subscription/paypal/subscribe', { plan }, { timeout: 60000 })
      localStorage.setItem('paypal_sub_id', data.subscription_id)
      window.location.href = data.approval_url
    } catch (e) { setPayMessage(getErrorMessage(e)); setPaying(false) }
  }

  if (error) return <ErrorState error={new Error(getErrorMessage(error))} onRetry={() => window.location.reload()} />
  if (!sub) return <LoadingRows rows={3} />

  const price = PLANS[country][plan]
  const statusText = sub.is_admin ? 'Administrator: premium included'
    : sub.status === 'trialing' ? `Free trial: ${sub.days_left} day${sub.days_left === 1 ? '' : 's'} left`
    : sub.is_entitled ? `Premium active: ${sub.days_left} days left`
    : 'Free plan: premium locked'

  return (
    <div className="mx-auto grid max-w-3xl gap-5">
      <div className="card p-5">
        <div className="flex items-center gap-2">
          <Crown size={18} className="text-brand" />
          <h2 className="text-lg font-bold text-ink">Premium</h2>
          <span className="ml-auto rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand">{statusText}</span>
        </div>
        <p className="mt-2 text-sm text-muted">Free: dashboard and traffic status for 1 city. Premium unlocks everything below.</p>
        <ul className="mt-4 space-y-2 text-sm text-ink">
          {FEATURES.map((f) => (
            <li key={f} className="flex items-center gap-2">
              {sub.is_entitled ? <Check size={15} className="text-ok" /> : <Lock size={15} className="text-muted" />} {f}
            </li>
          ))}
        </ul>
      </div>

      <div className="card p-5">
        <div className="flex flex-wrap gap-2">
          {[['KE', 'Kenya'], ['INTL', 'International']].map(([v, label]) => (
            <button key={v} onClick={() => setCountry(v)} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${country === v ? 'bg-brand-strong text-white' : 'bg-brand-soft text-brand'}`}>{label}</button>
          ))}
          {[['monthly', 'Monthly'], ['yearly', 'Yearly']].map(([v, label]) => (
            <button key={v} onClick={() => setPlan(v)} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${plan === v ? 'bg-brand-strong text-white' : 'bg-brand-soft text-brand'}`}>{label}</button>
          ))}
        </div>
        <p className="mt-5 text-3xl font-extrabold text-ink">
          {PLANS[country].currency} {price.toLocaleString()}
          <span className="text-sm font-semibold text-muted"> / {plan === 'monthly' ? 'month' : 'year'}</span>
        </p>
          {country === 'KE' ? (
            <div className="mt-5 grid gap-3">
              <div className="rounded-xl bg-brand-soft p-4 text-sm text-ink">
                <p className="font-semibold">Pay with M-PESA</p>
                <ol className="mt-2 list-decimal space-y-1 pl-5 text-muted">
                  <li>Open M-PESA, select <b>Lipa na M-PESA</b>, then <b>Pay Bill</b></li>
                  <li>Business Number: <b>222111</b></li>
                  <li>Account Number: <b>058000030621</b></li>
                  <li>Amount: <b>KES {price.toLocaleString()}</b></li>
                  <li>Enter your M-PESA PIN in M-PESA and confirm</li>
                </ol>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" onClick={() => copyText('paybill', '222111')} className="min-h-11 rounded-xl bg-surface px-4 text-xs font-semibold text-brand">{copied === 'paybill' ? 'Copied' : 'Copy 222111'}</button>
                  <button type="button" onClick={() => copyText('account', '058000030621')} className="min-h-11 rounded-xl bg-surface px-4 text-xs font-semibold text-brand">{copied === 'account' ? 'Copied' : 'Copy account number'}</button>
                  <button type="button" onClick={() => copyText('amount', String(price))} className="min-h-11 rounded-xl bg-surface px-4 text-xs font-semibold text-brand">{copied === 'amount' ? 'Copied' : 'Copy amount'}</button>
                </div>
              </div>
              <input className="field uppercase" autoComplete="off" maxLength={10} placeholder="M-PESA confirmation code e.g. QK12ABC345"
                value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
              <button onClick={submitManual} disabled={paying || code.trim().length !== 10}
                className="min-h-11 rounded-xl bg-brand-strong px-5 text-sm font-semibold text-white disabled:opacity-50">
                {paying ? 'Submitting...' : 'Submit for verification'}
              </button>
              <p className="text-xs text-muted">Do not enter your M-PESA PIN here. We will never ask for it. Premium activates after we verify your payment.</p>
              {payMessage && <p className="text-sm text-muted">{payMessage}</p>}
            </div>
        ) : (
          <div className="mt-5 grid gap-2">
            <button onClick={payPaypal} disabled={paying}
              className="min-h-11 rounded-xl bg-brand-strong px-5 text-sm font-semibold text-white disabled:opacity-50">
              {paying ? 'Redirecting to PayPal…' : `Pay USD ${price.toLocaleString()} with PayPal`}
            </button>
            {payMessage && <p className="text-sm text-muted">{payMessage}</p>}
          </div>
        )}
        <p className="mt-3 text-xs text-muted">7-day free trial, no payment upfront. 3-day grace period after expiry.</p>
      </div>
    </div>
  )
}
