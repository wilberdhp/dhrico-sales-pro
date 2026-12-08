import { describe, it, expect, beforeEach } from 'vitest'
import { POST as loginPOST } from '@/app/api/auth/login/route'
import { POST as logoutPOST } from '@/app/api/auth/logout/route'
import { GET as meGET } from '@/app/api/auth/me/route'
import { signToken, verifyToken, getSessionFromRequest, TOKEN_COOKIE } from '@/lib/auth-jwt'
import { prisma, seed, setSession, req, type Seed } from './setup'

const resCookie = (res: Response): string | null => {
  const setCookie = res.headers.get('set-cookie') || ''
  const m = setCookie.match(new RegExp(`${TOKEN_COOKIE}=([^;]+)`))
  return m ? decodeURIComponent(m[1]) : null
}

describe('Autenticación JWT (T4) — flujo completo', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('login correcto → 200, cookie httpOnly, token con rol y sucursal', async () => {
    const res = await loginPOST(req('POST', '/api/auth/login', { email: s.vendedor.email, password: 'Senha@123' }))
    expect(res.status).toBe(200)
    const setCookie = res.headers.get('set-cookie') || ''
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Lax')

    const body = await res.json()
    expect(body.user.role).toBe('VENDEDOR')
    expect(body.user.branchId).toBe(s.branchSP.id)
    expect(body.token).toBeTruthy()

    // El token firmado contiene los claims para verificación sin BD
    const payload = await verifyToken(body.token)
    expect(payload!.id).toBe(s.vendedor.id)
    expect(payload!.role).toBe('VENDEDOR')
    expect(payload!.branchId).toBe(s.branchSP.id)
  })

  it('cookie de login funciona: getSessionFromRequest devuelve sesión completa', async () => {
    const res = await loginPOST(req('POST', '/api/auth/login', { email: s.admin.email, password: 'Senha@123' }))
    const cookieHeader = (res.headers.get('set-cookie') || '').split(';')[0]

    const session = await getSessionFromRequest(
      new Request('http://localhost/api/auth/me', { headers: { cookie: cookieHeader } })
    )
    expect(session).not.toBeNull()
    expect((session!.user as any).role).toBe('ADMIN')
    expect((session!.user as any).id).toBe(s.admin.id)
  })

  it('token alterado / expirado / ausente → sesión nula', async () => {
    expect(await getSessionFromRequest(new Request('http://localhost/'))).toBeNull()

    const forged = await signToken({ id: 'x', name: 'X', email: 'x@x', role: 'SUPER_ADMIN', branchId: null })
    expect(await verifyToken(forged + 'tamper')).toBeNull()

    // Expiración: JWT vencido rechazado (jose valida exp)
    const expired = new (await import('jose')).SignJWT({ id: 'x', role: 'ADMIN' })
      .setProtectedHeader({ alg: 'HS256' }).setIssuedAt(Math.floor(Date.now() / 1000) - 3600)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 1800).sign(new TextEncoder().encode(process.env.AUTH_SECRET || 'dhrico-salespro-secret-2026'))
    expect(await verifyToken(await expired)).toBeNull()
  })

  it('contraseña incorrecta → 401 sin cookie; usuario inexistente → 401', async () => {
    const r1 = await loginPOST(req('POST', '/api/auth/login', { email: s.admin.email, password: 'errada' }))
    expect(r1.status).toBe(401)
    expect(resCookie(r1)).toBeNull()
    const r2 = await loginPOST(req('POST', '/api/auth/login', { email: 'fantasma@dhrico.com.br', password: 'x' }))
    expect(r2.status).toBe(401)
  })

  it('GET /api/auth/me con cookie → 200 con datos frescos; sin sesión → 401', async () => {
    const login = await loginPOST(req('POST', '/api/auth/login', { email: s.contador.email, password: 'Senha@123' }))
    const cookieHeader = (login.headers.get('set-cookie') || '').split(';')[0]
    const me = await meGET(new Request('http://localhost/api/auth/me', { headers: { cookie: cookieHeader } }))
    expect(me.status).toBe(200)
    const { user } = await me.json()
    expect(user.role).toBe('CONTADOR')

    setSession(null)
    expect((await meGET(req('GET', '/api/auth/me'))).status).toBe(401)
  })

  it('logout invalida la cookie y audita LOGOUT', async () => {
    const login = await loginPOST(req('POST', '/api/auth/login', { email: s.admin.email, password: 'Senha@123' }))
    const cookieHeader = (login.headers.get('set-cookie') || '').split(';')[0]

    const res = await logoutPOST(new Request('http://localhost/api/auth/logout', { method: 'POST', headers: { cookie: cookieHeader } }))
    expect(res.status).toBe(200)
    // El logout borra la cookie del navegador (Max-Age=0) y audita LOGOUT
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0')
    const audit = await prisma.auditLog.findFirst({ where: { action: 'LOGOUT', userId: s.admin.id } })
    expect(audit).not.toBeNull()

    // El JWT es stateless: tras logout el navegador deja de enviar la cookie,
    // y un request SIN cookie ya no tiene sesión (comportamiento del navegador real)
    const after = await getSessionFromRequest(new Request('http://localhost/'))
    expect(after).toBeNull()
  })
})
