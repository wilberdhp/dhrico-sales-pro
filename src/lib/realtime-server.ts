import 'server-only'

/**
 * Utilidad SERVER-SIDE para enviar notificações ao WebSocket de DHRICO.
 * Usa fetch direto para o mini-service (REST na porta 3004).
 */
export async function emitNotification(n: {
  type: 'low_stock' | 'new_sale' | 'sale_cancelled' | 'system' | 'audit'
  title: string
  message: string
  level?: 'info' | 'success' | 'warning' | 'error'
  branchId?: string | null
  metadata?: Record<string, unknown>
}) {
  try {
    await fetch('http://localhost:3004/emit', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: n.type,
        title: n.title,
        message: n.message,
        level: n.level || 'info',
        branchId: n.branchId || null,
        metadata: n.metadata,
      }),
    })
  } catch (e) {
    // Falha silenciosa — notificações são best-effort
    console.error('[emitNotification] failed:', e)
  }
}
