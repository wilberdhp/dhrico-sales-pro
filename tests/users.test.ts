import { describe, it, expect, beforeEach } from 'vitest'
import { GET as usersGET, POST as usersPOST, PUT as usersPUT, DELETE as usersDELETE } from '@/app/api/users/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Usuarios', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('ADMIN crea VENDEDOR → 201, contraseña hasheada bcrypt, sin exponer hash', async () => {
    setSession(s.admin)
    const res = await usersPOST(req('POST', '/api/users', {
      name: 'Novo Vendedor',
      email: 'novo.vendedor@dhrico.com.br',
      password: 'Senha@456',
      role: 'VENDEDOR',
      branchId: s.branchSP.id,
      maxDiscountPct: 5,
    }))
    expect(res.status).toBe(201)
    const created = await res.json()
    expect(created.passwordHash).toBeUndefined()

    const inDb = await prisma.user.findUnique({ where: { email: 'novo.vendedor@dhrico.com.br' } })
    expect(inDb!.passwordHash.startsWith('$2')).toBe(true)
    expect(inDb!.passwordHash).not.toBe('Senha@456')
  })

  it('email duplicado → 400', async () => {
    setSession(s.admin)
    const res = await usersPOST(req('POST', '/api/users', {
      name: 'Dup', email: s.vendedor.email, password: 'Senha@456', role: 'VENDEDOR',
    }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Email')
  })

  it('sin contraseña → 400', async () => {
    setSession(s.admin)
    const res = await usersPOST(req('POST', '/api/users', { name: 'X', email: 'x@dhrico.com.br', role: 'VENDEDOR' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Senha')
  })

  it('contraseña < 6 caracteres → 400 (Zod)', async () => {
    setSession(s.admin)
    expect((await usersPOST(req('POST', '/api/users', { name: 'X', email: 'x@dhrico.com.br', password: '123', role: 'VENDEDOR' }))).status).toBe(400)
  })

  it('ADMIN no puede crear SUPER_ADMIN → 403; SUPER_ADMIN sí', async () => {
    setSession(s.admin)
    const resAdmin = await usersPOST(req('POST', '/api/users', {
      name: 'Súper 2', email: 'super2@dhrico.com.br', password: 'Senha@456', role: 'SUPER_ADMIN',
    }))
    expect(resAdmin.status).toBe(403)

    setSession(s.superAdmin)
    const resSuper = await usersPOST(req('POST', '/api/users', {
      name: 'Súper 2', email: 'super2@dhrico.com.br', password: 'Senha@456', role: 'SUPER_ADMIN',
    }))
    expect(resSuper.status).toBe(201)
  })

  it('GET solo roles con userManage; VENDEDOR → 403', async () => {
    setSession(s.vendedor)
    expect((await usersGET(req('GET', '/api/users'))).status).toBe(403)
    setSession(s.contador)
    expect((await usersGET(req('GET', '/api/users'))).status).toBe(403)
    setSession(s.admin)
    const list = await (await usersGET(req('GET', '/api/users'))).json()
    expect(list.length).toBe(5)
    for (const u of list) expect(u.passwordHash).toBeUndefined()
  })

  it('ROLE_CHANGE: cambio de rol real se audita con from/to', async () => {
    setSession(s.admin)
    await usersPUT(req('PUT', '/api/users', { id: s.vendedor.id, role: 'ALMACENISTA' }))
    const audit = await prisma.auditLog.findFirst({ where: { entity: 'User', action: 'ROLE_CHANGE' } })
    expect(audit).not.toBeNull()
    expect(audit!.description).toContain('VENDEDOR')
    expect(audit!.description).toContain('ALMACENISTA')
  })

  it('PUT cambia contraseña re-hasheando', async () => {
    setSession(s.admin)
    await usersPUT(req('PUT', '/api/users', { id: s.vendedor.id, password: 'NovaSenha@1' }))
    const bcrypt = (await import('bcryptjs')).default
    const u = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(bcrypt.compareSync('NovaSenha@1', u!.passwordHash)).toBe(true)
  })

  it('PUT sin id → 400', async () => {
    setSession(s.admin)
    expect((await usersPUT(req('PUT', '/api/users', { name: 'X' }))).status).toBe(400)
  })

  it('BUG esperado: ADMIN NO debería poder modificar un SUPER_ADMIN (degradarlo)', async () => {
    // Según la especificación (jerarquía SUPER_ADMIN > ADMIN), un ADMIN no debe poder
    // tocar la cuenta de un SUPER_ADMIN. Aquí se documenta el comportamiento.
    setSession(s.admin)
    const res = await usersPUT(req('PUT', '/api/users', { id: s.superAdmin.id, role: 'VENDEDOR' }))
    // Si pasa (≠403), es una violación de privilegios → el test lo marca como RED
    expect(res.status).toBe(403)
    expect((await prisma.user.findUnique({ where: { id: s.superAdmin.id } }))!.role).toBe('SUPER_ADMIN')
  })

  it('DELETE: no puede excluirse a sí mismo → 400', async () => {
    setSession(s.admin)
    const res = await usersDELETE(req('DELETE', `/api/users?id=${s.admin.id}`))
    expect(res.status).toBe(400)
  })

  it('DELETE: ADMIN no puede excluir SUPER_ADMIN → 403; SUPER_ADMIN sí', async () => {
    setSession(s.admin)
    expect((await usersDELETE(req('DELETE', `/api/users?id=${s.superAdmin.id}`))).status).toBe(403)

    const temp = await prisma.user.create({
      data: { name: 'Temp', email: 'temp@dhrico.com.br', passwordHash: 'x', role: 'SUPER_ADMIN' },
    })
    setSession(s.superAdmin)
    expect((await usersDELETE(req('DELETE', `/api/users?id=${temp.id}`))).status).toBe(200)
    expect((await prisma.user.findUnique({ where: { id: temp.id } }))!.active).toBe(false)
  })

  it('DELETE hace soft delete (active=false) y audita', async () => {
    setSession(s.superAdmin)
    const res = await usersDELETE(req('DELETE', `/api/users?id=${s.vendedor.id}`))
    expect(res.status).toBe(200)
    const u = await prisma.user.findUnique({ where: { id: s.vendedor.id } })
    expect(u!.active).toBe(false)
    expect(await prisma.auditLog.count({ where: { entity: 'User', entityId: s.vendedor.id, action: 'DELETE' } })).toBe(1)
  })
})
