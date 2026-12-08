import { NextResponse } from 'next/server'
import { buildExpiredCookie, getSessionFromRequest } from '@/lib/auth-jwt'
import { getClientIp, logAudit } from '@/lib/permissions'

// POST /api/auth/logout — invalida la cookie JWT y audita el cierre de sesión.
export async function POST(req: Request) {
  const session = await getSessionFromRequest(req)
  if (session?.user) {
    await logAudit({
      userId: (session.user as any).id,
      action: 'LOGOUT',
      entity: 'User',
      description: 'Logout realizado',
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
    })
  }
  return NextResponse.json({ ok: true }, { headers: { 'Set-Cookie': buildExpiredCookie() } })
}
