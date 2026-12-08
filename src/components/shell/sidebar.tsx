'use client'

import { signOut } from '@/lib/auth-client'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  LayoutDashboard, ShoppingCart, ReceiptText, Package, FolderTree,
  ArrowLeftRight, Users, UserCog, Settings, ShieldCheck,
  LogOut, Menu, ChevronRight, Store,
} from 'lucide-react'
import type { UserRole } from '@prisma/client'
import { MODULES, visibleModules, ROLE_LABELS, ROLE_COLORS, type ModuleKey } from '@/lib/i18n/modules'

const ICON_MAP: Record<string, any> = {
  LayoutDashboard, ShoppingCart, ReceiptText, Package, FolderTree,
  ArrowLeftRight, Users, UserCog, Settings, ShieldCheck,
}

export function Sidebar({
  role,
  active,
  onChange,
  open,
  onOpenChange,
}: {
  role: string
  active: ModuleKey
  onChange: (m: ModuleKey) => void
  open: boolean
  onOpenChange: (o: boolean) => void
}) {
  const router = useRouter()
  const modules = useMemo(() => visibleModules(role as UserRole), [role])

  const content = (
    <div className="flex flex-col h-full text-white">
      {/* Logo */}
      <div className="p-5 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          {/* Logotipo real de DHRICO (símbolo) */}
          <img
            src="/logo-dhrico-mark.png"
            alt="DHRICO"
            className="w-11 h-11 rounded-xl bg-white p-1 shadow-md object-contain"
          />
          <div className="min-w-0">
            <div className="font-bold text-base leading-tight">DHRICO</div>
            <div className="text-[11px] text-br-yellow font-semibold tracking-wide">SALESPRO</div>
          </div>
        </div>
      </div>

      {/* Module list */}
      <ScrollArea className="flex-1 sidebar-scroll">
        <nav className="px-3 py-4 space-y-1">
          {modules.map((m) => {
            const Icon = ICON_MAP[m.icon] || LayoutDashboard
            const isActive = active === m.key
            return (
              <button
                key={m.key}
                onClick={() => onChange(m.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-all group ${
                  isActive
                    ? 'bg-br-yellow text-br-blue font-semibold shadow-sm'
                    : 'text-white/80 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className={`w-4.5 h-4.5 shrink-0 ${isActive ? 'text-br-blue' : 'text-br-yellow/90'}`} />
                <span className="flex-1 text-left truncate">{m.label}</span>
                {isActive ? <ChevronRight className="w-4 h-4" /> : null}
              </button>
            )
          })}
        </nav>
      </ScrollArea>

      {/* Role + Logout */}
      <div className="p-3 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between px-2 py-1.5 rounded-lg bg-white/5">
          <div className="min-w-0">
            <div className="text-[10px] uppercase tracking-wider text-white/50">Papel</div>
            <div className="text-xs font-semibold truncate">{ROLE_LABELS[role as UserRole]}</div>
          </div>
          <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${ROLE_COLORS[role as UserRole]}`}>
            Nv {role === 'SUPER_ADMIN' ? 1 : role === 'ADMIN' ? 2 : 4}
          </span>
        </div>
        <Button
          variant="ghost"
          className="w-full justify-start text-white/80 hover:text-white hover:bg-white/10 border border-white/10"
          onClick={() => signOut({ callbackUrl: '/' })}
        >
          <LogOut className="w-4 h-4 mr-2" />
          Sair
        </Button>
      </div>
    </div>
  )

  return (
    <>
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 h-screen bg-sidebar sidebar-shadow overflow-hidden sticky top-0">
        {content}
      </aside>

      {/* Mobile sidebar (sheet) */}
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="left" className="w-72 p-0 bg-sidebar border-white/10 h-screen overflow-hidden">
          {content}
        </SheetContent>
      </Sheet>
    </>
  )
}
