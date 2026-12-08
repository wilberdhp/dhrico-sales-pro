'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { usePagedQuery, useDebounced, TablePagination } from '@/lib/table-pagination'
import { useSession } from '@/lib/auth-client'
import { useState, useMemo } from 'react'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Skeleton } from '@/components/ui/skeleton'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { Textarea } from '@/components/ui/textarea'
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table'
import { toast } from 'sonner'
import { Search, Eye, Ban, ReceiptText, CheckCircle2, XCircle, Printer, FileDown } from 'lucide-react'
import type { UserRole } from '@prisma/client'
import { printInvoice, downloadInvoicePdf } from '@/lib/invoice-print'
import { useBranch } from '@/components/shell/branch-context'

interface Sale {
  id: string
  invoiceNumber: string
  customer: { id: string; name: string; docNumber: string | null } | null
  seller: { id: string; name: string; email: string }
  subtotal: number
  discountAmount: number
  taxAmount: number
  total: number
  paymentMethod: string
  status: string
  cancelReason: string | null
  createdAt: string
  items: { id: string; productName: string; sku: string; quantity: number; unitPrice: number; discountPct?: number; totalPrice: number }[]
}

const PAYMENT_LABELS: Record<string, string> = {
  EFECTIVO: 'Dinheiro',
  TARJETA: 'Cartão',
  TRANSFERENCIA: 'Transferência',
  MIXTO: 'Misto',
}

export function SalesHistoryModule() {
  const { data: session } = useSession()
  const role = (session?.user as any)?.role as UserRole
  const canCancel = ['SUPER_ADMIN', 'ADMIN'].includes(role)
  const { activeBranchId } = useBranch()

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('all')
  const [paymentFilter, setPaymentFilter] = useState('all')
  const [viewing, setViewing] = useState<Sale | null>(null)
  const [cancelling, setCancelling] = useState<Sale | null>(null)

  const debouncedSearch = useDebounced(search)

  // Carga diferida: solo la página visible
  const {
    data: sales, total, totalPages, page, pageSize, setPage, setPageSize, isLoading,
  } = usePagedQuery<Sale>(
    ['sales', debouncedSearch, statusFilter, paymentFilter, activeBranchId],
    () => {
      const params = new URLSearchParams({ search: debouncedSearch })
      if (statusFilter !== 'all') params.set('status', statusFilter)
      if (paymentFilter !== 'all') params.set('payment', paymentFilter)
      if (activeBranchId) params.set('branchId', activeBranchId)
      return `/api/sales?${params}`
    },
    (raw) => raw as Sale
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Buscar por número de factura..." className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-9 px-3 rounded-md border border-input bg-background text-sm"
          >
            <option value="all">Todos los estados</option>
            <option value="COMPLETADA">Completadas</option>
            <option value="ANULADA">Anuladas</option>
          </select>
          <select
            value={paymentFilter}
            onChange={(e) => setPaymentFilter(e.target.value)}
            className="h-9 px-3 rounded-md border border-input bg-background text-sm"
          >
            <option value="all">Todos los pagos</option>
            <option value="EFECTIVO">Dinheiro</option>
            <option value="TARJETA">Cartão</option>
            <option value="TRANSFERENCIA">Transferência</option>
          </select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="p-6 space-y-3">{Array.from({ length: 5 }).map((_, i) => <Skeleton key={i} className="h-12" />)}</div>
          ) : !sales || sales.length === 0 ? (
            <div className="p-12 text-center text-muted-foreground">
              <ReceiptText className="w-10 h-10 mx-auto mb-2 opacity-40" />
              Nenhuma venda encontrada
            </div>
          ) : (
            <div className="overflow-x-auto scrollbar-thin">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/50">
                    <TableHead>Factura</TableHead>
                    <TableHead>Cliente</TableHead>
                    {role !== 'VENDEDOR' && <TableHead>Vendedor</TableHead>}
                    <TableHead>Pago</TableHead>
                    <TableHead className="text-right">Total</TableHead>
                    <TableHead>Estado</TableHead>
                    <TableHead>Fecha</TableHead>
                    <TableHead className="text-right">Ações</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sales.map((s) => (
                    <TableRow key={s.id} className={s.status === 'ANULADA' ? 'opacity-50' : ''}>
                      <TableCell className="font-mono text-xs font-semibold">{s.invoiceNumber}</TableCell>
                      <TableCell>{s.customer?.name || 'Consumidor final'}</TableCell>
                      {role !== 'VENDEDOR' && <TableCell className="text-xs">{s.seller.name}</TableCell>}
                      <TableCell><Badge variant="outline" className="text-xs">{PAYMENT_LABELS[s.paymentMethod]}</Badge></TableCell>
                      <TableCell className="text-right font-bold text-br-green">R$ {s.total.toFixed(2)}</TableCell>
                      <TableCell>
                        {s.status === 'COMPLETADA' ? (
                          <Badge className="bg-br-green/15 text-br-green hover:bg-br-green/15">
                            <CheckCircle2 className="w-3 h-3 mr-1" /> Completada
                          </Badge>
                        ) : (
                          <Badge variant="destructive">
                            <XCircle className="w-3 h-3 mr-1" /> Anulada
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">{new Date(s.createdAt).toLocaleString('pt-BR')}</TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-1">
                          <Button size="icon" variant="ghost" onClick={() => setViewing(s)} aria-label="Ver">
                            <Eye className="w-4 h-4" />
                          </Button>
                          {canCancel && s.status === 'COMPLETADA' && (
                            <Button size="icon" variant="ghost" className="text-destructive" onClick={() => setCancelling(s)} aria-label="Anular">
                              <Ban className="w-4 h-4" />
                            </Button>
                          )}
                        </div>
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

      <SaleDetailDialog sale={viewing} onClose={() => setViewing(null)} />
      <CancelSaleDialog sale={cancelling} onClose={() => setCancelling(null)} />
    </div>
  )
}

function SaleDetailDialog({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  if (!sale) return null
  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto scrollbar-thin">
        <DialogHeader>
          <DialogTitle className="text-br-blue flex items-center gap-2">
            <ReceiptText className="w-5 h-5" /> Venta {sale.invoiceNumber}
          </DialogTitle>
          <DialogDescription>Detalhes da venda</DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <div><span className="text-muted-foreground">Cliente:</span> <strong>{sale.customer?.name || 'Consumidor final'}</strong></div>
          <div><span className="text-muted-foreground">Vendedor:</span> <strong>{sale.seller.name}</strong></div>
          <div><span className="text-muted-foreground">Data:</span> {new Date(sale.createdAt).toLocaleString('pt-BR')}</div>
          <div><span className="text-muted-foreground">Pagamento:</span> {PAYMENT_LABELS[sale.paymentMethod]}</div>
        </div>

        <div className="rounded-lg border border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="bg-muted/50">
                <TableHead>Produto</TableHead>
                <TableHead className="text-center">Qtd</TableHead>
                <TableHead className="text-right">Preço</TableHead>
                <TableHead className="text-right">Subtotal</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sale.items.map((it) => (
                <TableRow key={it.id}>
                  <TableCell className="font-medium">{it.productName}</TableCell>
                  <TableCell className="text-center">{it.quantity}</TableCell>
                  <TableCell className="text-right">R$ {it.unitPrice.toFixed(2)}</TableCell>
                  <TableCell className="text-right font-semibold">R$ {it.totalPrice.toFixed(2)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>

        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>R$ {sale.subtotal.toFixed(2)}</span></div>
          {sale.discountAmount > 0 && <div className="flex justify-between text-br-yellow-dark"><span>Desconto</span><span>- R$ {sale.discountAmount.toFixed(2)}</span></div>}
          {sale.taxAmount > 0 && <div className="flex justify-between text-muted-foreground"><span>Imposto</span><span>+ R$ {sale.taxAmount.toFixed(2)}</span></div>}
          <div className="flex justify-between font-bold text-base text-br-blue pt-1 border-t"><span>Total</span><span>R$ {sale.total.toFixed(2)}</span></div>
        </div>

        {sale.status === 'ANULADA' && (
          <div className="rounded-lg bg-destructive/10 border border-destructive/30 p-3 text-sm">
            <div className="font-semibold text-destructive">Venda anululada</div>
            <div className="text-xs text-muted-foreground mt-1">Motivo: {sale.cancelReason}</div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Fechar</Button>
          <Button
            className="bg-br-green hover:bg-br-green-dark text-white"
            onClick={() => printInvoice({
              invoiceNumber: sale.invoiceNumber,
              createdAt: sale.createdAt,
              customer: sale.customer ? {
                name: sale.customer.name,
                docNumber: sale.customer.docNumber,
              } : null,
              seller: { name: sale.seller.name },
              items: sale.items.map((it) => ({
                productName: it.productName,
                sku: it.sku,
                quantity: it.quantity,
                unitPrice: it.unitPrice,
                totalPrice: it.totalPrice,
              })),
              subtotal: sale.subtotal,
              discountAmount: sale.discountAmount,
              taxAmount: sale.taxAmount,
              total: sale.total,
              paymentMethod: sale.paymentMethod,
              status: sale.status,
              cancelReason: sale.cancelReason,
            })}
          >
            <Printer className="w-4 h-4 mr-2" /> Imprimir factura
          </Button>
          <Button
            variant="outline"
            className="border-br-blue/40 text-br-blue hover:bg-br-blue/5"
            onClick={() => downloadInvoicePdf(sale.id)}
          >
            <FileDown className="w-4 h-4 mr-2" /> Baixar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CancelSaleDialog({ sale, onClose }: { sale: Sale | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [reason, setReason] = useState('')

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/sales', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ saleId: sale!.id, reason }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
    },
    onSuccess: () => {
      toast.success('Venda anulada')
      qc.invalidateQueries({ queryKey: ['sales'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      setReason('')
      onClose()
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={!!sale} onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <Ban className="w-5 h-5" /> Anular venda {sale?.invoiceNumber}
          </DialogTitle>
          <DialogDescription>Esta ação é irreversível. O estoque será restaurado e um registro de auditoria será criado.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="rounded-lg bg-muted/40 p-3 text-sm">
            <div>Total: <strong>R$ {sale?.total.toFixed(2)}</strong></div>
            <div>Itens: {sale?.items.length}</div>
          </div>
          <div className="space-y-1.5">
            <Label>Motivo da anulação *</Label>
            <Textarea value={reason} onChange={(e) => setReason(e.target.value)} rows={3} placeholder="Ex.: Erro de registro, devolução do cliente..." />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancelar</Button>
          <Button variant="destructive" disabled={!reason || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Anulando...' : 'Confirmar anulação'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
