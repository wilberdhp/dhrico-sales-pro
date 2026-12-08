import { describe, it, expect, beforeEach } from 'vitest'
import { verifyCredentials } from '@/lib/auth-jwt'
import { prisma, seed, type Seed } from './setup'
import bcrypt from 'bcryptjs'

// Llama a verifyCredentials() directamente (unit test de la lógica de login JWT)
const authorize = (credentials: any, ip = '10.0.0.9') =>
  verifyCredentials(credentials?.email ?? null, credentials?.password, {
    ip,
    userAgent: 'vitest',
  })

describe('Autenticación — authorize()', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('EC1 · login correcto devuelve el usuario y registra LOGIN en auditoría', async () => {
    const user = await authorize({ email: s.vendedor.email, password: 'Senha@123' })
    expect(user).not.toBeNull()
    expect(user!.email).toBe(s.vendedor.email)
    expect(user!.role).toBe('VENDEDOR')

    const log = await prisma.auditLog.findFirst({ where: { userId: s.vendedor.id, action: 'LOGIN' } })
    expect(log).not.toBeNull()
    expect(log!.ip).toBe('10.0.0.9')

    const dbUser = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(dbUser!.failedLoginCount).toBe(0)
    expect(dbUser!.lastLoginAt).not.toBeNull()
  })

  it('normaliza email (mayúsculas/espacios)', async () => {
    const user = await authorize({ email: `  ${s.vendedor.email.toUpperCase()}  `, password: 'Senha@123' })
    expect(user).not.toBeNull()
  })

  it('EC2 · contraseña incorrecta → null, FAILED_LOGIN y contador incrementado', async () => {
    const user = await authorize({ email: s.vendedor.email, password: 'errada' })
    expect(user).toBeNull()

    const log = await prisma.auditLog.findFirst({ where: { userId: s.vendedor.id, action: 'FAILED_LOGIN' } })
    expect(log).not.toBeNull()
    expect(log!.description).toContain('1/5')

    const dbUser = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(dbUser!.failedLoginCount).toBe(1)
  })

  it('contador de fallos acumula y se resetea tras un login correcto', async () => {
    await authorize({ email: s.vendedor.email, password: 'errada1' })
    await authorize({ email: s.vendedor.email, password: 'errada2' })
    let u = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(u!.failedLoginCount).toBe(2)

    await authorize({ email: s.vendedor.email, password: 'Senha@123' })
    u = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(u!.failedLoginCount).toBe(0)
  })

  it('RN9 · bloquea la cuenta tras maxLoginAttempts (5) intentos fallidos', async () => {
    for (let i = 0; i < 5; i++) await authorize({ email: s.admin.email, password: 'errada' })

    const u = await prisma.user.findUnique({ where: { id: s.admin.id } })
    expect(u!.failedLoginCount).toBe(5)
    expect(u!.lockedUntil).not.toBeNull()
    expect(u!.lockedUntil!.getTime()).toBeGreaterThan(Date.now())

    // 6º intento con contraseña CORRECTA también falla porque está bloqueada
    const user = await authorize({ email: s.admin.email, password: 'Senha@123' })
    expect(user).toBeNull()
    const lockLog = await prisma.auditLog.findFirst({ where: { userId: s.admin.id, action: 'LOCK_ACCOUNT' } })
    expect(lockLog).not.toBeNull()
  })

  it('cuenta desactivada (active=false) rechaza login', async () => {
    await prisma.user.update({ where: { id: s.contador.id }, data: { active: false } })
    const user = await authorize({ email: s.contador.email, password: 'Senha@123' })
    expect(user).toBeNull()
    const log = await prisma.auditLog.findFirst({ where: { userId: s.contador.id, action: 'FAILED_LOGIN' } })
    expect(log!.description).toContain('desativada')
  })

  it('cuenta no aprobada (approved=false) rechaza login', async () => {
    await prisma.user.update({ where: { id: s.almacenista.id }, data: { approved: false } })
    const user = await authorize({ email: s.almacenista.email, password: 'Senha@123' })
    expect(user).toBeNull()
    const log = await prisma.auditLog.findFirst({ where: { userId: s.almacenista.id, action: 'FAILED_LOGIN' } })
    expect(log!.description).toContain('aprovada')
  })

  it('email inexistente → null y FAILED_LOGIN sin userId', async () => {
    const user = await authorize({ email: 'fantasma@dhrico.com.br', password: 'x' })
    expect(user).toBeNull()
    const log = await prisma.auditLog.findFirst({ where: { action: 'FAILED_LOGIN', entity: 'User', userId: null } })
    expect(log).not.toBeNull()
    expect(log!.description).toContain('fantasma@dhrico.com.br')
  })

  it('credenciales ausentes → null sin auditar', async () => {
    expect(await authorize(null)).toBeNull()
    expect(await authorize({ email: s.admin.email })).toBeNull()
    expect(await authorize({ password: 'Senha@123' })).toBeNull()
  })

  it('el hash almacenado es bcrypt (no texto plano)', async () => {
    const u = await prisma.user.findUnique({ where: { id: s.superAdmin.id } })
    expect(u!.passwordHash).not.toBe('Senha@123')
    expect(u!.passwordHash.startsWith('$2')).toBe(true)
    expect(bcrypt.compareSync('Senha@123', u!.passwordHash)).toBe(true)
  })
})
