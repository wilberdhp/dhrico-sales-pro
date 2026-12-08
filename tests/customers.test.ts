import { describe, it, expect, beforeEach } from 'vitest'
import { GET as custGET, POST as custPOST, PUT as custPUT, DELETE as custDELETE } from '@/app/api/customers/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Clientes', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('VENDEDOR crea cliente → 201, ownerId=vendedor y branchId forzada a la suya', async () => {
    setSession(s.vendedor)
    const res = await custPOST(req('POST', '/api/customers', {
      name: 'Novo Cliente LTDA',
      type: 'EMPRESA',
      docNumber: '98.765.432/0001-10',
      branchId: s.branchRJ.id, // intenta inyectar otra sucursal
    }))
    expect(res.status).toBe(201)
    const c = await res.json()
    expect(c.ownerId).toBe(s.vendedor.id)
    expect(c.branchId).toBe(s.branchSP.id)
  })

  it('CONTADOR no puede crear clientes → 403 (customerCreate)', async () => {
    setSession(s.contador)
    expect((await custPOST(req('POST', '/api/customers', { name: 'X' }))).status).toBe(403)
  })

  it('ALMACENISTA sin acceso a clientes: GET → 403', async () => {
    setSession(s.almacenista)
    expect((await custGET(req('GET', '/api/customers'))).status).toBe(403)
  })

  it('email inválido → 400 (Zod)', async () => {
    setSession(s.admin)
    const res = await custPOST(req('POST', '/api/customers', { name: 'X', email: 'no-es-email' }))
    expect(res.status).toBe(400)
  })

  it('email vacío se acepta (opcional)', async () => {
    setSession(s.admin)
    const res = await custPOST(req('POST', '/api/customers', { name: 'Sem Email', email: '' }))
    expect(res.status).toBe(201)
  })

  it('VENDEDOR solo ve SUS clientes', async () => {
    // s.customer pertenece a vendedor; creamos otro de otro owner
    await prisma.customer.create({ data: { name: 'De Otro', ownerId: s.admin.id, branchId: s.branchSP.id } })
    setSession(s.vendedor)
    const list = await (await custGET(req('GET', '/api/customers'))).json()
    expect(list.map((c: any) => c.name)).toEqual(['Loja Tech LTDA'])
  })

  it('ADMIN ve todos los clientes de su consulta', async () => {
    await prisma.customer.create({ data: { name: 'De Otro', ownerId: s.admin.id, branchId: s.branchSP.id } })
    setSession(s.admin)
    const list = await (await custGET(req('GET', '/api/customers'))).json()
    expect(list).toHaveLength(2)
  })

  it('GET con búsqueda por docNumber', async () => {
    setSession(s.admin)
    const list = await (await custGET(req('GET', '/api/customers?search=12.345.678'))).json()
    expect(list).toHaveLength(1)
  })

  it('VENDEDOR no puede editar cliente ajeno → 403', async () => {
    const other = await prisma.customer.create({ data: { name: 'De Admin', ownerId: s.admin.id } })
    setSession(s.vendedor)
    const res = await custPUT(req('PUT', '/api/customers', { id: other.id, name: 'Hackeado' }))
    expect(res.status).toBe(403)
    expect((await prisma.customer.findUnique({ where: { id: other.id } }))!.name).toBe('De Admin')
  })

  it('VENDEDOR sí puede editar su propio cliente', async () => {
    setSession(s.vendedor)
    const res = await custPUT(req('PUT', '/api/customers', { id: s.customer.id, phone: '+55 11 99999-0000' }))
    expect(res.status).toBe(200)
    expect((await prisma.customer.findUnique({ where: { id: s.customer.id } }))!.phone).toBe('+55 11 99999-0000')
  })

  it('DELETE solo roles con customerAll (soft delete); VENDEDOR → 403', async () => {
    setSession(s.vendedor)
    expect((await custDELETE(req('DELETE', `/api/customers?id=${s.customer.id}`))).status).toBe(403)

    setSession(s.admin)
    const res = await custDELETE(req('DELETE', `/api/customers?id=${s.customer.id}`))
    expect(res.status).toBe(200)
    expect((await prisma.customer.findUnique({ where: { id: s.customer.id } }))!.active).toBe(false)
  })

  it('auditoría CREATE y DELETE registradas', async () => {
    setSession(s.admin)
    const res = await custPOST(req('POST', '/api/customers', { name: 'Auditado' }))
    const c = await res.json()
    expect(await prisma.auditLog.count({ where: { entity: 'Customer', entityId: c.id, action: 'CREATE' } })).toBe(1)
    await custDELETE(req('DELETE', `/api/customers?id=${c.id}`))
    expect(await prisma.auditLog.count({ where: { entity: 'Customer', entityId: c.id, action: 'DELETE' } })).toBe(1)
  })
})
