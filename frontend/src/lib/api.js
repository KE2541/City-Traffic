import axios from 'axios'

const ACCESS_KEY = 'ct.access_token'
const REFRESH_KEY = 'ct.refresh_token'

export function getAccessToken() {
  try {
    return localStorage.getItem(ACCESS_KEY)
  } catch {
    return null
  }
}

export function getRefreshToken() {
  try {
    return localStorage.getItem(REFRESH_KEY)
  } catch {
    return null
  }
}

export function setTokens(data = {}) {
  try {
    if (data.access_token) localStorage.setItem(ACCESS_KEY, data.access_token)
    else localStorage.removeItem(ACCESS_KEY)
    if (data.refresh_token) localStorage.setItem(REFRESH_KEY, data.refresh_token)
    else localStorage.removeItem(REFRESH_KEY)
  } catch {
    // Storage can be unavailable in private browsing; session still works in memory.
  }
}

export function clearTokens() {
  try {
    localStorage.removeItem(ACCESS_KEY)
    localStorage.removeItem(REFRESH_KEY)
  } catch {
    // ignore
  }
}

export const authEvents = {
  signout: 'ct:signout',
  signin: 'ct:signin',
}

export class ApiError extends Error {
  constructor(message, status, payload) {
    super(message)
    this.name = 'ApiError'
    this.status = status
    this.payload = payload
  }
}

export function getErrorMessage(error) {
  if (error instanceof ApiError) return error.message
  if (error?.response?.data?.detail) {
    const detail = error.response.data.detail
    return typeof detail === 'string' ? detail : 'Invalid request. Please check your input.'
  }
  if (error?.code === 'ECONNABORTED') return 'The server took too long to respond. Please try again.'
  if (error?.message === 'Network Error') return 'Network unavailable. Check your connection and try again.'
  return error?.message || 'Something went wrong. Please try again.'
}

const api = axios.create({
  baseURL: (import.meta.env.VITE_API_URL || '').replace(/\/+$/, ''),
  timeout: 20000,
  headers: { Accept: 'application/json' },
})

api.interceptors.request.use((config) => {
  if (!config._skipAuth) {
    const token = getAccessToken()
    if (token) config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

api.interceptors.response.use(
  (response) => {
    const body = response.data
    if (body && typeof body === 'object' && 'success' in body && 'data' in body) {
      if (!body.success) {
        throw new ApiError(
          body.message || body.detail || 'Request failed',
          response.status,
          body,
        )
      }
      response.data = body.data
      response.message = body.message
    }
    return response
  },
  async (error) => {
    const original = error.config
    const body = error.response?.data
    const status = error.response?.status
    const message =
      body?.message || body?.detail || (typeof body === 'string' ? body : null) || error.message

    const normalized = new ApiError(message, status, body)

    if (!original || original._skipRefresh) throw normalized

    const retryable =
      status === 401 &&
      !original._retry &&
      !PUBLIC_AUTH_PATHS.some((path) => (original.url || '').startsWith(path))

    if (retryable) {
      original._retry = true
      try {
        const session = await refreshSession()
        if (session?.access_token) {
          original.headers.Authorization = `Bearer ${session.access_token}`
        }
        return api(original)
      } catch {
        signOutLocally()
        throw normalized
      }
    }

    if (status === 401 && getAccessToken()) signOutLocally()
    throw normalized
  },
)

const PUBLIC_AUTH_PATHS = [
  '/auth/login',
  '/auth/signup',
  '/auth/refresh',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/auth/logout',
]

let refreshPromise = null

export function refreshSession() {
  if (refreshPromise) return refreshPromise

  const token = getRefreshToken()
  refreshPromise = api
    .post(
      '/auth/refresh',
      token ? { refresh_token: token } : {},
      { _skipAuth: true, _skipRefresh: true },
    )
    .then(({ data }) => {
      setTokens(data)
      window.dispatchEvent(new CustomEvent(authEvents.signin, { detail: data }))
      return data
    })
    .finally(() => {
      refreshPromise = null
    })

  return refreshPromise
}

export function signOutLocally() {
  clearTokens()
  window.dispatchEvent(new CustomEvent(authEvents.signout))
}

export async function logoutRequest() {
  try {
    await api.post('/auth/logout', {}, { _skipRefresh: true })
  } catch {
    // Always clear local state, even when the network is unavailable.
  }
  signOutLocally()
}

export default api
