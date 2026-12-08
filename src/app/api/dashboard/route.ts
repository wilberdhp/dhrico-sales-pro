import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'

// GET /api/dashboard — KPIs e dados para gráficos, com visibilidade por papel
export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const queryBranchId = searchParams.get('branchId') // Admin pode filtrar por qualquer sucursal

  const role = (session.user as any).role
  const userId = (session.user as any).id
  const userBranchId = (session.user as any).branchId

  // Admin/SuperAdmin podem trocar de sucursal via query param; demais usuários ficam na sua
  const branchId = (role === 'SUPER_ADMIN' || role === 'ADMIN') ? (queryBranchId || null) : userBranchId

  const now = new Date()
  const startOfDay = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1)
  const startOfYear = new Date(now.getFullYear(), 0, 1)
  const last30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)

  // Restrição de venda por papel
  const saleWhere: any = { status: 'COMPLETADA' }
  if (role === 'VENDEDOR') saleWhere.sellerId = userId
  if (role === 'ALMACENISTA') {
    // Sin ventas, sólo inventario
    return NextResponse.json(await warehouseDashboard(branchId))
  }
  if (branchId && role !== 'SUPER_ADMIN' && role !== 'ADMIN' && role !== 'CONTADOR') {
    saleWhere.branchId = branchId
  } else if (branchId && (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'CONTADOR')) {
    saleWhere.branchId = branchId
  }

  // KPIs de vendas
  const [salesToday, salesMonth, salesYear, last30Sales] = await Promise.all([
    db.sale.aggregate({ where: { ...saleWhere, createdAt: { gte: startOfDay } }, _sum: { total: true }, _count: true }),
    db.sale.aggregate({ where: { ...saleWhere, createdAt: { gte: startOfMonth } }, _sum: { total: true }, _count: true }),
    db.sale.aggregate({ where: { ...saleWhere, createdAt: { gte: startOfYear } }, _sum: { total: true }, _count: true }),
    db.sale.findMany({
      where: { ...saleWhere, createdAt: { gte: last30Days } },
      select: { total: true, createdAt: true, sellerId: true, paymentMethod: true, items: { select: { productId: true, quantity: true, totalPrice: true, costPrice: true, product: { select: { categoryId: true, category: { select: { name: true } }, name: true } } } } },
      orderBy: { createdAt: 'desc' },
    }),
  ])

  const avgTicket = salesToday._count > 0 ? (salesToday._sum.total || 0) / salesToday._count : 0

  // Margem (oculta para Vendedor)
  let marginPct = 0
  let totalCost = 0
  let totalRevenue = 0
  if (role !== 'VENDEDOR') {
    for (const sale of last30Sales) {
      for (const item of sale.items) {
        totalRevenue += item.totalPrice
        totalCost += item.quantity * item.costPrice
      }
    }
    marginPct = totalRevenue > 0 ? ((totalRevenue - totalCost) / totalRevenue) * 100 : 0
  }

  // Tendência dos últimos 14 dias
  const trendData: { date: string; total: number; count: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000)
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)
    const daySales = last30Sales.filter((s) => s.createdAt >= dayStart && s.createdAt < dayEnd)
    const total = daySales.reduce((sum, s) => sum + s.total, 0)
    trendData.push({
      date: dayStart.toISOString().slice(0, 10),
      total: Math.round(total * 100) / 100,
      count: daySales.length,
    })
  }

  // Top productos
  const productMap = new Map<string, { name: string; quantity: number; revenue: number }>()
  for (const sale of last30Sales) {
    for (const item of sale.items) {
      const existing = productMap.get(item.productId) || { name: item.product.name, quantity: 0, revenue: 0 }
      existing.quantity += item.quantity
      existing.revenue += item.totalPrice
      productMap.set(item.productId, existing)
    }
  }
  const topProducts = Array.from(productMap.entries())
    .map(([id, data]) => ({ id, ...data }))
    .sort((a, b) => b.quantity - a.quantity)
    .slice(0, 5)

  // Vendas por categoria
  const categoryMap = new Map<string, number>()
  for (const sale of last30Sales) {
    for (const item of sale.items) {
      const catName = item.product.category?.name || 'Sem categoria'
      categoryMap.set(catName, (categoryMap.get(catName) || 0) + item.totalPrice)
    }
  }
  const salesByCategory = Array.from(categoryMap.entries()).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))

  // Vendas por vendedor (oculto para Vendedor)
  let salesBySeller: { name: string; total: number; count: number }[] = []
  if (role !== 'VENDEDOR') {
    const sellerMap = new Map<string, { name: string; total: number; count: number }>()
    for (const sale of last30Sales) {
      const existing = sellerMap.get(sale.sellerId) || { name: '', total: 0, count: 0 }
      existing.total += sale.total
      existing.count += 1
      sellerMap.set(sale.sellerId, existing)
    }
    // Buscar nomes
    const sellerIds = Array.from(sellerMap.keys())
    const sellers = await db.user.findMany({ where: { id: { in: sellerIds } }, select: { id: true, name: true } })
    for (const s of sellers) {
      const data = sellerMap.get(s.id)
      if (data) data.name = s.name
    }
    salesBySeller = Array.from(sellerMap.values()).sort((a, b) => b.total - a.total)
  }

  // Vendas por método de pagamento
  const paymentMap = new Map<string, number>()
  for (const sale of last30Sales) {
    paymentMap.set(sale.paymentMethod, (paymentMap.get(sale.paymentMethod) || 0) + sale.total)
  }
  const salesByPayment = Array.from(paymentMap.entries()).map(([name, value]) => ({ name, value: Math.round(value * 100) / 100 }))

  // ===========================================================
  // DASHBOARD AVANÇADO — CONTADOR
  // Comparativos de período + margens por categoria
  // ===========================================================
  let periodComparison: any = null
  let marginsByCategory: any[] | null = null
  let weeklyComparison: any[] | null = null
  let dailyEvolution: any[] | null = null

  if (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'CONTADOR') {
    // Comparativo: mês atual vs mês anterior
    const startOfMonthMinus1 = new Date(now.getFullYear(), now.getMonth() - 1, 1)
    const startOfMonthMinus2 = new Date(now.getFullYear(), now.getMonth() - 2, 1)
    const [currentMonthSales, previousMonthSales] = await Promise.all([
      db.sale.findMany({
        where: { ...saleWhere, createdAt: { gte: startOfMonthMinus1, lt: startOfMonth } },
        select: {
          total: true,
          subtotal: true,
          discountAmount: true,
          taxAmount: true,
          items: { select: { quantity: true, unitPrice: true, costPrice: true, totalPrice: true, product: { select: { category: { select: { name: true } } } } } },
        },
      }),
      db.sale.findMany({
        where: { ...saleWhere, createdAt: { gte: startOfMonthMinus2, lt: startOfMonthMinus1 } },
        select: { total: true },
      }),
    ])

    const currentRevenue = currentMonthSales.reduce((s, x) => s + x.total, 0)
    const previousRevenue = previousMonthSales.reduce((s, x) => s + x.total, 0)
    const currentCost = currentMonthSales.reduce(
      (s, sale) => s + sale.items.reduce((ss, it) => ss + it.costPrice * it.quantity, 0),
      0
    )
    const currentDiscount = currentMonthSales.reduce((s, x) => s + x.discountAmount, 0)
    const currentTax = currentMonthSales.reduce((s, x) => s + x.taxAmount, 0)
    const currentMargin = currentRevenue - currentCost
    const currentMarginPct = currentRevenue > 0 ? (currentMargin / currentRevenue) * 100 : 0

    periodComparison = {
      current: {
        month: startOfMonthMinus1.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
        revenue: Math.round(currentRevenue * 100) / 100,
        cost: Math.round(currentCost * 100) / 100,
        margin: Math.round(currentMargin * 100) / 100,
        marginPct: Math.round(currentMarginPct * 100) / 100,
        discount: Math.round(currentDiscount * 100) / 100,
        tax: Math.round(currentTax * 100) / 100,
        salesCount: currentMonthSales.length,
      },
      previous: {
        month: startOfMonthMinus2.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }),
        revenue: Math.round(previousRevenue * 100) / 100,
        salesCount: previousMonthSales.length,
      },
      revenueGrowthPct: previousRevenue > 0 ? Math.round(((currentRevenue - previousRevenue) / previousRevenue) * 10000) / 100 : null,
    }

    // Margens por categoria (mês atual)
    const catMarginMap = new Map<string, { revenue: number; cost: number; quantity: number }>()
    for (const sale of currentMonthSales) {
      for (const it of sale.items) {
        const catName = it.product.category?.name || 'Sem categoria'
        const existing = catMarginMap.get(catName) || { revenue: 0, cost: 0, quantity: 0 }
        existing.revenue += it.totalPrice
        existing.cost += it.costPrice * it.quantity
        existing.quantity += it.quantity
        catMarginMap.set(catName, existing)
      }
    }
    marginsByCategory = Array.from(catMarginMap.entries())
      .map(([name, data]) => {
        const margin = data.revenue - data.cost
        const marginPct = data.revenue > 0 ? (margin / data.revenue) * 100 : 0
        return {
          name,
          revenue: Math.round(data.revenue * 100) / 100,
          cost: Math.round(data.cost * 100) / 100,
          margin: Math.round(margin * 100) / 100,
          marginPct: Math.round(marginPct * 100) / 100,
          quantity: data.quantity,
        }
      })
      .sort((a, b) => b.revenue - a.revenue)

    // Comparativo das últimas 8 semanas
    weeklyComparison = []
    for (let i = 7; i >= 0; i--) {
      const weekEnd = new Date(now.getTime() - i * 7 * 24 * 60 * 60 * 1000)
      const weekStart = new Date(weekEnd.getTime() - 7 * 24 * 60 * 60 * 1000)
      const weekSales = await db.sale.aggregate({
        where: { ...saleWhere, createdAt: { gte: weekStart, lt: weekEnd } },
        _sum: { total: true },
        _count: true,
      })
      weeklyComparison.push({
        week: `Semana ${8 - i}`,
        revenue: Math.round((weekSales._sum.total || 0) * 100) / 100,
        count: weekSales._count,
      })
    }

    // Evolução diária dos últimos 30 dias
    dailyEvolution = []
    for (let i = 29; i >= 0; i--) {
      const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i)
      const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)
      const daySales = await db.sale.findMany({
        where: { ...saleWhere, createdAt: { gte: dayStart, lt: dayEnd } },
        select: { total: true, items: { select: { costPrice: true, quantity: true } } },
      })
      const revenue = daySales.reduce((s, x) => s + x.total, 0)
      const cost = daySales.reduce((s, sale) => s + sale.items.reduce((ss, it) => ss + it.costPrice * it.quantity, 0), 0)
      dailyEvolution.push({
        date: dayStart.toISOString().slice(0, 10),
        revenue: Math.round(revenue * 100) / 100,
        cost: Math.round(cost * 100) / 100,
        margin: Math.round((revenue - cost) * 100) / 100,
      })
    }
  }

  // Productos com baixo estoque
  const lowStockProducts = await db.product.findMany({
    where: {
      active: true,
      currentStock: { lte: db.product.fields.minStock },
      ...(branchId ? { branchId } : {}),
    },
    include: { category: true },
    take: 10,
  })

  return NextResponse.json({
    role,
    kpis: {
      todayTotal: salesToday._sum.total || 0,
      todayCount: salesToday._count,
      monthTotal: salesMonth._sum.total || 0,
      monthCount: salesMonth._count,
      yearTotal: salesYear._sum.total || 0,
      yearCount: salesYear._count,
      avgTicket,
      marginPct: role === 'VENDEDOR' ? null : Math.round(marginPct * 100) / 100,
      lowStockCount: lowStockProducts.length,
    },
    trend: trendData,
    topProducts,
    salesByCategory,
    salesBySeller: role === 'VENDEDOR' ? null : salesBySeller,
    salesByPayment,
    lowStockProducts: role === 'CONTADOR' ? null : lowStockProducts,
    // Dados avançados — só para Admin / Super Admin / Contador
    periodComparison,
    marginsByCategory,
    weeklyComparison,
    dailyEvolution,
    canSeeFinancial: role !== 'VENDEDOR' && role !== 'ALMACENISTA',
    canSeeCost: role !== 'VENDEDOR',
  })
}

async function warehouseDashboard(branchId: string | null) {
  const where: any = { active: true }
  if (branchId) where.branchId = branchId

  const products = await db.product.findMany({
    where,
    include: { category: true, branch: true },
    orderBy: { name: 'asc' },
  })

  const totalProducts = products.length
  const lowStock = products.filter((p) => p.currentStock <= p.minStock)
  const overstock = products.filter((p) => p.currentStock > p.maxStock && p.maxStock > 0)
  const totalStockValue = products.reduce((sum, p) => sum + p.currentStock * p.costPrice, 0)

  // Movimientos de los últimos 30 dias
  const last30 = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000)
  const movements = await db.stockMovement.findMany({
    where: { createdAt: { gte: last30 }, ...(branchId ? { branchId } : {}) },
    orderBy: { createdAt: 'desc' },
    take: 100,
    include: { product: { select: { name: true, sku: true } }, user: { select: { name: true } } },
  })

  // Tendencia de entradas/salidas
  const trendData: { date: string; entrada: number; saida: number }[] = []
  for (let i = 13; i >= 0; i--) {
    const day = new Date(Date.now() - i * 24 * 60 * 60 * 1000)
    const dayStart = new Date(day.getFullYear(), day.getMonth(), day.getDate())
    const dayEnd = new Date(dayStart.getTime() + 24 * 60 * 60 * 1000)
    const dayMov = movements.filter((m) => m.createdAt >= dayStart && m.createdAt < dayEnd)
    const entrada = dayMov.filter((m) => m.quantity > 0).reduce((s, m) => s + m.quantity, 0)
    const saida = Math.abs(dayMov.filter((m) => m.quantity < 0).reduce((s, m) => s + m.quantity, 0))
    trendData.push({ date: dayStart.toISOString().slice(0, 10), entrada, saida })
  }

  return {
    role: 'ALMACENISTA',
    kpis: {
      totalProducts,
      lowStockCount: lowStock.length,
      overstockCount: overstock.length,
      totalStockValue: Math.round(totalStockValue * 100) / 100,
    },
    trend: trendData,
    lowStockProducts: lowStock.slice(0, 10),
    overstockProducts: overstock.slice(0, 10),
    recentMovements: movements.slice(0, 20),
    canSeeFinancial: false,
    canSeeCost: true,
  }
}
