import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { parsePagination, paginated } from '@/lib/pagination'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'auditView')) {
    return NextResponse.json({ error: 'Sem permissão para ver auditoria' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const action = searchParams.get('action')
  const userId = searchParams.get('userId')
  const entity = searchParams.get('entity')
  const from = searchParams.get('from')
  const to = searchParams.get('to')
  const limit = parseInt(searchParams.get('limit') || '300')
  const search = searchParams.get('search') || ''
  const pg = parsePagination(new URL(req.url))

  const where: any = {}
  if (action) where.action = action
  if (userId) where.userId = userId
  if (entity) where.entity = entity
  if (search) {
    where.OR = [{ description: { contains: search, mode: 'insensitive' } }]
  }
  if (from || to) {
    where.createdAt = {}
    if (from) where.createdAt.gte = new Date(from)
    if (to) where.createdAt.lte = new Date(to)
  }

  const logs = await db.auditLog.findMany({
    where,
    include: { user: { select: { id: true, name: true, email: true, role: true } } },
    orderBy: { createdAt: 'desc' },
    skip: pg ? pg.skip : undefined,
    take: pg ? pg.take : limit,
  })

  const total = pg ? await db.auditLog.count({ where }) : 0
  return NextResponse.json(pg ? paginated(logs, total, pg) : logs)
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'auditDelete')) {
    return NextResponse.json({ error: 'Apenas Super Admin pode excluir auditoria' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const olderThan = searchParams.get('olderThan') // ISO date

  if (id) {
    await db.auditLog.delete({ where: { id } })
    await logAudit({
      userId: (session.user as any).id,
      action: 'DELETE',
      entity: 'AuditLog',
      entityId: id,
      description: `Registro de auditoria excluído`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
  } else if (olderThan) {
    const result = await db.auditLog.deleteMany({
      where: { createdAt: { lt: new Date(olderThan) } },
    })
    await logAudit({
      userId: (session.user as any).id,
      action: 'DELETE',
      entity: 'AuditLog',
      description: `${result.count} registros de auditoria excluídos (anteriores a ${olderThan})`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
  }

  return NextResponse.json({ ok: true })
}
