'use client'

/**
 * Reemplazo ligero de next-auth/react sobre JWT (cookie httpOnly + /api/auth/me).
 * Exporta la misma API que usaban los módulos (SessionProvider, useSession,
 * signIn, signOut) para no cambiar la lógica de la interfaz.
 */
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'

type SessionUser = {
  id?: string
  name?: string
  email?: string
  role?: string
  branchId?: string | null
  maxDiscountPct?: number
}

export type SessionData = {
  data: { user?: SessionUser; expires?: string } | null
  status: 'loading' | 'authenticated' | 'unauthenticated'
  update?: () => void
}

const SessionCtx = createContext<SessionData>({ data: null, status: 'loading' })

// Invalidación entre módulos: signIn/signOut son funciones sueltas, así que
// emiten un evento que el provider escucha para refrescar /api/auth/me.
const SESSION_EVENT = 'dhrico:session-changed'
export function notifySessionChanged() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_EVENT))
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<SessionData['data']>(null)
  const [status, setStatus] = useState<SessionData['status']>('loading')

  async function refresh() {
    try {
      const res = await fetch('/api/auth/me', { cache: 'no-store' })
      if (!res.ok) {
        setData(null)
        setStatus('unauthenticated')
        return
      }
      const json = await res.json()
      setData({ user: json.user, expires: json.expiresIn })
      setStatus('authenticated')
    } catch {
      setData(null)
      setStatus('unauthenticated')
    }
  }

  useEffect(() => {
    refresh()
    const onChange = () => refresh()
    window.addEventListener(SESSION_EVENT, onChange)
    return () => window.removeEventListener(SESSION_EVENT, onChange)
  }, [])

  return <SessionCtx.Provider value={{ data, status, update: refresh }}>{children}</SessionCtx.Provider>
}

export function useSession(): SessionData {
  return useContext(SessionCtx)
}

/** Equivalente a signIn('credentials', { email, password }) — POST a /api/auth/login.
 *  Contrato compatible con el original: devuelve { error } en fallo (no lanza). */
export async function signIn(
  _provider: string,
  opts?: { email?: string; password?: string; redirect?: boolean } | string
): Promise<{ ok?: boolean; error?: string; url?: string }> {
  const body = typeof opts === 'string' ? { email: opts } : { email: opts?.email, password: opts?.password }
  const res = await fetch('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({}))
    return { error: err.error || 'Credenciais inválidas' }
  }
  notifySessionChanged()
  return { ok: true, url: '/' }
}

/** Equivalente a signOut({ callbackUrl }) — POST a /api/auth/logout (invalida la cookie). */
export async function signOut(opts?: { callbackUrl?: string; redirect?: boolean }): Promise<void> {
  await fetch('/api/auth/logout', { method: 'POST' })
  notifySessionChanged()
}
