import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'
import { renderToBuffer } from '@react-pdf/renderer'
import { createInvoiceDocument, type PdfInvoiceData } from '@/lib/invoice-pdf'
import { readFile } from 'fs/promises'
import { join } from 'path'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

// Cache do logo em base64 (carrega uma única vez)
let logoBase64Cache: string | null | undefined = undefined

async function loadLogoBase64(): Promise<string | null> {
  if (logoBase64Cache !== undefined) return logoBase64Cache
  try {
    const logoPath = join(process.cwd(), 'public', 'logo-dhrico.png')
    const buf = await readFile(logoPath)
    logoBase64Cache = `data:image/png;base64,${buf.toString('base64')}`
    return logoBase64Cache
  } catch (e) {
    console.warn('[invoice] logo-dhrico.png não encontrado, usando fallback SVG')
    logoBase64Cache = null
    return null
  }
}

// GET /api/sales/[id]/invoice — gera e baixa o PDF da fatura
export async function GET(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) {
    return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  }

  const { id } = await params

  const sale = await db.sale.findUnique({
    where: { id },
    include: {
      seller: { select: { id: true, name: true, email: true } },
      customer: { select: { id: true, name: true, docNumber: true, address: true, email: true, phone: true } },
      branch: { select: { id: true, name: true, address: true, phone: true } },
      items: { include: { product: { select: { id: true, name: true, sku: true } } } },
    },
  })

  if (!sale) {
    return NextResponse.json({ error: 'Venda não encontrada' }, { status: 404 })
  }

  // Restrição: vendedor só pode ver suas próprias vendas
  const role = (session.user as any).role
  if (role === 'VENDEDOR' && sale.sellerId !== (session.user as any).id) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }
  if (role === 'ALMACENISTA') {
    return NextResponse.json({ error: 'Sem acesso a vendas' }, { status: 403 })
  }

  // Buscar settings
  const settings = await db.settings.findUnique({ where: { id: 'singleton' } })

  const data: PdfInvoiceData = {
    invoiceNumber: sale.invoiceNumber,
    createdAt: sale.createdAt.toISOString(),
    customer: sale.customer ? {
      name: sale.customer.name,
      docNumber: sale.customer.docNumber,
      address: sale.customer.address,
      email: sale.customer.email,
      phone: sale.customer.phone,
    } : null,
    seller: { name: sale.seller.name },
    branch: sale.branch ? {
      name: sale.branch.name,
      address: sale.branch.address,
      phone: sale.branch.phone,
    } : null,
    items: sale.items.map((it) => ({
      productName: it.productName,
      sku: it.sku,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
      discountPct: it.discountPct,
      totalPrice: it.totalPrice,
    })),
    subtotal: sale.subtotal,
    discountPct: sale.discountPct,
    discountAmount: sale.discountAmount,
    taxPct: sale.taxPct,
    taxAmount: sale.taxAmount,
    total: sale.total,
    paymentMethod: sale.paymentMethod,
    notes: sale.notes,
    status: sale.status,
    cancelReason: sale.cancelReason,
    settings: (settings ? {
      companyName: settings.companyName,
      legalName: settings.legalName,
      taxId: settings.taxId,
      currencySymbol: settings.currencySymbol,
      logoUrl: settings.logoUrl,
    } : undefined) as any,
  }

  try {
    data.logoBase64 = await loadLogoBase64()
    const pdfBuffer = await renderToBuffer(createInvoiceDocument(data))
    const filename = `fatura-${sale.invoiceNumber}.pdf`

    return new NextResponse(pdfBuffer as any, {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'Content-Length': pdfBuffer.length.toString(),
        'Cache-Control': 'private, no-cache',
      },
    })
  } catch (e: any) {
    console.error('[invoice PDF] error:', e)
    return NextResponse.json({ error: 'Falha ao gerar PDF: ' + e.message }, { status: 500 })
  }
}
