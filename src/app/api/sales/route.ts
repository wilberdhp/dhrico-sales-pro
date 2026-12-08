import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import { emitNotification } from '@/lib/realtime-server'
import { z } from 'zod'

const saleItemSchema = z.object({
  productId: z.string(),
  quantity: z.number().int().positive(),
  unitPrice: z.number().positive(),
  discountPct: z.number().min(0).max(100).default(0),
})

const saleSchema = z.object({
  customerId: z.string().optional().nullable(),
  items: z.array(saleItemSchema).min(1),
  discountPct: z.number().min(0).max(100).default(0),
  taxPct: z.number().min(0).default(0),
  paymentMethod: z.enum(['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'MIXTO']).default('EFECTIVO'),
  notes: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  overridePrice: z.boolean().default(false),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const search = searchParams.get('search') || ''
  const sellerId = searchParams.get('sellerId')
  const customerId = searchParams.get('customerId')
  const status = searchParams.get('status')
  const payment = searchParams.get('payment')
  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const limit = parseInt(searchParams.get('limit') || '200')
  const pg = parsePagination(new URL(req.url))

  const role = (session.user as any).role

  const where: any = {}
  if (status) where.status = status
  if (payment) where.paymentMethod = payment
  if (sellerId) where.sellerId = sellerId
  if (customerId) where.customerId = customerId
  if (from || to) {
    where.createdAt = {}
    if (from) where.createdAt.gte = new Date(from)
    if (to) where.createdAt.lte = new Date(to)
  }
  if (search) {
    where.OR = [{ invoiceNumber: { contains: search } }]
  }

  // Restrições por papel
  if (role === 'VENDEDOR') {
    where.sellerId = (session.user as any).id
  } else if (role === 'ALMACENISTA') {
    return NextResponse.json({ error: 'Almacenista não tem acesso a vendas' }, { status: 403 })
  } else if (role === 'CONTADOR') {
    // Contador pode ver todas, mas sem detalhes de cliente
  }

  // Multi-sucursal: Admin/Super Admin podem filtrar por qualquer sucursal via ?branchId=
  const queryBranchId = searchParams.get('branchId')
  const canSwitchBranch = role === 'SUPER_ADMIN' || role === 'ADMIN'
  if (canSwitchBranch) {
    if (queryBranchId && queryBranchId !== 'all') where.branchId = queryBranchId
  } else if ((session.user as any).branchId) {
    where.branchId = (session.user as any).branchId
  }

  const sales = await db.sale.findMany({
    where,
    include: {
      seller: { select: { id: true, name: true, email: true } },
      customer: { select: { id: true, name: true, docNumber: true } },
      items: { include: { product: { select: { id: true, name: true, sku: true } } } },
      branch: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : limit,
  })

  const total = pg ? await db.sale.count({ where }) : 0
  return NextResponse.json(pg ? paginated(sales, total, pg) : sales)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'posAccess')) {
    return NextResponse.json({ error: 'Sem permissão para vender' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = saleSchema.parse(body)
    const userId = (session.user as any).id
    const userRole = (session.user as any).role
    const userBranchId = (session.user as any).branchId

    // Validar horário laboral si está configurado
    const settings = await db.settings.findUnique({ where: { id: 'singleton' } })
    if (settings?.enforceWorkHours && settings.workStart && settings.workEnd && userRole === 'VENDEDOR') {
      const now = new Date()
      const hh = now.getHours().toString().padStart(2, '0')
      const mm = now.getMinutes().toString().padStart(2, '0')
      const current = `${hh}:${mm}`
      if (current < settings.workStart || current > settings.workEnd) {
        return NextResponse.json(
          { error: `Fora do horário laboral permitido (${settings.workStart}–${settings.workEnd})` },
          { status: 403 }
        )
      }
    }

    // Buscar produtos
    const productIds = data.items.map((i) => i.productId)
    const products = await db.product.findMany({
      where: { id: { in: productIds } },
    })

    // Validar stock
    for (const item of data.items) {
      const product = products.find((p) => p.id === item.productId)
      if (!product) return NextResponse.json({ error: `Produto não encontrado` }, { status: 400 })

      const allowNeg = product.allowNegative || settings?.allowNegativeStock
      if (!allowNeg && product.currentStock < item.quantity) {
        return NextResponse.json(
          { error: `Estoque insuficiente para ${product.name}. Disponível: ${product.currentStock}` },
          { status: 400 }
        )
      }

      // Vendedor no pode alterar preço de lista
      if (userRole === 'VENDEDOR') {
        const expectedPrice = item.unitPrice
        if (Math.abs(expectedPrice - product.salePrice) > 0.01 && Math.abs(expectedPrice - product.wholesalePrice) > 0.01) {
          return NextResponse.json(
            { error: `Vendedor não pode alterar preço de ${product.name}` },
            { status: 403 }
          )
        }
      }

      // Preço abaixo do custo → só Admin/SuperAdmin com override
      if (item.unitPrice < product.costPrice && !data.overridePrice) {
        return NextResponse.json(
          { error: `Preço abaixo do custo para ${product.name}. Requer autorização.` },
          { status: 400 }
        )
      }
      if (item.unitPrice < product.costPrice && !can(session, 'priceOverride')) {
        return NextResponse.json(
          { error: `Sem permissão para vender abaixo do custo: ${product.name}` },
          { status: 403 }
        )
      }
    }

    // Validar desconto do vendedor
    if (userRole === 'VENDEDOR') {
      const user = await db.user.findUnique({ where: { id: userId } })
      const maxDiscount = user?.maxDiscountPct || 0
      if (data.discountPct > maxDiscount) {
        return NextResponse.json(
          { error: `Desconto ${data.discountPct}% excede o limite permitido (${maxDiscount}%). Requer aprovação.` },
          { status: 403 }
        )
      }
      for (const item of data.items) {
        if (item.discountPct > maxDiscount) {
          return NextResponse.json(
            { error: `Desconto por item ${item.discountPct}% excede o limite (${maxDiscount}%)` },
            { status: 403 }
          )
        }
      }
    }

    // Calcular totais
    let subtotal = 0
    const itemsData = data.items.map((item) => {
      const product = products.find((p) => p.id === item.productId)!
      const lineTotal = item.unitPrice * item.quantity * (1 - item.discountPct / 100)
      subtotal += lineTotal
      return {
        productId: item.productId,
        productName: product.name,
        sku: product.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        costPrice: product.costPrice,
        discountPct: item.discountPct,
        totalPrice: lineTotal,
      }
    })

    const discountAmount = subtotal * (data.discountPct / 100)
    const taxedBase = subtotal - discountAmount
    const taxAmount = taxedBase * (data.taxPct / 100)
    const total = taxedBase + taxAmount

    // Sucursal: solo Admin/SuperAdmin pueden vender en una sucursal distinta de la suya;
    // el resto queda fijado a su sucursal asignada (evita inyección de branchId)
    const canSwitchBranch = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'
    const saleBranchId = canSwitchBranch ? data.branchId || userBranchId || null : userBranchId || null

    // Prefijo de factura; el contador se lee DENTRO de la transacción para evitar
    // números duplicados bajo concurrencia
    const prefix = settings?.invoicePrefix || 'DH'

    // Criar venda em transação — TODAS las validaciones de stock son atómicas y
    // ocurren DENTRO de la transacción: dos vendedores que venden a la vez la
    // última unidad obtendrán exactamente un 201 y un 400 (rollback completo).
    const allowNegativeGlobal = settings?.allowNegativeStock || false
    let sale
    try {
      sale = await db.$transaction(async (tx) => {
        // Contador de facturas: incremento atómico y bloqueante (devuelve el
        // valor ya incrementado; la factura usa el valor previo)
        const s = await tx.settings.upsert({
          where: { id: 'singleton' },
          update: { invoiceCounter: { increment: 1 } },
          create: { id: 'singleton', invoiceCounter: 2 },
        })
        const counter = Math.max((s.invoiceCounter || 2) - 1, 1)
        const invoiceNumber = `${prefix}-${counter.toString().padStart(6, '0')}`

        // Atualizar stock de forma CONDICIONAL (updateMany atómico) y registrar movimentos.
        // Si el stock ya no alcanza, aborta la transacción completa.
        for (const item of itemsData) {
          const product = products.find((p) => p.id === item.productId)!
          const canGoNegative = product.allowNegative || allowNegativeGlobal
          const updated = await tx.product.updateMany({
            where: canGoNegative
              ? { id: item.productId }
              : { id: item.productId, currentStock: { gte: item.quantity } },
            data: { currentStock: { decrement: item.quantity } },
          })
          if (updated.count === 0) {
            throw new Error(`__STOCK__Estoque insuficiente para ${product.name}`)
          }
        }

        const newSale = await tx.sale.create({
          data: {
            invoiceNumber,
            customerId: data.customerId || null,
            sellerId: userId,
            branchId: saleBranchId,
            subtotal,
            discountPct: data.discountPct,
            discountAmount,
            taxPct: data.taxPct,
            taxAmount,
            total,
            paymentMethod: data.paymentMethod,
            notes: data.notes,
            items: { create: itemsData },
          },
          include: { items: true },
        })

        for (const item of itemsData) {
          await tx.stockMovement.create({
            data: {
              productId: item.productId,
              type: 'VENTA',
              quantity: -item.quantity,
              reason: `Venda ${invoiceNumber}`,
              reference: invoiceNumber,
              userId,
              branchId: saleBranchId,
            },
          })
        }

        return newSale
      })
    } catch (txError: any) {
      if (txError?.message?.startsWith('__STOCK__')) {
        return NextResponse.json(
          { error: txError.message.replace('__STOCK__', '') + '. Venda no realizada.' },
          { status: 400 }
        )
      }
      throw txError
    }

    await logAudit({
      userId,
      action: 'CREATE',
      entity: 'Sale',
      entityId: sale.id,
      description: `Venda ${sale.invoiceNumber} registrada - Total: R$ ${total.toFixed(2)}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
      metadata: { total, items: itemsData.length, paymentMethod: data.paymentMethod },
    })

    // Emitir notificação em tempo real (nova venda)
    await emitNotification({
      type: 'new_sale',
      title: 'Nova venda registrada',
      message: `${sale.invoiceNumber} — R$ ${total.toFixed(2)} (${data.paymentMethod.toLowerCase()})`,
      level: 'success',
      branchId: sale.branchId,
      metadata: { saleId: sale.id, invoiceNumber: sale.invoiceNumber, total },
    })

    // Verificar stock baixo para os produtos vendidos e emitir alerta
    for (const item of itemsData) {
      const updatedProduct = await db.product.findUnique({ where: { id: item.productId }, select: { currentStock: true, minStock: true, name: true } })
      if (updatedProduct && updatedProduct.currentStock <= updatedProduct.minStock) {
        await emitNotification({
          type: 'low_stock',
          title: 'Estoque baixo',
          message: `${updatedProduct.name} — ${updatedProduct.currentStock} un. (mín: ${updatedProduct.minStock})`,
          level: 'warning',
          branchId: sale.branchId,
          metadata: { productId: item.productId, currentStock: updatedProduct.currentStock, minStock: updatedProduct.minStock },
        })
      }
    }

    return NextResponse.json(sale, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PATCH(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'saleCancel')) {
    return NextResponse.json({ error: 'Apenas Admin pode anular vendas' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { saleId, reason } = body
    if (!saleId || !reason) {
      return NextResponse.json({ error: 'saleId e reason são obrigatórios' }, { status: 400 })
    }

    const sale = await db.sale.findUnique({
      where: { id: saleId },
      include: { items: true },
    })
    if (!sale) return NextResponse.json({ error: 'Venda não encontrada' }, { status: 404 })
    if (sale.status === 'ANULADA') {
      return NextResponse.json({ error: 'Venda já está anulada' }, { status: 400 })
    }

    await db.$transaction(async (tx) => {
      await tx.sale.update({
        where: { id: saleId },
        data: {
          status: 'ANULADA',
          cancelReason: reason,
          cancelledBy: (session.user as any).id,
          cancelledAt: new Date(),
        },
      })

      // Restaurar estoque
      for (const item of sale.items) {
        await tx.product.update({
          where: { id: item.productId },
          data: { currentStock: { increment: item.quantity } },
        })
        await tx.stockMovement.create({
          data: {
            productId: item.productId,
            type: 'ANULACION',
            quantity: item.quantity,
            reason: `Anulação da venda ${sale.invoiceNumber}: ${reason}`,
            reference: sale.invoiceNumber,
            userId: (session.user as any).id,
            branchId: sale.branchId,
          },
        })
      }
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'CANCEL_SALE',
      entity: 'Sale',
      entityId: saleId,
      description: `Venda ${sale.invoiceNumber} anulada: ${reason}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })

    // Notificação em tempo real — venda anulada
    await emitNotification({
      type: 'sale_cancelled',
      title: 'Venda anulada',
      message: `${sale.invoiceNumber} — R$ ${sale.total.toFixed(2)} — ${reason}`,
      level: 'error',
      branchId: sale.branchId,
      metadata: { saleId, invoiceNumber: sale.invoiceNumber, reason },
    })

    return NextResponse.json({ ok: true })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
