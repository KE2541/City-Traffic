import { useCallback, useEffect, useRef, useState } from 'react'

export function useDebounced(value, delay = 300) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return debounced
}

export function useResource(fetcher, deps = [], options = {}) {
  const { enabled = true } = options
  const [result, setResult] = useState({ data: null, error: null })
  const [nonce, setNonce] = useState(0)
  const [loadedKey, setLoadedKey] = useState(null)
  const fetcherRef = useRef(fetcher)
  const depsKey = JSON.stringify(deps)
  const key = `${depsKey}|${enabled}|${nonce}`
  const loading = enabled && loadedKey !== key

  useEffect(() => {
    fetcherRef.current = fetcher
  }, [fetcher])

  useEffect(() => {
    if (!enabled) return undefined

    let active = true
    Promise.resolve()
      .then(() => {
        setResult({ data: null, error: null })
        return fetcherRef.current()
      })
      .then((data) => {
        if (!active) return
        setResult({ data, error: null })
        setLoadedKey(key)
      })
      .catch((error) => {
        if (!active) return
        setResult({ data: null, error })
        setLoadedKey(key)
      })

    return () => {
      active = false
    }
  }, [depsKey, enabled, nonce, key])

  const refetch = useCallback(() => setNonce((value) => value + 1), [])

  const setData = useCallback((updater) => {
    setResult((current) => ({
      ...current,
      data: typeof updater === 'function' ? updater(current.data) : updater,
    }))
  }, [])

  return { data: result.data, error: result.error, loading, refetch, setData }
}
