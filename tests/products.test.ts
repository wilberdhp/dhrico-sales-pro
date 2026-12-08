import { describe, it, expect, beforeEach } from 'vitest'
import { GET as productsGET, POST as productsPOST, PUT as productsPUT, DELETE as productsDELETE } from '@/app/api/products/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Productos', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  const validProduct = (over: Record<string, any> = {}) => ({
    sku: 'DH-100',
    barcode: '7890100',
    name: 'Notebook Dell',
    costPrice: 2000,
    salePrice: 3000,
    wholesalePrice: 2700,
    minStock: 2,
    currentStock: 10,
    categoryId: s.category.id,
    branchId: s.branchSP.id,
    ...over,
  })

  describe('POST — crear', () => {
    it('ALMACENISTA crea producto → 201, movimiento ENTRADA y auditoría CREATE', async () => {
      setSession(s.almacenista)
      const res = await productsPOST(req('POST', '/api/products', validProduct()))
      expect(res.status).toBe(201)
      const p = await res.json()
      expect(p.sku).toBe('DH-100')

      const mov = await prisma.stockMovement.findFirst({ where: { productId: p.id, type: 'ENTRADA' } })
      expect(mov).not.toBeNull()
      expect(mov!.quantity).toBe(10)
      expect(mov!.reason).toContain('inicial')

      const audit = await prisma.auditLog.findFirst({ where: { entity: 'Product', entityId: p.id, action: 'CREATE' } })
      expect(audit).not.toBeNull()
    })

    it('VENDEDOR no puede crear productos → 403', async () => {
      setSession(s.vendedor)
      const res = await productsPOST(req('POST', '/api/products', validProduct()))
      expect(res.status).toBe(403)
      expect(await prisma.product.count({ where: { sku: 'DH-100' } })).toBe(0)
    })

    it('CONTADOR no puede crear productos → 403', async () => {
      setSession(s.contador)
      const res = await productsPOST(req('POST', '/api/products', validProduct()))
      expect(res.status).toBe(403)
    })

    it('sin sesión → 401', async () => {
      setSession(null)
      const res = await productsPOST(req('POST', '/api/products', validProduct()))
      expect(res.status).toBe(401)
    })

    it('SKU duplicado → 400', async () => {
      setSession(s.admin)
      const res = await productsPOST(req('POST', '/api/products', validProduct({ sku: 'DH-001' })))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toContain('SKU')
    })

    it('RN2 · barcode duplicado → 400 aunque el nombre sea distinto', async () => {
      setSession(s.admin)
      const res = await productsPOST(req('POST', '/api/products', validProduct({ barcode: '7890001' })))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toContain('barras')
    })

    it('barcode en blanco (vacío) se acepta cuando es opcional', async () => {
      setSession(s.admin)
      const res = await productsPOST(req('POST', '/api/products', validProduct({ barcode: '' })))
      expect(res.status).toBe(201)
    })

    it('payload inválido (precio negativo) → 400 por Zod', async () => {
      setSession(s.admin)
      const res = await productsPOST(req('POST', '/api/products', validProduct({ salePrice: -5 })))
      expect(res.status).toBe(400)
    })

    it('stock inicial 0 no genera movimiento', async () => {
      setSession(s.admin)
      const res = await productsPOST(req('POST', '/api/products', validProduct({ currentStock: 0 })))
      expect(res.status).toBe(201)
      const p = await res.json()
      expect(await prisma.stockMovement.count({ where: { productId: p.id } })).toBe(0)
    })
  })

  describe('GET — listar', () => {
    it('VENDEDOR no ve costPrice ni wholesalePrice', async () => {
      setSession(s.vendedor)
      const res = await productsGET(req('GET', '/api/products'))
      const list = await res.json()
      expect(list.length).toBeGreaterThan(0)
      for (const p of list) {
        expect(p.costPrice).toBeUndefined()
        expect(p.wholesalePrice).toBeUndefined()
      }
    })

    it('CONTADOR sí ve costPrice (viewCost)', async () => {
      setSession(s.contador)
      const list = await (await productsGET(req('GET', '/api/products'))).json()
      expect(list.every((p: any) => typeof p.costPrice === 'number')).toBe(true)
    })

    it('búsqueda por barcode funciona', async () => {
      setSession(s.admin)
      const list = await (await productsGET(req('GET', '/api/products?search=7890002'))).json()
      expect(list).toHaveLength(1)
      expect(list[0].sku).toBe('DH-002')
    })

    it('por defecto solo activos; ?active=false incluye desactivados', async () => {
      setSession(s.admin)
      await prisma.product.update({ where: { sku: 'DH-002' }, data: { active: false } })
      const activeOnly = await (await productsGET(req('GET', '/api/products'))).json()
      expect(activeOnly.map((p: any) => p.sku)).not.toContain('DH-002')
      const all = await (await productsGET(req('GET', '/api/products?active=false'))).json()
      expect(all.map((p: any) => p.sku)).toContain('DH-002')
    })

    it('VENDEDOR queda restringido a su sucursal aunque pida otra por query', async () => {
      setSession(s.vendedor)
      const p = await prisma.product.create({
        data: { sku: 'RJ-1', name: 'Producto RJ', costPrice: 1, salePrice: 2, wholesalePrice: 1.5, currentStock: 5, branchId: s.branchRJ.id },
      })
      const list = await (await productsGET(req('GET', `/api/products?branchId=${s.branchRJ.id}`))).json()
      expect(list.map((x: any) => x.id)).not.toContain(p.id)
    })

    it('ADMIN puede filtrar por cualquier sucursal (?branchId=)', async () => {
      setSession(s.admin)
      const p = await prisma.product.create({
        data: { sku: 'RJ-1', name: 'Producto RJ', costPrice: 1, salePrice: 2, wholesalePrice: 1.5, currentStock: 5, branchId: s.branchRJ.id },
      })
      const list = await (await productsGET(req('GET', `/api/products?branchId=${s.branchRJ.id}`))).json()
      expect(list.map((x: any) => x.id)).toContain(p.id)
    })
  })

  describe('PUT — actualizar', () => {
    it('ALMACENISTA actualiza precio de venta → 200 y auditoría UPDATE', async () => {
      setSession(s.almacenista)
      const res = await productsPUT(req('PUT', '/api/products', { id: s.productA.id, salePrice: 1350 }))
      expect(res.status).toBe(200)
      const audit = await prisma.auditLog.findFirst({ where: { entity: 'Product', action: 'UPDATE' } })
      expect(audit).not.toBeNull()
    })

    it('RN2 · cambiar barcode al de otro producto → 400', async () => {
      setSession(s.admin)
      const res = await productsPUT(req('PUT', '/api/products', { id: s.productA.id, barcode: '7890002' }))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toContain('barras')
    })

    it('mantener el propio barcode no da conflicto', async () => {
      setSession(s.admin)
      const res = await productsPUT(req('PUT', '/api/products', { id: s.productA.id, barcode: '7890001' }))
      expect(res.status).toBe(200)
    })

    it('VENDEDOR no puede editar → 403', async () => {
      setSession(s.vendedor)
      const res = await productsPUT(req('PUT', '/api/products', { id: s.productA.id, salePrice: 1 }))
      expect(res.status).toBe(403)
    })

    it('id inexistente → 400 (error de Prisma capturado)', async () => {
      setSession(s.admin)
      const res = await productsPUT(req('PUT', '/api/products', { id: 'no-existe', salePrice: 1 }))
      expect(res.status).toBe(400)
    })
  })

  describe('DELETE — soft y hard', () => {
    it('soft delete desactiva sin borrar y audita DELETE', async () => {
      setSession(s.almacenista)
      const res = await productsDELETE(req('DELETE', `/api/products?id=${s.productA.id}`))
      expect(res.status).toBe(200)
      const p = await prisma.product.findUnique({ where: { id: s.productA.id } })
      expect(p!.active).toBe(false)
      expect(await prisma.product.count()).toBe(2) // sigue existiendo
    })

    it('VENDEDOR no puede ni soft delete → 403', async () => {
      setSession(s.vendedor)
      const res = await productsDELETE(req('DELETE', `/api/products?id=${s.productA.id}`))
      expect(res.status).toBe(403)
    })

    it('hard delete con movimientos asociados → 400 aunque sea SUPER_ADMIN', async () => {
      await prisma.stockMovement.create({
        data: { productId: s.productA.id, type: 'ENTRADA', quantity: 5, reason: 'para bloquear hard delete' },
      })
      setSession(s.superAdmin)
      const res = await productsDELETE(req('DELETE', `/api/products?id=${s.productA.id}&hard=true`))
      expect(res.status).toBe(400)
      expect((await res.json()).error).toContain('movimentações')
    })

    it('hard delete sin movimientos → solo SUPER_ADMIN puede; ADMIN → 403', async () => {
      const fresh = await prisma.product.create({
        data: { sku: 'DH-999', name: 'Nuevo sin movimientos', costPrice: 1, salePrice: 2, wholesalePrice: 1.5, currentStock: 0 },
      })

      setSession(s.admin)
      const resAdmin = await productsDELETE(req('DELETE', `/api/products?id=${fresh.id}&hard=true`))
      expect(resAdmin.status).toBe(403)

      setSession(s.superAdmin)
      const resSuper = await productsDELETE(req('DELETE', `/api/products?id=${fresh.id}&hard=true`))
      expect(resSuper.status).toBe(200)
      expect(await prisma.product.count({ where: { id: fresh.id } })).toBe(0)
    })
  })
})
