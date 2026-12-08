import { describe, it, expect, beforeEach } from 'vitest'
import { GET as auditGET, DELETE as auditDELETE } from '@/app/api/audit/route'
import { GET as settingsGET, PUT as settingsPUT } from '@/app/api/settings/route'
import { GET as branchesGET } from '@/app/api/branches/route'
import { GET as dashboardGET } from '@/app/api/dashboard/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Auditoría (RN8)', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
    await prisma.auditLog.create({
      data: { userId: s.admin.id, action: 'CREATE', entity: 'Product', description: 'test log' },
    })
    await prisma.auditLog.create({
      data: { action: 'FAILED_LOGIN', entity: 'User', description: 'login fantasma', createdAt: new Date('2020-01-01') },
    })
  })

  it('solo roles con auditView leen; VENDEDOR/CONTADOR/ALMACENISTA → 403', async () => {
    setSession(s.vendedor)
    expect((await auditGET(req('GET', '/api/audit'))).status).toBe(403)
    setSession(s.contador)
    expect((await auditGET(req('GET', '/api/audit'))).status).toBe(403)
    setSession(s.almacenista)
    expect((await auditGET(req('GET', '/api/audit'))).status).toBe(403)
    setSession(s.admin)
    const list = await (await auditGET(req('GET', '/api/audit'))).json()
    expect(list.length).toBe(2)
  })

  it('filtros por action/entity/fechas', async () => {
    setSession(s.admin)
    const byAction = await (await auditGET(req('GET', '/api/audit?action=CREATE'))).json()
    expect(byAction).toHaveLength(1)
    const byEntity = await (await auditGET(req('GET', '/api/audit?entity=Product'))).json()
    expect(byEntity).toHaveLength(1)
    const recent = await (await auditGET(req('GET', '/api/audit?from=2024-01-01'))).json()
    expect(recent).toHaveLength(1) // excluye el de 2020
  })

  it('DELETE por id: ADMIN → 403, SUPER_ADMIN → 200', async () => {
    setSession(s.admin)
    const log = await prisma.auditLog.findFirst({ where: { action: 'CREATE' } })
    expect((await auditDELETE(req('DELETE', `/api/audit?id=${log!.id}`))).status).toBe(403)

    setSession(s.superAdmin)
    expect((await auditDELETE(req('DELETE', `/api/audit?id=${log!.id}`))).status).toBe(200)
    expect(await prisma.auditLog.count({ where: { id: log!.id } })).toBe(0)
  })

  it('DELETE olderThan borra en lote y deja traza de la purga', async () => {
    setSession(s.superAdmin)
    const res = await auditDELETE(req('DELETE', '/api/audit?olderThan=2024-01-01'))
    expect(res.status).toBe(200)
    const remaining = await prisma.auditLog.findMany()
    expect(remaining.some((l) => l.createdAt < new Date('2024-01-01'))).toBe(false)
    const purge = await prisma.auditLog.findFirst({ where: { entity: 'AuditLog', action: 'DELETE' } })
    expect(purge).not.toBeNull()
  })
})

describe('Configuraciones', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('cualquier autenticado puede LEER configuraciones; sin sesión → 401', async () => {
    setSession(s.vendedor)
    const res = await settingsGET(req('GET', '/api/settings'))
    expect(res.status).toBe(200)
    expect((await res.json()).companyName).toBe('DHRICO I & E')
    setSession(null)
    expect((await settingsGET(req('GET', '/api/settings'))).status).toBe(401)
  })

  it('PUT solo ADMIN/SUPER_ADMIN; VENDEDOR → 403', async () => {
    setSession(s.vendedor)
    expect((await settingsPUT(req('PUT', '/api/settings', { defaultTaxPct: 5 }))).status).toBe(403)
  })

  it('ADMIN cambia impuesto y prefijo → audit SETTINGS_CHANGE con metadata', async () => {
    setSession(s.admin)
    const res = await settingsPUT(req('PUT', '/api/settings', { defaultTaxPct: 8, invoicePrefix: 'DHR' }))
    expect(res.status).toBe(200)
    const settings = await prisma.settings.findUnique({ where: { id: 'singleton' } })
    expect(settings!.defaultTaxPct).toBe(8)
    expect(settings!.invoicePrefix).toBe('DHR')
    const audit = await prisma.auditLog.findFirst({ where: { entity: 'Settings', action: 'SETTINGS_CHANGE' } })
    expect(audit).not.toBeNull()
  })

  it('campos no permitidos se ignoran (whitelist)', async () => {
    setSession(s.superAdmin)
    await settingsPUT(req('PUT', '/api/settings', { defaultTaxPct: 3, invoiceCounter: 999, id: 'otro' }))
    const settings = await prisma.settings.findUnique({ where: { id: 'singleton' } })
    expect(settings!.invoiceCounter).toBe(1) // NO tocado
    expect(settings!.id).toBe('singleton') // NO tocado
  })
})

describe('Sucursales', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('lista sucursales con conteos; sin sesión → 401', async () => {
    setSession(s.vendedor)
    const list = await (await branchesGET(req('GET', '/api/branches'))).json()
    expect(list).toHaveLength(2)
    const sp = list.find((b: any) => b.code === 'SP')
    expect(sp._count.users).toBe(4) // admin, contador, vendedor, almacenista
    expect(sp._count.products).toBe(2)
    setSession(null)
    expect((await branchesGET(req('GET', '/api/branches'))).status).toBe(401)
  })
})

describe('Dashboard', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('sin sesión → 401', async () => {
    setSession(null)
    expect((await dashboardGET(req('GET', '/api/dashboard'))).status).toBe(401)
  })

  it('responde 200 con datos agregados para ADMIN', async () => {
    setSession(s.admin)
    const res = await dashboardGET(req('GET', '/api/dashboard'))
    expect(res.status).toBe(200)
    const data = await res.json()
    expect(data).toBeTruthy()
  })
})
