'use client'

import { useQuery } from '@tanstack/react-query'
import { useSession } from '@/lib/auth-client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Progress } from '@/components/ui/progress'
import {
  TrendingUp, TrendingDown, DollarSign, ShoppingBag, Package, AlertTriangle,
  Receipt, Percent, Trophy, ArrowLeftRight, Boxes, Crown, Wallet,
} from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, Tooltip, CartesianGrid,
  BarChart, Bar, PieChart, Pie, Cell, Legend, LineChart, Line,
} from 'recharts'
import type { ModuleKey } from '@/lib/i18n/modules'
import { useBranch } from '@/components/shell/branch-context'

interface DashboardData {
  role: string
  kpis: any
  trend: { date: string; total: number; count: number }[]
  topProducts: { id: string; name: string; quantity: number; revenue: number }[]
  salesByCategory: { name: string; value: number }[]
  salesBySeller: { name: string; total: number; count: number }[] | null
  salesByPayment: { name: string; value: number }[]
  lowStockProducts: any[] | null
  recentMovements?: any[]
  // Avançado (Contador/Admin/Super Admin)
  periodComparison?: {
    current: { month: string; revenue: number; cost: number; margin: number; marginPct: number; discount: number; tax: number; salesCount: number }
    previous: { month: string; revenue: number; salesCount: number }
    revenueGrowthPct: number | null
  } | null
  marginsByCategory?: { name: string; revenue: number; cost: number; margin: number; marginPct: number; quantity: number }[] | null
  weeklyComparison?: { week: string; revenue: number; count: number }[] | null
  dailyEvolution?: { date: string; revenue: number; cost: number; margin: number }[] | null
  canSeeFinancial: boolean
  canSeeCost: boolean
}

const COLORS = ['#009739', '#fedd00', '#002776', '#00b04f', '#1a3a8a', '#ffe93f']

function formatCurrency(value: number, symbol = 'R$') {
  return `${symbol} ${value.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatDateBR(iso: string) {
  const [, m, d] = iso.split('-')
  return `${d}/${m}`
}

export function DashboardModule({ onNavigate }: { onNavigate: (m: ModuleKey) => void }) {
  const { data: session } = useSession()
  const role = (session?.user as any)?.role as string
  const { activeBranchId } = useBranch()

  const { data, isLoading } = useQuery<DashboardData>({
    queryKey: ['dashboard', role, activeBranchId],
    queryFn: async () => {
      const params = new URLSearchParams()
      if (activeBranchId) params.set('branchId', activeBranchId)
      const res = await fetch(`/api/dashboard?${params}`)
      if (!res.ok) throw new Error('Falha ao carregar dashboard')
      return res.json()
    },
    refetchInterval: 60_000,
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-32" />
          ))}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Skeleton className="h-80" />
          <Skeleton className="h-80" />
        </div>
      </div>
    )
  }

  if (!data) return null

  // Almacenista: dashboard de inventario
  if (role === 'ALMACENISTA') {
    return <WarehouseDashboard data={data} onNavigate={onNavigate} />
  }

  const k = data.kpis
  const isSeller = role === 'VENDEDOR'

  return (
    <div className="space-y-6">
      {/* Hero banner */}
      <div className="rounded-2xl bg-br-gradient p-5 sm:p-6 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-br-yellow/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/logo-dhrico.png"
              alt="DHRICO"
              className="h-14 w-auto rounded-lg bg-white p-1.5 shadow-md hidden sm:block"
            />
            <div>
              <h2 className="text-2xl font-bold mb-1">Olá, {session?.user?.name?.split(' ')[0]}! 👋</h2>
              <p className="text-white/85 text-sm">
                {isSeller
                  ? 'Aqui estão suas métricas de vendas hoje.'
                  : data.canSeeFinancial
                  ? 'Visão financeira e operacional completa do negócio.'
                  : 'Visão geral de operações.'}
              </p>
            </div>
          </div>
          {isSeller && (
            <Button
              className="bg-br-yellow text-br-blue hover:bg-br-yellow-light font-semibold"
              onClick={() => onNavigate('pos')}
            >
              <ShoppingBag className="w-4 h-4 mr-2" />
              Iniciar venda
            </Button>
          )}
        </div>
      </div>

      {/* KPIs principais */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard
          title="Vendas hoje"
          value={formatCurrency(k.todayTotal)}
          sub={`${k.todayCount} ${k.todayCount === 1 ? 'venda' : 'vendas'}`}
          icon={<DollarSign className="w-5 h-5" />}
          color="br-green"
        />
        <KpiCard
          title="Vendas no mês"
          value={formatCurrency(k.monthTotal)}
          sub={`${k.monthCount} vendas`}
          icon={<Receipt className="w-5 h-5" />}
          color="br-blue"
        />
        <KpiCard
          title="Ticket médio"
          value={formatCurrency(k.avgTicket)}
          sub="por venda hoje"
          icon={<Wallet className="w-5 h-5" />}
          color="br-yellow-dark"
        />
        {!isSeller && k.marginPct !== null ? (
          <KpiCard
            title="Margem estimada"
            value={`${k.marginPct.toFixed(1)}%`}
            sub="últimos 30 dias"
            icon={<Percent className="w-5 h-5" />}
            color="br-green-light"
          />
        ) : (
          <KpiCard
            title="Vendas no ano"
            value={formatCurrency(k.yearTotal)}
            sub={`${k.yearCount} vendas`}
            icon={<Trophy className="w-5 h-5" />}
            color="br-green-light"
          />
        )}
      </div>

      {/* Charts row 1 */}
      <div className="grid gap-4 lg:grid-cols-3">
        {/* Trend */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-br-green" />
              Tendência de vendas — últimos 14 dias
            </CardTitle>
            <CardDescription>Receita total diária</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <AreaChart data={data.trend}>
                <defs>
                  <linearGradient id="colorTotal" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#009739" stopOpacity={0.5} />
                    <stop offset="95%" stopColor="#009739" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tickFormatter={formatDateBR} tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={(v) => `R$${v}`} />
                <Tooltip
                  formatter={(v: any) => formatCurrency(v)}
                  labelFormatter={(l) => `Data: ${formatDateBR(l as string)}`}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <Area
                  type="monotone"
                  dataKey="total"
                  stroke="#009739"
                  strokeWidth={2.5}
                  fill="url(#colorTotal)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Payment methods */}
        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Wallet className="w-5 h-5 text-br-yellow-dark" />
              Por pagamento
            </CardTitle>
            <CardDescription>Últimos 30 dias</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={data.salesByPayment}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={90}
                  innerRadius={45}
                  paddingAngle={3}
                >
                  {data.salesByPayment.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => formatCurrency(v)} />
                <Legend
                  wrapperStyle={{ fontSize: 12 }}
                  formatter={(v) => v.replace('EFECTIVO', 'Dinheiro').replace('TARJETA', 'Cartão').replace('TRANSFERENCIA', 'Transferência')}
                />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Charts row 2 */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Top products */}
        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Trophy className="w-5 h-5 text-br-yellow-dark" />
              Produtos mais vendidos
            </CardTitle>
            <CardDescription>Top 5 — últimos 30 dias</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={data.topProducts} layout="vertical" margin={{ left: 10 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis type="number" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={130}
                  tick={{ fontSize: 11 }}
                  stroke="#64748b"
                />
                <Tooltip
                  formatter={(v: any, n: any) => (n === 'quantity' ? `${v} un.` : formatCurrency(v))}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }}
                />
                <Bar dataKey="quantity" fill="#009739" radius={[0, 6, 6, 0]} name="Quantidade" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>

        {/* Sales by category */}
        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Package className="w-5 h-5 text-br-green" />
              Vendas por categoria
            </CardTitle>
            <CardDescription>Últimos 30 dias</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={280}>
              <PieChart>
                <Pie
                  data={data.salesByCategory}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={100}
                  label={(e: any) => `${e.name}`}
                  labelLine={false}
                >
                  {data.salesByCategory.map((_, i) => (
                    <Cell key={i} fill={COLORS[i % COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip formatter={(v: any) => formatCurrency(v)} />
              </PieChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>

      {/* Charts row 3 — vendedor ou admin */}
      {data.salesBySeller && (
        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Crown className="w-5 h-5 text-br-yellow-dark" />
              Vendas por vendedor
            </CardTitle>
            <CardDescription>Últimos 30 dias</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={data.salesBySeller}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={(v) => `R$${v}`} />
                <Tooltip formatter={(v: any) => formatCurrency(v)} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="total" fill="#002776" radius={[6, 6, 0, 0]} name="Total" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      )}

      {/* ============ DASHBOARD AVANÇADO — CONTADOR / ADMIN ============ */}
      {data.periodComparison && <AdvancedFinancial data={data} />}

      {/* Low stock */}
      {data.lowStockProducts && data.lowStockProducts.length > 0 && (
        <Card className="border-br-yellow/40">
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-br-yellow-dark" />
              Alerta de estoque baixo
            </CardTitle>
            <CardDescription>
              {data.lowStockProducts.length} produto(s) com estoque igual ou abaixo do mínimo
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.lowStockProducts.slice(0, 5).map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 p-3 rounded-lg bg-br-yellow/10 border border-br-yellow/30">
                  <div className="w-10 h-10 rounded-lg bg-br-yellow/30 flex items-center justify-center">
                    <Package className="w-5 h-5 text-br-yellow-dark" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{p.name}</div>
                    <div className="text-xs text-muted-foreground">SKU: {p.sku}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-br-yellow-dark">{p.currentStock} un.</div>
                    <div className="text-xs text-muted-foreground">mín: {p.minStock}</div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

const KPI_COLOR_CLASSES: Record<string, { bg: string; text: string }> = {
  'br-green': { bg: 'bg-br-green/15', text: 'text-br-green' },
  'br-green-light': { bg: 'bg-br-green-light/20', text: 'text-br-green-dark' },
  'br-green-dark': { bg: 'bg-br-green-dark/15', text: 'text-br-green-dark' },
  'br-yellow': { bg: 'bg-br-yellow/25', text: 'text-br-yellow-dark' },
  'br-yellow-dark': { bg: 'bg-br-yellow-dark/15', text: 'text-br-yellow-dark' },
  'br-blue': { bg: 'bg-br-blue/10', text: 'text-br-blue' },
  'br-blue-light': { bg: 'bg-br-blue-light/15', text: 'text-br-blue' },
}

function KpiCard({
  title,
  value,
  sub,
  icon,
  color,
}: {
  title: string
  value: string
  sub: string
  icon: React.ReactNode
  color: string
}) {
  const cls = KPI_COLOR_CLASSES[color] || KPI_COLOR_CLASSES['br-green']
  return (
    <Card className="card-hover">
      <CardContent className="p-5">
        <div className="flex items-start justify-between mb-3">
          <div className={`w-10 h-10 rounded-lg ${cls.bg} flex items-center justify-center ${cls.text}`}>
            {icon}
          </div>
        </div>
        <div className="space-y-0.5">
          <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium">{title}</p>
          <p className="text-2xl font-bold text-br-blue">{value}</p>
          <p className="text-xs text-muted-foreground">{sub}</p>
        </div>
      </CardContent>
    </Card>
  )
}

/**
 * Painel financeiro avançado — visível para Admin / Super Admin / Contador.
 * Mostra comparativos de período, margens por categoria e evolução diária.
 */
function AdvancedFinancial({ data }: { data: DashboardData }) {
  const pc = data.periodComparison!
  const margins = data.marginsByCategory || []
  const weekly = data.weeklyComparison || []
  const daily = data.dailyEvolution || []

  const growth = pc.revenueGrowthPct
  const growthPositive = (growth ?? 0) >= 0

  return (
    <div className="space-y-4">
      {/* Header do painel */}
      <div className="rounded-xl bg-br-gradient p-4 sm:p-5 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-48 h-48 bg-br-yellow/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
        <div className="relative z-10 flex items-center gap-3">
          <img
            src="/logo-dhrico-mark.png"
            alt="DHRICO"
            className="h-10 w-10 rounded-lg bg-white p-1 shadow-sm shrink-0"
          />
          <div>
            <h3 className="text-lg font-bold flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-br-yellow" />
              Análise Financeira Avançada
            </h3>
            <p className="text-white/80 text-sm">
              Comparativo mensal, margens por categoria e evolução de receita vs custo
            </p>
          </div>
        </div>
      </div>

      {/* Cards comparativos do mês */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Card className="card-hover">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium mb-2">Receita do mês anterior</p>
            <p className="text-xl font-bold text-br-blue">{formatCurrency(pc.previous.revenue)}</p>
            <p className="text-xs text-muted-foreground mt-1">{pc.previous.salesCount} vendas em {pc.previous.month}</p>
          </CardContent>
        </Card>
        <Card className="card-hover">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium mb-2">Receita do mês atual</p>
            <p className="text-xl font-bold text-br-blue">{formatCurrency(pc.current.revenue)}</p>
            <p className="text-xs text-muted-foreground mt-1">{pc.current.salesCount} vendas em {pc.current.month}</p>
          </CardContent>
        </Card>
        <Card className="card-hover">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium mb-2">Crescimento</p>
            <p className={`text-xl font-bold ${growthPositive ? 'text-br-green' : 'text-destructive'}`}>
              {growth === null ? '—' : `${growthPositive ? '+' : ''}${growth}%`}
            </p>
            <p className="text-xs text-muted-foreground mt-1">vs mês anterior</p>
          </CardContent>
        </Card>
        <Card className="card-hover">
          <CardContent className="p-5">
            <p className="text-xs text-muted-foreground uppercase tracking-wider font-medium mb-2">Margem líquida</p>
            <p className="text-xl font-bold text-br-green">{pc.current.marginPct.toFixed(1)}%</p>
            <p className="text-xs text-muted-foreground mt-1">{formatCurrency(pc.current.margin)} de lucro</p>
          </CardContent>
        </Card>
      </div>

      {/* Resumo do mês atual */}
      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <DollarSign className="w-5 h-5 text-br-green" />
            DRE simplificado — {pc.current.month}
          </CardTitle>
          <CardDescription>Receita, custos, descontos e impostos do mês</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid sm:grid-cols-2 gap-4">
            <div className="space-y-2 text-sm">
              <div className="flex justify-between p-2 rounded bg-br-green/10">
                <span className="text-muted-foreground">Receita bruta</span>
                <strong className="text-br-green">{formatCurrency(pc.current.revenue + pc.current.discount)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-br-yellow/15">
                <span className="text-muted-foreground">(-) Descontos</span>
                <strong className="text-br-yellow-dark">{formatCurrency(pc.current.discount)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-muted/40">
                <span className="text-muted-foreground">(=) Receita líquida</span>
                <strong className="text-br-blue">{formatCurrency(pc.current.revenue)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-destructive/10">
                <span className="text-muted-foreground">(-) Custo dos produtos</span>
                <strong className="text-destructive">{formatCurrency(pc.current.cost)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-br-green/15 border-t-2 border-br-green">
                <span className="font-medium">(=) Margem bruta</span>
                <strong className="text-br-green">{formatCurrency(pc.current.margin)}</strong>
              </div>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between p-2 rounded bg-br-blue/10">
                <span className="text-muted-foreground">(+) Impostos cobrados</span>
                <strong className="text-br-blue">{formatCurrency(pc.current.tax)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-muted/40">
                <span className="text-muted-foreground">Margem %</span>
                <strong className={pc.current.marginPct >= 30 ? 'text-br-green' : pc.current.marginPct >= 15 ? 'text-br-yellow-dark' : 'text-destructive'}>
                  {pc.current.marginPct.toFixed(2)}%
                </strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-muted/40">
                <span className="text-muted-foreground">Nº de vendas</span>
                <strong>{pc.current.salesCount}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-muted/40">
                <span className="text-muted-foreground">Ticket médio</span>
                <strong>{formatCurrency(pc.current.salesCount > 0 ? pc.current.revenue / pc.current.salesCount : 0)}</strong>
              </div>
              <div className="flex justify-between p-2 rounded bg-br-green/10">
                <span className="text-muted-foreground">Margem por venda</span>
                <strong className="text-br-green">{formatCurrency(pc.current.salesCount > 0 ? pc.current.margin / pc.current.salesCount : 0)}</strong>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Gráfico de evolução diária: receita vs custo vs margem */}
      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <TrendingUp className="w-5 h-5 text-br-green" />
            Evolução diária — últimos 30 dias
          </CardTitle>
          <CardDescription>Receita, custo e margem por dia</CardDescription>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <AreaChart data={daily}>
              <defs>
                <linearGradient id="colorRevenue" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#009739" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#009739" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorCost" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#dc2626" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#dc2626" stopOpacity={0} />
                </linearGradient>
                <linearGradient id="colorMargin" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#fedd00" stopOpacity={0.5} />
                  <stop offset="95%" stopColor="#fedd00" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={formatDateBR} tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={(v) => `R$${v}`} />
              <Tooltip
                formatter={(v: any) => formatCurrency(v)}
                labelFormatter={(l) => `Data: ${formatDateBR(l as string)}`}
                contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }}
              />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="revenue" stroke="#009739" strokeWidth={2} fill="url(#colorRevenue)" name="Receita" />
              <Area type="monotone" dataKey="cost" stroke="#dc2626" strokeWidth={2} fill="url(#colorCost)" name="Custo" />
              <Area type="monotone" dataKey="margin" stroke="#d9b800" strokeWidth={2} fill="url(#colorMargin)" name="Margem" />
            </AreaChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {/* Tabela de margens por categoria + gráfico comparativo semanal */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Percent className="w-5 h-5 text-br-yellow-dark" />
              Margens por categoria — {pc.current.month}
            </CardTitle>
            <CardDescription>Receita, custo e lucro por categoria</CardDescription>
          </CardHeader>
          <CardContent>
            {margins.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">
                Sem dados de margem para este período
              </div>
            ) : (
              <div className="overflow-x-auto scrollbar-thin">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-xs text-muted-foreground border-b border-border">
                      <th className="text-left pb-2 font-medium">Categoria</th>
                      <th className="text-right pb-2 font-medium">Receita</th>
                      <th className="text-right pb-2 font-medium">Custo</th>
                      <th className="text-right pb-2 font-medium">Margem</th>
                      <th className="text-right pb-2 font-medium">%</th>
                    </tr>
                  </thead>
                  <tbody>
                    {margins.map((m) => (
                      <tr key={m.name} className="border-b border-border/60">
                        <td className="py-2 font-medium text-br-blue">{m.name}</td>
                        <td className="py-2 text-right">{formatCurrency(m.revenue)}</td>
                        <td className="py-2 text-right text-muted-foreground">{formatCurrency(m.cost)}</td>
                        <td className="py-2 text-right font-semibold text-br-green">{formatCurrency(m.margin)}</td>
                        <td className={`py-2 text-right font-bold ${m.marginPct >= 30 ? 'text-br-green' : m.marginPct >= 15 ? 'text-br-yellow-dark' : 'text-destructive'}`}>
                          {m.marginPct.toFixed(1)}%
                        </td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="border-t-2 border-br-blue/30">
                      <td className="pt-3 font-bold text-br-blue">Total</td>
                      <td className="pt-3 text-right font-bold">{formatCurrency(margins.reduce((s, m) => s + m.revenue, 0))}</td>
                      <td className="pt-3 text-right font-bold text-muted-foreground">{formatCurrency(margins.reduce((s, m) => s + m.cost, 0))}</td>
                      <td className="pt-3 text-right font-bold text-br-green">{formatCurrency(margins.reduce((s, m) => s + m.margin, 0))}</td>
                      <td className="pt-3 text-right font-bold text-br-blue">
                        {(() => {
                          const tot = margins.reduce((s, m) => s + m.revenue, 0)
                          const mar = margins.reduce((s, m) => s + m.margin, 0)
                          return tot > 0 ? `${((mar / tot) * 100).toFixed(1)}%` : '—'
                        })()}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <Trophy className="w-5 h-5 text-br-yellow-dark" />
              Comparativo semanal — 8 semanas
            </CardTitle>
            <CardDescription>Receita total por semana</CardDescription>
          </CardHeader>
          <CardContent>
            <ResponsiveContainer width="100%" height={300}>
              <BarChart data={weekly}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="week" tick={{ fontSize: 11 }} stroke="#64748b" />
                <YAxis tick={{ fontSize: 11 }} stroke="#64748b" tickFormatter={(v) => `R$${v}`} />
                <Tooltip formatter={(v: any) => formatCurrency(v)} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                <Bar dataKey="revenue" fill="#002776" radius={[6, 6, 0, 0]} name="Receita" />
              </BarChart>
            </ResponsiveContainer>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}

function WarehouseDashboard({ data, onNavigate }: { data: DashboardData; onNavigate: (m: ModuleKey) => void }) {
  const k = data.kpis
  return (
    <div className="space-y-6">
      <div className="rounded-2xl bg-br-gradient p-5 sm:p-6 text-white relative overflow-hidden">
        <div className="absolute top-0 right-0 w-64 h-64 bg-br-yellow/20 rounded-full blur-3xl -translate-y-1/2 translate-x-1/4" />
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <img
              src="/logo-dhrico.png"
              alt="DHRICO"
              className="h-14 w-auto rounded-lg bg-white p-1.5 shadow-md hidden sm:block"
            />
            <div>
              <h2 className="text-2xl font-bold mb-1">Centro de Inventário</h2>
              <p className="text-white/85 text-sm">Acompanhe movimentos, alertas e valor do estoque.</p>
            </div>
          </div>
          <Button
            className="bg-br-yellow text-br-blue hover:bg-br-yellow-light font-semibold"
            onClick={() => onNavigate('stock')}
          >
            <ArrowLeftRight className="w-4 h-4 mr-2" />
            Novo movimento
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiCard title="Total de produtos" value={String(k.totalProducts)} sub="ativos no catálogo" icon={<Boxes className="w-5 h-5" />} color="br-green" />
        <KpiCard title="Estoque baixo" value={String(k.lowStockCount)} sub="abaixo do mínimo" icon={<AlertTriangle className="w-5 h-5" />} color="br-yellow-dark" />
        <KpiCard title="Excesso de estoque" value={String(k.overstockCount)} sub="acima do máximo" icon={<TrendingDown className="w-5 h-5" />} color="br-blue-light" />
        <KpiCard title="Valor em estoque" value={formatCurrency(k.totalStockValue)} sub="custo total" icon={<DollarSign className="w-5 h-5" />} color="br-blue" />
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-br-blue flex items-center gap-2">
            <ArrowLeftRight className="w-5 h-5 text-br-green" />
            Entradas vs Saídas — últimos 14 dias
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={data.trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="date" tickFormatter={formatDateBR} tick={{ fontSize: 11 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
              <Tooltip labelFormatter={(l) => `Data: ${formatDateBR(l as string)}`} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Line type="monotone" dataKey="entrada" stroke="#009739" strokeWidth={2.5} name="Entradas" dot={{ r: 3 }} />
              <Line type="monotone" dataKey="saida" stroke="#dc2626" strokeWidth={2.5} name="Saídas" dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </CardContent>
      </Card>

      {data.lowStockProducts && data.lowStockProducts.length > 0 && (
        <Card className="border-br-yellow/40">
          <CardHeader>
            <CardTitle className="text-br-blue flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-br-yellow-dark" />
              Produtos com estoque baixo
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.lowStockProducts.map((p: any) => (
                <div key={p.id} className="flex items-center gap-3 p-3 rounded-lg bg-br-yellow/10 border border-br-yellow/30">
                  <div className="w-10 h-10 rounded-lg bg-br-yellow/30 flex items-center justify-center">
                    <Package className="w-5 h-5 text-br-yellow-dark" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="font-medium text-sm truncate">{p.name}</div>
                    <div className="text-xs text-muted-foreground">SKU: {p.sku}</div>
                  </div>
                  <div className="text-right">
                    <div className="text-sm font-bold text-br-yellow-dark">{p.currentStock} un.</div>
                    <div className="text-xs text-muted-foreground">mín: {p.minStock}</div>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  )
}
