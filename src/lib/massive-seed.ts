/**
 * Seed masivo para DHRICO SalesPro (T2): genera MILES de registros coherentes
 * para probar el comportamiento con volúmenes reales de datos.
 *
 * Usado por POST /api/seed { size: 'massive' } y por `npm run db:seed-massive`.
 * Inserción por lotes con createMany (~40.000 filas en segundos).
 */
import { randomUUID } from 'crypto'
import type { PrismaClient } from '@prisma/client'

// Determinismo: misma semilla → mismos datos (reproducible para pruebas)
let seedState = 42
function rnd(): number {
  seedState = (seedState * 1103515245 + 12345) % 2147483648
  return seedState / 2147483648
}
const pick = <T>(arr: T[]): T => arr[Math.floor(rnd() * arr.length)]
const between = (min: number, max: number) => Math.floor(rnd() * (max - min + 1)) + min
const chunk = <T>(arr: T[], size: number): T[][] => {
  const out: T[][] = []
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size))
  return out
}

export const MASSIVE_SIZES = {
  extraUsers: 14,
  categories: 30,
  products: 3000,
  customers: 600,
  sales: 4000,
  auditLogs: 12000,
}

const CATEGORY_NAMES = [
  'Smartphones', 'Notebooks', 'Televisores', 'Áudio', 'Periféricos', 'Eletrodomésticos',
  'Ferramentas', 'Construção', 'Cozinha', 'Cama e Mesa', 'Fitness', 'Games',
  'Câmeras', 'Tablets', 'Impressoras', 'Redes', 'Energia', 'Iluminação',
  'Jardinagem', 'Automotivo', 'Móveis', 'Decoração', 'Escritório', 'Papelaria',
  'Bebês', 'Pet Shop', 'Saúde', 'Beleza', 'Vestuário', 'Calçados',
]

const PRODUCT_MODELS = ['Pro', 'Max', 'Lite', 'Plus', 'Ultra', 'Compact', 'Prime', 'Elite', 'Home', 'Office']
const BRANDS = ['DHRICO', 'TecBR', 'GlobalTech', 'Nacional', 'ImportPro', 'MercaSul']
const CUSTOMER_NAMES = ['Comercial', 'Distribuidora', 'LTDA', 'ME', 'Empreendimentos', 'Varejo', 'Atacado', '& Filhos']
const PAYMENTS = ['EFECTIVO', 'TARJETA', 'TRANSFERENCIA', 'MIXTO'] as const

export async function seedMassive(db: PrismaClient, log: (m: string) => void = () => {}) {
  const t0 = Date.now()

  // ── Configuración: el contador debe superar la última factura generada ──────
  await db.settings.upsert({
    where: { id: 'singleton' },
    update: { invoiceCounter: MASSIVE_SIZES.sales + 1 },
    create: { id: 'singleton', invoiceCounter: MASSIVE_SIZES.sales + 1, companyName: 'DHRICO I & E' },
  })
  log('settings ok')

  // ── Sucursales ──────────────────────────────────────────────────────────────
  const branchSP = await db.branch.upsert({
    where: { code: 'MATRIZ-SP' },
    update: {},
    create: { name: 'Matriz São Paulo', code: 'MATRIZ-SP', city: 'São Paulo', address: 'Av. Paulista, 1000', phone: '+55 11 3000-0000' },
  })
  const branchRJ = await db.branch.upsert({
    where: { code: 'FILIAL-RJ' },
    update: {},
    create: { name: 'Filial Rio de Janeiro', code: 'FILIAL-RJ', city: 'Rio de Janeiro', address: 'Av. Atlântica, 500', phone: '+55 21 2000-0000' },
  })
  const branches = [branchSP, branchRJ]

  // ── Usuarios: el equipo demo + vendedores extra ────────────────────────────
  const bcrypt = (await import('bcryptjs')).default
  const hash = bcrypt.hashSync('Dhrico2026!', 10)
  const demoUsers = [
    { name: 'Super Administrador', email: 'superadmin@dhrico.com.br', role: 'SUPER_ADMIN' as const, branchId: null, maxDiscountPct: 100 },
    { name: 'Administrador Geral', email: 'admin@dhrico.com.br', role: 'ADMIN' as const, branchId: branchSP.id, maxDiscountPct: 100 },
    { name: 'Contador Chefe', email: 'contador@dhrico.com.br', role: 'CONTADOR' as const, branchId: branchSP.id, maxDiscountPct: 0 },
    { name: 'Vendedor Carlos', email: 'vendedor@dhrico.com.br', role: 'VENDEDOR' as const, branchId: branchSP.id, maxDiscountPct: 10 },
    { name: 'Vendedora Ana', email: 'ana@dhrico.com.br', role: 'VENDEDOR' as const, branchId: branchSP.id, maxDiscountPct: 8 },
    { name: 'Almacenista Pedro', email: 'almacenista@dhrico.com.br', role: 'ALMACENISTA' as const, branchId: branchSP.id, maxDiscountPct: 0 },
  ]
  const firstNames = ['Lucas', 'Mariana', 'Pedro', 'Julia', 'Rafael', 'Camila', 'Bruno', 'Fernanda', 'Diego', 'Aline', 'Thiago', 'Larissa', 'Gustavo', 'Patrícia']
  const extraUsers = firstNames.map((n, i) => ({
    name: `${n} Vendedor(a) ${i + 1}`,
    email: `${n.toLowerCase()}${i + 1}@dhrico.com.br`,
    role: i % 5 === 4 ? ('ALMACENISTA' as const) : i % 5 === 3 ? ('CONTADOR' as const) : ('VENDEDOR' as const),
    branchId: branches[i % 2].id,
    maxDiscountPct: i % 5 === 0 ? 10 : 5,
  }))
  const allUserDefs = [...demoUsers, ...extraUsers]
  await db.user.upsert({
    where: { email: demoUsers[0].email },
    update: {},
    create: { ...demoUsers[0], passwordHash: hash, approved: true, active: true },
  })
  for (const u of [...demoUsers.slice(1), ...extraUsers]) {
    await db.user.upsert({
      where: { email: u.email },
      update: { name: u.name, role: u.role, branchId: u.branchId, maxDiscountPct: u.maxDiscountPct },
      create: { ...u, passwordHash: hash, approved: true, active: true },
    })
  }
  const users = await db.user.findMany({ select: { id: true, role: true } })
  const sellers = users.filter((u) => u.role === 'VENDEDOR')
  const admins = users.filter((u) => u.role === 'ADMIN' || u.role === 'SUPER_ADMIN')
  log(`usuarios: ${users.length}`)

  // ── Categorías (árbol) ──────────────────────────────────────────────────────
  // Idempotente por slug (insert-or-get): si la categoría ya existe en la BD se
  // REUTILIZA su ID real; así las subcategorías nunca apuntan a IDs generados en
  // memoria que no fueron insertados (P2003 Category_parentId_fkey cuando una
  // corrida previa o el seed demo ya crearon categorías con el mismo slug).
  const catSlug = (n: string) =>
    n.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')
  // Insert-or-get: reutiliza la categoría existente por slug o por nombre (cubre
  // slugs de versiones anteriores del seed, p.ej. "smartphones-línea-a")
  const upsertCat = async (name: string, parentId?: string) => {
    const slug = catSlug(name)
    const existing = await db.category.findFirst({ where: { OR: [{ slug }, { name }] } })
    if (existing) return existing
    return db.category.create({ data: { name, slug, ...(parentId ? { parentId } : {}) } })
  }
  const cats: { id: string; name: string; slug: string }[] = []
  for (const group of chunk(CATEGORY_NAMES, 10)) cats.push(...await Promise.all(group.map((n) => upsertCat(n))))
  // Subcategorías: 3 por cada una de las primeras 10 (parentId = ID real de la BD)
  for (const group of chunk(cats.slice(0, 10), 10)) {
    await Promise.all(group.flatMap((c) =>
      ['Línea A', 'Línea B', 'Línea C'].map((l) => upsertCat(`${c.name} ${l}`, c.id))
    ))
  }
  const categories = await db.category.findMany({ select: { id: true } })
  log(`categorías: ${categories.length}`)

  // ── Productos: 3.000 ────────────────────────────────────────────────────────
  const productCount = await db.product.count()
  if (productCount < MASSIVE_SIZES.products) {
    const toCreate = MASSIVE_SIZES.products - productCount
    const products = Array.from({ length: toCreate }, (_, i) => {
      const n = productCount + i + 1
      const cost = Math.round(rnd() * 4000 + 15) / 1
      return {
        id: randomUUID(),
        sku: `DH-P${String(n).padStart(5, '0')}`,
        barcode: String(7890000000000 + n),
        name: `${pick(BRANDS)} ${pick(PRODUCT_MODELS)} ${100 + (n % 900)}`,
        description: 'Producto del catálogo masivo generado para pruebas de carga.',
        costPrice: cost,
        salePrice: Math.round(cost * (1.2 + rnd() * 0.6)),
        wholesalePrice: Math.round(cost * (1.08 + rnd() * 0.25)),
        minStock: between(4, 30),
        maxStock: between(200, 600),
        currentStock: between(0, 500),
        categoryId: pick(categories).id,
        branchId: pick(branches).id,
        active: rnd() > 0.03, // ~3% inactivos (soft-deleted)
        allowNegative: rnd() > 0.95,
      }
    })
    for (const c of chunk(products, 500)) await db.product.createMany({ data: c })
  }
  const products = await db.product.findMany({ select: { id: true, salePrice: true, costPrice: true, branchId: true, name: true, sku: true } })
  log(`productos: ${products.length}`)

  // ── Clientes: 600 ───────────────────────────────────────────────────────────
  const customerCount = await db.customer.count()
  if (customerCount < MASSIVE_SIZES.customers) {
    const toCreate = MASSIVE_SIZES.customers - customerCount
    const types = ['PESSOA_NATURAL', 'MIPYME', 'EMPRESA', 'TCP'] as const
    const customers = Array.from({ length: toCreate }, (_, i) => {
      const n = customerCount + i + 1
      return {
        id: randomUUID(),
        name: `${pick(CUSTOMER_NAMES)} ${pick(BRANDS)} ${String(n).padStart(4, '0')}`,
        email: `cliente${n}@example.com.br`,
        phone: `+55 1${between(1, 9)} ${between(9000, 9999)}-${between(1000, 9999)}`,
        type: pick([...types]),
        docNumber: `${String(between(10, 99))}.${between(100, 999)}.${between(100, 999)}/0001-${String(between(10, 99))}`,
        ownerId: pick(sellers).id,
        branchId: pick(branches).id,
      }
    })
    for (const c of chunk(customers, 500)) await db.customer.createMany({ data: c })
  }
  const customers = await db.customer.findMany({ select: { id: true, branchId: true, ownerId: true } })
  log(`clientes: ${customers.length}`)

  // ── Ventas: 4.000 con 1-4 items cada una (~10.000 items) ────────────────────
  // Auto-reparación: si una ejecución anterior quedó a medias (ventas sin items),
  // se reconstruye todo el bloque de ventas de forma coherente.
  const saleItemCount = await db.saleItem.count()
  if ((await db.sale.count()) > 0 && saleItemCount === 0) {
    await db.sale.deleteMany({})
    await db.stockMovement.deleteMany({ where: { type: { in: ['VENTA', 'ANULACION'] } } })
    log('reparación: ventas sin items reconstruidas')
  }
  const saleCount = await db.sale.count()
  if (saleCount < MASSIVE_SIZES.sales) {
    const toCreate = MASSIVE_SIZES.sales - saleCount
    const now = Date.now()
    const salesRaw: any[] = []
    const itemsRaw: any[] = []
    const movementsRaw: any[] = []

    for (let i = 0; i < toCreate; i++) {
      const n = saleCount + i + 1
      const saleId = randomUUID()
      const createdAt = new Date(now - rnd() * 365 * 24 * 3600 * 1000)
      const customer = rnd() > 0.15 ? pick(customers) : null
      const seller = pick(sellers)
      const branchId = seller.role === 'VENDEDOR' ? (customer?.branchId || pick(branches).id) : pick(branches).id
      const itemCount = between(1, 4)
      const chosen = Array.from({ length: itemCount }, () => pick(products))

      let subtotal = 0
      chosen.forEach((p, idx) => {
        const qty = between(1, 8)
        const unitPrice = p.salePrice
        const disc = rnd() > 0.75 ? pick([5, 10, 15]) : 0
        const lineTotal = unitPrice * qty * (1 - disc / 100)
        subtotal += lineTotal
        itemsRaw.push({
          id: randomUUID(),
          saleId,
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          quantity: qty,
          unitPrice,
          costPrice: p.costPrice,
          discountPct: disc,
          totalPrice: lineTotal,
        })
        movementsRaw.push({
          id: randomUUID(),
          productId: p.id,
          type: 'VENTA',
          quantity: -qty,
          reason: `Venda DH-${String(n).padStart(6, '0')}`,
          reference: `DH-${String(n).padStart(6, '0')}`,
          userId: seller.id,
          branchId,
          createdAt,
        })
      })

      const discountPct = rnd() > 0.8 ? pick([5, 10]) : 0
      const discountAmount = subtotal * (discountPct / 100)
      const taxPct = rnd() > 0.7 ? 5 : 0
      const taxedBase = subtotal - discountAmount
      const taxAmount = taxedBase * (taxPct / 100)
      const total = taxedBase + taxAmount
      const isCancelled = rnd() < 0.07
      const canceller = pick(admins)

      salesRaw.push({
        id: saleId,
        invoiceNumber: `DH-${String(n).padStart(6, '0')}`,
        customerId: customer?.id ?? null,
        sellerId: seller.id,
        branchId,
        subtotal,
        discountPct,
        discountAmount,
        taxPct,
        taxAmount,
        total,
        paymentMethod: pick([...PAYMENTS]),
        status: isCancelled ? 'ANULADA' : 'COMPLETADA',
        notes: null,
        cancelReason: isCancelled ? pick(['Cliente desistiu da compra', 'Erro de digitação no pedido', 'Produto sem disponibilidade']) : null,
        cancelledBy: isCancelled ? canceller.id : null,
        cancelledAt: isCancelled ? new Date(createdAt.getTime() + between(1, 48) * 3600 * 1000) : null,
        createdAt,
        updatedAt: createdAt,
      })
      if (isCancelled) {
        // Anulación restaura el stock: movimiento ANULACION por cada item
        for (const it of itemsRaw.filter((x) => x.saleId === saleId)) {
          movementsRaw.push({
            id: randomUUID(),
            productId: it.productId,
            type: 'ANULACION',
            quantity: it.quantity,
            reason: `Anulação da venda DH-${String(n).padStart(6, '0')}`,
            reference: `DH-${String(n).padStart(6, '0')}`,
            userId: canceller.id,
            branchId,
            createdAt: new Date(createdAt.getTime() + between(1, 48) * 3600 * 1000),
          })
        }
      }
    }

    for (const c of chunk(salesRaw, 500)) await db.sale.createMany({ data: c })
    log(`ventas: ${salesRaw.length}`)
    for (const c of chunk(itemsRaw, 1000)) await db.saleItem.createMany({ data: c })
    log(`items de venta: ${itemsRaw.length}`)
    for (const c of chunk(movementsRaw, 1000)) await db.stockMovement.createMany({ data: c })
    log(`movimientos VENTA/ANULACION: ${movementsRaw.length}`)

    // ── Movimientos de inventario adicionales (compras y ajustes) ────────────
    const extraMovs = Array.from({ length: 3000 }, () => {
      const p = pick(products)
      const type = pick(['ENTRADA', 'COMPRA', 'AJUSTE'] as const)
      return {
        id: randomUUID(),
        productId: p.id,
        type,
        quantity: type === 'AJUSTE' ? between(-20, 20) : between(10, 200),
        reason: pick(['Reposição de fornecedor', 'Compra nacional', 'Ajuste de inventário', 'Devolução de cliente']),
        reference: `OC-${between(1000, 9999)}`,
        userId: pick(users.filter((u) => u.role === 'ALMACENISTA' || u.role === 'ADMIN')).id,
        branchId: p.branchId,
        createdAt: new Date(now - rnd() * 365 * 24 * 3600 * 1000),
      }
    })
    for (const c of chunk(extraMovs, 1000)) await db.stockMovement.createMany({ data: c })
    log(`movimientos adicionales: ${extraMovs.length}`)
  }

  // ── Auditoría: 12.000 entradas repartidas en 12 meses ───────────────────────
  const auditCount = await db.auditLog.count()
  if (auditCount < MASSIVE_SIZES.auditLogs) {
    const toCreate = MASSIVE_SIZES.auditLogs - auditCount
    const actions = ['LOGIN', 'CREATE', 'UPDATE', 'FAILED_LOGIN', 'CANCEL_SALE', 'SETTINGS_CHANGE', 'LOGOUT'] as const
    const entities = { LOGIN: 'User', CREATE: 'Product', UPDATE: 'Product', FAILED_LOGIN: 'User', CANCEL_SALE: 'Sale', SETTINGS_CHANGE: 'Settings', LOGOUT: 'User' } as const
    const now = Date.now()
    const audits = Array.from({ length: toCreate }, () => {
      const action = pick([...actions])
      const u = pick(users)
      return {
        id: randomUUID(),
        userId: action === 'FAILED_LOGIN' ? (rnd() > 0.5 ? u.id : null) : u.id,
        action,
        entity: entities[action],
        entityId: null,
        description:
          action === 'LOGIN' ? `Login bem-sucedido - papel: ${u.role}`
          : action === 'LOGOUT' ? 'Logout realizado'
          : action === 'FAILED_LOGIN' ? 'Senha incorreta'
          : action === 'CANCEL_SALE' ? `Venda DH-${String(between(1, MASSIVE_SIZES.sales)).padStart(6, '0')} anulada`
          : action === 'SETTINGS_CHANGE' ? 'Configurações atualizadas: defaultTaxPct'
          : `${action} em ${pick(['Produto', 'Cliente', 'Categoria'])} #${between(100, 9999)}`,
        ip: `10.0.${between(0, 5)}.${between(1, 254)}`,
        userAgent: 'Mozilla/5.0 (seed-massivo)',
        createdAt: new Date(now - rnd() * 365 * 24 * 3600 * 1000),
      }
    })
    for (const c of chunk(audits, 1000)) await db.auditLog.createMany({ data: c })
    log(`auditoría: ${audits.length}`)
  }

  const seconds = ((Date.now() - t0) / 1000).toFixed(1)
  const summary = {
    usuarios: users.length,
    categorias: categories.length,
    productos: products.length,
    clientes: customers.length,
    ventas: await db.sale.count(),
    itemsVenta: await db.saleItem.count(),
    movimientos: await db.stockMovement.count(),
    auditoria: await db.auditLog.count(),
    segundos: seconds,
  }
  log(`TERMINADO en ${seconds}s`)
  return summary
}