'use client'

import { useNotifications } from '@/lib/realtime'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { ScrollArea } from '@/components/ui/scroll-area'
import { Bell, CheckCheck, Trash2, ShoppingCart, AlertTriangle, XCircle, Info, Wifi, WifiOff } from 'lucide-react'
import { useState } from 'react'
import { cn } from '@/lib/utils'

const TYPE_ICONS = {
  low_stock: AlertTriangle,
  new_sale: ShoppingCart,
  sale_cancelled: XCircle,
  system: Info,
  audit: Info,
}

const LEVEL_COLORS = {
  info: 'text-br-blue',
  success: 'text-br-green',
  warning: 'text-br-yellow-dark',
  error: 'text-destructive',
}

const LEVEL_BG = {
  info: 'bg-br-blue/10',
  success: 'bg-br-green/10',
  warning: 'bg-br-yellow/20',
  error: 'bg-destructive/10',
}

export function NotificationsBell() {
  const { connected, notifications, unreadCount, markAsRead, markAllAsRead, clear } = useNotifications()
  const [open, setOpen] = useState(false)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notificações" className="relative">
          <Bell className="w-4.5 h-4.5" />
          {unreadCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-br-yellow text-br-blue text-[10px] font-bold flex items-center justify-center border-2 border-background">
              {unreadCount > 9 ? '9+' : unreadCount}
            </span>
          )}
          <span
            className={cn(
              'absolute bottom-1 right-1 w-2 h-2 rounded-full border border-background',
              connected ? 'bg-br-green' : 'bg-muted-foreground'
            )}
            title={connected ? 'Tempo real conectado' : 'Tempo real desconectado'}
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-96 p-0">
        <div className="flex items-center justify-between p-3 border-b border-border">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-br-blue">Notificações</h3>
            <Badge variant="outline" className={cn('text-[10px] gap-1', connected ? 'text-br-green border-br-green/30' : 'text-muted-foreground')}>
              {connected ? <Wifi className="w-2.5 h-2.5" /> : <WifiOff className="w-2.5 h-2.5" />}
              {connected ? 'ao vivo' : 'offline'}
            </Badge>
          </div>
          <div className="flex gap-1">
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={markAllAsRead} title="Marcar todas como lidas">
              <CheckCheck className="w-3.5 h-3.5" />
            </Button>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0" onClick={clear} title="Limpar">
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        </div>

        <ScrollArea className="h-80">
          {notifications.length === 0 ? (
            <div className="p-8 text-center text-sm text-muted-foreground">
              <Bell className="w-8 h-8 mx-auto mb-2 opacity-30" />
              Nenhuma notificação ainda
            </div>
          ) : (
            <div className="divide-y divide-border">
              {notifications.map((n) => {
                const Icon = TYPE_ICONS[n.type] || Info
                return (
                  <button
                    key={n.id}
                    onClick={() => markAsRead(n.id)}
                    className={cn(
                      'w-full text-left p-3 hover:bg-muted/50 transition-colors flex gap-2',
                      !n.read && 'bg-br-yellow/5'
                    )}
                  >
                    <div className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', LEVEL_BG[n.level])}>
                      <Icon className={cn('w-4 h-4', LEVEL_COLORS[n.level])} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-xs font-semibold text-br-blue truncate">{n.title}</span>
                        {!n.read && <span className="w-1.5 h-1.5 rounded-full bg-br-yellow-dark shrink-0" />}
                      </div>
                      <p className="text-xs text-muted-foreground line-clamp-2 leading-tight">{n.message}</p>
                      <p className="text-[10px] text-muted-foreground/70 mt-1">
                        {new Date(n.timestamp).toLocaleString('pt-BR')}
                      </p>
                    </div>
                  </button>
                )
              })}
            </div>
          )}
        </ScrollArea>
      </PopoverContent>
    </Popover>
  )
}
