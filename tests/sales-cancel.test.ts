import { describe, it, expect, beforeEach } from 'vitest'
import { POST as salesPOST, PATCH as salesPATCH } from '@/app/api/sales/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

const item = (productId: string, quantity = 1, unitPrice = 1200) => ({ productId, quantity, unitPrice, discountPct: 0 })

async function crearVenta(s: Seed, cantidad = 2) {
  setSession(s.admin)
  const res = await salesPOST(req('POST', '/api/sales', { items: [item(s.productA.id, cantidad)] }))
  return (await res.json())
}

describe('Ventas — PATCH (anulación RN7)', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('anula venta → ANULADA, stock restaurado, movimiento ANULACION y auditoría CANCEL_SALE', async () => {
    const sale = await crearVenta(s, 3)
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(17)

    setSession(s.superAdmin)
    const res = await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'Cliente arrepentido' }))
    expect(res.status).toBe(200)

    const anulada = await prisma.sale.findUnique({ where: { id: sale.id } })
    expect(anulada!.status).toBe('ANULADA')
    expect(anulada!.cancelReason).toBe('Cliente arrepentido')
    expect(anulada!.cancelledBy).toBe(s.superAdmin.id)
    expect(anulada!.cancelledAt).not.toBeNull()

    // Stock restaurado al valor original
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(20)

    // Movimiento ANULACION con cantidad positiva
    const mov = await prisma.stockMovement.findFirst({ where: { type: 'ANULACION', reference: sale.invoiceNumber } })
    expect(mov).not.toBeNull()
    expect(mov!.quantity).toBe(3)

    // Auditoría
    const audit = await prisma.auditLog.findFirst({ where: { entity: 'Sale', action: 'CANCEL_SALE', entityId: sale.id } })
    expect(audit).not.toBeNull()
    expect(audit!.description).toContain('arrepentido')
  })

  it('notificación sale_cancelled emitida', async () => {
    const { emitNotification } = await import('@/lib/realtime-server')
    const sale = await crearVenta(s)
    setSession(s.admin)
    await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'test' }))
    expect(emitNotification).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'sale_cancelled', metadata: expect.objectContaining({ invoiceNumber: sale.invoiceNumber }) })
    )
  })

  it('VENDEDOR no puede anular → 403 (saleCancel solo Admin+)', async () => {
    const sale = await crearVenta(s)
    setSession(s.vendedor)
    const res = await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'x' }))
    expect(res.status).toBe(403)
    expect((await prisma.sale.findUnique({ where: { id: sale.id } }))!.status).toBe('COMPLETADA')
  })

  it('CONTADOR no puede anular → 403', async () => {
    const sale = await crearVenta(s)
    setSession(s.contador)
    expect((await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'x' }))).status).toBe(403)
  })

  it('venta ya anulada → 400 (idempotencia explícita)', async () => {
    const sale = await crearVenta(s)
    setSession(s.admin)
    await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'primera' }))
    const res2 = await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'segunda' }))
    expect(res2.status).toBe(400)
    expect((await res2.json()).error).toContain('já está anulada') // mensajes de la app en PT-BR
    // stock no se duplica
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(20)
  })

  it('sin saleId o reason → 400', async () => {
    setSession(s.admin)
    expect((await salesPATCH(req('PATCH', '/api/sales', { reason: 'x' }))).status).toBe(400)
    expect((await salesPATCH(req('PATCH', '/api/sales', { saleId: 'algun' }))).status).toBe(400)
  })

  it('venta inexistente → 404', async () => {
    setSession(s.admin)
    expect((await salesPATCH(req('PATCH', '/api/sales', { saleId: 'no-existe', reason: 'x' }))).status).toBe(404)
  })

  it('anulación de venta con 2 items restaura stock de ambos productos', async () => {
    setSession(s.admin)
    const res = await salesPOST(req('POST', '/api/sales', {
      items: [item(s.productA.id, 2), item(s.productB.id, 1, 100)],
    }))
    const sale = await res.json()
    setSession(s.superAdmin)
    await salesPATCH(req('PATCH', '/api/sales', { saleId: sale.id, reason: 'devolución total' }))
    expect((await prisma.product.findUnique({ where: { id: s.productA.id } }))!.currentStock).toBe(20)
    expect((await prisma.product.findUnique({ where: { id: s.productB.id } }))!.currentStock).toBe(2)
  })
})
