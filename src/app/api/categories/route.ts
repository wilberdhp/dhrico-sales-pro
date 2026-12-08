import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'
import { z } from 'zod'

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
}

const categorySchema = z.object({
  name: z.string().min(1),
  slug: z.string().optional(),
  description: z.string().optional().nullable(),
  parentId: z.string().optional().nullable(),
  active: z.boolean().default(true),
})

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const categories = await db.category.findMany({
    include: { parent: true, _count: { select: { products: true, children: true } } },
    orderBy: { name: 'asc' },
  })
  return NextResponse.json(categories)
}

export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'productCreate')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const data = categorySchema.parse(body)
    if (!data.slug) data.slug = slugify(data.name)

    const existing = await db.category.findUnique({ where: { slug: data.slug } })
    if (existing) return NextResponse.json({ error: 'Slug já existe' }, { status: 400 })

    const category = await db.category.create({ data: data as any })
    await logAudit({
      userId: (session.user as any).id,
      action: 'CREATE',
      entity: 'Category',
      entityId: category.id,
      description: `Categoria criada: ${category.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json(category, { status: 201 })
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'productEdit')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const { id, ...data } = body
    if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })
    if (data.name && !data.slug) data.slug = slugify(data.name)

    const category = await db.category.update({ where: { id }, data })
    await logAudit({
      userId: (session.user as any).id,
      action: 'UPDATE',
      entity: 'Category',
      entityId: category.id,
      description: `Categoria atualizada: ${category.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json(category)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}

export async function DELETE(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'productEdit')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  const { searchParams } = new URL(req.url)
  const id = searchParams.get('id')
  const action = searchParams.get('action') // 'activate' | 'deactivate' | undefined (soft delete)
  const hard = searchParams.get('hard') === 'true'
  if (!id) return NextResponse.json({ error: 'ID é obrigatório' }, { status: 400 })

  // Activar / desactivar
  if (action === 'activate' || action === 'deactivate') {
    const newActive = action === 'activate'
    const category = await db.category.update({ where: { id }, data: { active: newActive } })
    await logAudit({
      userId: (session.user as any).id,
      action: 'UPDATE',
      entity: 'Category',
      entityId: id,
      description: `Categoria ${newActive ? 'ativada' : 'desativada'}: ${category.name}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json({ ok: true, active: newActive })
  }

  // Hard delete (somente SUPER_ADMIN y sólo si no tiene productos/subcategorías asociados)
  if (hard) {
    if (!can(session, 'productDelete')) {
      return NextResponse.json({ error: 'Apenas Super Admin pode excluir definitivamente categorias' }, { status: 403 })
    }
    const withProducts = await db.product.count({ where: { categoryId: id } })
    const withChildren = await db.category.count({ where: { parentId: id } })
    if (withProducts > 0 || withChildren > 0) {
      return NextResponse.json(
        { error: 'Não é possível excluir: categoria possui produtos ou subcategorias associadas. Desative em vez disso.' },
        { status: 400 }
      )
    }
    const cat = await db.category.findUnique({ where: { id } })
    await db.category.delete({ where: { id } })
    await logAudit({
      userId: (session.user as any).id,
      action: 'DELETE',
      entity: 'Category',
      entityId: id,
      description: `Categoria excluída definitivamente: ${cat?.name || id}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
    return NextResponse.json({ ok: true })
  }

  // Soft delete (desativar)
  const category = await db.category.update({ where: { id }, data: { active: false } })
  await logAudit({
    userId: (session.user as any).id,
    action: 'DELETE',
    entity: 'Category',
    entityId: id,
    description: `Categoria desativada: ${category.name}`,
    ip: getClientIp(req),
    userAgent: req.headers.get('user-agent') || undefined,
  })
  return NextResponse.json({ ok: true })
}
