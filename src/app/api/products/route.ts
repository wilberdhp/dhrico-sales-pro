import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import { z } from 'zod'

const productSchema = z.object({
  sku: z.string().min(1),
  barcode: z.string().optional().nullable(),
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  costPrice: z.number().min(0),
  salePrice: z.number().min(0),
  wholesalePrice: z.number().min(0),
  minStock: z.number().int().min(0).default(0),
  maxStock: z.number().int().min(0).default(0),
  currentStock: z.number().int().default(0),
  imageUrl: z.string().optional().nullable(),
  categoryId: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
  active: z.boolean().default(true),
  allowNegative: z.boolean().default(false),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const search = searchParams.get('search') || ''
  const categoryId = searchParams.get('categoryId')
  const onlyActive = searchParams.get('active') !== 'false'
  const limit = parseInt(searchParams.get('limit') || '200')
  const pg = parsePagination(new URL(req.url))

  // Multi-sucursal: Admin/Super Admin podem filtrar por qualquer sucursal via ?branchId=
  // Outros roles ficam restritos à sua sucursal
  const role = (session.user as any).role as string
  const userBranchId = (session.user as any).branchId as string | null
  const queryBranchId = searchParams.get('branchId')
  const canSwitchBranch = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const branchFilter = canSwitchBranch
    ? (queryBranchId && queryBranchId !== 'all' ? queryBranchId : null)
    : userBranchId

  const where: any = {}
  if (onlyActive) where.active = true
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { sku: { contains: search } },
      { barcode: { contains: search } },
    ]
  }
  if (categoryId) where.categoryId = categoryId
  if (branchFilter) where.branchId = branchFilter

  const showCost = can(session, 'viewCost')

  const products = await db.product.findMany({
    where,
    include: { category: true, branch: true },
    orderBy: { name: 'asc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : limit,
  })

  const total = pg ? await db.product.count({ where }) : 0

  // Vendedor: oculta preço de custo
  if (!showCost) {
    const sanitized = products.map((p) => ({
      ...p,
      costPrice: undefined,
      wholesalePrice: undefined,
      marginPct: undefined,
    }))
    return NextResponse.json(pg ? paginated(sanitized, total, pg) : sanitized)
  }

  return NextResponse.json(pg ? paginated(products, total, pg) : products)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'productCreate')) {
    return NextResponse.json({ error: 'Sem permissão para criar produtos' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = productSchema.parse(body)

    const existing = await db.product.findUnique({ where: { sku: data.sku } })
    if (existing) {
      return NextResponse.json({ error: 'SKU já existe' }, { status: 400 })
    }

    if (data.barcode && data.barcode.trim()) {
      const existingBarcode = await db.product.findUnique({ where: { barcode: data.barcode.trim() } })
      if (existingBarcode) {
        return NextResponse.json({ error: 'Código de barras já cadastrado em outro produto' }, { status: 400 })
      }
    }

    const product = await db.product.create({ data, include: { category: true } })

    if (data.currentStock !== 0) {
      await db.stockMovement.create({
        data: {
          productId: product.id,
          type: 'ENTRADA',
          quantity: data.currentStock,
          reason: 'Estoque inicial',
          userId: (session.user as any).id,
          branchId: data.branchId || null,
        },
      })
    }

    await logAudit({
      userId: (session.user as any).id,
      action: 'CREATE',
      entity: 'Product',
      entityId: product.id,
      description: `Produto criado: ${product.name} (SKU: ${product.sku})`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
      metadata: { sku: product.sku, price: product.salePrice },
    })

    return NextResponse.json(product, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'productEdit')) {
    return NextResponse.json({ error: 'Sem permissão para editar produtos' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { id, ...data } = body
    if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

    // Validar barcode único si se está cambiando
    if (data.barcode && data.barcode.trim()) {
      const conflict = await db.product.findFirst({
        where: { barcode: data.barcode.trim(), NOT: { id } },
      })
      if (conflict) {
        return NextResponse.json({ error: 'Código de barras já cadastrado em outro produto' }, { status: 400 })
      }
    }

    const product = await db.product.update({
      where: { id },
      data,
      include: { category: true },
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'UPDATE',
      entity: 'Product',
      entityId: product.id,
      description: `Produto atualizado: ${product.name} (SKU: ${product.sku})`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })

    return NextResponse.json(product)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const hard = searchParams.get('hard') === 'true'

  if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

  // Soft delete: qualquer role com productEdit
  if (!hard) {
    if (!can(session, 'productEdit')) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
    }
    const product = await db.product.update({
      where: { id },
      data: { active: false },
    })
    await logAudit({
      userId: (session.user as any).id,
      action: 'DELETE',
      entity: 'Product',
      entityId: id,
      description: `Produto desativado (soft delete): ${product.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json({ ok: true })
  }

  // Hard delete: somente SUPER_ADMIN, e somente si no tiene movimientos
  if (!can(session, 'productDelete')) {
    return NextResponse.json({ error: 'Apenas Super Admin pode excluir definitivamente' }, { status: 403 })
  }

  const movements = await db.stockMovement.count({ where: { productId: id } })
  const saleItems = await db.saleItem.count({ where: { productId: id } })
  if (movements > 0 || saleItems > 0) {
    return NextResponse.json(
      { error: 'Não é possível excluir: produto possui movimentações ou vendas associadas. Use soft delete.' },
      { status: 400 }
    )
  }

  await db.product.delete({ where: { id } })
  await logAudit({
    userId: (session.user as any).id,
    action: 'DELETE',
    entity: 'Product',
    entityId: id,
    description: `Produto excluído definitivamente (hard delete)`,
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent') || undefined,
  })
  return NextResponse.json({ ok: true })
}
