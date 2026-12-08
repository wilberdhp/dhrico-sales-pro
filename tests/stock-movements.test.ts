import { describe, it, expect, beforeEach } from 'vitest'
import { GET as movGET, POST as movPOST } from '@/app/api/stock-movements/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Movimientos de stock', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('ENTRADA incrementa stock y registra movimiento + auditoría', async () => {
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'ENTRADA', quantity: 5, reason: 'Reposición' }))
    expect(res.status).toBe(201)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(25)
    expect(await prisma.auditLog.count({ where: { entity: 'StockMovement', action: 'CREATE' } })).toBe(1)
  })

  it('COMPRA con cantidad negativa se normaliza a positiva', async () => {
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'COMPRA', quantity: -7 }))
    expect(res.status).toBe(201)
    expect((await res.json()).quantity).toBe(7)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(27)
  })

  it('SALIDA con cantidad positiva se normaliza a negativa y decrementa stock', async () => {
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'SALIDA', quantity: 4 }))
    expect(res.status).toBe(201)
    expect((await res.json()).quantity).toBe(-4)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(16)
  })

  it('RN5 · SALIDA con stock insuficiente → 400 y sin cambios', async () => {
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'SALIDA', quantity: 100 }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('insuficiente')
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(20)
  })

  it('producto con allowNegative permite SALIDA por debajo de cero', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { allowNegative: true } })
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'SALIDA', quantity: 25 }))
    expect(res.status).toBe(201)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(-5)
  })

  it('producto inexistente → 404', async () => {
    setSession(s.admin)
    expect((await movPOST(req('POST', '/api/stock-movements', { productId: 'fantasma', type: 'ENTRADA', quantity: 1 }))).status).toBe(404)
  })

  it('VENDEDOR y CONTADOR sin permiso stockMovement → 403', async () => {
    setSession(s.vendedor)
    expect((await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'ENTRADA', quantity: 1 }))).status).toBe(403)
    setSession(s.contador)
    expect((await movGET(req('GET', '/api/stock-movements'))).status).toBe(403)
  })

  it('tipo inválido → 400 (Zod)', async () => {
    setSession(s.admin)
    expect((await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'VENTA', quantity: 1 }))).status).toBe(400)
  })

  it('ALMACENISTA no puede registrar movimiento en sucursal ajena (branchId inyectado se ignora)', async () => {
    setSession(s.almacenista)
    const res = await movPOST(req('POST', '/api/stock-movements', {
      productId: s.productA.id, type: 'ENTRADA', quantity: 2, branchId: s.branchRJ.id,
    }))
    expect(res.status).toBe(201)
    const mov = await (await res.json())
    expect(mov.branchId).toBe(s.branchSP.id)
  })

  it('ADMIN sí puede registrar movimiento en otra sucursal', async () => {
    setSession(s.admin)
    const res = await movPOST(req('POST', '/api/stock-movements', {
      productId: s.productA.id, type: 'ENTRADA', quantity: 2, branchId: s.branchRJ.id,
    }))
    expect(res.status).toBe(201)
    expect((await res.json()).branchId).toBe(s.branchRJ.id)
  })

  it('GET filtra por productId y type', async () => {
    setSession(s.almacenista)
    await movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'COMPRA', quantity: 5 }))
    await movPOST(req('POST', '/api/stock-movements', { productId: s.productB.id, type: 'AJUSTE', quantity: -1 }))

    const porProd = await (await movGET(req('GET', `/api/stock-movements?productId=${s.productA.id}`))).json()
    expect(porProd.every((m: any) => m.product.id === s.productA.id)).toBe(true)

    const porTipo = await (await movGET(req('GET', '/api/stock-movements?type=COMPRA'))).json()
    expect(porTipo).toHaveLength(1)
    expect(porTipo[0].quantity).toBe(5)
  })
})
