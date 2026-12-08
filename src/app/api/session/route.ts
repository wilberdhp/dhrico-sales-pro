import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) {
    return NextResponse.json({ user: null }, { status: 200 })
  }
  return NextResponse.json({
    user: {
      id: (session.user as any).id,
      name: session.user.name,
      email: session.user.email,
      role: (session.user as any).role,
      branchId: (session.user as any).branchId,
    },
  })
}
