import React from 'react'
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  Svg,
  Polygon,
  Rect,
  Image,
} from '@react-pdf/renderer'

// =====================================================
// Tipos
// =====================================================
export interface PdfInvoiceData {
  invoiceNumber: string
  createdAt: string
  customer?: { name: string; docNumber?: string | null; address?: string | null; email?: string | null; phone?: string | null } | null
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
  settings?: { companyName?: string; legalName?: string; taxId?: string; currencySymbol?: string; logoUrl?: string | null }
  /** Logo em base64 (data URL) — se presente, substitui o logo SVG padrão */
  logoBase64?: string | null
}

const PAYMENT_LABELS: Record<string, string> = {
  EFECTIVO: 'Dinheiro',
  TARJETA: 'Cartão',
  TRANSFERENCIA: 'Transferência',
  MIXTO: 'Misto',
}

function formatBRL(v: number, symbol = 'R$') {
  return `${symbol} ${v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

const h = React.createElement

const styles = StyleSheet.create({
  page: { fontFamily: 'Helvetica', fontSize: 9, color: '#002776', padding: 32, paddingBottom: 60 },
  headerContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', borderBottomWidth: 3, borderBottomColor: '#009739', paddingBottom: 12, marginBottom: 4 },
  brandContainer: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logoBox: { width: 60, height: 60, backgroundColor: '#ffffff', borderRadius: 8, justifyContent: 'center', alignItems: 'center', padding: 4 },
  logoImg: { width: 52, height: 52, objectFit: 'contain' as const },
  brandText: { flexDirection: 'column' },
  brandName: { fontSize: 18, fontFamily: 'Helvetica-Bold', color: '#002776', lineHeight: 1.1 },
  brandSub: { fontSize: 8, color: '#009739', fontFamily: 'Helvetica-Bold', letterSpacing: 1.2 },
  brandMeta: { fontSize: 7, color: '#64748b', marginTop: 2 },
  invoiceMeta: { alignItems: 'flex-end' },
  invoiceTitle: { fontSize: 22, fontFamily: 'Helvetica-Bold', color: '#009739', letterSpacing: 1.2 },
  invoiceNumber: { fontSize: 11, color: '#002776', fontFamily: 'Helvetica-Bold', marginTop: 2 },
  invoiceDate: { fontSize: 8, color: '#64748b', marginTop: 1 },
  flagBar: { flexDirection: 'row', height: 4, marginBottom: 16, borderRadius: 2, overflow: 'hidden' },
  flagGreen: { flex: 1, backgroundColor: '#009739' },
  flagYellow: { flex: 1, backgroundColor: '#FEDD00' },
  flagBlue: { flex: 1, backgroundColor: '#002776' },
  statusBanner: { backgroundColor: '#fef2f2', color: '#dc2626', padding: 8, borderRadius: 4, marginBottom: 12, fontFamily: 'Helvetica-Bold', fontSize: 9, borderWidth: 1, borderColor: '#fecaca' },
  parties: { flexDirection: 'row', gap: 12, marginBottom: 16 },
  party: { flex: 1, backgroundColor: '#f8fafc', borderLeftWidth: 3, borderLeftColor: '#009739', padding: 10, borderRadius: 3 },
  partyLabel: { fontSize: 7, color: '#64748b', fontFamily: 'Helvetica-Bold', letterSpacing: 1, marginBottom: 4 },
  partyName: { fontSize: 10, color: '#002776', fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  partyMeta: { fontSize: 8, color: '#475569', lineHeight: 1.4 },
  table: { marginBottom: 16 },
  tableHeader: { flexDirection: 'row', backgroundColor: '#002776', paddingVertical: 7, paddingHorizontal: 6, borderRadius: 3 },
  th: { color: '#ffffff', fontSize: 7.5, fontFamily: 'Helvetica-Bold', letterSpacing: 0.5 },
  thLeft: { textAlign: 'left', flex: 6 },
  thCenter: { textAlign: 'center', flex: 1 },
  thRight: { textAlign: 'right', flex: 2 },
  thRightSmall: { textAlign: 'right', flex: 1.5 },
  tableRow: { flexDirection: 'row', paddingVertical: 6, paddingHorizontal: 6, borderBottomWidth: 0.5, borderBottomColor: '#e2e8f0' },
  tableRowAlt: { backgroundColor: '#f8fafc' },
  td: { fontSize: 8.5, color: '#002776' },
  tdLeft: { textAlign: 'left', flex: 6 },
  tdCenter: { textAlign: 'center', flex: 1 },
  tdRight: { textAlign: 'right', flex: 2 },
  tdRightSmall: { textAlign: 'right', flex: 1.5 },
  productName: { fontFamily: 'Helvetica-Bold', fontSize: 9 },
  productSku: { fontSize: 7, color: '#94a3b8' },
  totalsContainer: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 16 },
  totalsBox: { width: '45%' },
  totalsRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 3, fontSize: 9 },
  totalsMuted: { color: '#64748b' },
  totalsDiscount: { color: '#d9b800' },
  totalsGrand: { borderTopWidth: 2, borderTopColor: '#009739', marginTop: 4, paddingTop: 6, fontSize: 13, fontFamily: 'Helvetica-Bold', color: '#002776' },
  notesBox: { backgroundColor: '#fffbeb', borderWidth: 1, borderColor: '#fedd00', borderRadius: 3, padding: 8, marginBottom: 16, fontSize: 8, color: '#475569' },
  notesLabel: { fontFamily: 'Helvetica-Bold', color: '#002776', marginBottom: 2 },
  footer: { position: 'absolute', bottom: 24, left: 32, right: 32, borderTopWidth: 0.5, borderTopColor: '#e2e8f0', paddingTop: 8, textAlign: 'center' },
  footerThanks: { color: '#009739', fontFamily: 'Helvetica-Bold', fontSize: 9, marginBottom: 2 },
  footerMeta: { color: '#94a3b8', fontSize: 7 },
})

function DhricoLogo({ logoBase64 }: { logoBase64?: string | null }) {
  // Se houver logo real em base64, usa-o; senão, fallback SVG
  if (logoBase64) {
    return h(Image, { style: styles.logoImg, src: logoBase64 })
  }
  return h(Svg, { style: { width: 36, height: 36 }, viewBox: '0 0 32 32' },
    h(Rect, { x: 0, y: 0, width: 32, height: 32, rx: 6, fill: '#002776' }),
    h(Polygon, { points: '16,5 27,16 16,27 5,16', fill: '#FEDD00' }),
    h(Text, { style: { fontSize: 14, fontFamily: 'Helvetica-Bold', fill: '#002776', textAlign: 'center' }, x: 16, y: 20 }, 'D')
  )
}

export function createInvoiceDocument(data: PdfInvoiceData) {
  const s = data.settings || {}
  const company = s.companyName || 'DHRICO I & E'
  const legal = s.legalName || ''
  const taxId = s.taxId || ''
  const symbol = s.currencySymbol || 'R$'
  const cancelled = data.status === 'ANULADA'

  return h(Document, { title: `Fatura ${data.invoiceNumber} — ${company}` },
    h(Page, { size: 'A4', style: styles.page },
      // HEADER
      h(View, { style: styles.headerContainer },
        h(View, { style: styles.brandContainer },
          h(View, { style: styles.logoBox }, h(DhricoLogo, { logoBase64: data.logoBase64 })),
          h(View, { style: styles.brandText },
            h(Text, { style: styles.brandName }, company),
            h(Text, { style: styles.brandSub }, 'SALESPRO'),
            legal ? h(Text, { style: styles.brandMeta }, legal) : null,
            taxId ? h(Text, { style: styles.brandMeta }, `CNPJ: ${taxId}`) : null,
            data.branch?.address ? h(Text, { style: styles.brandMeta }, data.branch.address) : null,
            data.branch?.phone ? h(Text, { style: styles.brandMeta }, `Tel: ${data.branch.phone}`) : null,
          )
        ),
        h(View, { style: styles.invoiceMeta },
          h(Text, { style: styles.invoiceTitle }, 'FATURA'),
          h(Text, { style: styles.invoiceNumber }, `Nº ${data.invoiceNumber}`),
          h(Text, { style: styles.invoiceDate }, new Date(data.createdAt).toLocaleString('pt-BR')),
        )
      ),
      // Bandera brasileña
      h(View, { style: styles.flagBar },
        h(View, { style: styles.flagGreen }),
        h(View, { style: styles.flagYellow }),
        h(View, { style: styles.flagBlue }),
      ),
      // Status banner
      cancelled ? h(View, { style: styles.statusBanner },
        h(Text, null, `FATURA ANULADA${data.cancelReason ? ` — Motivo: ${data.cancelReason}` : ''}`)
      ) : null,
      // Parties
      h(View, { style: styles.parties },
        h(View, { style: styles.party },
          h(Text, { style: styles.partyLabel }, 'CLIENTE'),
          h(Text, { style: styles.partyName }, data.customer?.name || 'Consumidor final'),
          h(Text, { style: styles.partyMeta },
            data.customer?.docNumber ? `Documento: ${data.customer.docNumber}\n` : '',
            data.customer?.address ? `Endereço: ${data.customer.address}\n` : '',
            data.customer?.phone ? `Telefone: ${data.customer.phone}` : '',
            (!data.customer?.docNumber && !data.customer?.address && !data.customer?.phone) ? '—' : '',
          )
        ),
        h(View, { style: styles.party },
          h(Text, { style: styles.partyLabel }, 'ATENDIMENTO'),
          h(Text, { style: styles.partyName }, data.seller.name),
          h(Text, { style: styles.partyMeta },
            'Vendedor responsável\n',
            `Pagamento: ${PAYMENT_LABELS[data.paymentMethod] || data.paymentMethod}`,
            data.branch?.name ? `\nSucursal: ${data.branch.name}` : '',
          )
        )
      ),
      // Tabla de items
      h(View, { style: styles.table },
        h(View, { style: styles.tableHeader },
          h(Text, { style: [styles.th, styles.thLeft] }, 'PRODUTO'),
          h(Text, { style: [styles.th, styles.thCenter] }, 'QTD'),
          h(Text, { style: [styles.th, styles.thRight] }, 'PREÇO UNIT.'),
          h(Text, { style: [styles.th, styles.thCenter] }, 'DESC.'),
          h(Text, { style: [styles.th, styles.thRightSmall] }, 'SUBTOTAL'),
        ),
        ...data.items.map((it, idx) =>
          h(View, { key: idx, style: [styles.tableRow, idx % 2 === 1 ? styles.tableRowAlt : {}] },
            h(View, { style: styles.tdLeft },
              h(Text, { style: styles.productName }, it.productName),
              h(Text, { style: styles.productSku }, `SKU: ${it.sku}`),
            ),
            h(Text, { style: [styles.td, styles.tdCenter] }, String(it.quantity)),
            h(Text, { style: [styles.td, styles.tdRight] }, formatBRL(it.unitPrice, symbol)),
            h(Text, { style: [styles.td, styles.tdCenter] }, `${it.discountPct || 0}%`),
            h(Text, { style: [styles.td, styles.tdRightSmall, { fontFamily: 'Helvetica-Bold' }] }, formatBRL(it.totalPrice, symbol)),
          )
        )
      ),
      // Totales
      h(View, { style: styles.totalsContainer },
        h(View, { style: styles.totalsBox },
          h(View, { style: styles.totalsRow },
            h(Text, { style: styles.totalsMuted }, 'Subtotal'),
            h(Text, { style: styles.totalsMuted }, formatBRL(data.subtotal, symbol)),
          ),
          data.discountAmount > 0 ? h(View, { style: styles.totalsRow },
            h(Text, { style: styles.totalsDiscount }, `Desconto${data.discountPct ? ` (${data.discountPct}%)` : ''}`),
            h(Text, { style: styles.totalsDiscount }, `− ${formatBRL(data.discountAmount, symbol)}`),
          ) : null,
          data.taxAmount > 0 ? h(View, { style: styles.totalsRow },
            h(Text, { style: styles.totalsMuted }, `Imposto${data.taxPct ? ` (${data.taxPct}%)` : ''}`),
            h(Text, { style: styles.totalsMuted }, `+ ${formatBRL(data.taxAmount, symbol)}`),
          ) : null,
          h(View, { style: [styles.totalsRow, styles.totalsGrand] },
            h(Text, null, 'TOTAL'),
            h(Text, null, formatBRL(data.total, symbol)),
          )
        )
      ),
      // Notas
      data.notes ? h(View, { style: styles.notesBox },
        h(Text, { style: styles.notesLabel }, 'Observações:'),
        h(Text, null, data.notes)
      ) : null,
      // Footer
      h(View, { style: styles.footer, fixed: true },
        h(Text, { style: styles.footerThanks }, 'Obrigado pela preferência! 🇧🇷'),
        h(Text, { style: styles.footerMeta }, 'Esta fatura foi gerada eletronicamente por DHRICO SalesPro. Para dúvidas, entre em contato com o atendimento ao cliente.'),
        h(Text, { style: [styles.footerMeta, { marginTop: 2 }] }, `${company} • CNPJ: ${taxId || '—'} • ${data.branch?.name || '—'}`),
      )
    )
  )
}
