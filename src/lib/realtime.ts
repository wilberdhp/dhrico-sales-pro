'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import { io, Socket } from 'socket.io-client'
import { useSession } from '@/lib/auth-client'

export interface RealtimeNotification {
  id: string
  type: 'low_stock' | 'new_sale' | 'sale_cancelled' | 'system' | 'audit'
  title: string
  message: string
  level: 'info' | 'success' | 'warning' | 'error'
  branchId?: string | null
  metadata?: Record<string, unknown>
  timestamp: string
  read?: boolean
}

/**
 * Hook que conecta ao WebSocket de notificações DHRICO.
 * Recebe alertas em tempo real: stock baixo, novas vendas, anulações, etc.
 */
export function useNotifications() {
  const { data: session } = useSession()
  const branchId = (session?.user as any)?.branchId ?? null
  const socketRef = useRef<Socket | null>(null)
  const [connected, setConnected] = useState(false)
  const [notifications, setNotifications] = useState<RealtimeNotification[]>([])
  const [unreadCount, setUnreadCount] = useState(0)

  useEffect(() => {
    if (!session?.user) return

    // En producción, el proxy Caddy enruta vía XTransformPort.
    // En desarrollo local (sin Caddy), conectamos directo al puerto 3003.
    const isLocal = typeof window !== 'undefined' && (
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1'
    )
    const socketUrl = isLocal
      ? `${window.location.protocol}//${window.location.hostname}:3003`
      : ''

    const s = socketUrl
      ? io(socketUrl, {
          path: '/',
          transports: ['websocket', 'polling'],
          forceNew: true,
          reconnection: true,
          reconnectionAttempts: 10,
          reconnectionDelay: 2000,
          timeout: 10000,
        })
      : io('/?XTransformPort=3003', {
          transports: ['websocket', 'polling'],
          forceNew: true,
          reconnection: true,
          reconnectionAttempts: 10,
          reconnectionDelay: 2000,
          timeout: 10000,
        })
    socketRef.current = s

    s.on('connect', () => {
      setConnected(true)
      if (branchId) s.emit('subscribe:branch', branchId)
    })

    s.on('disconnect', () => setConnected(false))
    s.on('reconnect', () => setConnected(true))

    s.on('notifications:history', (history: RealtimeNotification[]) => {
      setNotifications(history)
      setUnreadCount(history.filter((n) => !n.read).length)
    })

    s.on('notification', (n: RealtimeNotification) => {
      setNotifications((prev) => [n, ...prev].slice(0, 50))
      setUnreadCount((c) => c + 1)
    })

    s.on('notification:branch', (n: RealtimeNotification) => {
      setNotifications((prev) => [n, ...prev].slice(0, 50))
      setUnreadCount((c) => c + 1)
    })

    return () => {
      s.disconnect()
      socketRef.current = null
    }
  }, [session?.user, branchId])

  const markAsRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)))
    setUnreadCount((c) => Math.max(0, c - 1))
    socketRef.current?.emit('mark:read', id)
  }, [])

  const markAllAsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })))
    setUnreadCount(0)
  }, [])

  const clear = useCallback(() => {
    setNotifications([])
    setUnreadCount(0)
  }, [])

  return { connected, notifications, unreadCount, markAsRead, markAllAsRead, clear }
}
