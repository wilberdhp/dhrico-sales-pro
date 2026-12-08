'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePagedQuery, useDebounced, TablePagination } from '@/lib/table-pagination'
import { useState } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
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
import { Plus, Search, Pencil, Users, Phone, Mail, FileText } from 'lucide-react'
import { useBranch } from '@/components/shell/branch-context'

interface Customer {
  id: string
  name: string
  email: string | null
  phone: string | null
  type: string
  docNumber: string | null
  address: string | null
  notes: string | null
  owner?: { id: string; name: string } | null
  _count?: { sales: number }
}

const TYPE_LABELS: Record<string, string> = {
  PESSOA_NATURAL: 'Pessoa Natural',
  MIPYME: 'MIPYME',
  EMPRESA: 'Empresa',
  TCP: 'TCP',
}

const TYPE_COLORS: Record<string, string> = {
  PESSOA_NATURAL: 'bg-br-green/15 text-br-green',
  MIPYME: 'bg-br-yellow/25 text-br-yellow-dark',
  EMPRESA: 'bg-br-blue/15 text-br-blue',
  TCP: 'bg-br-blue-light/15 text-br-blue',
}

export function CustomersModule() {
  const qc = useQueryClient()
  const { activeBranchId } = useBranch()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Customer | null>(null)
  const [open, setOpen] = useState(false)

  const debouncedSearch = useDebounced(search)

  // Carga diferida: solo la página visible
  const {
    data: customers, total, totalPages, page, pageSize, setPage, setPageSize, isLoading,
  } = usePagedQuery<Customer>(
    ['customers', debouncedSearch, activeBranchId],
    () => {
      const params = new URLSearchParams({ search: debouncedSearch })
      if (activeBranchId) params.set('branchId', activeBranchId)
      return `/api/customers?${params}`
    },
    (raw) => raw as Customer
  )

  if (isLoading) {
    return <div className="space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Buscar por nome, email, telefone ou documento..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Button onClick={() => { setEditing(null); setOpen(true) }} className="bg-br-green hover:bg-br-green-dark text-white">
          <Plus className="w-4 h-4 mr-2" /> Novo cliente
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          {!customers || customers.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <Users className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Nenhum cliente encontrado
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Nome</TableHead>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Contato</TableHead>
                    <TableHead>Documento</TableHead>
                    <TableHead className="text-center">Vendas</TableHead>
                    <TableHead>Vendedor</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {customers.map((c) => (
                    <TableRow key={c.id}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        {c.address && <div className="text-xs text-muted-foreground truncate max-w-[200px]">{c.address}</div>}
                      </TableCell>
                      <TableCell>
                        <Badge className={`text-xs ${TYPE_COLORS[c.type] || 'bg-muted'}`}>{TYPE_LABELS[c.type]}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="text-xs space-y-0.5">
                          {c.phone && <div className="flex items-center gap-1"><Phone className="w-3 h-3" />{c.phone}</div>}
                          {c.email && <div className="flex items-center gap-1"><Mail className="w-3 h-3" /><span className="truncate max-w-[160px]">{c.email}</span></div>}
                          {!c.phone && !c.email && <span className="text-muted-foreground">—</span>}
                        </div>
                      </TableCell>
                      <TableCell className="text-xs">{c.docNumber || '—'}</TableCell>
                      <TableCell className="text-center font-medium">{c._count?.sales || 0}</TableCell>
                      <TableCell className="text-xs text-muted-foreground">{c.owner?.name || '—'}</TableCell>
                      <TableCell className="text-right">
                        <Button size="icon" variant="ghost" onClick={() => { setEditing(c); setOpen(true) }} aria-label="Editar">
                          <Pencil className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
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

      <CustomerDialog key={editing?.id || 'new'} open={open} onOpenChange={setOpen} customer={editing} />
    </div>
  )
}

function CustomerDialog({ open, onOpenChange, customer }: { open: boolean; onOpenChange: (o: boolean) => void; customer: Customer | null }) {
  const qc = useQueryClient()
  const isEdit = !!customer
  const [form, setForm] = useState(() => ({
    name: customer?.name || '',
    email: customer?.email || '',
    phone: customer?.phone || '',
    docNumber: customer?.docNumber || '',
    address: customer?.address || '',
    notes: customer?.notes || '',
    type: customer?.type || 'PESSOA_NATURAL',
  }))

  const mutation = useMutation({
    mutationFn: async () => {
      const method = isEdit ? 'PUT' : 'POST'
      const body = isEdit ? { id: customer!.id, ...form } : form
      const res = await fetch('/api/customers', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
    },
    onSuccess: () => {
      toast.success(isEdit ? 'Cliente atualizado' : 'Cliente criado')
      qc.invalidateQueries({ queryKey: ['customers'] })
      onOpenChange(false)
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="text-br-blue">{isEdit ? 'Editar cliente' : 'Novo cliente'}</DialogTitle>
          <DialogDescription>Dados do cliente</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5 col-span-2">
              <Label>Nome / Razão social *</Label>
              <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PESSOA_NATURAL">Pessoa Natural</SelectItem>
                  <SelectItem value="MIPYME">MIPYME</SelectItem>
                  <SelectItem value="EMPRESA">Empresa</SelectItem>
                  <SelectItem value="TCP">TCP</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>NIT / CI / CNPJ / CPF</Label>
              <Input value={form.docNumber} onChange={(e) => setForm({ ...form, docNumber: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Telefone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>E-mail</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label>Endereço</Label>
              <Input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </div>
            <div className="space-y-1.5 col-span-2">
              <Label className="flex items-center gap-1"><FileText className="w-3 h-3" /> Notas internas</Label>
              <Textarea value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} rows={2} />
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="bg-br-green hover:bg-br-green-dark text-white" disabled={!form.name || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Salvando...' : isEdit ? 'Salvar' : 'Criar'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
