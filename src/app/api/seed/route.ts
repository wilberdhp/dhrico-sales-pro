import { NextResponse } from 'next/server'
import bcrypt from 'bcryptjs'
import { db } from '@/lib/db'
import { seedMassive } from '@/lib/massive-seed'

// POST /api/seed — crea datos iniciales. Con { size: 'massive' } genera MILES de registros
// (productos, ventas, auditoría...) para probar el comportamiento con volúmenes reales.
// Idempotente: no recrea lo que ya existe.
export async function POST(req: Request) {
  // Modo masivo opcional: POST /api/seed con body { size: 'massive' } (o ?size=massive)
  let size = 'demo'
  try {
    const body = await req.json()
    size = body?.size || 'demo'
  } catch {
    size = new URL(req.url).searchParams.get('size') || 'demo'
  }

  if (size === 'massive') {
    try {
      const summary = await seedMassive(db, (m) => console.log('[seed-massive]', m))
      return NextResponse.json({
        ok: true,
        message: 'Seed masivo completado. Senha padrão: Dhrico2026!',
        summary,
        credentials: [
          { role: 'SUPER_ADMIN', email: 'superadmin@dhrico.com.br' },
          { role: 'ADMIN', email: 'admin@dhrico.com.br' },
        ],
        password: 'Dhrico2026!',
      })
    } catch (e: any) {
      return NextResponse.json({ ok: false, error: e.message }, { status: 500 })
    }
  }

  const results: string[] = []

  // 1. Settings singleton
  const existingSettings = await db.settings.findUnique({ where: { id: 'singleton' } })
  if (!existingSettings) {
    await db.settings.create({
      data: {
        id: 'singleton',
        companyName: 'DHRICO I & E',
        legalName: 'DHRICO Importação e Exportação Ltda.',
        taxId: '12.345.678/0001-90',
        currency: 'BRL',
        currencySymbol: 'R$',
        defaultTaxPct: 0,
        invoicePrefix: 'DH',
        invoiceCounter: 1,
        allowNegativeStock: false,
        enforceWorkHours: false,
        workStart: '08:00',
        workEnd: '18:00',
        maxLoginAttempts: 5,
        lockMinutes: 15,
        requireApproval: false,
        lowStockAlerts: true,
      },
    })
    results.push('Settings criadas')
  } else {
    results.push('Settings já existiam')
  }

  // 2. Branches
  const branch1 = await db.branch.upsert({
    where: { code: 'MATRIZ-SP' },
    update: {},
    create: {
      name: 'Matriz São Paulo',
      code: 'MATRIZ-SP',
      address: 'Av. Paulista, 1000 - São Paulo, SP',
      phone: '+55 11 3000-0000',
      city: 'São Paulo',
      openTime: '08:00',
      closeTime: '18:00',
    },
  })
  const branch2 = await db.branch.upsert({
    where: { code: 'FILIAL-RJ' },
    update: {},
    create: {
      name: 'Filial Rio de Janeiro',
      code: 'FILIAL-RJ',
      address: 'Av. Atlântica, 500 - Rio de Janeiro, RJ',
      phone: '+55 21 2000-0000',
      city: 'Rio de Janeiro',
      openTime: '08:00',
      closeTime: '18:00',
    },
  })
  results.push('Sucursales aseguradas')

  // 3. Users — uno por rol
  const password = await bcrypt.hash('Dhrico2026!', 10)
  const usersDef = [
    { name: 'Super Administrador', email: 'superadmin@dhrico.com.br', role: 'SUPER_ADMIN' as const, branchId: null, maxDiscount: 100 },
    { name: 'Administrador Geral', email: 'admin@dhrico.com.br', role: 'ADMIN' as const, branchId: branch1.id, maxDiscount: 100 },
    { name: 'Contador Chefe', email: 'contador@dhrico.com.br', role: 'CONTADOR' as const, branchId: branch1.id, maxDiscount: 0 },
    { name: 'Vendedor Carlos', email: 'vendedor@dhrico.com.br', role: 'VENDEDOR' as const, branchId: branch1.id, maxDiscount: 10 },
    { name: 'Vendedora Ana', email: 'ana@dhrico.com.br', role: 'VENDEDOR' as const, branchId: branch1.id, maxDiscount: 8 },
    { name: 'Almacenista Pedro', email: 'almacenista@dhrico.com.br', role: 'ALMACENISTA' as const, branchId: branch1.id, maxDiscount: 0 },
  ]

  for (const u of usersDef) {
    const existing = await db.user.findUnique({ where: { email: u.email } })
    if (!existing) {
      await db.user.create({
        data: {
          name: u.name,
          email: u.email,
          passwordHash: password,
          role: u.role,
          branchId: u.branchId,
          maxDiscountPct: u.maxDiscount,
          active: true,
          approved: true,
        },
      })
      results.push(`Usuário criado: ${u.email} (${u.role})`)
    } else {
      results.push(`Usuário já existe: ${u.email}`)
    }
  }

  // 4. Categories
  const catEletronicos = await db.category.upsert({
    where: { slug: 'eletronicos' },
    update: {},
    create: { name: 'Eletrônicos', slug: 'eletronicos', description: 'Aparelhos eletroportáteis e eletrônicos' },
  })
  const catAcessorios = await db.category.upsert({
    where: { slug: 'acessorios' },
    update: {},
    create: {
      name: 'Acessórios',
      slug: 'acessorios',
      description: 'Acessórios em geral',
      parentId: catEletronicos.id,
    },
  })
  const catCasa = await db.category.upsert({
    where: { slug: 'casa-e-cozinha' },
    update: {},
    create: { name: 'Casa e Cozinha', slug: 'casa-e-cozinha', description: 'Utensílios domésticos' },
  })
  const catFerramentas = await db.category.upsert({
    where: { slug: 'ferramentas' },
    update: {},
    create: { name: 'Ferramentas', slug: 'ferramentas', description: 'Ferramentas e equipamentos' },
  })
  results.push('Categorias criadas')

  // 5. Products
  const productsDef = [
    { sku: 'DH-001', barcode: '7890001', name: 'Smartphone DHRICO X1', description: 'Smartphone 128GB', cost: 800, sale: 1299, wholesale: 1100, min: 5, max: 50, stock: 30, categoryId: catEletronicos.id },
    { sku: 'DH-002', barcode: '7890002', name: 'Fone Bluetooth DHRICO Buds', description: 'Fone sem fio', cost: 60, sale: 149.9, wholesale: 110, min: 10, max: 100, stock: 75, categoryId: catAcessorios.id },
    { sku: 'DH-003', barcode: '7890003', name: 'Carregador Turbo 65W', description: 'Carregador USB-C rápido', cost: 35, sale: 89.9, wholesale: 65, min: 8, max: 80, stock: 4, categoryId: catAcessorios.id },
    { sku: 'DH-004', barcode: '7890004', name: 'Cafeteira Elétrica 1L', description: 'Cafeteira programmável', cost: 90, sale: 199, wholesale: 160, min: 5, max: 40, stock: 18, categoryId: catCasa.id },
    { sku: 'DH-005', barcode: '7890005', name: 'Kit Facas Inox 5pcs', description: 'Conjunto de facas profissionais', cost: 70, sale: 159.9, wholesale: 120, min: 6, max: 50, stock: 22, categoryId: catCasa.id },
    { sku: 'DH-006', barcode: '7890006', name: 'Furadeira a Bateria 12V', description: 'Furadeira compacta', cost: 180, sale: 349, wholesale: 290, min: 4, max: 30, stock: 12, categoryId: catFerramentas.id },
    { sku: 'DH-007', barcode: '7890007', name: 'Caixa de Som Bluetooth 30W', description: 'Caixa acústica portátil', cost: 110, sale: 249, wholesale: 200, min: 5, max: 40, stock: 28, categoryId: catEletronicos.id },
    { sku: 'DH-008', barcode: '7890008', name: 'Power Bank 20000mAh', description: 'Bateria externa', cost: 50, sale: 119.9, wholesale: 85, min: 10, max: 80, stock: 60, categoryId: catAcessorios.id },
    { sku: 'DH-009', barcode: '7890009', name: 'Liquidificador 3 Velocidades', description: 'Liquidificador 2L', cost: 120, sale: 259, wholesale: 210, min: 4, max: 30, stock: 3, categoryId: catCasa.id },
    { sku: 'DH-010', barcode: '7890010', name: 'Martelo Borracha 500g', description: 'Martelo de borracha', cost: 25, sale: 59.9, wholesale: 42, min: 8, max: 50, stock: 35, categoryId: catFerramentas.id },
  ]

  for (const p of productsDef) {
    const existing = await db.product.findUnique({ where: { sku: p.sku } })
    if (!existing) {
      await db.product.create({
        data: {
          sku: p.sku,
          barcode: p.barcode,
          name: p.name,
          description: p.description,
          costPrice: p.cost,
          salePrice: p.sale,
          wholesalePrice: p.wholesale,
          minStock: p.min,
          maxStock: p.max,
          currentStock: p.stock,
          categoryId: p.categoryId,
          branchId: branch1.id,
        },
      })
    }
  }
  results.push('Produtos criados')

  // 6. Sample customers
  const customersDef = [
    { name: 'João Silva', email: 'joao.silva@email.com', phone: '+55 11 90000-1111', type: 'PESSOA_NATURAL' as const, docNumber: '123.456.789-00', address: 'Rua das Flores, 10' },
    { name: 'Maria Santos', email: 'maria.santos@email.com', phone: '+55 11 90000-2222', type: 'PESSOA_NATURAL' as const, docNumber: '987.654.321-00', address: 'Av. Brasil, 200' },
    { name: 'Comércio LTDA', email: 'contato@comercio.com.br', phone: '+55 11 3000-3333', type: 'MIPYME' as const, docNumber: '11.222.333/0001-44', address: 'Rua Industrial, 500' },
    { name: 'Tech Solutions S.A.', email: 'financeiro@techsol.com.br', phone: '+55 11 3000-4444', type: 'EMPRESA' as const, docNumber: '22.333.444/0001-55', address: 'Av. Corporativa, 1000' },
    { name: 'Carlos Autônomo', email: 'carlos.tcp@email.com', phone: '+55 11 90000-5555', type: 'TCP' as const, docNumber: '444.555.666-78', address: 'Rua do Trabalho, 30' },
  ]

  const vendedorUser = await db.user.findUnique({ where: { email: 'vendedor@dhrico.com.br' } })

  for (const c of customersDef) {
    const existing = await db.customer.findFirst({ where: { name: c.name } })
    if (!existing) {
      await db.customer.create({
        data: {
          ...c,
          ownerId: vendedorUser?.id,
          branchId: branch1.id,
        },
      })
    }
  }
  results.push('Clientes criados')

  return NextResponse.json({
    ok: true,
    message: 'Seed completo. Senha padrão: Dhrico2026!',
    results,
    credentials: [
      { role: 'SUPER_ADMIN', email: 'superadmin@dhrico.com.br' },
      { role: 'ADMIN', email: 'admin@dhrico.com.br' },
      { role: 'CONTADOR', email: 'contador@dhrico.com.br' },
      { role: 'VENDEDOR', email: 'vendedor@dhrico.com.br' },
      { role: 'ALMACENISTA', email: 'almacenista@dhrico.com.br' },
    ],
    password: 'Dhrico2026!',
  })
}
