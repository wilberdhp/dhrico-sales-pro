import { db } from '@/lib/db'
import type { UserRole } from '@prisma/client'

// Tipo de sesión mínimo (compatible con la sesión JWT de @/lib/auth-jwt)
export interface SessionLike {
  user?: {
    id?: string
    name?: string
    email?: string
    role?: string
    branchId?: string | null
  } | null
  expires?: string
}

type Session = SessionLike

// Hierarchical role levels (lower = more powerful)
export const ROLE_LEVEL: Record<UserRole, number> = {
  SUPER_ADMIN: 1,
  ADMIN: 2,
  CONTADOR: 4,
  VENDEDOR: 4,
  ALMACENISTA: 4,
}

export function hasRole(session: Session | null, ...roles: UserRole[]): boolean {
  if (!session?.user) return false
  const userRole = (session.user as any).role as UserRole
  return roles.includes(userRole)
}

export function isAtLeast(session: Session | null, role: UserRole): boolean {
  if (!session?.user) return false
  const userRole = (session.user as any).role as UserRole
  return ROLE_LEVEL[userRole] <= ROLE_LEVEL[role]
}

export function isSuperAdmin(session: Session | null): boolean {
  return hasRole(session, 'SUPER_ADMIN')
}

export function isAdmin(session: Session | null): boolean {
  return hasRole(session, 'SUPER_ADMIN', 'ADMIN')
}

// Module-level permissions matrix
export const PERMISSIONS = {
  // Dashboard
  dashboardAll: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  dashboardFinancial: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR'] as UserRole[],
  dashboardSeller: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'] as UserRole[],
  dashboardWarehouse: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'] as UserRole[],

  // Inventory
  productView: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA', 'VENDEDOR'] as UserRole[],
  productCreate: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'] as UserRole[],
  productEdit: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'] as UserRole[],
  productDelete: ['SUPER_ADMIN'] as UserRole[],
  viewCost: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'ALMACENISTA'] as UserRole[],
  stockMovement: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'] as UserRole[],

  // Sales
  posAccess: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'] as UserRole[],
  saleCancel: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  priceOverride: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],

  // Customers
  customerAll: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  customerCreate: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'] as UserRole[],
  customerExport: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],

  // Users & Settings
  userManage: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  settingsManage: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  auditView: ['SUPER_ADMIN', 'ADMIN'] as UserRole[],
  auditDelete: ['SUPER_ADMIN'] as UserRole[],
  roleToSuperAdmin: ['SUPER_ADMIN'] as UserRole[],
} as const

export function can(session: Session | null, permission: keyof typeof PERMISSIONS): boolean {
  if (!session?.user) return false
  const userRole = (session.user as any).role as UserRole
  return (PERMISSIONS[permission] as UserRole[]).includes(userRole)
}

export async function getCurrentUser(session: Session | null) {
  if (!session?.user) return null
  const userId = (session.user as any).id as string
  return db.user.findUnique({
    where: { id: userId },
    include: { branch: true },
  })
}

export async function logAudit({
  userId,
  action,
  entity,
  entityId,
  description,
  ip,
  userAgent,
  metadata,
}: {
  userId?: string
  action: any
  entity: string
  entityId?: string
  description: string
  ip?: string
  userAgent?: string
  metadata?: Record<string, unknown>
}) {
  try {
    await db.auditLog.create({
      data: {
        userId,
        action,
        entity,
        entityId,
        description,
        ip,
        userAgent,
        metadata: metadata ? JSON.stringify(metadata) : null,
      },
    })
  } catch (e) {
    console.error('Failed to write audit log:', e)
  }
}

export function getClientIp(req: Request): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    req.headers.get('x-real-ip') ||
    'unknown'
  )
}
