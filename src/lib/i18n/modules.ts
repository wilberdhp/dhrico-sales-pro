import type { UserRole } from '@prisma/client'

export type ModuleKey =
  | 'dashboard'
  | 'pos'
  | 'products'
  | 'categories'
  | 'sales-history'
  | 'customers'
  | 'stock'
  | 'users'
  | 'settings'
  | 'audit'

export interface ModuleDef {
  key: ModuleKey
  label: string
  description: string
  roles: UserRole[]
  icon: string // lucide icon name
}

export const MODULES: ModuleDef[] = [
  {
    key: 'dashboard',
    label: 'Dashboard',
    description: 'KPIs, gráficos e tendências',
    roles: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'VENDEDOR', 'ALMACENISTA'],
    icon: 'LayoutDashboard',
  },
  {
    key: 'pos',
    label: 'Ponto de Venda',
    description: 'Registro de vendas (POS)',
    roles: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'],
    icon: 'ShoppingCart',
  },
  {
    key: 'sales-history',
    label: 'Histórico de Vendas',
    description: 'Vendas registradas, anulação',
    roles: ['SUPER_ADMIN', 'ADMIN', 'CONTADOR', 'VENDEDOR'],
    icon: 'ReceiptText',
  },
  {
    key: 'products',
    label: 'Produtos',
    description: 'Catálogo e estoque',
    roles: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA', 'VENDEDOR'],
    icon: 'Package',
  },
  {
    key: 'categories',
    label: 'Categorias',
    description: 'Categorias e subcategorias',
    roles: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    icon: 'FolderTree',
  },
  {
    key: 'stock',
    label: 'Movimentação',
    description: 'Entradas, saídas e ajustes',
    roles: ['SUPER_ADMIN', 'ADMIN', 'ALMACENISTA'],
    icon: 'ArrowLeftRight',
  },
  {
    key: 'customers',
    label: 'Clientes',
    description: 'Cadastro e histórico',
    roles: ['SUPER_ADMIN', 'ADMIN', 'VENDEDOR'],
    icon: 'Users',
  },
  {
    key: 'users',
    label: 'Usuários',
    description: 'Gestão de contas e papéis',
    roles: ['SUPER_ADMIN', 'ADMIN'],
    icon: 'UserCog',
  },
  {
    key: 'settings',
    label: 'Configurações',
    description: 'Parâmetros do negócio',
    roles: ['SUPER_ADMIN', 'ADMIN'],
    icon: 'Settings',
  },
  {
    key: 'audit',
    label: 'Auditoria',
    description: 'Registro de ações',
    roles: ['SUPER_ADMIN', 'ADMIN'],
    icon: 'ShieldCheck',
  },
]

export function visibleModules(role: UserRole): ModuleDef[] {
  return MODULES.filter((m) => m.roles.includes(role))
}

export const ROLE_LABELS: Record<UserRole, string> = {
  SUPER_ADMIN: 'Super Administrador',
  ADMIN: 'Administrador',
  CONTADOR: 'Contador',
  VENDEDOR: 'Vendedor',
  ALMACENISTA: 'Almacenista',
}

export const ROLE_COLORS: Record<UserRole, string> = {
  SUPER_ADMIN: 'bg-br-blue text-white',
  ADMIN: 'bg-br-green text-white',
  CONTADOR: 'bg-br-yellow-dark text-white',
  VENDEDOR: 'bg-br-green-light text-white',
  ALMACENISTA: 'bg-br-blue-light text-white',
}
