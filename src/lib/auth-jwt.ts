/**
 * Autenticación JWT ligera para DHRICO SalesPro.
 * Reemplaza la sesión de NextAuth: el login emite un JWT firmado (HS256,
 * 8h de validez) en una cookie httpOnly; cada request lo verifica sin
 * tocar la base de datos → arranque de página y respuestas más rápidos.
 */
import { SignJWT, jwtVerify } from 'jose'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'

const encoder = new TextEncoder()
// El secreto debe persistir entre reinicios para no invalidar sesiones; se
// configura en .env (AUTH_SECRET). El fallback mantiene compatibilidad local.
const secret = encoder.encode(process.env.AUTH_SECRET || 'dhrico-salespro-secret-2026')
export const TOKEN_COOKIE = 'dhrico_token'
export const TOKEN_MAX_AGE = 60 * 60 * 8 // 8 horas, igual que antes

export interface TokenUser {
  id: string
  name: string
  email: string
  role: string
  branchId: string | null
}

/** Firma un JWT con los datos del usuario (payload plano, verificación sin BD). */
export async function signToken(user: TokenUser): Promise<string> {
  return new SignJWT({ ...user })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_MAX_AGE}s`)
    .sign(secret)
}

/** Verifica un JWT y devuelve el usuario contenido o null si es inválido/expirado. */
export async function verifyToken(token: string): Promise<TokenUser | null> {
  try {
    const { payload } = await jwtVerify(token, secret)
    if (!payload.id || !payload.role) return null
    return {
      id: payload.id as string,
      name: payload.name as string,
      email: payload.email as string,
      role: payload.role as string,
      branchId: (payload.branchId as string | null) ?? null,
    }
  } catch {
    return null
  }
}

/** Extrae el token del header Cookie o de Authorization: Bearer. */
function extractToken(req: Request): string | null {
  const authHeader = req.headers.get('authorization')
  if (authHeader?.startsWith('Bearer ')) return authHeader.slice(7)
  const cookie = req.headers.get('cookie') || ''
  const match = cookie.match(new RegExp(`(?:^|;\\s*)${TOKEN_COOKIE}=([^;]+)`))
  return match ? decodeURIComponent(match[1]) : null
}

/**
 * Reemplazo directo de getServerSession: verifica el JWT (sin consulta a BD)
 * y devuelve un objeto compatible con la Session que consumen las rutas.
 */
export async function getSessionFromRequest(req: Request) {
  const token = extractToken(req)
  if (!token) return null
  const user = await verifyToken(token)
  if (!user) return null
  return { user, expires: new Date(Date.now() + TOKEN_MAX_AGE * 1000).toISOString() }
}

/** Construye la cookie httpOnly para la respuesta de login. */
export function buildTokenCookie(token: string): string {
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : ''
  return `${TOKEN_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${TOKEN_MAX_AGE}${secure}`
}

/** Cookie de expiración para logout. */
export function buildExpiredCookie(): string {
  return `${TOKEN_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`
}

/**
 * Verificación de credenciales (lógica migrada del authorize de NextAuth):
 * valida email/contraseña, aplica bloqueo por intentos fallidos y audita
 * cada intento. Devuelve el usuario o null.
 */
export async function verifyCredentials(
  emailRaw: string,
  password: string,
  headers: { ip?: string; userAgent?: string } = {}
): Promise<TokenUser | null> {
  if (!emailRaw || !password) return null

  const user = await db.user.findUnique({
    where: { email: emailRaw.toLowerCase().trim() },
  })

  const ip = headers.ip || 'unknown'
  const userAgent = headers.userAgent || 'unknown'

  // Usuario no encontrado → log de intento fallido
  if (!user) {
    await db.auditLog.create({
      data: {
        action: 'FAILED_LOGIN',
        entity: 'User',
        description: `Tentativa de login falhou para email não cadastrado: ${emailRaw}`,
        ip,
        userAgent,
      },
    })
    return null
  }

  // Cuenta no aprobada
  if (!user.approved) {
    await db.auditLog.create({
      data: { userId: user.id, action: 'FAILED_LOGIN', entity: 'User', description: 'Conta ainda não aprovada pelo administrador', ip, userAgent },
    })
    return null
  }

  // Cuenta desactivada
  if (!user.active) {
    await db.auditLog.create({
      data: { userId: user.id, action: 'FAILED_LOGIN', entity: 'User', description: 'Conta desativada', ip, userAgent },
    })
    return null
  }

  // Cuenta bloqueada
  if (user.lockedUntil && user.lockedUntil > new Date()) {
    await db.auditLog.create({
      data: {
        userId: user.id,
        action: 'LOCK_ACCOUNT',
        entity: 'User',
        description: `Tentativa de login em conta bloqueada até ${user.lockedUntil.toISOString()}`,
        ip,
        userAgent,
      },
    })
    return null
  }

  // Verificar contraseña
  const valid = await bcrypt.compare(password, user.passwordHash)
  if (!valid) {
    const settings = await db.settings.findUnique({ where: { id: 'singleton' } })
    const maxAttempts = settings?.maxLoginAttempts ?? 5
    const lockMinutes = settings?.lockMinutes ?? 15
    const failed = user.failedLoginCount + 1
    const shouldLock = failed >= maxAttempts

    await db.user.update({
      where: { id: user.id },
      data: {
        failedLoginCount: failed,
        lockedUntil: shouldLock ? new Date(Date.now() + lockMinutes * 60_000) : null,
      },
    })

    await db.auditLog.create({
      data: {
        userId: user.id,
        action: shouldLock ? 'LOCK_ACCOUNT' : 'FAILED_LOGIN',
        entity: 'User',
        description: shouldLock
          ? `Conta bloqueada após ${failed} tentativas falhas`
          : `Senha incorreta (${failed}/${maxAttempts})`,
        ip,
        userAgent,
      },
    })
    return null
  }

  // Éxito: reset de contador y registro de último acceso
  await db.user.update({
    where: { id: user.id },
    data: {
      failedLoginCount: 0,
      lockedUntil: null,
      lastLoginAt: new Date(),
      lastLoginIp: ip,
      lastUserAgent: userAgent,
    },
  })

  await db.auditLog.create({
    data: {
      userId: user.id,
      action: 'LOGIN',
      entity: 'User',
      description: `Login bem-sucedido - papel: ${user.role}`,
      ip,
      userAgent,
    },
  })

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    branchId: user.branchId,
  }
}
