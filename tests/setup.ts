import { vi } from 'vitest'
import { PrismaClient } from '@prisma/client'

// ── Sesión simulada global (cada test la establece con setSession) ──────────
;(globalThis as any).__testSession = null

vi.mock('@/lib/auth-jwt', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/auth-jwt')>()
  return {
    ...actual,
    // Si el test fijó una sesión simulada se usa; si no, verificación real de cookie JWT
    getSessionFromRequest: vi.fn(async (req: Request) =>
      (globalThis as any).__testSession ?? actual.getSessionFromRequest(req)
    ),
  }
})

vi.mock('@/lib/realtime-server', () => ({
  emitNotification: vi.fn(async () => {}),
}))

// ── Cliente Prisma para sembrar/limpiar datos ───────────────────────────────
export const prisma = new PrismaClient({ log: [] })

// ── Tipos de ayuda ───────────────────────────────────────────────────────────
export type Role = 'SUPER_ADMIN' | 'ADMIN' | 'CONTADOR' | 'VENDEDOR' | 'ALMACENISTA'

export interface TestUser {
  id: string
  name: string
  email: string
  role: Role
  branchId: string | null
  maxDiscountPct?: number
}

export function makeSession(user: TestUser | null) {
  if (!user) return null
  return {
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      branchId: user.branchId,
    },
    expires: new Date(Date.now() + 3600_000).toISOString(),
  } as any
}

export function setSession(user: TestUser | null) {
  ;(globalThis as any).__testSession = makeSession(user)
}

export function req(method: 'GET' | 'POST' | 'PUT' | 'DELETE' | 'PATCH', url: string, body?: any): Request {
  return new Request(`http://localhost${url}`, {
    method,
    headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.0.0.1', 'user-agent': 'vitest' },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
}

// ── Limpieza y siembra (antes de cada test) ─────────────────────────────────
export interface Seed {
  branchSP: { id: string }
  branchRJ: { id: string }
  superAdmin: TestUser
  admin: TestUser
  contador: TestUser
  vendedor: TestUser
  almacenista: TestUser
  category: { id: string }
  productA: { id: string; sku: string; barcode: string; costPrice: number; salePrice: number }
  productB: { id: string; sku: string; barcode: string }
  customer: { id: string }
}

async function clean() {
  // Orden de dependencias (hijos primero)
  await prisma.auditLog.deleteMany()
  await prisma.stockMovement.deleteMany()
  await prisma.saleItem.deleteMany()
  await prisma.sale.deleteMany()
  await prisma.product.deleteMany()
  await prisma.category.deleteMany()
  await prisma.customer.deleteMany()
  await prisma.user.deleteMany()
  await prisma.branch.deleteMany()
  await prisma.settings.deleteMany()
}

export async function seed(): Promise<Seed> {
  await clean()

  const branchSP = await prisma.branch.create({
    data: { name: 'Matriz São Paulo', code: 'SP', city: 'São Paulo', active: true },
  })
  const branchRJ = await prisma.branch.create({
    data: { name: 'Filial Río de Janeiro', code: 'RJ', city: 'Rio de Janeiro', active: true },
  })

  const bcrypt = (await import('bcryptjs')).default
  const hash = bcrypt.hashSync('Senha@123', 4)

  async function mkUser(name: string, email: string, role: Role, branchId: string | null, maxDiscountPct = 0) {
    return prisma.user.create({
      data: { name, email, passwordHash: hash, role, branchId, maxDiscountPct },
    }) as any as TestUser
  }

  const superAdmin = await mkUser('Supa', 'super@dhrico.com.br', 'SUPER_ADMIN', null)
  const admin = await mkUser('Admina', 'admin@dhrico.com.br', 'ADMIN', branchSP.id)
  const contador = await mkUser('Conta', 'contador@dhrico.com.br', 'CONTADOR', branchSP.id)
  const vendedor = await mkUser('Venda', 'vendedor@dhrico.com.br', 'VENDEDOR', branchSP.id, 10)
  const almacenista = await mkUser('Alma', 'almacenista@dhrico.com.br', 'ALMACENISTA', branchSP.id)

  const category = await prisma.category.create({
    data: { name: 'Eletrônicos', slug: 'eletronicos', active: true },
  })

  const productA: any = await prisma.product.create({
    data: {
      sku: 'DH-001',
      barcode: '7890001',
      name: 'Smartphone Galaxy',
      costPrice: 800,
      salePrice: 1200,
      wholesalePrice: 1100,
      minStock: 5,
      currentStock: 20,
      categoryId: category.id,
      branchId: branchSP.id,
      active: true,
    },
  })
  const productB: any = await prisma.product.create({
    data: {
      sku: 'DH-002',
      barcode: '7890002',
      name: 'Fone Bluetooth',
      costPrice: 50,
      salePrice: 100,
      wholesalePrice: 85,
      minStock: 3,
      currentStock: 2, // stock bajo a propósito
      categoryId: category.id,
      branchId: branchSP.id,
      active: true,
    },
  })

  const customer = await prisma.customer.create({
    data: {
      name: 'Loja Tech LTDA',
      type: 'MIPYME',
      docNumber: '12.345.678/0001-90',
      ownerId: vendedor.id,
      branchId: branchSP.id,
    },
  })

  await prisma.settings.create({
    data: { id: 'singleton', invoicePrefix: 'DH', invoiceCounter: 1, maxLoginAttempts: 5, lockMinutes: 15 },
  })

  return { branchSP, branchRJ, superAdmin, admin, contador, vendedor, almacenista, category, productA, productB, customer }
}

// La limpieza/semilla la gestiona cada archivo de test (beforeAll o beforeEach)
// mediante seed(), que limpia primero. Esto evita borrar datos sembrados en beforeAll.
