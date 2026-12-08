'use client'

import { DashboardModule } from '@/components/modules/dashboard'
import { PosModule } from '@/components/modules/pos'
import { ProductsModule } from '@/components/modules/products'
import { CategoriesModule } from '@/components/modules/categories'
import { SalesHistoryModule } from '@/components/modules/sales-history'
import { CustomersModule } from '@/components/modules/customers'
import { StockModule } from '@/components/modules/stock'
import { UsersModule } from '@/components/modules/users'
import { SettingsModule } from '@/components/modules/settings'
import { AuditModule } from '@/components/modules/audit'
import type { ModuleKey } from '@/lib/i18n/modules'

export function ModuleRouter({
  active,
  onNavigate,
}: {
  active: ModuleKey
  onNavigate: (m: ModuleKey) => void
}) {
  switch (active) {
    case 'dashboard':
      return <DashboardModule onNavigate={onNavigate} />
    case 'pos':
      return <PosModule />
    case 'products':
      return <ProductsModule />
    case 'categories':
      return <CategoriesModule />
    case 'sales-history':
      return <SalesHistoryModule />
    case 'customers':
      return <CustomersModule />
    case 'stock':
      return <StockModule />
    case 'users':
      return <UsersModule />
    case 'settings':
      return <SettingsModule />
    case 'audit':
      return <AuditModule />
    default:
      return <DashboardModule onNavigate={onNavigate} />
  }
}
