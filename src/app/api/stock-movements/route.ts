import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import { emitNotification } from '@/lib/realtime-server'
import { z } from 'zod'

const movementSchema = z.object({
  productId: z.string(),
  type: z.enum(['ENTRADA', 'SALIDA', 'AJUSTE', 'COMPRA']),
  quantity: z.number().int(),
  reason: z.string().optional(),
  reference: z.string().optional(),
  branchId: z.string().optional().nullable(),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'stockMovement')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const productId = searchParams.get('productId')
  const type = searchParams.get('type')
  const limit = parseInt(searchParams.get('limit') || '100')
  const pg = parsePagination(new URL(req.url))

  // Multi-sucursal: Admin/Super Admin podem filtrar por qualquer sucursal via ?branchId=
  const role = (session.user as any).role
  const userBranchId = (session.user as any).branchId as string | null
  const queryBranchId = searchParams.get('branchId')
  const canSwitchBranch = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const branchFilter = canSwitchBranch
    ? (queryBranchId && queryBranchId !== 'all' ? queryBranchId : null)
    : userBranchId

  const where: any = {}
  if (productId) where.productId = productId
  if (type) where.type = type
  if (branchFilter) where.branchId = branchFilter

  const movements = await db.stockMovement.findMany({
    where,
    include: {
      product: { select: { id: true, name: true, sku: true } },
      user: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: 'desc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : limit,
  })

  const total = pg ? await db.stockMovement.count({ where }) : 0
  return NextResponse.json(pg ? paginated(movements, total, pg) : movements)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'stockMovement')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = movementSchema.parse(body)

    // Sucursal: solo Admin/SuperAdmin registran en sucursal distinta de la suya
    // (evita inyección de branchId por roles operativos)
    const userRole = (session.user as any).role
    const canSwitchBranch = userRole === 'SUPER_ADMIN' || userRole === 'ADMIN'
    const movementBranchId = canSwitchBranch
      ? data.branchId || (session.user as any).branchId || null
      : (session.user as any).branchId || null

    // Ajuste de sinal: SALIDA sempre negativa, ENTRADA/COMPRA sempre positiva
    let quantity = data.quantity
    if (data.type === 'SALIDA' && quantity > 0) quantity = -quantity
    if ((data.type === 'ENTRADA' || data.type === 'COMPRA') && quantity < 0) quantity = -quantity

    const product = await db.product.findUnique({ where: { id: data.productId } })
    if (!product) return NextResponse.json({ error: 'Produto não encontrado' }, { status: 404 })

    // Validar stock negativo (chequeo preliminar; la validación autoritativa es
    // atómica y ocurre dentro de la transacción para evitar carreras)
    const settings = await db.settings.findUnique({ where: { id: 'singleton' } })
    if (quantity < 0 && !product.allowNegative && !settings?.allowNegativeStock) {
      if (product.currentStock + quantity < 0) {
        return NextResponse.json(
          { error: `Estoque insuficiente. Disponível: ${product.currentStock}` },
          { status: 400 }
        )
      }
    }

    let result
    try {
      result = await db.$transaction(async (tx) => {
        // Decremento/Incremento atómico y condicional: dos SALIDAS simultáneas
        // sobre la última unidad → exactamente una 201 y una 400 (rollback)
        if (quantity < 0 && !product.allowNegative && !settings?.allowNegativeStock) {
          const updated = await tx.product.updateMany({
            where: { id: data.productId, currentStock: { gte: -quantity } },
            data: { currentStock: { increment: quantity } },
          })
          if (updated.count === 0) {
            throw new Error(`__STOCK__Estoque insuficiente. Disponível: menos de ${-quantity} unidades`)
          }
        } else {
          await tx.product.update({
            where: { id: data.productId },
            data: { currentStock: { increment: quantity } },
          })
        }
        const movement = await tx.stockMovement.create({
          data: {
            productId: data.productId,
            type: data.type,
            quantity,
            reason: data.reason,
            reference: data.reference,
            userId: (session.user as any).id,
            branchId: movementBranchId,
          },
        })
        return movement
      })
    } catch (txError: any) {
      if (txError?.message?.startsWith('__STOCK__')) {
        return NextResponse.json({ error: txError.message.replace('__STOCK__', '') }, { status: 400 })
      }
      throw txError
    }

    await logAudit({
      userId: (session.user as any).id,
      action: 'CREATE',
      entity: 'StockMovement',
      entityId: result.id,
      description: `Movimento de estoque ${data.type} ${quantity} em ${product.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
      metadata: { productId: data.productId, type: data.type, quantity },
    })

    // Verificar stock baixo após movimento e emitir alerta
    const updated = await db.product.findUnique({
      where: { id: data.productId },
      select: { currentStock: true, minStock: true, name: true },
    })
    if (updated && updated.currentStock <= updated.minStock && quantity < 0) {
      await emitNotification({
        type: 'low_stock',
        title: 'Estoque baixo após movimentação',
        message: `${updated.name} — ${updated.currentStock} un. (mín: ${updated.minStock})`,
        level: 'warning',
        branchId: movementBranchId,
        metadata: { productId: data.productId, currentStock: updated.currentStock, minStock: updated.minStock },
      })
    }

    return NextResponse.json(result, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
