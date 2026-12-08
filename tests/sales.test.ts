import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest'
import { GET as salesGET, POST as salesPOST } from '@/app/api/sales/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

const item = (productId: string, quantity = 1, unitPrice = 1200) => ({ productId, quantity, unitPrice, discountPct: 0 })

describe('Ventas — POST (POS)', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('ADMIN registra venta → 201 con factura DH-000001, items con snapshot y movimiento VENTA', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 2)], paymentMethod: 'EFECTIVO' }))
    expect(res.status).toBe(201)
    const sale = await res.json()

    // RN1: correlativo
    expect(sale.invoiceNumber).toBe('DH-000001')
    expect(await prisma.settings.findUnique({ where: { id: 'singleton' } }).then((x) => x!.invoiceCounter)).toBe(2)

    // Snapshot de items
    expect(sale.items).toHaveLength(1)
    expect(sale.items[0].productName).toBe('Smartphone Galaxy')
    expect(sale.items[0].sku).toBe('DH-001')

    // Stock descontado + movimiento negativo
    const p = await prisma.product.findUnique({ where: { id: s.productA.id } })
    expect(p!.currentStock).toBe(18)
    const mov = await prisma.stockMovement.findFirst({ where: { type: 'VENTA', reference: sale.invoiceNumber } })
    expect(mov!.quantity).toBe(-2)

    // Auditoría RN8
    const audit = await prisma.auditLog.findFirst({ where: { entity: 'Sale', entityId: sale.id, action: 'CREATE' } })
    expect(audit).not.toBeNull()
    expect(audit!.description).toContain('DH-000001')
  })

  it('RN1 · segunda venta correlativa DH-000002; el prefijo configurable se respeta', async () => {
    setSession(s.admin)
    const r1 = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1)] }))
    expect((await r1.json()).invoiceNumber).toBe('DH-000001')

    await prisma.settings.update({ where: { id: 'singleton' }, data: { invoicePrefix: 'SP' } })
    const r2 = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1)] }))
    expect((await r2.json()).invoiceNumber).toBe('SP-000002')
  })

  it('RN5 · stock insuficiente → 400 y NO se crea venta ni movimiento', async () => {
    setSession(s.admin)
    const before = await prisma.sale.count()
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 999)] }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('insuficiente')
    expect(await prisma.sale.count()).toBe(before)
    expect(await prisma.stockMovement.count()).toBe(0)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(20)
  })

  it('producto inexistente → 400', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item('fantasma')] }))
    expect(res.status).toBe(400)
  })

  it('payload sin items → 400 (Zod)', async () => {
    setSession(s.admin)
    expect((await salesPOST(req('POST', '/api/sales', { items: [] }))).status).toBe(400)
  })

  it('unauthenticated → 401; CONTADOR y ALMACENISTA sin posAccess → 403', async () => {
    setSession(null)
    expect((await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))).status).toBe(401)

    setSession(s.contador)
    expect((await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))).status).toBe(403)

    setSession(s.almacenista)
    expect((await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))).status).toBe(403)
  })

  it('VENDEDOR puede vender al precio de lista y su venta queda vinculada a su usuario', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1, 1200)] }))
    expect(res.status).toBe(201)
    const sale = await res.json()
    expect(sale.sellerId).toBe(s.vendedor.id)
    expect(sale.branchId).toBe(s.branchSP.id)
  })

  it('VENDEDOR con precio manipulado (ni venta ni atacado) → 403', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1, 500)] }))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toContain('preço')
  })

  it('precio por debajo del costo sin overridePrice → 400 (requiere autorización)', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1, 700)] }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('custo')
  })

  it('precio bajo costo con overridePrice=true y sin permiso → 403 para VENDEDOR', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1, 700)], overridePrice: true }))
    expect(res.status).toBe(403)
    // el chequeo de alteración de precio (más específico para VENDEDOR) dispara primero
    expect((await res.json()).error).toContain('preço')
  })

  it('SUPER_ADMIN con overridePrice=true puede vender bajo costo → 201', async () => {
    setSession(s.superAdmin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1, 700)], overridePrice: true }))
    expect(res.status).toBe(201)
    const sale = await res.json()
    expect(sale.total).toBe(700)
  })

  it('VENDEDOR con descuento global sobre su límite (10%) → 403 (RN6)', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1)], discountPct: 15 }))
    expect(res.status).toBe(403)
    expect((await res.json()).error).toContain('limite')
  })

  it('VENDEDOR con descuento por item sobre su límite → 403', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [{ ...item(s.productA.id, 1, 1200), discountPct: 50 }] }))
    expect(res.status).toBe(403)
  })

  it('VENDEDOR con descuento dentro del límite → 201 y cálculo correcto', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 2)], discountPct: 10, taxPct: 5 }))
    expect(res.status).toBe(201)
    const sale = await res.json()
    // subtotal 2400, desc 240, base 2160, imp 108, total 2268
    expect(sale.subtotal).toBeCloseTo(2400)
    expect(sale.discountAmount).toBeCloseTo(240)
    expect(sale.taxAmount).toBeCloseTo(108)
    expect(sale.total).toBeCloseTo(2268)
  })

  it('descuento por item se aplica a la línea (lineTotal correcto)', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [{ ...item(s.productA.id, 2, 1000), discountPct: 25 }] }))
    const sale = await res.json()
    expect(sale.subtotal).toBeCloseTo(1500) // 2×1000×0.75
  })

  it('VENDEDOR no puede registrar en una sucursal ajena (branchId inyectado se ignora)', async () => {
    setSession(s.vendedor)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)], branchId: s.branchRJ.id }))
    const sale = await res.json()
    expect(sale.branchId).toBe(s.branchSP.id) // su sucursal, no la inyectada
  })

  it('ADMIN sí puede registrar venta en otra sucursal (multi-sucursal)', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)], branchId: s.branchRJ.id }))
    expect((await res.json()).branchId).toBe(s.branchRJ.id)
  })

  it('cliente opcional se vincula cuando se envía', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)], customerId: s.customer.id }))
    expect((await res.json()).customerId).toBe(s.customer.id)
  })

  describe('horario laboral (solo restringe VENDEDOR)', () => {
    afterEach(() => vi.useRealTimers())

    it('VENDEDOR fuera de horario → 403; ADMIN en el mismo horario → 201', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2024-06-15T22:30:00'))
      await prisma.settings.update({
        where: { id: 'singleton' },
        data: { enforceWorkHours: true, workStart: '08:00', workEnd: '18:00' },
      })

      setSession(s.vendedor)
      const resV = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))
      expect(resV.status).toBe(403)

      setSession(s.admin)
      const resA = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))
      expect(resA.status).toBe(201)
    })

    it('VENDEDOR dentro de horario → 201', async () => {
      vi.useFakeTimers()
      vi.setSystemTime(new Date('2024-06-15T10:00:00'))
      await prisma.settings.update({
        where: { id: 'singleton' },
        data: { enforceWorkHours: true, workStart: '08:00', workEnd: '18:00' },
      })
      setSession(s.vendedor)
      expect((await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id)] }))).status).toBe(201)
    })
  })

  it('allowNegativeStock global permite venta sin stock', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { currentStock: 1 } })
    await prisma.settings.update({ where: { id: 'singleton' }, data: { allowNegativeStock: true } })
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 3)] }))
    expect(res.status).toBe(201)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(-2)
  })

  it('alerta low_stock emitida al cruzar el mínimo', async () => {
    const { emitNotification } = await import('@/lib/realtime-server')
    setSession(s.admin)
    // productB: stock 2, minStock 3 — ya está bajo
    await salesPOST(req('POST', '/api/sales', { items: [item(s.productB.id, 1, 100)] }))
    expect(emitNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'low_stock', metadata: expect.objectContaining({ productId: s.productB.id }) })
    )
  })

  it('notificación new_sale emitida tras venta exitosa', async () => {
    const { emitNotification } = await import('@/lib/realtime-server')
    setSession(s.admin)
    await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1)] }))
    expect(emitNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'new_sale', metadata: expect.objectContaining({ invoiceNumber: 'DH-000001' }) })
    )
  })
})

describe('Ventas — GET (listado y filtros)', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
    setSession(s.admin)
    await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, 1)] }))
  })

  it('ADMIN ve todas las ventas', async () => {
    const list = await (await salesGET(req('GET', '/api/sales'))).json()
    expect(list).toHaveLength(1)
    expect(list[0].invoiceNumber).toBe('DH-000001')
    expect(list[0].items[0].sku).toBe('DH-001')
  })

  it('VENDEDOR solo ve sus propias ventas', async () => {
    // venta hecha por admin arriba; vendedor no debe verla
    setSession(s.vendedor)
    const list = await (await salesGET(req('GET', '/api/sales'))).json()
    expect(list).toHaveLength(0)
  })

  it('ALMACENISTA sin acceso a ventas → 403', async () => {
    setSession(s.almacenista)
    expect((await salesGET(req('GET', '/api/sales'))).status).toBe(403)
  })

  it('CONTADOR ve todas las ventas', async () => {
    setSession(s.contador)
    const list = await (await salesGET(req('GET', '/api/sales'))).json()
    expect(list.length).toBe(1)
  })

  it('filtro por search=invoiceNumber', async () => {
    const list = await (await salesGET(req('GET', '/api/sales?search=DH-000001'))).json()
    expect(list).toHaveLength(1)
  })

  it('filtro por paymentMethod sin coincidencias → []', async () => {
    const list = await (await salesGET(req('GET', '/api/sales?payment=TARJETA'))).json()
    expect(list).toHaveLength(0)
  })
})
