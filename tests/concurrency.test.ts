import { describe, it, expect, beforeEach } from 'vitest'
import { POST as salesPOST } from '@/app/api/sales/route'
import { POST as movPOST } from '@/app/api/stock-movements/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

// T1 · Escenario: solo queda 1 unidad y DOS navegadores/vendedores venden
// a la vez. El sistema debe aceptar UNA venta y rechazar la otra con 400,
// dejando el stock exactamente en 0 (nunca negativo sin permiso).
describe('Concurrencia — venta simultánea de la última unidad', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('2 ventas paralelas sobre stock=1 → exactamente 1 aceptada y 1 rechazada; stock final 0', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { currentStock: 1 } })
    setSession(s.vendedor)

    // Ambas peticiones parten a la vez, como dos navegadores distintos
    const [r1, r2] = await Promise.all([
      salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] })),
      salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] })),
    ])
    const statuses = [r1.status, r2.status].sort()
    expect(statuses, 'una venta debe ser 201 y la otra 400').toEqual([201, 400])

    const stock = (await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock
    expect(stock, 'el stock final debe ser 0, no negativo').toBe(0)

    // Exactamente una factura creada y un movimiento VENTA
    expect(await prisma.sale.count()).toBe(1)
    const movs = await prisma.stockMovement.findMany({ where: { type: 'VENTA', productId: s.productA.id } })
    expect(movs).toHaveLength(1)
    expect(movs[0].quantity).toBe(-1)
  })

  it('3 ventas paralelas sobre stock=2 → 2 aceptadas y 1 rechazada; stock final 0', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { currentStock: 2 } })
    setSession(s.admin)

    const rs = await Promise.all([
      salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] })),
      salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] })),
      salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] })),
    ])
    expect(rs.filter((r) => r.status === 201)).toHaveLength(2)
    expect(rs.filter((r) => r.status === 400)).toHaveLength(1)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(0)
  })

  it('2 movimientos SALIDA paralelos sobre stock=1 → 1 aceptado y 1 rechazado; stock final 0', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { currentStock: 1 } })
    setSession(s.almacenista)

    const [r1, r2] = await Promise.all([
      movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'SALIDA', quantity: 1 })),
      movPOST(req('POST', '/api/stock-movements', { productId: s.productA.id, type: 'SALIDA', quantity: 1 })),
    ])
    expect([r1.status, r2.status].sort()).toEqual([201, 400])
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(0)
  })

  it('facturas correlativas únicas bajo 10 ventas paralelas (RN1 sin duplicados)', async () => {
    await prisma.product.update({ where: { id: s.productA.id }, data: { currentStock: 10 } })
    setSession(s.admin)

    const rs = await Promise.all(
      Array.from({ length: 10 }, () =>
        salesPOST(req('POST', '/api/sales', { items: [{ productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }] }))
      )
    )
    expect(rs.every((r) => r.status === 201)).toBe(true)

    const invoices = (await prisma.sale.findMany({ select: { invoiceNumber: true } })).map((x) => x.invoiceNumber)
    expect(new Set(invoices).size, 'números de factura deben ser únicos').toBe(10)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(0)
  })
})
