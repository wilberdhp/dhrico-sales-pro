'use client'

import { useSession } from '@/lib/auth-client'
import { useTheme } from 'next-themes'
import { useQuery } from '@tanstack/react-query'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Menu, Moon, Sun, Store } from 'lucide-react'
import { MODULES, ROLE_LABELS, type ModuleKey } from '@/lib/i18n/modules'
import { useBranch } from '@/components/shell/branch-context'
import { NotificationsBell } from '@/components/shell/notifications-bell'

export function Topbar({
  session,
  active,
  onMenuClick,
}: {
  session: any
  active: ModuleKey
  onMenuClick: () => void
}) {
  const { theme, setTheme } = useTheme()
  const activeModule = MODULES.find((m) => m.key === active)
  const user = session?.user
  const role = user?.role
  const initials = (user?.name || user?.email || '?')
    .split(' ')
    .map((p: string) => p[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()

  const { activeBranchId, setActiveBranchId, canSwitch } = useBranch()

  const { data: branches } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => {
      const res = await fetch('/api/branches')
      if (!res.ok) return []
      return res.json()
    },
    enabled: canSwitch,
  })

  const activeBranch = branches?.find((b: any) => b.id === activeBranchId)

  return (
    <header className="shrink-0 z-30 bg-background/95 backdrop-blur border-b border-border">
      <div className="flex items-center gap-3 px-4 sm:px-6 h-16">
        <Button
          variant="ghost"
          size="icon"
          className="lg:hidden"
          onClick={onMenuClick}
          aria-label="Menu"
        >
          <Menu className="w-5 h-5" />
        </Button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h1 className="text-lg font-bold text-br-blue truncate">
              {activeModule?.label || 'Dashboard'}
            </h1>
            <Badge variant="outline" className="hidden sm:inline-flex text-xs text-br-green border-br-green/30 bg-br-green/5">
              {ROLE_LABELS[role]}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground truncate hidden sm:block">
            {activeModule?.description}
          </p>
        </div>

        {/* Selector de sucursal — sólo Admin / Super Admin */}
        {canSwitch && (
          <div className="hidden sm:flex items-center gap-2">
            <Store className="w-4 h-4 text-br-green" />
            <Select
              value={activeBranchId || 'all'}
              onValueChange={(v) => setActiveBranchId(v === 'all' ? null : v)}
            >
              <SelectTrigger className="w-44 h-9 text-xs">
                <SelectValue placeholder="Sucursal" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">🏨 Todas as sucursais</SelectItem>
                {branches?.map((b: any) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        )}
        {!canSwitch && activeBranch && (
          <Badge variant="outline" className="hidden sm:inline-flex text-xs border-br-blue/30 text-br-blue">
            <Store className="w-3 h-3 mr-1" />
            {activeBranch.name}
          </Badge>
        )}

        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
            aria-label="Tema"
          >
            {theme === 'dark' ? <Sun className="w-4.5 h-4.5" /> : <Moon className="w-4.5 h-4.5" />}
          </Button>
          <NotificationsBell />

          <div className="hidden sm:flex items-center gap-2 pl-2 ml-1 border-l border-border">
            <div className="w-9 h-9 rounded-full bg-br-gradient-warm flex items-center justify-center text-br-blue font-bold text-sm shadow-sm">
              {initials}
            </div>
            <div className="hidden md:block">
              <div className="text-sm font-semibold leading-tight">{user?.name}</div>
              <div className="text-xs text-muted-foreground leading-tight truncate max-w-[180px]">
                {user?.email}
              </div>
            </div>
          </div>
        </div>
      </div>
    </header>
  )
}
