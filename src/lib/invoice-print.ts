'use client'

/**
 * Utilidad para abrir una ventana de impresión con una factura profesional.
 * Genera HTML optimizado para A4 con la identidad visual de DHRICO.
 */

export interface InvoiceData {
  invoiceNumber: string
  createdAt: string
  customer?: { name: string; docNumber?: string | null; address?: string | null } | null
  seller: { name: string }
  branch?: { name: string; address?: string | null; phone?: string | null } | null
  items: { productName: string; sku: string; quantity: number; unitPrice: number; discountPct?: number; totalPrice: number }[]
  subtotal: number
  discountPct?: number
  discountAmount: number
  taxPct?: number
  taxAmount: number
  total: number
  paymentMethod: string
  notes?: string | null
  status: string
  cancelReason?: string | null
}

const PAYMENT_LABELS: Record<string, string> = {
  EFECTIVO: 'Dinheiro',
  TARJETA: 'Cartão',
  TRANSFERENCIA: 'Transferência',
  MIXTO: 'Misto',
}

function formatBRL(v: number) {
  return v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

export function printInvoice(data: InvoiceData, settings?: { companyName?: string; legalName?: string; taxId?: string; currencySymbol?: string }) {
  const symbol = settings?.currencySymbol || 'R$'
  const company = settings?.companyName || 'DHRICO I & E'
  const legal = settings?.legalName || ''
  const taxId = settings?.taxId || ''

  const html = `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="UTF-8">
<title>Factura ${data.invoiceNumber} — ${company}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body {
    font-family: 'Helvetica Neue', Arial, sans-serif;
    color: #002776;
    margin: 0;
    padding: 0;
    background: #fff;
    font-size: 12px;
  }
  .invoice {
    max-width: 800px;
    margin: 0 auto;
    padding: 24px;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 3px solid #009739;
    padding-bottom: 16px;
    margin-bottom: 24px;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .brand-logo {
    width: 70px;
    height: 70px;
    border-radius: 10px;
    background: #ffffff;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 4px;
    box-shadow: 0 2px 6px rgba(0,0,0,0.08);
  }
  .brand-logo img {
    max-width: 100%;
    max-height: 100%;
    object-fit: contain;
  }
  .brand-name {
    font-size: 22px;
    font-weight: 800;
    color: #002776;
    line-height: 1;
  }
  .brand-sub {
    font-size: 11px;
    color: #009739;
    font-weight: 600;
    letter-spacing: 1px;
  }
  .brand-meta {
    font-size: 10px;
    color: #64748b;
    margin-top: 4px;
  }
  .invoice-meta {
    text-align: right;
  }
  .invoice-title {
    font-size: 26px;
    font-weight: 800;
    color: #009739;
    letter-spacing: 1px;
  }
  .invoice-number {
    font-size: 14px;
    color: #002776;
    font-weight: 600;
    margin-top: 4px;
  }
  .invoice-date {
    font-size: 11px;
    color: #64748b;
    margin-top: 2px;
  }
  .flag-bar {
    height: 4px;
    display: flex;
    margin-bottom: 24px;
    border-radius: 2px;
    overflow: hidden;
  }
  .flag-bar div { flex: 1; }
  .flag-bar .g { background: #009739; }
  .flag-bar .y { background: #fedd00; }
  .flag-bar .b { background: #002776; }

  .parties {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 16px;
    margin-bottom: 24px;
  }
  .party {
    background: #f8fafc;
    border-left: 4px solid #009739;
    padding: 12px 14px;
    border-radius: 4px;
  }
  .party-label {
    font-size: 10px;
    text-transform: uppercase;
    color: #64748b;
    letter-spacing: 1px;
    margin-bottom: 6px;
    font-weight: 600;
  }
  .party-name {
    font-weight: 700;
    color: #002776;
    margin-bottom: 4px;
    font-size: 13px;
  }
  .party-meta {
    font-size: 11px;
    color: #475569;
    line-height: 1.4;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    margin-bottom: 20px;
  }
  thead th {
    background: #002776;
    color: #fff;
    text-align: left;
    padding: 10px 12px;
    font-size: 10px;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }
  thead th.right { text-align: right; }
  thead th.center { text-align: center; }
  tbody td {
    padding: 10px 12px;
    border-bottom: 1px solid #e2e8f0;
    font-size: 12px;
  }
  tbody td.right { text-align: right; font-variant-numeric: tabular-nums; }
  tbody td.center { text-align: center; }
  tbody tr:nth-child(even) { background: #f8fafc; }
  .product-name { font-weight: 600; color: #002776; }
  .product-sku { font-size: 10px; color: #94a3b8; font-family: monospace; }

  .totals {
    margin-left: auto;
    width: 320px;
    margin-bottom: 24px;
  }
  .totals-row {
    display: flex;
    justify-content: space-between;
    padding: 6px 0;
    font-size: 12px;
  }
  .totals-row.muted { color: #64748b; }
  .totals-row.discount { color: #d9b800; }
  .totals-row.grand {
    border-top: 2px solid #009739;
    margin-top: 8px;
    padding-top: 10px;
    font-size: 16px;
    font-weight: 800;
    color: #002776;
  }

  .status-banner {
    padding: 12px 16px;
    border-radius: 6px;
    margin-bottom: 16px;
    font-weight: 600;
  }
  .status-banner.cancelled {
    background: #fef2f2;
    color: #dc2626;
    border: 1px solid #fecaca;
  }

  .notes {
    background: #fffbeb;
    border: 1px solid #fedd00;
    border-radius: 4px;
    padding: 10px 12px;
    font-size: 11px;
    color: #475569;
    margin-bottom: 16px;
  }

  .footer {
    margin-top: 32px;
    padding-top: 16px;
    border-top: 1px solid #e2e8f0;
    text-align: center;
    font-size: 10px;
    color: #94a3b8;
  }
  .footer-thanks {
    color: #009739;
    font-weight: 600;
    margin-bottom: 4px;
    font-size: 11px;
  }

  @media print {
    .no-print { display: none !important; }
    body { font-size: 11px; }
    .invoice { padding: 0; max-width: 100%; }
  }

  .print-btn {
    position: fixed;
    top: 16px;
    right: 16px;
    background: #009739;
    color: #fff;
    border: none;
    padding: 10px 18px;
    border-radius: 6px;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
    box-shadow: 0 4px 12px rgba(0, 151, 57, 0.3);
  }
  .print-btn:hover { background: #007a2e; }
</style>
</head>
<body>
  <button class="print-btn no-print" onclick="window.print()">🖨️ Imprimir / PDF</button>
  <div class="invoice">
    <div class="header">
      <div class="brand">
        <div class="brand-logo">
          <img src="${typeof window !== 'undefined' ? window.location.origin : ''}/logo-dhrico.png" alt="DHRICO" onerror="this.style.display='none'" />
        </div>
        <div>
          <div class="brand-name">${company}</div>
          <div class="brand-sub">SALESPRO</div>
          ${legal ? `<div class="brand-meta">${legal}</div>` : ''}
          ${taxId ? `<div class="brand-meta">CNPJ: ${taxId}</div>` : ''}
          ${data.branch?.address ? `<div class="brand-meta">${data.branch.address}</div>` : ''}
          ${data.branch?.phone ? `<div class="brand-meta">Tel: ${data.branch.phone}</div>` : ''}
        </div>
      </div>
      <div class="invoice-meta">
        <div class="invoice-title">FATURA</div>
        <div class="invoice-number">Nº ${data.invoiceNumber}</div>
        <div class="invoice-date">${new Date(data.createdAt).toLocaleString('pt-BR')}</div>
      </div>
    </div>

    <div class="flag-bar">
      <div class="g"></div>
      <div class="y"></div>
      <div class="b"></div>
    </div>

    ${data.status === 'ANULADA' ? `
    <div class="status-banner cancelled">
      ⚠️ FATURA ANULADA${data.cancelReason ? ` — Motivo: ${data.cancelReason}` : ''}
    </div>
    ` : ''}

    <div class="parties">
      <div class="party">
        <div class="party-label">Cliente</div>
        <div class="party-name">${data.customer?.name || 'Consumidor final'}</div>
        <div class="party-meta">
          ${data.customer?.docNumber ? `Documento: ${data.customer.docNumber}<br>` : ''}
          ${data.customer?.address ? `Endereço: ${data.customer.address}` : ''}
          ${!data.customer?.docNumber && !data.customer?.address ? '—' : ''}
        </div>
      </div>
      <div class="party">
        <div class="party-label">Atendimento</div>
        <div class="party-name">${data.seller.name}</div>
        <div class="party-meta">
          Vendedor responsável<br>
          Pagamento: ${PAYMENT_LABELS[data.paymentMethod] || data.paymentMethod}
          ${data.branch?.name ? `<br>Sucursal: ${data.branch.name}` : ''}
        </div>
      </div>
    </div>

    <table>
      <thead>
        <tr>
          <th>Produto</th>
          <th class="center">Qtd</th>
          <th class="right">Preço unit.</th>
          <th class="center">Desc.</th>
          <th class="right">Subtotal</th>
        </tr>
      </thead>
      <tbody>
        ${data.items.map((it) => `
          <tr>
            <td>
              <div class="product-name">${it.productName}</div>
              <div class="product-sku">SKU: ${it.sku}</div>
            </td>
            <td class="center">${it.quantity}</td>
            <td class="right">${symbol} ${formatBRL(it.unitPrice)}</td>
            <td class="center">${it.discountPct || 0}%</td>
            <td class="right"><strong>${symbol} ${formatBRL(it.totalPrice)}</strong></td>
          </tr>
        `).join('')}
      </tbody>
    </table>

    <div class="totals">
      <div class="totals-row muted">
        <span>Subtotal</span>
        <span>${symbol} ${formatBRL(data.subtotal)}</span>
      </div>
      ${data.discountAmount > 0 ? `
      <div class="totals-row discount">
        <span>Desconto${data.discountPct ? ` (${data.discountPct}%)` : ''}</span>
        <span>− ${symbol} ${formatBRL(data.discountAmount)}</span>
      </div>
      ` : ''}
      ${data.taxAmount > 0 ? `
      <div class="totals-row muted">
        <span>Imposto${data.taxPct ? ` (${data.taxPct}%)` : ''}</span>
        <span>+ ${symbol} ${formatBRL(data.taxAmount)}</span>
      </div>
      ` : ''}
      <div class="totals-row grand">
        <span>TOTAL</span>
        <span>${symbol} ${formatBRL(data.total)}</span>
      </div>
    </div>

    ${data.notes ? `<div class="notes"><strong>Observações:</strong> ${data.notes}</div>` : ''}

    <div class="footer">
      <div class="footer-thanks">Obrigado pela preferência! 🇧🇷</div>
      <div>Esta fatura foi gerada eletronicamente por DHRICO SalesPro e não requer assinatura manual.</div>
      <div>Para dúvidas, entre em contato com o atendimento ao cliente.</div>
    </div>
  </div>
  <script>
    window.addEventListener('load', () => {
      setTimeout(() => window.print(), 400)
    })
  </script>
</body>
</html>`

  const printWin = window.open('', '_blank', 'width=900,height=900')
  if (printWin) {
    printWin.document.open()
    printWin.document.write(html)
    printWin.document.close()
  } else {
    alert('Por favor, permita pop-ups para imprimir a fatura.')
  }
}

/**
 * Descarga la factura como PDF profesional generado por @react-pdf/renderer.
 * Requiere el ID de la venta.
 */
export async function downloadInvoicePdf(saleId: string) {
  try {
    const res = await fetch(`/api/sales/${saleId}/invoice`)
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Falha ao gerar PDF' }))
      throw new Error(err.error)
    }
    const blob = await res.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    // Tenta extrair o nome do header Content-Disposition; fallback genérico
    const disposition = res.headers.get('Content-Disposition') || ''
    const match = disposition.match(/filename="?([^"]+)"?/)
    a.download = match ? match[1] : 'fatura.pdf'
    document.body.appendChild(a)
    a.click()
    document.body.removeChild(a)
    setTimeout(() => URL.revokeObjectURL(url), 5000)
  } catch (e: any) {
    console.error('[downloadInvoicePdf] error:', e)
    alert('Falha ao baixar PDF: ' + (e.message || 'erro desconhecido'))
  }
}
