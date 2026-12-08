import { NextResponse } from 'next/server'
import { buildTokenCookie, signToken, verifyCredentials } from '@/lib/auth-jwt'
import { z } from 'zod'

// POST /api/auth/login — verifica credenciales y emite el JWT en cookie httpOnly.
// Reemplaza a NextAuth signIn('credentials'); respuesta rápida (sin campo extra).
const loginSchema = z.object({ email: z.string(), password: z.string() })

export async function POST(req: Request) {
  try {
    const body = await req.json()
    const { email, password } = loginSchema.parse(body)

    const user = await verifyCredentials(email, password, {
      ip: req.headers.get('x-forwarded-for')?.split(',')[0] || req.headers.get('x-real-ip') || 'unknown',
      userAgent: req.headers.get('user-agent') || 'unknown',
    })
    if (!user) {
      return NextResponse.json({ error: 'Credenciais inválidas ou conta bloqueada' }, { status: 401 })
    }

    const token = await signToken(user)
    return NextResponse.json(
      { user, token, expiresIn: 8 * 3600 },
      { headers: { 'Set-Cookie': buildTokenCookie(token) } }
    )
  } catch {
    return NextResponse.json({ error: 'Email e senha são obrigatórios' }, { status: 400 })
  }
}
