import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import api, {
  authEvents,
  clearTokens,
  getAccessToken,
  getRefreshToken,
  logoutRequest,
  refreshSession,
  setTokens,
} from './api'

const AuthContext = createContext(null)

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null)
  const [status, setStatus] = useState('loading')

  useEffect(() => {
    let active = true

    async function bootstrap() {
      if (!getAccessToken() && !getRefreshToken()) {
        setStatus('guest')
        return
      }
      try {
        if (!getAccessToken()) await refreshSession()
        const { data } = await api.get('/auth/me')
        if (!active) return
        setUser(data)
        setStatus('authenticated')
      } catch {
        if (!active) return
        clearTokens()
        setUser(null)
        setStatus('guest')
      }
    }

    bootstrap()

    const onSignout = () => {
      setUser(null)
      setStatus('guest')
    }
    const onSignin = (event) => {
      const nextUser = event.detail?.user
      if (nextUser) {
        setUser(nextUser)
        setStatus('authenticated')
      }
    }
    window.addEventListener(authEvents.signout, onSignout)
    window.addEventListener(authEvents.signin, onSignin)
    return () => {
      active = false
      window.removeEventListener(authEvents.signout, onSignout)
      window.removeEventListener(authEvents.signin, onSignin)
    }
  }, [])

  const login = useCallback(async (credentials) => {
    const { data } = await api.post('/auth/login', credentials, { _skipRefresh: true })
    setTokens(data)
    setUser(data.user)
    setStatus('authenticated')
    return data.user
  }, [])

  const register = useCallback(async (details) => {
    const { data } = await api.post('/auth/signup', details, { _skipRefresh: true })
    setTokens(data)
    setUser(data.user)
    setStatus('authenticated')
    return data.user
  }, [])

  const logout = useCallback(async () => {
    await logoutRequest()
  }, [])

  const refreshUser = useCallback(async () => {
    const { data } = await api.get('/auth/me')
    setUser(data)
    return data
  }, [])

  const value = useMemo(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated',
      isAdmin: Boolean(user?.is_admin),
      login,
      register,
      logout,
      refreshUser,
      setUser,
    }),
    [user, status, login, register, logout, refreshUser],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (!context) throw new Error('useAuth must be used inside AuthProvider')
  return context
}

export function RequireAuth({ children }) {
  const { status } = useAuth()
  const location = useLocation()

  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-2 border-line border-t-brand" />
          <span className="text-sm text-muted">Loading your traffic feed…</span>
        </div>
      </div>
    )
  }
  if (status !== 'authenticated') {
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />
  }
  return children
}

export function GuestRoute({ children }) {
  const { status } = useAuth()
  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-canvas">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-line border-t-brand" />
      </div>
    )
  }
  if (status === 'authenticated') return <Navigate to="/dashboard" replace />
  return children
}
