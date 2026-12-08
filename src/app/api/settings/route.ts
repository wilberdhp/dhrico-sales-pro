import { NextResponse } from 'next/server'
import { getSessionFromRequest } from '@/lib/auth-jwt'
import { db } from '@/lib/db'
import { can, getClientIp, logAudit } from '@/lib/permissions'

export async function GET(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })

  // Qualquer usuário autenticado pode ver configurações básicas
  const settings = await db.settings.findUnique({ where: { id: 'singleton' } })
  return NextResponse.json(settings)
}

export async function PUT(req: Request) {
  const session = await getSessionFromRequest(req)
  if (!session?.user) return NextResponse.json({ error: 'Não autenticado' }, { status: 401 })
  if (!can(session, 'settingsManage')) {
    return NextResponse.json({ error: 'Sem permissão' }, { status: 403 })
  }

  try {
    const body = await req.json()
    const allowed = [
      'companyName', 'legalName', 'taxId', 'currency', 'currencySymbol',
      'defaultTaxPct', 'invoicePrefix', 'logoUrl',
      'allowNegativeStock', 'enforceWorkHours', 'workStart', 'workEnd',
      'maxLoginAttempts', 'lockMinutes', 'requireApproval', 'lowStockAlerts',
    ]
    const data: any = {}
    for (const k of allowed) if (k in body) data[k] = body[k]

    const settings = await db.settings.upsert({
      where: { id: 'singleton' },
      update: data,
      create: { id: 'singleton', ...data },
    })

    await logAudit({
      userId: (session.user as any).id,
      action: 'SETTINGS_CHANGE',
      entity: 'Settings',
      entityId: 'singleton',
      description: `Configurações atualizadas: ${Object.keys(data).join(', ')}`,
      ip: getClientIp(req),
      userAgent: req.headers.get('user-agent') || undefined,
      metadata: data,
    })

    return NextResponse.json(settings)
  } catch (e: any) {
    return NextResponse.json({ error: e.message }, { status: 400 })
  }
}
