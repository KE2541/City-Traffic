import { useCallback, useEffect, useRef, useState } from 'react'
import { getAccessToken } from '../lib/api'

function socketUrl(city) {
  const configured = import.meta.env.VITE_WS_URL || import.meta.env.VITE_API_URL || ''
  const origin = configured
    ? configured.replace(/\/+$/, '').replace(/^http/, 'ws')
    : `${window.location.protocol === 'https:' ? 'wss' : 'ws'}://${window.location.host}`
  const params = new URLSearchParams()
  const token = getAccessToken()
  if (token) params.set('token', token)
  if (city) params.set('city', city)
  return `${origin}/ws/traffic?${params.toString()}`
}

export function useTrafficSocket({ city = '', onEvent, enabled = true } = {}) {
  const [connectionState, setConnectionState] = useState('connecting')
  const status = enabled ? connectionState : 'offline'
  const socketRef = useRef(null)
  const timerRef = useRef(null)
  const pingRef = useRef(null)
  const attemptsRef = useRef(0)
  const stoppedRef = useRef(false)
  const onEventRef = useRef(onEvent)
  const cityRef = useRef(city)

  useEffect(() => {
    onEventRef.current = onEvent
  }, [onEvent])

  useEffect(() => {
    cityRef.current = city
  }, [city])

  const connect = useCallback(function connect() {
    if (stoppedRef.current || !getAccessToken()) {
      setConnectionState('offline')
      return
    }

    setConnectionState((current) => (current === 'live' ? current : 'connecting'))
    let socket
    try {
      socket = new WebSocket(socketUrl(cityRef.current))
    } catch {
      setConnectionState('offline')
      return
    }
    socketRef.current = socket

    socket.onopen = () => {
      attemptsRef.current = 0
      setConnectionState('live')
      pingRef.current = window.setInterval(() => {
        if (socket.readyState === WebSocket.OPEN) socket.send('ping')
      }, 25000)
    }

    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data)
        onEventRef.current?.(message)
      } catch {
        // Ignore malformed frames.
      }
    }

    socket.onclose = (event) => {
      window.clearInterval(pingRef.current)
      if (socketRef.current === socket) socketRef.current = null
      if (stoppedRef.current || event.code === 1008) {
        setConnectionState('offline')
        return
      }
      setConnectionState('offline')
      const delay = Math.min(30000, 1000 * 2 ** attemptsRef.current++)
      timerRef.current = window.setTimeout(connect, delay)
    }

    socket.onerror = () => socket.close()
  }, [])

  useEffect(() => {
    stoppedRef.current = !enabled
    if (!enabled) {
      window.clearTimeout(timerRef.current)
      window.clearInterval(pingRef.current)
      socketRef.current?.close()
      socketRef.current = null
      return undefined
    }
    attemptsRef.current = 0
    connect()
    const onSignedIn = () => {
      window.clearTimeout(timerRef.current)
      socketRef.current?.close()
      socketRef.current = null
      connect()
    }
    window.addEventListener('ct:signin', onSignedIn)
    return () => {
      stoppedRef.current = true
      window.clearTimeout(timerRef.current)
      window.clearInterval(pingRef.current)
      socketRef.current?.close()
      socketRef.current = null
      window.removeEventListener('ct:signin', onSignedIn)
    }
  }, [enabled, connect])

  const subscribe = useCallback((nextCity) => {
    cityRef.current = nextCity
    if (socketRef.current?.readyState === WebSocket.OPEN) {
      socketRef.current.send(JSON.stringify({ type: 'subscribe', city: nextCity || null }))
    }
  }, [])

  const reconnect = useCallback(() => {
    window.clearTimeout(timerRef.current)
    socketRef.current?.close()
    socketRef.current = null
    attemptsRef.current = 0
    connect()
  }, [connect])

  return { status, subscribe, reconnect }
}
