import { createServer, IncomingMessage, ServerResponse } from 'http'

// =====================================================
// Tipos
// =====================================================
interface Notification {
  id: string
  type: 'low_stock' | 'new_sale' | 'sale_cancelled' | 'system' | 'audit'
  title: string
  message: string
  level: 'info' | 'success' | 'warning' | 'error'
  branchId?: string | null
  metadata?: Record<string, unknown>
  timestamp: string
  read?: boolean
}

// =====================================================
// Estado en memoria
// =====================================================
const NOTIF_LIMIT = 100
const notifications: Notification[] = []
const socketsByBranch = new Map<string, Set<string>>()
let io: any = null

function generateId() {
  return `n_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

function broadcast(notif: Notification) {
  notifications.unshift(notif)
  if (notifications.length > NOTIF_LIMIT) notifications.pop()
  if (io) {
    io.emit('notification', notif)
    if (notif.branchId) {
      io.to(`branch:${notif.branchId}`).emit('notification:branch', notif)
    }
  }
}

// =====================================================
// HTTP handler — registra rutas propias ANTES de socket.io
// =====================================================
async function httpHandler(req: IncomingMessage, res: ServerResponse): Promise<boolean> {
  // POST /emit
  if (req.method === 'POST' && req.url === '/emit') {
    let body = ''
    for await (const chunk of req) body += chunk
    try {
      const data = JSON.parse(body)
      const notif: Notification = {
        id: generateId(),
        type: data.type || 'system',
        title: data.title || '',
        message: data.message || '',
        level: data.level || 'info',
        branchId: data.branchId || null,
        metadata: data.metadata,
        timestamp: new Date().toISOString(),
      }
      broadcast(notif)
      res.writeHead(200, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ ok: true, id: notif.id }))
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'invalid payload' }))
    }
    return true
  }

  // GET /recent
  if (req.method === 'GET' && req.url?.startsWith('/recent')) {
    const url = new URL(req.url, 'http://localhost')
    const limit = parseInt(url.searchParams.get('limit') || '50')
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify(notifications.slice(0, limit)))
    return true
  }

  // GET /health
  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' })
    res.end(JSON.stringify({
      ok: true,
      uptime: process.uptime(),
      connections: io ? io.engine.clientsCount : 0,
      notifications: notifications.length,
    }))
    return true
  }

  // Cualquier otra ruta → dejar para socket.io (que atiende / y /socket.io/)
  return false
}

// =====================================================
// HTTP server PRIMARIO (puerto 3004) — endpoints REST
// =====================================================
const httpPort = 3004
const restServer = createServer(async (req, res) => {
  try {
    const handled = await httpHandler(req, res)
    if (!handled) {
      res.writeHead(404, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'Not Found' }))
    }
  } catch (e) {
    console.error('[DHRICO Notif] REST handler error:', e)
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'application/json' })
      res.end(JSON.stringify({ error: 'internal' }))
    }
  }
})
restServer.listen(httpPort, () => {
  console.log(`✅ DHRICO Notif REST na porta ${httpPort}`)
})

// =====================================================
// HTTP server SECUNDARIO (puerto 3003) — só WebSocket
// =====================================================
const httpServer = createServer()

// =====================================================
// Socket.io (carga dinámica para que el import no capture el httpServer)
// =====================================================
const { Server } = await import('socket.io')
io = new Server(httpServer, {
  path: '/',
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

io.on('connection', (socket: any) => {
  console.log(`[DHRICO Notif] Cliente conectado: ${socket.id}`)
  socket.emit('notifications:history', notifications.slice(0, 30))

  socket.on('subscribe:branch', (branchId: string | null) => {
    if (branchId) {
      if (!socketsByBranch.has(branchId)) socketsByBranch.set(branchId, new Set())
      socketsByBranch.get(branchId)!.add(socket.id)
      socket.join(`branch:${branchId}`)
      console.log(`Socket ${socket.id} inscrito em sucursal ${branchId}`)
    }
  })

  socket.on('unsubscribe:branch', (branchId: string) => {
    const set = socketsByBranch.get(branchId)
    if (set) {
      set.delete(socket.id)
      if (set.size === 0) socketsByBranch.delete(branchId)
    }
    socket.leave(`branch:${branchId}`)
  })

  socket.on('mark:read', (notifId: string) => {
    const n = notifications.find((x) => x.id === notifId)
    if (n) n.read = true
  })

  socket.on('disconnect', () => {
    for (const [branchId, set] of socketsByBranch.entries()) {
      if (set.has(socket.id)) {
        set.delete(socket.id)
        if (set.size === 0) socketsByBranch.delete(branchId)
      }
    }
    console.log(`[DHRICO Notif] Cliente desconectado: ${socket.id}`)
  })
})

// =====================================================
// Iniciar
// =====================================================
const PORT = 3003
httpServer.listen(PORT, () => {
  console.log(`✅ DHRICO Notifications WebSocket rodando na porta ${PORT}`)
  console.log(`   REST emit:   POST http://localhost:${httpPort}/emit`)
  console.log(`   REST recent: GET  http://localhost:${httpPort}/recent`)
  console.log(`   REST health: GET  http://localhost:${httpPort}/health`)
})

process.on('SIGTERM', () => httpServer.close(() => process.exit(0)))
process.on('SIGINT', () => httpServer.close(() => process.exit(0)))
