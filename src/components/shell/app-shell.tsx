'use client'

import { useSession } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import { LoginScreen } from '@/components/auth/login-screen'
import { Sidebar } from '@/components/shell/sidebar'
import { Topbar } from '@/components/shell/topbar'
import { ModuleRouter } from '@/components/shell/module-router'
import type { ModuleKey } from '@/lib/i18n/modules'

export function AppShell() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const [active, setActive] = useState<ModuleKey>('dashboard')
  const [sidebarOpen, setSidebarOpen] = useState(false)

  useEffect(() => {
    if (status === 'unauthenticated') {
      // we render login screen instead
    }
  }, [status, router])

  if (status === 'loading') {
    return (
      <div className="h-screen flex items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-br-green animate-pulse" />
          <p className="text-sm text-muted-foreground">Carregando DHRICO SalesPro…</p>
        </div>
      </div>
    )
  }

  if (!session?.user) {
    return <LoginScreen />
  }

  const role = (session.user as any).role as string

  return (
    <div className="h-screen flex overflow-hidden bg-muted/30">
      <Sidebar
        role={role}
        active={active}
        onChange={(m) => {
          setActive(m)
          setSidebarOpen(false)
        }}
        open={sidebarOpen}
        onOpenChange={setSidebarOpen}
      />
      <div className="flex-1 flex flex-col min-w-0 h-screen overflow-hidden">
        <Topbar
          session={session}
          active={active}
          onMenuClick={() => setSidebarOpen(true)}
        />
        <main className="flex-1 p-4 sm:p-6 overflow-y-auto scrollbar-thin min-h-0">
          <ModuleRouter active={active} onNavigate={setActive} />
        </main>
      </div>
    </div>
  )
}
