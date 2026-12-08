import { describe, it, expect } from 'vitest'
import { can, hasRole, isAdmin, isSuperAdmin, isAtLeast, PERMISSIONS } from '@/lib/permissions'
import { makeSession, type TestUser, type Role } from './setup'

const mk = (role: Role, id = 'u1', branchId: string | null = 'b1') =>
  makeSession({ id, name: role, email: `${role.toLowerCase()}@t.com`, role, branchId })

describe('RBAC — matriz PERMISSIONS × 5 roles', () => {
  const roles: Role[] = ['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'VENDEDOR', 'ALMACENISTA']

  // Tabla esperada según especificación de la tesis (cap. requisitos + permissions.ts)
  const expected: Record<string, Role[]> = {
    dashboardAll: ['SUPER_ADMIN', 'ADMIN'],
    dashboardFinancial: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR'],
    dashboardSeller: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'],
    dashboardWarehouse: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    productView: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA', 'VENDEDOR'],
    productCreate: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    productEdit: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    productDelete: ['SUPER_ADMIN'],
    viewCost: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'ALMACENISTA'],
    stockMovement: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    posAccess: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'],
    saleCancel: ['SUPER_ADMIN', 'ADMIN'],
    priceOverride: ['SUPER_ADMIN', 'ADMIN'],
    customerAll: ['SUPER_ADMIN', 'ADMIN'],
    customerCreate: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'],
    customerExport: ['SUPER_ADMIN', 'ADMIN'],
    userManage: ['SUPER_ADMIN', 'ADMIN'],
    settingsManage: ['SUPER_ADMIN', 'ADMIN'],
    auditView: ['SUPER_ADMIN', 'ADMIN'],
    auditDelete: ['SUPER_ADMIN'],
    roleToSuperAdmin: ['SUPER_ADMIN'],
  }

  it('la matriz PERMISSIONS coincide exactamente con la especificación', () => {
    expect(Object.keys(PERMISSIONS).sort()).toEqual(Object.keys(expected).sort())
    for (const [perm, allowed] of Object.entries(expected)) {
      expect(new Set(PERMISSIONS[perm as keyof typeof PERMISSIONS])).toEqual(new Set(allowed))
    }
  })

  for (const [perm, allowed] of Object.entries(expected)) {
    it(`permiso ${perm}: concedido a [${allowed.join(', ')}] y denegado al resto`, () => {
      for (const role of roles) {
        expect(can(mk(role), perm as any), `${role} debería ${allowed.includes(role) ? 'TENER' : 'NO tener'} ${perm}`).toBe(
          allowed.includes(role)
        )
      }
    })
  }
})

describe('Funciones de rol', () => {
  it('can() con sesión nula → false en todos los permisos', () => {
    for (const perm of Object.keys(PERMISSIONS)) {
      expect(can(null, perm as any)).toBe(false)
    }
  })

  it('hasRole() exacto', () => {
    expect(hasRole(mk('ADMIN'), 'ADMIN')).toBe(true)
    expect(hasRole(mk('ADMIN'), 'SUPER_ADMIN')).toBe(false)
    expect(hasRole(mk('ADMIN'), 'SUPER_ADMIN', 'ADMIN')).toBe(true)
    expect(hasRole(null, 'SUPER_ADMIN')).toBe(false)
  })

  it('isSuperAdmin/isAdmin', () => {
    expect(isSuperAdmin(mk('SUPER_ADMIN'))).toBe(true)
    expect(isSuperAdmin(mk('ADMIN'))).toBe(false)
    expect(isAdmin(mk('ADMIN'))).toBe(true)
    expect(isAdmin(mk('SUPER_ADMIN'))).toBe(true)
    expect(isAdmin(mk('CONTADOR'))).toBe(false)
    expect(isAdmin(null)).toBe(false)
  })

  it('isAtLeast() respeta jerarquía numérica (SUPER_ADMIN=1 > ADMIN=2 > operativos=4)', () => {
    expect(isAtLeast(mk('SUPER_ADMIN'), 'ADMIN')).toBe(true)
    expect(isAtLeast(mk('ADMIN'), 'SUPER_ADMIN')).toBe(false)
    expect(isAtLeast(mk('CONTADOR'), 'CONTADOR')).toBe(true)
    // CONTADOR/VENDEDOR/ALMACENISTA son nivel 4, no comparables entre sí
    expect(isAtLeast(mk('VENDEDOR'), 'CONTADOR')).toBe(true) // mismo nivel
    expect(isAtLeast(mk('VENDEDOR'), 'ADMIN')).toBe(false)
    expect(isAtLeast(null, 'VENDEDOR')).toBe(false)
  })
})
