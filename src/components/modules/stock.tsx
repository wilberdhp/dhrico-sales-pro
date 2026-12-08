'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePagedQuery, useDebounced, TablePagination } from '@/lib/table-pagination'
import { useState, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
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
import { ArrowLeftRight, ArrowDownCircle, ArrowUpCircle, Sliders, Plus, TrendingUp, TrendingDown } from 'lucide-react'
import { useBranch } from '@/components/shell/branch-context'

interface Movement {
  id: string
  productId: string
  type: string
  quantity: number
  reason: string | null
  reference: string | null
  createdAt: string
  product: { id: string; name: string; sku: string }
  user: { id: string; name: string } | null
}

const TYPE_LABELS: Record<string, string> = {
  ENTRADA: 'Entrada',
  SALIDA: 'Saída',
  AJUSTE: 'Ajuste',
  COMPRA: 'Compra',
  VENTA: 'Venda',
  ANULACION: 'Anulação',
}

const TYPE_ICONS: Record<string, any> = {
  ENTRADA: ArrowDownCircle,
  SALIDA: ArrowUpCircle,
  AJUSTE: Sliders,
  COMPRA: ArrowDownCircle,
  VENTA: ArrowUpCircle,
  ANULACION: ArrowDownCircle,
}

export function StockModule() {
  const [open, setOpen] = useState(false)
  const [filter, setFilter] = useState('all')
  const { activeBranchId } = useBranch()

  // Carga diferida: solo la página visible
  const {
    data: movements, total, totalPages, page, pageSize, setPage, setPageSize, isLoading,
  } = usePagedQuery<Movement>(
    ['movements', filter, activeBranchId],
    () => {
      const params = new URLSearchParams()
      if (filter !== 'all') params.set('type', filter)
      if (activeBranchId) params.set('branchId', activeBranchId)
      return `/api/stock-movements?${params}`
    },
    (raw) => raw as Movement
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3 justify-between">
        <div className="flex gap-2 flex-wrap">
          {['all', 'ENTRADA', 'SALIDA', 'AJUSTE', 'COMPRA', 'VENTA', 'ANULACION'].map((t) => (
            <Button
              key={t}
              size="sm"
              variant={filter === t ? 'default' : 'outline'}
              className={filter === t ? 'bg-br-green hover:bg-br-green-dark text-white' : ''}
              onClick={() => setFilter(t)}
            >
              {t === 'all' ? 'Todos' : TYPE_LABELS[t]}
            </Button>
          ))}
        </div>
        <Button onClick={() => setOpen(true)} className="bg-br-green hover:bg-br-green-dark text-white">
          <Plus className="w-4 h-4 mr-2" /> Novo movimento
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm text-br-blue flex items-center gap-2">
            <ArrowLeftRight className="w-4 h-4" /> Histórico de movimentações
          </CardTitle>
          <CardDescription>{movements?.length || 0} registros</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : !movements || movements.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <ArrowLeftRight className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Nenhum movimento encontrado
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Tipo</TableHead>
                    <TableHead>Produto</TableHead>
                    <TableHead className="text-center">Qtd</TableHead>
                    <TableHead>Motivo</TableHead>
                    <TableHead>Referência</TableHead>
                    <TableHead>Usuário</TableHead>
                    <TableHead>Data</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((m) => {
                    const Icon = TYPE_ICONS[m.type] || ArrowLeftRight
                    const positive = m.quantity > 0
                    return (
                      <TableRow key={m.id}>
                        <TableCell>
                          <Badge variant="outline" className={`text-xs ${positive ? 'border-br-green/40 text-br-green' : 'border-destructive/40 text-destructive'}`}>
                            <Icon className="w-3 h-3 mr-1" />
                            {TYPE_LABELS[m.type]}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{m.product.name}</div>
                          <div className="text-xs text-muted-foreground font-mono">{m.product.sku}</div>
                        </TableCell>
                        <TableCell className={`text-center font-bold ${positive ? 'text-br-green' : 'text-destructive'}`}>
                          {positive ? '+' : ''}{m.quantity}
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground max-w-xs truncate">{m.reason || '—'}</TableCell>
                        <TableCell className="text-xs font-mono">{m.reference || '—'}</TableCell>
                        <TableCell className="text-xs">{m.user?.name || '—'}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">{new Date(m.createdAt).toLocaleString('pt-BR')}</TableCell>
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

      <MovementDialog open={open} onOpenChange={setOpen} />
    </div>
  )
}

function MovementDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient()
  const [form, setForm] = useState<{
    productId: string
    type: string
    quantity: number
    reason: string
    reference: string
  }>({
    productId: '', type: 'ENTRADA' as const, quantity: 1, reason: '', reference: '',
  })

  const { data: products } = useQuery({
    queryKey: ['products-stock', ''],
    queryFn: async () => {
      const res = await fetch('/api/products?limit=500')
      if (!res.ok) return []
      return res.json()
    },
  })

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/stock-movements', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
    },
    onSuccess: () => {
      toast.success('Movimento registrado')
      qc.invalidateQueries({ queryKey: ['movements'] })
      qc.invalidateQueries({ queryKey: ['products'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      setForm({ productId: '', type: 'ENTRADA', quantity: 1, reason: '', reference: '' })
      onOpenChange(false)
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-br-blue">Nova movimentação de estoque</DialogTitle>
          <DialogDescription>Registre entrada, saída ou ajuste</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label>Produto *</Label>
            <Select value={form.productId} onValueChange={(v) => setForm({ ...form, productId: v })}>
              <SelectTrigger><SelectValue placeholder="Selecione o produto" /></SelectTrigger>
              <SelectContent>
                {products?.map((p: any) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name} (SKU: {p.sku}, Estoque: {p.currentStock})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as any })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="ENTRADA">Entrada</SelectItem>
                  <SelectItem value="SALIDA">Saída</SelectItem>
                  <SelectItem value="AJUSTE">Ajuste (+/-)</SelectItem>
                  <SelectItem value="COMPRA">Compra</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Quantidade</Label>
              <Input
                type="number"
                value={form.quantity}
                onChange={(e) => setForm({ ...form, quantity: parseInt(e.target.value) || 0 })}
                min={form.type === 'AJUSTE' ? undefined : 1}
              />
              <p className="text-[10px] text-muted-foreground">
                {form.type === 'SALIDA' ? 'Use positivo; o sistema converte para saída.' : ''}
                {form.type === 'AJUSTE' ? 'Positivo ou negativo.' : ''}
              </p>
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo</Label>
            <Textarea value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} rows={2} placeholder="Ex.: Recebimento de fornecedor, perda, ajuste de inventário..." />
          </div>
          <div className="space-y-1.5">
            <Label>Referência (opcional)</Label>
            <Input value={form.reference} onChange={(e) => setForm({ ...form, reference: e.target.value })} placeholder="NF, ordem de compra..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button
            className="bg-br-green hover:bg-br-green-dark text-white"
            disabled={!form.productId || !form.quantity || mutation.isPending}
            onClick={() => mutation.mutate()}
          >
            {mutation.isPending ? 'Registrando...' : 'Registrar movimento'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
