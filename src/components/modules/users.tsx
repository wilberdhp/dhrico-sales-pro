'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePagedQuery, useDebounced, TablePagination } from '@/lib/table-pagination'
import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Switch } from '@/components/ui/switch'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import { Plus, Pencil, UserCog, Shield, Lock, CheckCircle2, XCircle, Clock, Trash2 } from 'lucide-react'
import { ROLE_LABELS, ROLE_COLORS } from '@/lib/i18n/modules'
import type { UserRole } from '@prisma/client'

interface UserRow {
  id: string
  name: string
  email: string
  role: UserRole
  branchId: string | null
  active: boolean
  approved: boolean
  maxDiscountPct: number
  lastLoginAt: string | null
  lastLoginIp: string | null
  failedLoginCount: number
  lockedUntil: string | null
  createdAt: string
  branch: { id: string; name: string } | null
}

export function UsersModule() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<UserRow | null>(null)
  const [open, setOpen] = useState(false)

  // Carga diferida: solo la página visible
  const {
    data: users, total, totalPages, page, pageSize, setPage, setPageSize, isLoading,
  } = usePagedQuery<UserRow>(
    ['users'],
    () => '/api/users',
    (raw) => raw as UserRow
  )

  const { data: branches } = useQuery({
    queryKey: ['branches'],
    queryFn: async () => {
      const res = await fetch('/api/branches')
      if (!res.ok) return []
      return res.json()
    },
  })

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/users?id=${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error)
      }
    },
    onSuccess: () => {
      toast.success('Usuário desativado')
      qc.invalidateQueries({ queryKey: ['users'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">Gestão de contas e papéis do sistema</p>
        <Button onClick={() => { setEditing(null); setOpen(true) }} className="bg-br-green hover:bg-br-green-dark text-white">
          <Plus className="w-4 h-4 mr-2" /> Novo usuário
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Usuário</TableHead>
                    <TableHead>Papel</TableHead>
                    <TableHead>Sucursal</TableHead>
                    <TableHead className="text-center">Desc. máx</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Último login</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {users?.map((u) => {
                    const locked = u.lockedUntil && new Date(u.lockedUntil) > new Date()
                    return (
                      <TableRow key={u.id} className={!u.active ? 'opacity-50' : ''}>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div className="w-8 h-8 rounded-full bg-br-gradient-warm flex items-center justify-center text-br-blue font-bold text-xs">
                              {u.name.split(' ').map((n) => n[0]).slice(0, 2).join('')}
                            </div>
                            <div>
                              <div className="font-medium">{u.name}</div>
                              <div className="text-xs text-muted-foreground">{u.email}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge className={`text-xs ${ROLE_COLORS[u.role]}`}>{ROLE_LABELS[u.role]}</Badge>
                        </TableCell>
                        <TableCell className="text-xs">{u.branch?.name || '—'}</TableCell>
                        <TableCell className="text-center text-xs">{u.maxDiscountPct}%</TableCell>
                        <TableCell>
                          <div className="flex flex-col gap-1">
                            {u.active ? (
                              <Badge variant="outline" className="text-xs text-br-green border-br-green/40 w-fit">
                                <CheckCircle2 className="w-3 h-3 mr-1" /> Ativo
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs text-muted-foreground w-fit">
                                <XCircle className="w-3 h-3 mr-1" /> Inativo
                              </Badge>
                            )}
                            {!u.approved && (
                              <Badge variant="outline" className="text-xs text-br-yellow-dark border-br-yellow/40 w-fit">
                                <Clock className="w-3 h-3 mr-1" /> Pendente
                              </Badge>
                            )}
                            {locked && (
                              <Badge variant="outline" className="text-xs text-destructive border-destructive/40 w-fit">
                                <Lock className="w-3 h-3 mr-1" /> Bloqueado
                              </Badge>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {u.lastLoginAt ? (
                            <>
                              <div>{new Date(u.lastLoginAt).toLocaleString('pt-BR')}</div>
                              <div className="font-mono">{u.lastLoginIp}</div>
                            </>
                          ) : '—'}
                        </TableCell>
                        <TableCell className="text-right">
                          <div className="flex justify-end gap-1">
                            <Button size="icon" variant="ghost" onClick={() => { setEditing(u); setOpen(true) }} aria-label="Editar">
                              <Pencil className="w-4 h-4" />
                            </Button>
                            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => {
                              if (confirm(`Desativar ${u.name}?`)) deleteMutation.mutate(u.id)
                            }} aria-label="Desativar">
                              <Trash2 className="w-4 h-4" />
                            </Button>
                          </div>
                        </TableCell>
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

      <UserDialog key={editing?.id || 'new'} open={open} onOpenChange={setOpen} user={editing} branches={branches || []} />
    </div>
  )
}

function UserDialog({
  open, onOpenChange, user, branches,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  user: UserRow | null
  branches: any[]
}) {
  const qc = useQueryClient()
  const isEdit = !!user
  const [form, setForm] = useState(() => ({
    name: user?.name || '',
    email: user?.email || '',
    password: '',
    role: user?.role || 'VENDEDOR',
    branchId: user?.branchId || '',
    active: user?.active ?? true,
    approved: user?.approved ?? true,
    maxDiscountPct: user?.maxDiscountPct || 0,
  }))

  const mutation = useMutation({
    mutationFn: async () => {
      const payload: any = { ...form, branchId: form.branchId || null }
      if (!form.password) delete payload.password
      const method = isEdit ? 'PUT' : 'POST'
      const body = isEdit ? { id: user!.id, ...payload } : payload
      const res = await fetch('/api/users', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Usuário atualizado' : 'Usuário criado')
      qc.invalidateQueries({ queryKey: ['users'] })
      onOpenChange(false)
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="text-br-blue flex items-center gap-2">
            <UserCog className="w-5 h-5" /> {isEdit ? 'Editar usuário' : 'Novo usuário'}
          </DialogTitle>
          <DialogDescription>
            {isEdit ? 'Atualize os dados e o papel do usuário' : 'Crie uma nova conta no sistema'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Nome *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>E-mail *</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} disabled={isEdit} />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>{isEdit ? 'Nova senha (deixe vazio para manter)' : 'Senha *'}</Label>
            <Input type="password" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} placeholder="••••••••" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label className="flex items-center gap-1"><Shield className="w-3 h-3" /> Papel</Label>
              <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v as UserRole })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => (
                    <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Sucursal</Label>
              <Select value={form.branchId || 'none'} onValueChange={(v) => setForm({ ...form, branchId: v === 'none' ? '' : v })}>
                <SelectTrigger><SelectValue placeholder="Sem sucursal" /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Sem sucursal</SelectItem>
                  {branches.map((b) => <SelectItem key={b.id} value={b.id}>{b.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Desconto máximo permitido (%) — para Vendedor</Label>
            <Input
              type="number" min="0" max="100"
              value={form.maxDiscountPct}
              onChange={(e) => setForm({ ...form, maxDiscountPct: parseFloat(e.target.value) || 0 })}
            />
          </div>
          <div className="flex items-center gap-6 pt-2">
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} />
              Ativo
            </label>
            <label className="flex items-center gap-2 text-sm">
              <Switch checked={form.approved} onCheckedChange={(v) => setForm({ ...form, approved: v })} />
              Aprovado
            </label>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            className="bg-br-green hover:bg-br-green-dark text-white"
            disabled={!form.name || !form.email || (!isEdit && !form.password) || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? 'Salvando...' : isEdit ? 'Salvar alterações' : 'Criar usuário'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
