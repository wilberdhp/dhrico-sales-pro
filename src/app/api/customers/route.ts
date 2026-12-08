import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import { z } from 'zod'

const customerSchema = z.object({
  name: z.string().min(1),
  email: z.string().email().optional().or(z.literal('')).nullable(),
  phone: z.string().optional().nullable(),
  type: z.enum(['PESSOA_NATURAL', 'MIPYME', 'EMPRESA', 'TCP']).default('PESSOA_NATURAL'),
  docNumber: z.string().optional().nullable(),
  address: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  branchId: z.string().optional().nullable(),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const { searchParams } = new URL(req.url)
  const pg = parsePagination(new URL(req.url))
  const search = searchParams.get('search') || ''
  const role = (session.user as any).role
  const userBranchId = (session.user as any).branchId as string | null
  const queryBranchId = searchParams.get('branchId')
  const canSwitchBranch = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const branchFilter = canSwitchBranch
    ? (queryBranchId && queryBranchId !== 'all' ? queryBranchId : null)
    : userBranchId

  // Almacenista no tiene acceso a clientes
  if (role === 'ALMACENISTA') {
    return NextResponse.json({ error: 'Sem acesso a clientes' }, { status: 403 })
  }

  const where: any = {}
  if (search) {
    where.OR = [
      { name: { contains: search } },
      { email: { contains: search } },
      { phone: { contains: search } },
      { docNumber: { contains: search } },
    ]
  }

  // Vendedor: solo sus propios clientes
  if (role === 'VENDEDOR') {
    where.ownerId = (session.user as any).id
  } else if (branchFilter) {
    where.branchId = branchFilter
  }

  const customers = await db.customer.findMany({
    where,
    include: { owner: true, branch: true, _count: { select: { sales: true } } },
    orderBy: { name: 'asc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : 500,
  })

  const total = pg ? await db.customer.count({ where }) : 0
  return NextResponse.json(pg ? paginated(customers, total, pg) : customers)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'customerCreate')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = customerSchema.parse(body)

    const role = (session.user as any).role
    if (role === 'VENDEDOR') {
      data.branchId = (session.user as any).branchId || null
    }

    const customer = await db.customer.create({
      data: {
        ...data,
        ownerId: (session.user as any).id,
      },
      include: { owner: true },
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'CREATE',
      entity: 'Customer',
      entityId: customer.id,
      description: `Cliente criado: ${customer.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })

    return NextResponse.json(customer, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'customerCreate')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { id, ...data } = body
    if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

    // Vendedor: somente seus próprios clientes
    const role = (session.user as any).role
    if (role === 'VENDEDOR') {
      const existing = await db.customer.findUnique({ where: { id } })
      if (!existing || existing.ownerId !== (session.user as any).id) {
        return NextResponse.json({ error: 'Sem permissão sobre este cliente' }, { status: 403 })
      }
    }

    const customer = await db.customer.update({ where: { id }, data, include: { owner: true } })
    await logAudit({
      userId: (session.user as any).id,
      action: 'UPDATE',
      entity: 'Customer',
      entityId: customer.id,
      description: `Cliente atualizado: ${customer.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json(customer)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'customerAll')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

  const customer = await db.customer.update({ where: { id }, data: { active: false } })
  await logAudit({
    userId: (session.user as any).id,
    action: 'DELETE',
    entity: 'Customer',
    entityId: id,
    description: `Cliente desativado: ${customer.name}`,
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent') || undefined,
  })
  return NextResponse.json({ ok: true })
}
