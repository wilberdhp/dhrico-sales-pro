'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePagedQuery, useDebounced, TablePagination } from '@/lib/table-pagination'
import { useSession } from '@/lib/auth-client'
import { useState } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { Input } from '@/components/ui/input'
import { toast } from 'sonner'
import { ShieldCheck, Search, Trash2, Download } from 'lucide-react'

interface AuditEntry {
  id: string
  userId: string | null
  action: string
  entity: string
  entityId: string | null
  description: string
  ip: string | null
  userAgent: string | null
  createdAt: string
  user: { id: string; name: string; email: string; role: string } | null
}

const ACTION_LABELS: Record<string, { label: string; color: string }> = {
  CREATE: { label: 'Criação', color: 'bg-br-green/15 text-br-green' },
  UPDATE: { label: 'Atualização', color: 'bg-br-blue/15 text-br-blue' },
  DELETE: { label: 'Exclusão', color: 'bg-destructive/15 text-destructive' },
  LOGIN: { label: 'Login', color: 'bg-br-green-light/20 text-br-green-dark' },
  LOGOUT: { label: 'Logout', color: 'bg-muted text-muted-foreground' },
  FAILED_LOGIN: { label: 'Login falho', color: 'bg-br-yellow/30 text-br-yellow-dark' },
  CANCEL_SALE: { label: 'Anulação', color: 'bg-destructive/15 text-destructive' },
  ROLE_CHANGE: { label: 'Mudança de papel', color: 'bg-br-yellow/30 text-br-yellow-dark' },
  PRICE_OVERRIDE: { label: 'Sobrepreço', color: 'bg-br-yellow/30 text-br-yellow-dark' },
  SETTINGS_CHANGE: { label: 'Config.', color: 'bg-br-blue/15 text-br-blue' },
  APPROVE_USER: { label: 'Aprovação', color: 'bg-br-green/15 text-br-green' },
  LOCK_ACCOUNT: { label: 'Bloqueio', color: 'bg-destructive/15 text-destructive' },
}

export function AuditModule() {
  const { data: session } = useSession()
  const qc = useQueryClient()
  const isSuperAdmin = (session?.user as any)?.role === 'SUPER_ADMIN'

  const [actionFilter, setActionFilter] = useState('all')
  const [search, setSearch] = useState('')

  const debouncedSearch = useDebounced(search)

  // Carga diferida: solo la página visible; búsqueda server-side por descripción
  const {
    data: logs, total, totalPages, page, pageSize, setPage, setPageSize, isLoading,
  } = usePagedQuery<AuditEntry>(
    ['audit', actionFilter, debouncedSearch],
    () => {
      const params = new URLSearchParams()
      if (actionFilter !== 'all') params.set('action', actionFilter)
      if (debouncedSearch) params.set('search', debouncedSearch)
      return `/api/audit?${params}`
    },
    (raw) => raw as AuditEntry
  )

  const clearOldMutation = useMutation({
    mutationFn: async (olderThanDays: number) => {
      const date = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000).toISOString()
      const res = await fetch(`/api/audit?olderThan=${date}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error)
      }
    },
    onSuccess: () => {
      toast.success('Registros antigos removidos')
      qc.invalidateQueries({ queryKey: ['audit'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  async function exportCSV() {
    // Exporta el histórico completo (modo legacy de la API, hasta 500 registros)
    const params = new URLSearchParams({ limit: '500' })
    if (actionFilter !== 'all') params.set('action', actionFilter)
    if (debouncedSearch) params.set('search', debouncedSearch)
    const all: AuditEntry[] = await fetch(`/api/audit?${params}`).then((r) => (r.ok ? r.json() : []))
    const headers = ['Data', 'Usuário', 'Ação', 'Entidade', 'Descrição', 'IP']
    const rows = all.map((l) => [
      new Date(l.createdAt).toLocaleString('pt-BR'),
      l.user?.email || 'sistema',
      l.action,
      l.entity,
      l.description.replace(/,/g, ';'),
      l.ip || '',
    ])
    const csv = [headers, ...rows].map((r) => r.map((c) => `"${c}"`).join(',')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `auditoria-dhrico-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex gap-2 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input placeholder="Buscar na descrição..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger className="w-52"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todas as ações</SelectItem>
              {Object.keys(ACTION_LABELS).map((a) => (
                <SelectItem key={a} value={a}>{ACTION_LABELS[a].label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={exportCSV}>
            <Download className="w-4 h-4 mr-2" /> Exportar CSV
          </Button>
          {isSuperAdmin && (
            <Button
              variant="outline"
              className="border-destructive/40 text-destructive hover:bg-destructive/5"
              onClick={() => {
                if (confirm('Remover registros de auditoria anteriores a 90 dias? Esta ação é irreversível.')) {
                  clearOldMutation.mutate(90)
                }
              }}
            >
              <Trash2 className="w-4 h-4 mr-2" /> Limpar antigos
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-br-blue flex items-center gap-2">
            <ShieldCheck className="w-4 h-4" /> Registro de auditoria
          </CardTitle>
          <CardDescription>{logs?.length || 0} eventos registrados</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : !logs || logs.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <ShieldCheck className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Nenhum registro encontrado
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin max-h-[70vh]">
              <Table>
                <TableHeader className="sticky top-0 bg-card z-10">
                  <TableRow className="bg-muted/50">
                    <TableHead>Data</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Ação</TableHead>
                    <TableHead>Entidade</TableHead>
                    <TableHead>Descrição</TableHead>
                    <TableHead>IP</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {logs.map((l) => {
                    const meta = ACTION_LABELS[l.action]
                    return (
                      <TableRow key={l.id}>
                        <TableCell className="text-xs text-muted-foreground whitespace-nowrap">{new Date(l.createdAt).toLocaleString('pt-BR')}</TableCell>
                        <TableCell className="text-xs">
                          {l.user ? (
                            <div>
                              <div className="font-medium">{l.user.name}</div>
                              <div className="text-muted-foreground">{l.user.email}</div>
                            </div>
                          ) : <span className="text-muted-foreground">sistema</span>}
                        </TableCell>
                        <TableCell>
                          <Badge className={`text-xs ${meta?.color || 'bg-muted'}`}>{meta?.label || l.action}</Badge>
                        </TableCell>
                        <TableCell className="text-xs font-mono">{l.entity}</TableCell>
                        <TableCell className="text-sm">{l.description}</TableCell>
                        <TableCell className="text-xs font-mono text-muted-foreground">{l.ip}</TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
              <TablePagination
                page={page}
                pageSize={pageSize}
                totalPages={totalPages}
                total={total}
                onPage={setPage}
                onPageSize={setPageSize}
              />
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
