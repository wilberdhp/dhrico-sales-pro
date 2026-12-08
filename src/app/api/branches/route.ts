import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const branches = await db.branch.findMany({
    orderBy: { name: 'asc' },
    include: { _count: { select: { users: true, sales: true, products: true } } },
  })
  return NextResponse.json(branches)
}
