import { describe, it, expect, beforeEach } from 'vitest'
import { GET as productsGET } from '@/app/api/products/route'
import { GET as salesGET } from '@/app/api/sales/route'
import { GET as auditGET } from '@/app/api/audit/route'
import { POST as productsPOST } from '@/app/api/products/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Paginación server-side (T3) — API dual', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  async function crearProductos(n: number) {
    setSession(s.admin)
    for (let i = 0; i < n; i++) {
      const r = await productsPOST(req('POST', '/api/products', {
        sku: `PG-${String(i).padStart(4, '0')}`,
        name: `Producto ${i}`,
        costPrice: 10, salePrice: 20, wholesalePrice: 15, currentStock: 5,
      }))
      if (r.status !== 201) throw new Error(`fallo al crear producto ${i}: ${r.status}`)
    }
  }

  it('products ?page=1&pageSize=5 → envelope {data, total, page, pageSize, totalPages}', async () => {
    await crearProductos(12)
    setSession(s.admin)
    const res = await productsGET(req('GET', '/api/products?page=1&pageSize=5'))
    const env = await res.json()
    expect(env).toHaveProperty('data')
    expect(env.data).toHaveLength(5)
    expect(env.total).toBe(14) // 2 semilla + 12 creados, todos activos
    expect(env.page).toBe(1)
    expect(env.pageSize).toBe(5)
    expect(env.totalPages).toBe(3) // ceil(14/5)
  })

  it('products ?page=3&pageSize=5 → tercera página con los últimos 4 registros', async () => {
    await crearProductos(12)
    setSession(s.admin)
    const env = await (await productsGET(req('GET', '/api/products?page=3&pageSize=5'))).json()
    expect(env.data).toHaveLength(4) // 14 - 5 - 5 = 4
    expect(env.page).toBe(3)
  })

  it('products sin ?page → array legacy (compatibilidad con suite previa)', async () => {
    await crearProductos(3)
    setSession(s.admin)
    const list = await (await productsGET(req('GET', '/api/products'))).json()
    expect(Array.isArray(list)).toBe(true)
    expect(list.length).toBe(5)
  })

  it('pageSize se limita a 100 aunque el cliente pida más', async () => {
    await crearProductos(5)
    setSession(s.admin)
    const env = await (await productsGET(req('GET', '/api/products?page=1&pageSize=500'))).json()
    expect(env.pageSize).toBe(100)
    expect(env.totalPages).toBe(1)
  })

  it('sales ?page=1&pageSize=2 → paginado con total y filtros combinables', async () => {
    setSession(s.admin)
    const { POST: salesPOST } = await import('@/app/api/sales/route')
    const item = { productId: s.productA.id, quantity: 1, unitPrice: 1200, discountPct: 0 }
    await salesPOST(req('POST', '/api/sales', { items: [item] }))
    await salesPOST(req('POST', '/api/sales', { items: [item] }))
    await salesPOST(req('POST', '/api/sales', { items: [item] }))

    const env = await (await salesGET(req('GET', '/api/sales?page=1&pageSize=2'))).json()
    expect(env.total).toBe(3)
    expect(env.data).toHaveLength(2)
    expect(env.totalPages).toBe(2)
  })

  it('audit ?page=2&pageSize=1 → segunda página exacta', async () => {
    setSession(s.admin)
    await prisma.auditLog.create({ data: { action: 'CREATE', entity: 'Product', description: 'a1' } })
    await prisma.auditLog.create({ data: { action: 'CREATE', entity: 'Product', description: 'a2' } })
    const env = await (await auditGET(req('GET', '/api/audit?page=2&pageSize=1'))).json()
    expect(env.total).toBe(2)
    expect(env.data).toHaveLength(1)
    expect(env.page).toBe(2)
  })
})
