'use client'

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useSession } from '@/lib/auth-client'
import { useState, useMemo, useEffect } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { Skeleton } from '@/components/ui/skeleton'
import { ScrollArea } from '@/components/ui/scroll-area'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select'
import { toast } from 'sonner'
import {
  Search, ShoppingCart, Trash2, Plus, Minus, UserPlus, Receipt, Printer, FileDown,
  CreditCard, Banknote, ArrowLeftRight, CheckCircle2, X,
} from 'lucide-react'
import { printInvoice, downloadInvoicePdf } from '@/lib/invoice-print'
import { useBranch } from '@/components/shell/branch-context'

interface CartItem {
  productId: string
  sku: string
  name: string
  unitPrice: number
  costPrice: number
  quantity: number
  stock: number
  discountPct: number
}

interface Product {
  id: string
  sku: string
  barcode: string | null
  name: string
  salePrice: number
  wholesalePrice?: number
  currentStock: number
  category: { id: string; name: string } | null
}

interface Customer {
  id: string
  name: string
  email: string | null
  phone: string | null
  docNumber: string | null
}

export function PosModule() {
  const { data: session } = useSession()
  const role = (session?.user as any)?.role
  const userId = (session?.user as any)?.id
  const userBranchId = (session?.user as any)?.branchId
  const { activeBranchId } = useBranch()
  // Admin/SuperAdmin usan activeBranchId; demais roles usam userBranchId
  const branchId = activeBranchId || userBranchId
  const qc = useQueryClient()

  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<CartItem[]>([])
  const [customerId, setCustomerId] = useState<string>('')
  const [discountPct, setDiscountPct] = useState(0)
  const [taxPct, setTaxPct] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState<'EFECTIVO' | 'TARJETA' | 'TRANSFERENCIA' | 'MIXTO'>('EFECTIVO')
  const [notes, setNotes] = useState('')
  const [newCustomerOpen, setNewCustomerOpen] = useState(false)
  const [lastSale, setLastSale] = useState<any>(null)
  const [ticketOpen, setTicketOpen] = useState(false)

  // Work hours check
  const { data: settings } = useQuery<any>({
    queryKey: ['settings'],
    queryFn: async () => {
      const res = await fetch('/api/settings')
      if (!res.ok) return null
      return res.json()
    },
  })

  const workBlocked = useMemo(() => {
    if (!settings?.enforceWorkHours || role !== 'VENDEDOR') return false
    if (!settings.workStart || !settings.workEnd) return false
    const now = new Date()
    const hh = now.getHours().toString().padStart(2, '0')
    const mm = now.getMinutes().toString().padStart(2, '0')
    const current = `${hh}:${mm}`
    return current < settings.workStart || current > settings.workEnd
  }, [settings, role])

  // Search products
  const { data: products, isLoading } = useQuery<Product[]>({
    queryKey: ['products', search, activeBranchId],
    queryFn: async () => {
      const params = new URLSearchParams({ search, limit: '50' })
      if (activeBranchId) params.set('branchId', activeBranchId)
      const res = await fetch(`/api/products?${params}`)
      if (!res.ok) throw new Error('Falha ao carregar produtos')
      return res.json()
    },
  })

  // Customers
  const { data: customers, refetch: refetchCustomers } = useQuery<Customer[]>({
    queryKey: ['customers', activeBranchId],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (activeBranchId) params.set('branchId', activeBranchId)
      const res = await fetch(`/api/customers?${params}`)
      if (!res.ok) return []
      return res.json()
    },
  })

  function addToCart(p: Product) {
    setCart((prev) => {
      const existing = prev.find((i) => i.productId === p.id)
      if (existing) {
        if (existing.quantity + 1 > p.currentStock + 100) {
          toast.error(`Estoque insuficiente para ${p.name}`)
          return prev
        }
        return prev.map((i) => i.productId === p.id ? { ...i, quantity: i.quantity + 1 } : i)
      }
      return [
        ...prev,
        {
          productId: p.id,
          sku: p.sku,
          name: p.name,
          unitPrice: p.salePrice,
          costPrice: 0, // não disponível para vendedor
          quantity: 1,
          stock: p.currentStock,
          discountPct: 0,
        },
      ]
    })
  }

  function updateQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => i.productId === productId ? { ...i, quantity: Math.max(0, i.quantity + delta) } : i)
        .filter((i) => i.quantity > 0)
    )
  }

  function setQty(productId: string, qty: number) {
    setCart((prev) =>
      prev
        .map((i) => i.productId === productId ? { ...i, quantity: Math.max(0, qty) } : i)
        .filter((i) => i.quantity > 0)
    )
  }

  function removeItem(productId: string) {
    setCart((prev) => prev.filter((i) => i.productId !== productId))
  }

  function setItemDiscount(productId: string, pct: number) {
    setCart((prev) => prev.map((i) => i.productId === productId ? { ...i, discountPct: Math.max(0, Math.min(100, pct)) } : i))
  }

  const totals = useMemo(() => {
    const subtotal = cart.reduce((s, i) => s + i.unitPrice * i.quantity * (1 - i.discountPct / 100), 0)
    const discountAmount = subtotal * (discountPct / 100)
    const taxedBase = subtotal - discountAmount
    const taxAmount = taxedBase * (taxPct / 100)
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      discountAmount: Math.round(discountAmount * 100) / 100,
      taxAmount: Math.round(taxAmount * 100) / 100,
      total: Math.round((taxedBase + taxAmount) * 100) / 100,
    }
  }, [cart, discountPct, taxPct])

  const saleMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/sales', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerId: customerId || null,
          items: cart.map((i) => ({
            productId: i.productId,
            quantity: i.quantity,
            unitPrice: i.unitPrice,
            discountPct: i.discountPct,
          })),
          discountPct,
          taxPct,
          paymentMethod,
          notes,
          branchId,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Falha ao registrar venda')
      return data
    },
    onSuccess: (data) => {
      toast.success(`Venda ${data.invoiceNumber} registrada!`)
      setLastSale(data)
      setTicketOpen(true)
      setCart([])
      setCustomerId('')
      setDiscountPct(0)
      setNotes('')
      qc.invalidateQueries({ queryKey: ['products'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e: any) => toast.error(e.message),
  })

  function checkout() {
    if (cart.length === 0) {
      toast.error('Carrinho vazio')
      return
    }
    saleMutation.mutate()
  }

  if (workBlocked) {
    return (
      <Card className="border-br-yellow/40 bg-br-yellow/5">
        <CardContent className="p-8 text-center space-y-3">
          <div className="w-14 h-14 rounded-full bg-br-yellow/20 mx-auto flex items-center justify-center">
            <X className="w-7 h-7 text-br-yellow-dark" />
          </div>
          <h3 className="font-bold text-br-blue">POS bloqueado — fora do horário laboral</h3>
          <p className="text-sm text-muted-foreground">
            O administrador configurou o horário permitido para vendas: <strong>{settings?.workStart} às {settings?.workEnd}</strong>.
            <br />Volte dentro deste intervalo para registrar vendas.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="grid lg:grid-cols-3 gap-4 h-full min-h-0">
      {/* Catálogo */}
      <div className="lg:col-span-2 flex flex-col gap-3 min-h-0">
        <div className="relative shrink-0">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground" />
          <Input
            placeholder="Buscar produto por SKU, código de barras ou nome..."
            className="pl-10 h-12 text-base"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
        </div>

        <Card className="flex-1 min-h-0 flex flex-col">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm text-br-blue flex items-center justify-between">
              <span>Produtos encontrados</span>
              <Badge variant="outline">{products?.length || 0} itens</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex-1 p-0 overflow-hidden min-h-0">
            <ScrollArea className="h-full scrollbar-thin">
              {isLoading ? (
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-24" />)}
                </div>
              ) : !products || products.length === 0 ? (
                <div className="p-12 text-center text-muted-foreground text-sm">
                  Nenhum produto encontrado. Busque por nome, SKU ou código de barras.
                </div>
              ) : (
                <div className="p-4 grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {products.map((p) => {
                    const lowStock = p.currentStock <= 0
                    return (
                      <button
                        key={p.id}
                        onClick={() => addToCart(p)}
                        disabled={lowStock}
                        className="group text-left p-3 rounded-xl border border-border bg-card hover:border-br-green hover:shadow-md transition-all disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        <div className="flex items-start justify-between gap-2 mb-1.5">
                          <Badge variant="outline" className="text-[10px] font-mono">{p.sku}</Badge>
                          {p.currentStock <= 5 && (
                            <Badge className="text-[10px] bg-br-yellow/30 text-br-yellow-dark hover:bg-br-yellow/30">
                              {p.currentStock} un.
                            </Badge>
                          )}
                        </div>
                        <div className="font-medium text-sm leading-tight line-clamp-2 mb-2 min-h-[2.5rem]">
                          {p.name}
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-br-green">R$ {p.salePrice.toFixed(2)}</span>
                          <span className="text-xs text-muted-foreground group-hover:text-br-green">
                            <Plus className="w-3 h-3 inline" /> Add
                          </span>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
            </ScrollArea>
          </CardContent>
        </Card>
      </div>

      {/* Carrinho */}
      <div className="flex flex-col min-h-0">
        <Card className="flex-1 flex flex-col min-h-0">
          <CardHeader className="pb-3 border-b">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm text-br-blue flex items-center gap-2">
                <ShoppingCart className="w-4 h-4" />
                Carrinho
                <Badge variant="secondary">{cart.length}</Badge>
              </CardTitle>
              {cart.length > 0 && (
                <Button size="sm" variant="ghost" className="text-destructive h-7 text-xs" onClick={() => setCart([])}>
                  Limpar
                </Button>
              )}
            </div>
          </CardHeader>

          <CardContent className="flex-1 p-0 overflow-hidden min-h-0">
            <ScrollArea className="h-full scrollbar-thin">
              {cart.length === 0 ? (
                <div className="p-8 text-center text-muted-foreground text-sm">
                  <ShoppingCart className="w-8 h-8 mx-auto mb-2 opacity-30" />
                  Adicione produtos ao carrinho
                </div>
              ) : (
                <div className="p-3 space-y-2">
                  {cart.map((item) => (
                    <div key={item.productId} className="p-2.5 rounded-lg bg-muted/40 border border-border">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="font-medium text-sm leading-tight line-clamp-2 flex-1">{item.name}</div>
                        <Button size="icon" variant="ghost" className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive" onClick={() => removeItem(item.productId)}>
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1">
                          <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQty(item.productId, -1)}>
                            <Minus className="w-3 h-3" />
                          </Button>
                          <Input
                            type="number"
                            value={item.quantity}
                            onChange={(e) => setQty(item.productId, parseInt(e.target.value) || 0)}
                            className="h-6 w-12 text-center text-xs px-0"
                          />
                          <Button size="icon" variant="outline" className="h-6 w-6" onClick={() => updateQty(item.productId, 1)}>
                            <Plus className="w-3 h-3" />
                          </Button>
                        </div>
                        <div className="text-right">
                          <div className="text-xs text-muted-foreground">R$ {item.unitPrice.toFixed(2)} × {item.quantity}</div>
                          <div className="font-bold text-sm text-br-blue">
                            R$ {(item.unitPrice * item.quantity * (1 - item.discountPct / 100)).toFixed(2)}
                          </div>
                        </div>
                      </div>
                      {role !== 'VENDEDOR' && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <Label className="text-[10px] text-muted-foreground">Desc. %:</Label>
                          <Input
                            type="number"
                            min="0"
                            max="100"
                            value={item.discountPct}
                            onChange={(e) => setItemDiscount(item.productId, parseFloat(e.target.value) || 0)}
                            className="h-6 w-16 text-xs px-1"
                          />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </ScrollArea>
          </CardContent>

          {/* Totais + checkout */}
          {cart.length > 0 && (
            <div className="border-t p-3 space-y-3 bg-card">
              {/* Cliente */}
              <div className="space-y-1.5">
                <Label className="text-xs flex items-center justify-between">
                  Cliente
                  <Button size="sm" variant="ghost" className="h-6 text-xs p-0 text-br-green" onClick={() => setNewCustomerOpen(true)}>
                    <UserPlus className="w-3 h-3 mr-1" /> Novo
                  </Button>
                </Label>
                <Select value={customerId || 'none'} onValueChange={(v) => setCustomerId(v === 'none' ? '' : v)}>
                  <SelectTrigger className="h-9 text-sm"><SelectValue placeholder="Consumidor final" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">Consumidor final</SelectItem>
                    {customers?.map((c) => (
                      <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Pagamento */}
              <div className="space-y-1.5">
                <Label className="text-xs">Forma de pagamento</Label>
                <div className="grid grid-cols-3 gap-1">
                  {[
                    { v: 'EFECTIVO', l: 'Dinheiro', icon: <Banknote className="w-3.5 h-3.5" /> },
                    { v: 'TARJETA', l: 'Cartão', icon: <CreditCard className="w-3.5 h-3.5" /> },
                    { v: 'TRANSFERENCIA', l: 'Transf.', icon: <ArrowLeftRight className="w-3.5 h-3.5" /> },
                  ].map((p) => (
                    <Button
                      key={p.v}
                      type="button"
                      variant={paymentMethod === p.v ? 'default' : 'outline'}
                      size="sm"
                      className={`h-9 text-xs ${paymentMethod === p.v ? 'bg-br-green hover:bg-br-green-dark text-white' : ''}`}
                      onClick={() => setPaymentMethod(p.v as any)}
                    >
                      {p.icon}
                      <span className="ml-1">{p.l}</span>
                    </Button>
                  ))}
                </div>
              </div>

              {/* Desconto global (só admin) */}
              {role !== 'VENDEDOR' && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label className="text-xs">Desconto global %</Label>
                    <Input
                      type="number"
                      min="0"
                      max="100"
                      value={discountPct}
                      onChange={(e) => setDiscountPct(Math.max(0, Math.min(100, parseFloat(e.target.value) || 0)))}
                      className="h-9 text-sm"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">Imposto %</Label>
                    <Input
                      type="number"
                      min="0"
                      value={taxPct}
                      onChange={(e) => setTaxPct(Math.max(0, parseFloat(e.target.value) || 0))}
                      className="h-9 text-sm"
                    />
                  </div>
                </div>
              )}

              <Separator />

              <div className="space-y-1 text-sm">
                <div className="flex justify-between text-muted-foreground">
                  <span>Subtotal</span><span>R$ {totals.subtotal.toFixed(2)}</span>
                </div>
                {totals.discountAmount > 0 && (
                  <div className="flex justify-between text-br-yellow-dark">
                    <span>Desconto ({discountPct}%)</span><span>- R$ {totals.discountAmount.toFixed(2)}</span>
                  </div>
                )}
                {totals.taxAmount > 0 && (
                  <div className="flex justify-between text-muted-foreground">
                    <span>Imposto ({taxPct}%)</span><span>+ R$ {totals.taxAmount.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between font-bold text-base text-br-blue pt-1">
                  <span>Total</span><span>R$ {totals.total.toFixed(2)}</span>
                </div>
              </div>

              <Button
                className="w-full bg-br-green hover:bg-br-green-dark text-white font-semibold h-11"
                onClick={checkout}
                disabled={saleMutation.isPending}
              >
                {saleMutation.isPending ? (
                  <>Registrando...</>
                ) : (
                  <>
                    <Receipt className="w-4 h-4 mr-2" />
                    Finalizar venda
                  </>
                )}
              </Button>
            </div>
          )}
        </Card>
      </div>

      {/* New customer dialog */}
      <NewCustomerDialog
        open={newCustomerOpen}
        onOpenChange={setNewCustomerOpen}
        onCreated={(id) => {
          setCustomerId(id)
          refetchCustomers()
        }}
      />

      {/* Ticket modal */}
      <TicketDialog
        open={ticketOpen}
        onOpenChange={setTicketOpen}
        sale={lastSale}
        customerName={customers?.find((c) => c.id === customerId)?.name || 'Consumidor final'}
      />
    </div>
  )
}

function NewCustomerDialog({
  open, onOpenChange, onCreated,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  onCreated: (id: string) => void
}) {
  const [form, setForm] = useState({
    name: '', email: '', phone: '', docNumber: '', address: '',
    type: 'PESSOA_NATURAL' as const,
  })

  const mutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/customers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error)
      return data
    },
    onSuccess: (data) => {
      toast.success('Cliente criado')
      onCreated(data.id)
      onOpenChange(false)
      setForm({ name: '', email: '', phone: '', docNumber: '', address: '', type: 'PESSOA_NATURAL' })
    },
    onError: (e: any) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="text-br-blue">Novo cliente (rápido)</DialogTitle>
          <DialogDescription>Crie um cliente para associar à venda</DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div className="space-y-1.5">
            <Label>Nome *</Label>
            <Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Telefone</Label>
              <Input value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Documento</Label>
              <Input value={form.docNumber} onChange={(e) => setForm({ ...form, docNumber: e.target.value })} />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>E-mail</Label>
              <Input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
            </div>
            <div className="space-y-1.5">
              <Label>Tipo</Label>
              <Select value={form.type} onValueChange={(v) => setForm({ ...form, type: v as any })}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="PESSOA_NATURAL">Pessoa Natural</SelectItem>
                  <SelectItem value="MIPYME">MIPYME</SelectItem>
                  <SelectItem value="EMPRESA">Empresa</SelectItem>
                  <SelectItem value="TCP">TCP</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button className="bg-br-green hover:bg-br-green-dark text-white" disabled={!form.name || mutation.isPending} onClick={() => mutation.mutate()}>
            {mutation.isPending ? 'Criando...' : 'Criar cliente'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function TicketDialog({
  open, onOpenChange, sale, customerName,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  sale: any
  customerName: string
}) {
  if (!sale) return null
  const symbol = 'R$'

  function handlePrint() {
    printInvoice({
      invoiceNumber: sale.invoiceNumber,
      createdAt: sale.createdAt,
      customer: { name: customerName },
      seller: { name: (sale.sellerName as string) || 'Vendedor' },
      items: (sale.items || []).map((it: any) => ({
        productName: it.productName,
        sku: it.sku,
        quantity: it.quantity,
        unitPrice: it.unitPrice,
        discountPct: it.discountPct || 0,
        totalPrice: it.totalPrice,
      })),
      subtotal: sale.subtotal,
      discountAmount: sale.discountAmount,
      discountPct: sale.discountPct,
      taxAmount: sale.taxAmount,
      taxPct: sale.taxPct,
      total: sale.total,
      paymentMethod: sale.paymentMethod,
      status: sale.status,
      notes: sale.notes,
    })
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-br-blue flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-br-green" />
            Venda registrada
          </DialogTitle>
          <DialogDescription>Nº {sale.invoiceNumber}</DialogDescription>
        </DialogHeader>

        <div className="rounded-lg border border-border p-4 space-y-3 bg-muted/30">
          <div className="text-center pb-2 border-b border-border">
            <div className="font-bold text-br-blue">DHRICO I & E</div>
            <div className="text-xs text-muted-foreground">CNPJ: 12.345.678/0001-90</div>
            <div className="text-xs text-muted-foreground">Av. Paulista, 1000 — São Paulo, SP</div>
          </div>

          <div className="text-xs space-y-1">
            <div className="flex justify-between"><span className="text-muted-foreground">Nº:</span><strong>{sale.invoiceNumber}</strong></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Data:</span><span>{new Date(sale.createdAt).toLocaleString('pt-BR')}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Cliente:</span><span>{customerName}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Pagamento:</span><span>{sale.paymentMethod}</span></div>
          </div>

          <Separator />

          <div className="space-y-1 text-xs">
            {sale.items?.map((it: any) => (
              <div key={it.id} className="flex justify-between gap-2">
                <span className="flex-1">{it.quantity}× {it.productName}</span>
                <span>{symbol} {it.totalPrice.toFixed(2)}</span>
              </div>
            ))}
          </div>

          <Separator />

          <div className="space-y-1 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Subtotal</span><span>{symbol} {sale.subtotal.toFixed(2)}</span></div>
            {sale.discountAmount > 0 && (
              <div className="flex justify-between text-br-yellow-dark"><span>Desconto</span><span>- {symbol} {sale.discountAmount.toFixed(2)}</span></div>
            )}
            {sale.taxAmount > 0 && (
              <div className="flex justify-between text-muted-foreground"><span>Imposto</span><span>+ {symbol} {sale.taxAmount.toFixed(2)}</span></div>
            )}
            <div className="flex justify-between font-bold text-base text-br-blue pt-1"><span>Total</span><span>{symbol} {sale.total.toFixed(2)}</span></div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Fechar</Button>
          <Button variant="outline" className="border-br-blue/40 text-br-blue hover:bg-br-blue/5" onClick={() => downloadInvoicePdf(sale.id)}>
            <FileDown className="w-4 h-4 mr-2" /> Baixar PDF
          </Button>
          <Button className="bg-br-green hover:bg-br-green-dark text-white" onClick={handlePrint}>
            <Printer className="w-4 h-4 mr-2" /> Imprimir
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
