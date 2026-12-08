import { describe, it, expect, beforeEach } from 'vitest'
import { GET as catGET, POST as catPOST, PUT as catPUT, DELETE as catDELETE } from '@/app/api/categories/route'
import { prisma, seed, setSession, req, type Seed } from './setup'

describe('Categorías', () => {
  let s: Seed
  beforeEach(async () => {
    s = await seed()
  })

  it('GET es accesible a cualquier usuario autenticado', async () => {
    setSession(s.vendedor)
    const res = await catGET(req('GET', '/api/categories'))
    expect(res.status).toBe(200)
  })

  it('sin sesión → 401', async () => {
    setSession(null)
    expect((await catGET(req('GET', '/api/categories'))).status).toBe(401)
  })

  it('POST genera slug automáticamente a partir del nombre', async () => {
    setSession(s.admin)
    const res = await catPOST(req('POST', '/api/categories', { name: 'Herramientas Eléctricas' }))
    expect(res.status).toBe(201)
    expect((await res.json()).slug).toBe('herramientas-electricas')
  })

  it('slug duplicado → 400 (unicidad)', async () => {
    setSession(s.admin)
    const res = await catPOST(req('POST', '/api/categories', { name: 'Eletrônicos' }))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('Slug')
  })

  it('VENDEDOR no puede crear categorías → 403', async () => {
    setSession(s.vendedor)
    expect((await catPOST(req('POST', '/api/categories', { name: 'X' }))).status).toBe(403)
  })

  it('subcategoría con parentId crea árbol', async () => {
    setSession(s.admin)
    const res = await catPOST(req('POST', '/api/categories', { name: 'Celulares', parentId: s.category.id }))
    expect(res.status).toBe(201)
    const created = await res.json()
    expect(created.parentId).toBe(s.category.id)
    const list = await (await catGET(req('GET', '/api/categories'))).json()
    const parent = list.find((c: any) => c.id === s.category.id)
    expect(parent._count.children).toBe(1)
  })

  it('PUT actualiza y regenera slug desde el nombre', async () => {
    setSession(s.almacenista)
    const res = await catPUT(req('PUT', '/api/categories', { id: s.category.id, name: 'Eletrônicos Gerais' }))
    expect(res.status).toBe(200)
    expect((await res.json()).slug).toBe('eletronicos-gerais')
  })

  it('DELETE soft desactiva la categoría (RN10)', async () => {
    setSession(s.almacenista)
    const res = await catDELETE(req('DELETE', `/api/categories?id=${s.category.id}`))
    expect(res.status).toBe(200)
    expect((await prisma.category.findUnique({ where: { id: s.category.id } }))!.active).toBe(false)
  })

  it('hard delete con productos asociados → 400 incluso para SUPER_ADMIN', async () => {
    setSession(s.superAdmin)
    const res = await catDELETE(req('DELETE', `/api/categories?id=${s.category.id}&hard=true`))
    expect(res.status).toBe(400)
    expect((await res.json()).error).toContain('produtos')
  })

  it('hard delete sin productos ni subcategorías → 200 solo SUPER_ADMIN', async () => {
    setSession(s.admin)
    const empty = await prisma.category.create({ data: { name: 'Vacía', slug: 'vacia' } })

    setSession(s.admin)
    expect((await catDELETE(req('DELETE', `/api/categories?id=${empty.id}&hard=true`))).status).toBe(403)

    setSession(s.superAdmin)
    expect((await catDELETE(req('DELETE', `/api/categories?id=${empty.id}&hard=true`))).status).toBe(200)
    expect(await prisma.category.count({ where: { id: empty.id } })).toBe(0)
  })

  it('action=activate reactiva una categoría desactivada', async () => {
    setSession(s.almacenista)
    await catDELETE(req('DELETE', `/api/categories?id=${s.category.id}`))
    const res = await catDELETE(req('DELETE', `/api/categories?id=${s.category.id}&action=activate`))
    expect(res.status).toBe(200)
    expect((await prisma.category.findUnique({ where: { id: s.category.id } }))!.active).toBe(true)
  })
})
