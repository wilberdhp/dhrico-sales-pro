'use client'

import { createContext, useContext, useState, useEffect, ReactNode, useRef } from 'react'
import { useSession } from '@/lib/auth-client'

interface BranchContextValue {
  /** Sucursal activa. null = "Todas as sucursales" (sólo Super Admin / Admin) */
  activeBranchId: string | null
  setActiveBranchId: (id: string | null) => void
  /**Sucursal original del usuario (no cambia) */
  userBranchId: string | null
  /** Si el usuario puede cambiar de sucursal (Admin / Super Admin) */
  canSwitch: boolean
}

const BranchContext = createContext<BranchContextValue>({
  activeBranchId: null,
  setActiveBranchId: () => {},
  userBranchId: null,
  canSwitch: false,
})

function readStoredBranch(): string | null | 'all' {
  if (typeof window === 'undefined') return null
  return localStorage.getItem('dhrico-active-branch')
}

export function BranchProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession()
  const role = (session?.user as any)?.role
  const userBranchId = (session?.user as any)?.branchId ?? null
  const canSwitch = role === 'SUPER_ADMIN' || role === 'ADMIN'

  // Inicializa desde localStorage o desde la sucursal del usuario
  const [activeBranchId, setActiveBranchIdState] = useState<string | null>(() => {
    if (typeof window === 'undefined') return userBranchId
    const stored = readStoredBranch()
    if (canSwitch) {
      if (stored === 'all') return null
      if (stored) return stored
      return userBranchId
    }
    return userBranchId
  })

  const lastUserBranch = useRef(userBranchId)
  useEffect(() => {
    // Sólo reseta cuando cambia la sucursal original del usuario (login de outro usuário)
    if (lastUserBranch.current !== userBranchId) {
      lastUserBranch.current = userBranchId
      if (canSwitch) {
        const stored = readStoredBranch()
        /* eslint-disable react-hooks/set-state-in-effect */
        if (stored === 'all') setActiveBranchIdState(null)
        else if (stored) setActiveBranchIdState(stored)
        else setActiveBranchIdState(userBranchId)
        /* eslint-enable react-hooks/set-state-in-effect */
      } else {
        setActiveBranchIdState(userBranchId)
      }
    }
  }, [canSwitch, userBranchId])

  function setActiveBranchId(id: string | null) {
    setActiveBranchIdState(id)
    if (typeof window !== 'undefined') {
      if (id === null) localStorage.setItem('dhrico-active-branch', 'all')
      else localStorage.setItem('dhrico-active-branch', id)
    }
  }

  return (
    <BranchContext.Provider value={{ activeBranchId, setActiveBranchId, userBranchId, canSwitch }}>
      {children}
    </BranchContext.Provider>
  )
}

export function useBranch() {
  return useContext(BranchContext)
}

/**
 * Helper para componentes que precisam adicionar branchId às queries.
 * Retorna string como "branchId=xxx" ou "" se não houver filtro.
 */
export function useBranchQuery(): string {
  const { activeBranchId } = useBranch()
  if (!activeBranchId) return ''
  return `branchId=${encodeURIComponent(activeBranchId)}`
}

/**
 * Helper para construir URLSearchParams com branchId.
 */
export function useBranchParams(extra?: Record<string, string>): URLSearchParams {
  const { activeBranchId } = useBranch()
  const params = new URLSearchParams(extra || {})
  if (activeBranchId) params.set('branchId', activeBranchId)
  return params
}
