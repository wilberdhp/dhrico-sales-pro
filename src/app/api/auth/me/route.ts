import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'

// GET /api/auth/me — datos del usuario autenticado. El JWT se verifica sin BD;
// solo se consulta la BD para refrescar role/branchId si cambiaron.
export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  const user = await db.user.findUnique({
    where: { id: (session.user as any).id },
    select: { id: true, name: true, email: true, role: true, branchId: true, maxDiscountPct: true, branch: { select: { id: true, name: true, code: true } } },
  })
  if (!user || !user.role) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  return NextResponse.json(
    { user: { ...user, role: user.role as string } },
    { headers: { 'Cache-Control': 'no-store' } }
  )
}
