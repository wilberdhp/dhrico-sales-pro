import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import bcrypt from 'bcryptjs'
import { z } from 'zod'

const userSchema = z.object({
  name: z.string().min(1),
  email: z.string().email(),
  password: z.string().min(6).optional(),
  role: z.enum(['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'VENDEDOR', 'ALMACENISTA']).default('VENDEDOR'),
  branchId: z.string().optional().nullable(),
  active: z.boolean().default(true),
  approved: z.boolean().default(true),
  maxDiscountPct: z.number().min(0).max(100).default(0),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'userManage')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  const pg = parsePagination(new URL(req.url))
  const users = await db.user.findMany({
    select: {
      id: true,
      name: true,
      email: true,
      role: true,
      branchId: true,
      active: true,
      approved: true,
      maxDiscountPct: true,
      lastLoginAt: true,
      lastLoginIp: true,
      failedLoginCount: true,
      lockedUntil: true,
      createdAt: true,
      branch: true,
    },
    orderBy: { createdAt: 'desc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : undefined,
  })
  const total = pg ? await db.user.count() : 0
  return NextResponse.json(pg ? paginated(users, total, pg) : users)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'userManage')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = userSchema.parse(body)

    // Só SuperAdmin pode criar SuperAdmin
    if (data.role === 'SUPER_ADMIN' && !can(session, 'roleToSuperAdmin')) {
      return NextResponse.json({ error: 'Apenas Super Admin pode criar outro Super Admin' }, { status: 403 })
    }

    const existing = await db.user.findUnique({ where: { email: data.email.toLowerCase() } })
    if (existing) return NextResponse.json({ error: 'Email já cadastrado' }, { status: 400 })

    if (!data.password) return NextResponse.json({ error: 'Senha é obrigatória' }, { status: 400 })

    const passwordHash = await bcrypt.hash(data.password, 10)
    const user = await db.user.create({
      data: {
        name: data.name,
        email: data.email.toLowerCase(),
        passwordHash,
        role: data.role,
        branchId: data.branchId,
        active: data.active,
        approved: data.approved,
        maxDiscountPct: data.maxDiscountPct,
      },
      select: { id: true, name: true, email: true, role: true },
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'CREATE',
      entity: 'User',
      entityId: user.id,
      description: `Usuário criado: ${user.email} (${user.role})`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })

    return NextResponse.json(user, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'userManage')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { id, password, role, ...data } = body
    if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

    // Solo SuperAdmin puede modificar una cuenta SuperAdmin (rol, activación, etc.)
    const targetUser = await db.user.findUnique({ where: { id } })
    if (targetUser?.role === 'SUPER_ADMIN' && !can(session, 'roleToSuperAdmin')) {
      return NextResponse.json({ error: 'Apenas Super Admin pode modificar outro Super Admin' }, { status: 403 })
    }

    // Mudança de papel para SUPER_ADMIN só por SuperAdmin
    if (role === 'SUPER_ADMIN' && !can(session, 'roleToSuperAdmin')) {
      return NextResponse.json({ error: 'Apenas Super Admin pode elevar para Super Admin' }, { status: 403 })
    }

    const updateData: any = { ...data }
    if (role) {
      updateData.role = role
      // Auditoria para mudança de papel
      const current = await db.user.findUnique({ where: { id } })
      if (current && current.role !== role) {
        await logAudit({
          userId: (session.user as any).id,
          action: 'ROLE_CHANGE',
          entity: 'User',
          entityId: id,
          description: `Papel alterado de ${current.role} para ${role}`,
          ip: getClientIp(req),
          userAgent: req.headers.get('user-agent') || undefined,
          metadata: { from: current.role, to: role },
        })
      }
    }
    if (password) {
      updateData.passwordHash = await bcrypt.hash(password, 10)
    }

    const user = await db.user.update({
      where: { id },
      data: updateData,
      select: { id: true, name: true, email: true, role: true, active: true, approved: true },
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'UPDATE',
      entity: 'User',
      entityId: id,
      description: `Usuário atualizado: ${user.email}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })

    return NextResponse.json(user)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'userManage')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

  if (id === (session.user as any).id) {
    return NextResponse.json({ error: 'Não pode excluir a si mesmo' }, { status: 400 })
  }

  const target = await db.user.findUnique({ where: { id } })
  if (target?.role === 'SUPER_ADMIN' && !can(session, 'roleToSuperAdmin')) {
    return NextResponse.json({ error: 'Sem permissão para excluir Super Admin' }, { status: 403 })
  }

  // Soft delete (desativar)
  const user = await db.user.update({ where: { id }, data: { active: false } })
  await logAudit({
    userId: (session.user as any).id,
    action: 'DELETE',
    entity: 'User',
    entityId: id,
    description: `Usuário desativado: ${user.email}`,
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent') || undefined,
  })
  return NextResponse.json({ ok: true })
}
